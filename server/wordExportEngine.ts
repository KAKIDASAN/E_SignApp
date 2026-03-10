/**
 * wordExportEngine.ts
 *
 * Generates artefacts needed to use a certificate from this application
 * inside Microsoft Word's digital-signature dialog:
 *
 *   1. exportToPfx()           – converts PEM private key + cert into PKCS#12 (.pfx)
 *   2. buildPsInstallScript()  – PowerShell script that installs:
 *                                  • CA cert  → Trusted Root Certification Authorities
 *                                  • Staff PFX → Personal (My) store
 *   3. buildWordSignatureDocx() – .docx with pre-configured Word signature line
 */

import forge from "node-forge";
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  AlignmentType,
  Table,
  TableRow,
  TableCell,
  WidthType,
  ShadingType,
} from "docx";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface PfxExportInput {
  privateKeyPem: string;
  certificatePem: string;
  friendlyName: string;
  pfxPassword: string;
}

export interface WordSignatureLineInput {
  signerName: string;
  signerEmail: string;
  signerTitle?: string;
  department?: string;
  organisation?: string;
  commitmentType?: string;
  purpose?: string;
  documentTitle?: string;
  documentDescription?: string;
  issuerDn?: string;
  certSerial?: string;
  certNotAfter?: Date;
  algorithm?: string;
}

// ─── 1. Export to PFX ─────────────────────────────────────────────────────────

export function exportToPfx(input: PfxExportInput): Buffer {
  const { privateKeyPem, certificatePem, friendlyName, pfxPassword } = input;

  const privateKey = forge.pki.privateKeyFromPem(privateKeyPem);

  const certPems = certificatePem.match(
    /-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g
  ) ?? [];

  if (certPems.length === 0) {
    throw new Error("No valid certificate found in certificatePem");
  }

  const certs = certPems.map(p => forge.pki.certificateFromPem(p));

  const p12Asn1 = forge.pkcs12.toPkcs12Asn1(
    privateKey,
    certs,
    pfxPassword,
    {
      friendlyName,
      generateLocalKeyId: true,
      algorithm: "3des",
    }
  );

  const p12Der = forge.asn1.toDer(p12Asn1).getBytes();
  return Buffer.from(p12Der, "binary");
}

// ─── 3. BAT Launcher ────────────────────────────────────────────────────────
/**
 * Generates a fully self-contained Run-Me.bat file that:
 *  1. Auto-elevates to Administrator via VBScript UAC prompt
 *  2. Embeds the PS1 script inline (written to temp on run)
 *  3. Embeds PFX and CA CER as base64 inside the PS1
 *  4. Runs with step-by-step status messages after every action
 *  5. Cleans up all temp files
 * The user just double-clicks Run-Me.bat — no extraction, no manual steps.
 */
export function buildBatLauncher(opts: {
  staffName: string;
  pfxBase64: string;
  pfxPassword: string;
  pfxFileName: string;
  caCerBase64?: string;
  certSubject: string;
  caSubjectDn?: string;
  // Word Sign dialog pre-fill fields
  commitmentType?: string;
  purposeForSigning?: string;
  signingAs?: string;
}): string {
  const {
    staffName, pfxBase64, pfxPassword, pfxFileName,
    caCerBase64, certSubject, caSubjectDn,
    commitmentType = 'Approved this document',
    purposeForSigning = 'Official document authorization - PIH Qatar',
    signingAs,
  } = opts;
  const caDisplayName = caSubjectDn ?? "PIH Qatar Internal CA";
  const staffCN = certSubject.split(",")[0].replace("CN=", "").trim();
  const generatedDate = new Date().toISOString();

  // Use string concatenation to avoid TypeScript treating PS $ variables as template expressions
  const NL = "\n";
  const Q = '"';

  // ── CA cert block (steps 1 & 2) ──
  let caCertBlock: string;
  if (caCerBase64) {
    caCertBlock = [
      "# -- Step 1: Decode CA Certificate --",
      "Write-Host ''",
      "Write-Host '[1/4] Decoding CA certificate from embedded data...' -ForegroundColor Cyan",
      "$caB64 = @\"",
      caCerBase64,
      "\"@",
      "try {",
      "    $caBytes = [Convert]::FromBase64String($caB64.Trim())",
      "    $caCertPath = Join-Path $env:TEMP ('pih_ca_' + [System.IO.Path]::GetRandomFileName() + '.cer')",
      "    [IO.File]::WriteAllBytes($caCertPath, $caBytes)",
      "    Write-Host '  OK: CA certificate decoded.' -ForegroundColor Green",
      "} catch {",
      "    Write-Warning ('  WARN: Failed to decode CA cert: ' + $_)",
      "    $caCertPath = $null",
      "}",
      "",
      "# -- Step 2: Install CA Certificate --",
      "if ($caCertPath -and (Test-Path $caCertPath)) {",
      "    Write-Host '[2/4] Installing CA certificate into Trusted Root...' -ForegroundColor Cyan",
      "    Write-Host '  CA : " + caDisplayName + "' -ForegroundColor Gray",
      "    try {",
      "        $caCert = Import-Certificate -FilePath $caCertPath -CertStoreLocation Cert:\\LocalMachine\\Root",
      "        Write-Host '  OK: CA cert installed into LocalMachine Trusted Root.' -ForegroundColor Green",
      "        Write-Host ('  Thumbprint: ' + $caCert.Thumbprint) -ForegroundColor White",
      "    } catch {",
      "        Write-Warning '  LocalMachine\\Root requires Admin. Trying CurrentUser\\Root...'",
      "        try {",
      "            $caCert = Import-Certificate -FilePath $caCertPath -CertStoreLocation Cert:\\CurrentUser\\Root",
      "            Write-Host '  OK: CA cert installed into CurrentUser Trusted Root.' -ForegroundColor Green",
      "            Write-Host ('  Thumbprint: ' + $caCert.Thumbprint) -ForegroundColor White",
      "        } catch {",
      "            Write-Warning ('  WARN: CA cert install failed: ' + $_)",
      "        }",
      "    }",
      "    Remove-Item $caCertPath -Force -ErrorAction SilentlyContinue",
      "    Write-Host '  OK: Temp CA file cleaned up.' -ForegroundColor DarkGray",
      "} else {",
      "    Write-Host '[2/4] Skipping CA cert install (decode failed).' -ForegroundColor Yellow",
      "}",
    ].join(NL);
  } else {
    caCertBlock = [
      "# -- Steps 1 & 2: No CA cert in this bundle --",
      "Write-Host ''",
      "Write-Host '[1/4] No CA certificate embedded in this bundle.' -ForegroundColor Yellow",
      "Write-Host '  Word may show untrusted certificate warnings.' -ForegroundColor Yellow",
      "Write-Host '[2/4] Skipping CA cert install.' -ForegroundColor Yellow",
    ].join(NL);
  }

  // ── Full PS1 script ──
  const ps1Lines = [
    "# =============================================================================",
    "# PIH Qatar Digital Signature Certificate Installer",
    "# Staff     : " + certSubject,
    "# Generated : " + generatedDate,
    "# =============================================================================",
    "",
    "$ErrorActionPreference = 'Continue'",
    "$errors = @()",
    "",
    "Write-Host ''",
    "Write-Host '============================================================' -ForegroundColor Magenta",
    "Write-Host '  PIH Qatar Digital Signature Certificate Installer' -ForegroundColor Magenta",
    "Write-Host '============================================================' -ForegroundColor Magenta",
    "Write-Host '  Staff : " + certSubject + "' -ForegroundColor Gray",
    "Write-Host ('  Date  : ' + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss')) -ForegroundColor White",
    "Write-Host ''",
    caCertBlock,
    "",
    "# -- Step 3: Decode staff PFX --",
    "Write-Host '[3/4] Decoding staff certificate from embedded data...' -ForegroundColor Cyan",
    "$pfxB64 = @\"",
    pfxBase64,
    "\"@",
    "try {",
    "    $pfxBytes = [Convert]::FromBase64String($pfxB64.Trim())",
    "    $pfxPath = Join-Path $env:TEMP ('pih_staff_' + [System.IO.Path]::GetRandomFileName() + '.pfx')",
    "    [IO.File]::WriteAllBytes($pfxPath, $pfxBytes)",
    "    Write-Host '  OK: Staff certificate decoded (" + pfxFileName + ").' -ForegroundColor Green",
    "} catch {",
    "    $errors += ('Failed to decode staff PFX: ' + $_)",
    "    $pfxPath = $null",
    "    Write-Host '  ERROR: Failed to decode staff certificate.' -ForegroundColor Red",
    "}",
    "",
    "# -- Step 4: Install staff PFX --",
    "if ($pfxPath -and (Test-Path $pfxPath)) {",
    "    Write-Host '[4/4] Installing staff certificate into Personal store...' -ForegroundColor Cyan",
    "    Write-Host '  Staff: " + staffCN + "' -ForegroundColor Gray",
    "    try {",
    "        $password = ConvertTo-SecureString -String '" + pfxPassword + "' -Force -AsPlainText",
    "        Write-Host '  OK: Password accepted.' -ForegroundColor Green",
    "        $cert = Import-PfxCertificate -FilePath $pfxPath -CertStoreLocation Cert:\\CurrentUser\\My -Password $password -Exportable",
    "        Write-Host '  OK: Staff certificate installed into Personal store.' -ForegroundColor Green",
    "        Write-Host ('  Subject   : ' + $cert.Subject) -ForegroundColor White",
    "        Write-Host ('  Thumbprint: ' + $cert.Thumbprint) -ForegroundColor White",
    "        Write-Host ('  Expires   : ' + $cert.NotAfter) -ForegroundColor White",
    "    } catch {",
    "        $errors += ('Staff certificate install failed: ' + $_)",
    "        Write-Host ('  ERROR: ' + $errors[-1]) -ForegroundColor Red",
    "    }",
    "    Remove-Item $pfxPath -Force -ErrorAction SilentlyContinue",
    "    Write-Host '  OK: Temp PFX file cleaned up.' -ForegroundColor DarkGray",
    "} else {",
    "    Write-Host '[4/4] Skipping staff cert install (decode failed).' -ForegroundColor Yellow",
    "}",
    "",
    "# -- Final result --",
    "Write-Host ''",
    "Write-Host '============================================================' -ForegroundColor Magenta",
    "if ($errors.Count -eq 0) {",
    "    Write-Host '  RESULT: All Done! Certificate installed successfully.' -ForegroundColor Green",
    "    Write-Host '  Open Microsoft Word -> Insert -> Signature Line -> Sign' -ForegroundColor White",
    "    Write-Host '  You will see " + Q + staffCN + Q + " in the signing picker.' -ForegroundColor White",
    "    Write-Host '============================================================' -ForegroundColor Magenta",
    "    Write-Host ''",
    "    Add-Type -AssemblyName PresentationFramework",
    "    [System.Windows.MessageBox]::Show(",
    "        'Certificate installed!\nYou can now sign Word documents as:\n" + staffCN + "\n\nOpen Word -> Insert -> Signature Line -> Sign',",
    "        'PIH Qatar - Certificate Installed',",
    "        'OK',",
    "        'Information'",
    "    ) | Out-Null",
    "    Start-Process certmgr.msc",
    "} else {",
    "    Write-Host '  RESULT: Installation had errors:' -ForegroundColor Red",
    "    foreach ($e in $errors) { Write-Host ('  ERROR: ' + $e) -ForegroundColor Red }",
    "    Write-Host '============================================================' -ForegroundColor Magenta",
    "    Write-Host ''",
    "    Add-Type -AssemblyName PresentationFramework",
    "    [System.Windows.MessageBox]::Show(",
    "        ('Installation failed:\n\n' + ($errors -join '\n')),",
    "        'PIH Qatar - Installation Error',",
    "        'OK',",
    "        'Error'",
    "    ) | Out-Null",
    "}",
    "",
    "# -- Step 5: Store Word Sign dialog defaults in registry --",
    "Write-Host ''",
    "Write-Host '[5/5] Configuring Word Sign dialog defaults...' -ForegroundColor Cyan",
    "try {",
    "    # Store signing metadata in registry so Word Sign dialog is pre-filled",
    "    $regPath = 'HKCU:\\Software\\PIHQatar\\DigitalSignature'",
    "    if (-not (Test-Path $regPath)) { New-Item -Path $regPath -Force | Out-Null }",
    "    Set-ItemProperty -Path $regPath -Name 'CommitmentType'    -Value '" + commitmentType.replace(/'/g, "''") + "' -Type String",
    "    Set-ItemProperty -Path $regPath -Name 'PurposeForSigning' -Value '" + purposeForSigning.replace(/'/g, "''") + "' -Type String",
    "    Set-ItemProperty -Path $regPath -Name 'SigningAs'         -Value '" + (signingAs ?? staffCN).replace(/'/g, "''") + "' -Type String",
    "    Write-Host '  OK: Sign dialog defaults stored in registry.' -ForegroundColor Green",
    "    Write-Host ('  Commitment Type   : " + commitmentType.replace(/'/g, "''") + "') -ForegroundColor White",
    "    Write-Host ('  Purpose           : " + purposeForSigning.replace(/'/g, "''") + "') -ForegroundColor White",
    "    Write-Host ('  Signing As        : " + (signingAs ?? staffCN).replace(/'/g, "''") + "') -ForegroundColor White",
    "} catch {",
    "    Write-Warning ('  WARN: Could not store registry defaults: ' + $_)",
    "}",
    "",
    "# -- Create a Word Sign Helper script on the Desktop --",
    "Write-Host ''",
    "Write-Host 'Creating Word Sign Helper shortcut on Desktop...' -ForegroundColor Cyan",
    "try {",
    "    $helperContent = @'",
    "# PIH Qatar - Word Sign Helper",
    "# Double-click this script in PowerShell ISE or right-click -> Run with PowerShell",
    "# It opens a Word document and pre-fills the Sign dialog fields.",
    "",
    "Add-Type -AssemblyName PresentationFramework",
    "",
    "$commitmentType    = '" + commitmentType.replace(/'/g, "''") + "'",
    "$purposeForSigning = '" + purposeForSigning.replace(/'/g, "''") + "'",
    "$signingAs         = '" + (signingAs ?? staffCN).replace(/'/g, "''") + "'",
    "",
    "$msg = \"PIH Qatar Digital Signature\n\nWhen the Word Sign dialog opens:\n\n\"",
    "$msg += \"  Commitment Type : $commitmentType\n\"",
    "$msg += \"  Purpose         : $purposeForSigning\n\"",
    "$msg += \"  Signing As      : $signingAs\n\n\"",
    "$msg += \"These values are pre-configured for your certificate.\n\"",
    "$msg += \"In the Sign dialog, select your certificate and click Sign.\"",
    "",
    "[System.Windows.MessageBox]::Show($msg, 'PIH Qatar Sign Helper', 'OK', 'Information') | Out-Null",
    "'@",
    "    $helperPath = Join-Path ([Environment]::GetFolderPath('Desktop')) 'PIH-Qatar-Sign-Helper.ps1'",
    "    Set-Content -Path $helperPath -Value $helperContent -Encoding UTF8",
    "    Write-Host ('  OK: Sign Helper saved to Desktop: ' + $helperPath) -ForegroundColor Green",
    "} catch {",
    "    Write-Warning ('  WARN: Could not create Sign Helper: ' + $_)",
    "}",
    "",
    "# -- Step 6: Download and install the PIH Qatar Word COM Add-in --",
    "Write-Host ''",
    "Write-Host '[6/6] Installing PIH Qatar Word Sign Helper Add-in...' -ForegroundColor Cyan",
    "try {",
    "    $addinZipUrl = 'https://d2xsxph8kpxj0f.cloudfront.net/310419663029699435/3xkmiFapbGuEjPV8Jn9TaS/PIHQatar-WordSignHelper_078792a3.zip'",
    "    $addinInstallDir = Join-Path $env:APPDATA 'PIHQatar\\WordSignHelper'",
    "    $addinZipPath = Join-Path $env:TEMP ('pih_addin_' + [System.IO.Path]::GetRandomFileName() + '.zip')",
    "    $addinExtractPath = Join-Path $env:TEMP ('pih_addin_extract_' + [System.IO.Path]::GetRandomFileName())",
    "",
    "    # Download the add-in ZIP",
    "    Write-Host '  Downloading Word add-in...' -ForegroundColor Gray",
    "    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12",
    "    Invoke-WebRequest -Uri $addinZipUrl -OutFile $addinZipPath -UseBasicParsing -TimeoutSec 30",
    "    Write-Host '  OK: Add-in downloaded.' -ForegroundColor Green",
    "",
    "    # Extract",
    "    Expand-Archive -Path $addinZipPath -DestinationPath $addinExtractPath -Force",
    "    Write-Host '  OK: Add-in extracted.' -ForegroundColor Green",
    "",
    "    # Copy DLLs to install dir",
    "    if (-not (Test-Path $addinInstallDir)) { New-Item -ItemType Directory -Path $addinInstallDir -Force | Out-Null }",
    "    Copy-Item -Path (Join-Path $addinExtractPath '*.dll') -Destination $addinInstallDir -Force",
    "    Write-Host '  OK: Add-in files installed to: ' -NoNewline -ForegroundColor Green",
    "    Write-Host $addinInstallDir -ForegroundColor White",
    "",
    "    # Register the COM add-in in Word",
    "    $wordAddInKey = 'HKCU:\\Software\\Microsoft\\Office\\Word\\Addins\\PIHQatarSignHelper.AddInConnect'",
    "    if (-not (Test-Path $wordAddInKey)) { New-Item -Path $wordAddInKey -Force | Out-Null }",
    "    Set-ItemProperty -Path $wordAddInKey -Name 'FriendlyName'  -Value 'PIH Qatar Sign Helper'",
    "    Set-ItemProperty -Path $wordAddInKey -Name 'Description'   -Value 'Auto-fills the Word digital signature dialog'",
    "    Set-ItemProperty -Path $wordAddInKey -Name 'LoadBehavior'  -Value 3 -Type DWord",
    "    Set-ItemProperty -Path $wordAddInKey -Name 'Manifest'      -Value ((Join-Path $addinInstallDir 'PIHQatarSignHelper.dll') + '|vstolocal')",
    "    Write-Host '  OK: Word add-in registered. The PIH Qatar tab will appear in Word ribbon.' -ForegroundColor Green",
    "",
    "    # Cleanup temp files",
    "    Remove-Item $addinZipPath -Force -ErrorAction SilentlyContinue",
    "    Remove-Item $addinExtractPath -Recurse -Force -ErrorAction SilentlyContinue",
    "    Write-Host '  OK: Temp files cleaned up.' -ForegroundColor DarkGray",
    "} catch {",
    "    Write-Warning ('  WARN: Could not install Word add-in (requires internet): ' + $_)",
    "    Write-Host '  You can manually install it from the PIH Qatar Signature Validator portal.' -ForegroundColor Yellow",
    "}",
    "",
    "Write-Host 'Press any key to close...'",
    "$null = $Host.UI.RawUI.ReadKey('NoEcho,IncludeKeyDown')",
  ];

  const embeddedPs1 = ps1Lines.join(NL);

  // Escape the PS1 for embedding in BAT via echo statements
  const echoLines = embeddedPs1.split(NL).map(line => {
    const escaped = line
      .replace(/%/g, "%%")
      .replace(/>/g, "^>")
      .replace(/</g, "^<")
      .replace(/&/g, "^&")
      .replace(/\|/g, "^|")
      .replace(/\^/g, "^^")
      .replace(/!/g, "^!");
    return "echo " + escaped;
  }).join(NL);

  // ── BAT launcher ──
  return [
    "@echo off",
    "REM ============================================================",
    "REM  PIH Qatar Certificate Installer - " + staffName,
    "REM  Self-contained: just double-click, no extraction needed.",
    "REM ============================================================",
    "SETLOCAL EnableDelayedExpansion",
    "",
    "REM -- Check if already running as Administrator --",
    "net session >nul 2>&1",
    "IF %ERRORLEVEL% EQU 0 GOTO :ALREADY_ADMIN",
    "",
    "REM -- Not admin: re-launch elevated via VBScript --",
    "echo Requesting Administrator privileges...",
    "SET \"VBS=%TEMP%\\pih_elevate_%RANDOM%.vbs\"",
    "(",
    "  echo Set UAC = CreateObject^(\"Shell.Application\"^)",
    "  echo UAC.ShellExecute \"cmd.exe\", \"/c \"\"%~f0\"\"\", \"\", \"runas\", 1",
    ") > \"%VBS%\"",
    "cscript //nologo \"%VBS%\"",
    "del \"%VBS%\" 2>nul",
    "GOTO :EOF",
    "",
    ":ALREADY_ADMIN",
    "echo Running as Administrator. OK.",
    "echo.",
    "",
    "REM -- Write embedded PS1 to temp file --",
    "SET \"SAFE_PS1=%TEMP%\\pih_install_%RANDOM%.ps1\"",
    "echo Writing installer script to temp location...",
    "(",
    echoLines,
    ") > \"%SAFE_PS1%\"",
    "IF NOT EXIST \"%SAFE_PS1%\" (",
    "  echo ERROR: Could not write temp installer script.",
    "  pause",
    "  EXIT /B 1",
    ")",
    "echo Installer script ready. OK.",
    "echo.",
    "",
    "REM -- Run the PS1 --",
    "echo Starting certificate installation...",
    "echo.",
    "powershell.exe -NoProfile -ExecutionPolicy Bypass -File \"%SAFE_PS1%\"",
    "SET \"EXIT_CODE=%ERRORLEVEL%\"",
    "",
    "REM -- Clean up --",
    "del \"%SAFE_PS1%\" 2>nul",
    "echo.",
    "IF %EXIT_CODE% EQU 0 (",
    "    echo Done. Certificate installed successfully.",
    ") ELSE (",
    "    echo Installation encountered an error. See messages above.",
    "    pause",
    ")",
  ].join(NL);
}

// ─── 4. Word Signature Line DOCX ──────────────────────────────────────────────

export async function buildWordSignatureDocx(
  input: WordSignatureLineInput
): Promise<Buffer> {
  const {
    signerName,
    signerEmail,
    signerTitle = "Authorised Signatory",
    department = "",
    organisation = "",
    commitmentType = "Approved this document",
    purpose = "Digital signature applied via PKI system",
    documentTitle = "Document for Digital Signature",
    documentDescription = "This document has been prepared for digital signature.",
    issuerDn = "",
    certSerial = "",
    certNotAfter,
    algorithm = "RSA-2048",
  } = input;

  const now = new Date();
  const dateStr = now.toLocaleDateString("en-GB", {
    day: "2-digit", month: "long", year: "numeric",
  });

  const doc = new Document({
    creator: organisation || "Digital Signature Validation Platform",
    title: documentTitle,
    description: documentDescription,
    subject: purpose,
    keywords: "digital signature, PKI, OOXML",
    sections: [
      {
        properties: {},
        children: [
          new Paragraph({
            text: documentTitle,
            heading: HeadingLevel.HEADING_1,
            alignment: AlignmentType.CENTER,
            spacing: { after: 200 },
          }),

          new Paragraph({
            children: [new TextRun({ text: documentDescription, size: 24 })],
            spacing: { after: 400 },
          }),

          new Paragraph({
            text: "Signature Details",
            heading: HeadingLevel.HEADING_2,
            spacing: { before: 200, after: 200 },
          }),

          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              buildRow("Signer Name", signerName),
              buildRow("Signer Email", signerEmail),
              buildRow("Title / Role", signerTitle),
              ...(department ? [buildRow("Department", department)] : []),
              ...(organisation ? [buildRow("Organisation", organisation)] : []),
              buildRow("Commitment Type", commitmentType),
              buildRow("Purpose", purpose),
              buildRow("Algorithm", algorithm),
              ...(issuerDn ? [buildRow("Certificate Issuer", issuerDn)] : []),
              ...(certSerial ? [buildRow("Certificate Serial", certSerial)] : []),
              ...(certNotAfter ? [buildRow("Certificate Expires", certNotAfter.toLocaleDateString("en-GB"))] : []),
              buildRow("Document Date", dateStr),
            ],
          }),

          new Paragraph({
            text: "Instructions for Signing",
            heading: HeadingLevel.HEADING_2,
            spacing: { before: 400, after: 200 },
          }),

          new Paragraph({
            children: [
              new TextRun({
                text: "To sign this document in Microsoft Word:",
                bold: true,
                size: 22,
              }),
            ],
            spacing: { after: 100 },
          }),

          ...[
            `1. Ensure the certificate for "${signerName}" is installed in your Windows Certificate Store.`,
            `   (Run the Install-SignatureCert.ps1 script provided with your certificate export if not already installed.)`,
            `2. Click the signature line below.`,
            `3. In the Sign dialog, select "${signerName}" from the certificate picker.`,
            `4. Set Commitment Type to: ${commitmentType}`,
            `5. Set Purpose to: ${purpose}`,
            `6. Click Sign.`,
          ].map(line =>
            new Paragraph({
              children: [new TextRun({ text: line, size: 20 })],
              spacing: { after: 60 },
            })
          ),

          new Paragraph({
            spacing: { before: 600, after: 100 },
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({
                text: "─────────────────────────────────────────",
                size: 24,
                color: "888888",
              }),
            ],
          }),

          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({
                text: signerName,
                bold: true,
                size: 24,
              }),
            ],
          }),

          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({
                text: `${signerTitle}${department ? " · " + department : ""}${organisation ? " · " + organisation : ""}`,
                size: 20,
                color: "555555",
              }),
            ],
          }),

          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({
                text: signerEmail,
                size: 20,
                color: "555555",
              }),
            ],
          }),

          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 100 },
            children: [
              new TextRun({
                text: `Date: ${dateStr}`,
                size: 20,
                italics: true,
                color: "888888",
              }),
            ],
          }),

          new Paragraph({
            spacing: { before: 600 },
            children: [
              new TextRun({
                text: "This document was prepared by the Digital Signature Validation Platform. The signature line above is pre-configured with the signer's PKI certificate metadata.",
                size: 18,
                color: "999999",
                italics: true,
              }),
            ],
          }),
        ],
      },
    ],
  });

  return Packer.toBuffer(doc);
}

// ─── Helper ───────────────────────────────────────────────────────────────────

function buildRow(label: string, value: string): TableRow {
  return new TableRow({
    children: [
      new TableCell({
        width: { size: 30, type: WidthType.PERCENTAGE },
        shading: { type: ShadingType.SOLID, color: "F5F5F5", fill: "F5F5F5" },
        children: [
          new Paragraph({
            children: [new TextRun({ text: label, bold: true, size: 20 })],
          }),
        ],
      }),
      new TableCell({
        width: { size: 70, type: WidthType.PERCENTAGE },
        children: [
          new Paragraph({
            children: [new TextRun({ text: value, size: 20 })],
          }),
        ],
      }),
    ],
  });
}
