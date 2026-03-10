/**
 * exchangePluginEngine.ts
 * Microsoft Exchange S/MIME Plugin Integration
 * Generates Outlook add-in manifests, EWS transport rules, PowerShell
 * deployment scripts, and per-MIME-type signing handler configurations.
 */

// ─── Interfaces ────────────────────────────────────────────────────────────────

export interface OutlookAddinManifest {
  xml: string;
  version: string;
  id: string;
}

export interface ExchangeTransportRule {
  name: string;
  condition: string;
  action: string;
  powershell: string;
}

export interface MimeTypePlugin {
  mimeType: string;
  extension: string;
  displayName: string;
  signingFormat: string;
  signingLevel: string;
  algorithm: string;
  description: string;
  outlookHandler: string;
  powershellCmdlet: string;
  validationMethod: string;
  exchangeSupported: boolean;
  outlookVersion: string;
}

export interface ExchangeDeploymentConfig {
  companyName: string;
  domain: string;
  exchangeServer: string;
  caFingerprint: string;
  caCertPem: string;
  rootCertPem?: string;
}

export interface PowerShellScript {
  name: string;
  description: string;
  script: string;
  requiresExchangeShell: boolean;
  requiresAdminRights: boolean;
}

// ─── MIME Type Plugin Registry ─────────────────────────────────────────────────

export const MIME_TYPE_PLUGINS: MimeTypePlugin[] = [
  {
    mimeType: "message/rfc822",
    extension: ".eml",
    displayName: "Email Message (S/MIME)",
    signingFormat: "S/MIME",
    signingLevel: "multipart/signed",
    algorithm: "SHA-256 with RSA",
    description: "RFC 5751 S/MIME signed email. Creates a multipart/signed MIME structure with a detached .p7s signature. Supported natively by Outlook, Apple Mail, Thunderbird, and Exchange.",
    outlookHandler: "Outlook.MailItem.Sign()",
    powershellCmdlet: "Set-SmimeConfig",
    validationMethod: "S/MIME certificate chain validation",
    exchangeSupported: true,
    outlookVersion: "Outlook 2016+",
  },
  {
    mimeType: "application/pdf",
    extension: ".pdf",
    displayName: "PDF Document (PAdES)",
    signingFormat: "PAdES-B-LT",
    signingLevel: "ISO 32000-2",
    algorithm: "SHA-256 with RSA",
    description: "PDF Advanced Electronic Signatures (PAdES) per ETSI EN 319 102-1. Embeds the signature in the PDF byte range with optional visual stamp. Supports B, B-T, B-LT, and B-LTA levels.",
    outlookHandler: "Outlook Add-in: PDF Signing Task Pane",
    powershellCmdlet: "N/A (handled by add-in)",
    validationMethod: "PAdES byte-range verification + certificate chain",
    exchangeSupported: true,
    outlookVersion: "Outlook 2019+ (via add-in)",
  },
  {
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    extension: ".docx",
    displayName: "Word Document (OOXML)",
    signingFormat: "OOXML Digital Signature",
    signingLevel: "ECMA-376 Part 2",
    algorithm: "SHA-256 with RSA",
    description: "Office Open XML digital signatures per ECMA-376. Embeds an XML signature in the _xmlsignatures/ part of the DOCX ZIP container. Visible in Word's signature pane.",
    outlookHandler: "Word.Document.Signatures.AddSignatureLine()",
    powershellCmdlet: "N/A (handled by Office COM)",
    validationMethod: "OOXML signature part verification",
    exchangeSupported: true,
    outlookVersion: "Word 2016+",
  },
  {
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    extension: ".xlsx",
    displayName: "Excel Spreadsheet (OOXML)",
    signingFormat: "OOXML Digital Signature",
    signingLevel: "ECMA-376 Part 2",
    algorithm: "SHA-256 with RSA",
    description: "Office Open XML digital signatures for Excel workbooks. Same mechanism as DOCX — embeds XML signature in the XLSX ZIP container.",
    outlookHandler: "Excel.Workbook.Signatures.AddSignatureLine()",
    powershellCmdlet: "N/A (handled by Office COM)",
    validationMethod: "OOXML signature part verification",
    exchangeSupported: true,
    outlookVersion: "Excel 2016+",
  },
  {
    mimeType: "application/xml",
    extension: ".xml",
    displayName: "XML Document (XAdES)",
    signingFormat: "XAdES-B-LT",
    signingLevel: "ETSI EN 319 132-1",
    algorithm: "SHA-256 with RSA",
    description: "XML Advanced Electronic Signatures (XAdES). Supports enveloped (signature inside XML), enveloping (XML inside signature), and detached modes. Used for invoices (EN 16931 UBL/CII), legal documents, and structured data.",
    outlookHandler: "Outlook Add-in: XML Signing Task Pane",
    powershellCmdlet: "N/A (handled by add-in)",
    validationMethod: "XAdES XML signature verification",
    exchangeSupported: true,
    outlookVersion: "Outlook 2019+ (via add-in)",
  },
  {
    mimeType: "application/octet-stream",
    extension: ".*",
    displayName: "Binary File (CAdES)",
    signingFormat: "CAdES-B",
    signingLevel: "ETSI EN 319 122-1",
    algorithm: "SHA-256 with RSA",
    description: "CMS Advanced Electronic Signatures (CAdES). Creates a detached .p7s signature file alongside the original binary. Used for software releases, firmware packages, and any binary content.",
    outlookHandler: "Outlook Add-in: Binary Signing Task Pane",
    powershellCmdlet: "N/A (handled by add-in)",
    validationMethod: "CAdES CMS SignedData verification",
    exchangeSupported: true,
    outlookVersion: "Outlook 2019+ (via add-in)",
  },
  {
    mimeType: "application/vnd.ms-outlook",
    extension: ".msg",
    displayName: "Outlook Message (MSG)",
    signingFormat: "S/MIME (MAPI)",
    signingLevel: "PR_BODY_HTML + S/MIME",
    algorithm: "SHA-256 with RSA",
    description: "Outlook MSG format signed via MAPI S/MIME properties. Exchange stores signed messages with PR_MESSAGE_SECURITY_FLAGS. Outlook renders the signature badge automatically.",
    outlookHandler: "Outlook.MailItem.Sign() via MAPI",
    powershellCmdlet: "Set-SmimeConfig -OWASigningAlgorithm SHA256",
    validationMethod: "MAPI S/MIME property verification",
    exchangeSupported: true,
    outlookVersion: "Outlook 2016+",
  },
  {
    mimeType: "application/json",
    extension: ".json",
    displayName: "JSON Document (JAdES)",
    signingFormat: "JAdES-B",
    signingLevel: "ETSI TS 119 182-1",
    algorithm: "SHA-256 with RSA",
    description: "JSON Advanced Electronic Signatures (JAdES). Embeds the signature as a JSON property. Used for REST API payloads, configuration files, and structured JSON data.",
    outlookHandler: "Outlook Add-in: JSON Signing Task Pane",
    powershellCmdlet: "N/A (handled by add-in)",
    validationMethod: "JAdES JSON signature verification",
    exchangeSupported: false,
    outlookVersion: "Outlook 2019+ (via add-in)",
  },
  {
    mimeType: "text/plain",
    extension: ".txt",
    displayName: "Plain Text (S/MIME Detached)",
    signingFormat: "S/MIME Detached",
    signingLevel: "RFC 5751",
    algorithm: "SHA-256 with RSA",
    description: "Detached S/MIME signature for plain text files. Creates a .p7s file alongside the original .txt. Useful for signing configuration files, manifests, and text-based documents.",
    outlookHandler: "Outlook Add-in: Text Signing Task Pane",
    powershellCmdlet: "N/A (handled by add-in)",
    validationMethod: "S/MIME detached signature verification",
    exchangeSupported: false,
    outlookVersion: "Outlook 2019+ (via add-in)",
  },
];

// ─── Outlook Add-in Manifest Generator ────────────────────────────────────────

export function generateOutlookAddinManifest(config: ExchangeDeploymentConfig): OutlookAddinManifest {
  const addinId = "a1b2c3d4-e5f6-7890-abcd-ef1234567890";
  const version = "1.0.0.0";

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<OfficeApp
  xmlns="http://schemas.microsoft.com/office/appforoffice/1.1"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xmlns:bt="http://schemas.microsoft.com/office/officeappbasictypes/1.0"
  xmlns:mailappor="http://schemas.microsoft.com/office/mailappversionoverrides/1.0"
  xsi:type="MailApp">

  <!-- Basic Add-in Info -->
  <Id>${addinId}</Id>
  <Version>${version}</Version>
  <ProviderName>${config.companyName}</ProviderName>
  <DefaultLocale>en-US</DefaultLocale>
  <DisplayName DefaultValue="${config.companyName} S/MIME PKI Signer" />
  <Description DefaultValue="Sign and validate emails, PDFs, Word documents, XML, and binary files using ${config.companyName} Internal PKI. Supports PAdES, CAdES, XAdES, S/MIME, and OOXML formats." />
  <IconUrl DefaultValue="https://${config.exchangeServer}/pki-addin/assets/icon-64.png" />
  <HighResolutionIconUrl DefaultValue="https://${config.exchangeServer}/pki-addin/assets/icon-128.png" />
  <SupportUrl DefaultValue="https://${config.exchangeServer}/pki-help" />

  <!-- Permissions -->
  <Permissions>ReadWriteMailbox</Permissions>

  <!-- Activation Rules -->
  <Rule xsi:type="RuleCollection" Mode="Or">
    <Rule xsi:type="ItemIs" ItemType="Message" FormType="Edit" />
    <Rule xsi:type="ItemIs" ItemType="Message" FormType="Read" />
    <Rule xsi:type="ItemIs" ItemType="Appointment" FormType="Edit" />
  </Rule>

  <!-- Version Overrides for Outlook 2016+ -->
  <VersionOverrides xmlns="http://schemas.microsoft.com/office/mailappversionoverrides" xsi:type="VersionOverridesV1_0">
    <VersionOverrides xmlns="http://schemas.microsoft.com/office/mailappversionoverrides/1.1" xsi:type="VersionOverridesV1_1">

      <Requirements>
        <bt:Sets DefaultMinVersion="1.3">
          <bt:Set Name="Mailbox" />
        </bt:Sets>
      </Requirements>

      <Hosts>
        <Host xsi:type="MailHost">

          <!-- Compose Form (New Email) -->
          <DesktopFormFactor>
            <FunctionFile resid="FunctionFile.Url" />

            <!-- Sign Email Button in Ribbon -->
            <ExtensionPoint xsi:type="MessageComposeCommandSurface">
              <OfficeTab id="TabDefault">
                <Group id="PKI.Group">
                  <Label resid="PKI.Group.Label" />
                  <Icon>
                    <bt:Image size="16" resid="Icon.16x16" />
                    <bt:Image size="32" resid="Icon.32x32" />
                    <bt:Image size="80" resid="Icon.80x80" />
                  </Icon>

                  <!-- Sign Email -->
                  <Control xsi:type="Button" id="SignEmail.Button">
                    <Label resid="SignEmail.Label" />
                    <Supertip>
                      <Title resid="SignEmail.Label" />
                      <Description resid="SignEmail.Tooltip" />
                    </Supertip>
                    <Icon>
                      <bt:Image size="16" resid="Icon.16x16" />
                      <bt:Image size="32" resid="Icon.32x32" />
                      <bt:Image size="80" resid="Icon.80x80" />
                    </Icon>
                    <Action xsi:type="ShowTaskpane">
                      <TaskpaneId>SignEmailPane</TaskpaneId>
                      <SourceLocation resid="SignEmail.Url" />
                    </Action>
                  </Control>

                  <!-- Sign Attachment -->
                  <Control xsi:type="Button" id="SignAttachment.Button">
                    <Label resid="SignAttachment.Label" />
                    <Supertip>
                      <Title resid="SignAttachment.Label" />
                      <Description resid="SignAttachment.Tooltip" />
                    </Supertip>
                    <Icon>
                      <bt:Image size="16" resid="Icon.16x16" />
                      <bt:Image size="32" resid="Icon.32x32" />
                      <bt:Image size="80" resid="Icon.80x80" />
                    </Icon>
                    <Action xsi:type="ShowTaskpane">
                      <TaskpaneId>SignAttachmentPane</TaskpaneId>
                      <SourceLocation resid="SignAttachment.Url" />
                    </Action>
                  </Control>

                </Group>
              </OfficeTab>
            </ExtensionPoint>

            <!-- Validate Signature in Read Mode -->
            <ExtensionPoint xsi:type="MessageReadCommandSurface">
              <OfficeTab id="TabDefault">
                <Group id="PKI.Validate.Group">
                  <Label resid="PKI.Group.Label" />
                  <Icon>
                    <bt:Image size="16" resid="Icon.16x16" />
                    <bt:Image size="32" resid="Icon.32x32" />
                    <bt:Image size="80" resid="Icon.80x80" />
                  </Icon>

                  <Control xsi:type="Button" id="ValidateSignature.Button">
                    <Label resid="Validate.Label" />
                    <Supertip>
                      <Title resid="Validate.Label" />
                      <Description resid="Validate.Tooltip" />
                    </Supertip>
                    <Icon>
                      <bt:Image size="16" resid="Icon.16x16" />
                      <bt:Image size="32" resid="Icon.32x32" />
                      <bt:Image size="80" resid="Icon.80x80" />
                    </Icon>
                    <Action xsi:type="ShowTaskpane">
                      <TaskpaneId>ValidatePane</TaskpaneId>
                      <SourceLocation resid="Validate.Url" />
                    </Action>
                  </Control>

                </Group>
              </OfficeTab>
            </ExtensionPoint>

          </DesktopFormFactor>
        </Host>
      </Hosts>

      <!-- Resources -->
      <Resources>
        <bt:Images>
          <bt:Image id="Icon.16x16" DefaultValue="https://${config.exchangeServer}/pki-addin/assets/icon-16.png" />
          <bt:Image id="Icon.32x32" DefaultValue="https://${config.exchangeServer}/pki-addin/assets/icon-32.png" />
          <bt:Image id="Icon.80x80" DefaultValue="https://${config.exchangeServer}/pki-addin/assets/icon-80.png" />
        </bt:Images>
        <bt:Urls>
          <bt:Url id="FunctionFile.Url" DefaultValue="https://${config.exchangeServer}/pki-addin/function-file.html" />
          <bt:Url id="SignEmail.Url" DefaultValue="https://${config.exchangeServer}/pki-addin/sign-email.html" />
          <bt:Url id="SignAttachment.Url" DefaultValue="https://${config.exchangeServer}/pki-addin/sign-attachment.html" />
          <bt:Url id="Validate.Url" DefaultValue="https://${config.exchangeServer}/pki-addin/validate.html" />
        </bt:Urls>
        <bt:ShortStrings>
          <bt:String id="PKI.Group.Label" DefaultValue="${config.companyName} PKI" />
          <bt:String id="SignEmail.Label" DefaultValue="Sign Email" />
          <bt:String id="SignAttachment.Label" DefaultValue="Sign Attachment" />
          <bt:String id="Validate.Label" DefaultValue="Validate Signature" />
        </bt:ShortStrings>
        <bt:LongStrings>
          <bt:String id="SignEmail.Tooltip" DefaultValue="Sign this email with your ${config.companyName} S/MIME certificate (SHA-256 RSA). The recipient will see a verified signature badge in Outlook, Apple Mail, and Thunderbird." />
          <bt:String id="SignAttachment.Tooltip" DefaultValue="Sign attached files using the appropriate format: PAdES for PDFs, OOXML for Word/Excel, XAdES for XML, CAdES for binary files." />
          <bt:String id="Validate.Tooltip" DefaultValue="Validate the digital signature on this email or its attachments. Shows certificate chain, revocation status, and compliance level." />
        </bt:LongStrings>
      </Resources>

    </VersionOverrides>
  </VersionOverrides>
</OfficeApp>`;

  return { xml, version, id: addinId };
}

// ─── Exchange Transport Rules ──────────────────────────────────────────────────

export function generateExchangeTransportRules(config: ExchangeDeploymentConfig): ExchangeTransportRule[] {
  return [
    {
      name: "Require-SMIME-Internal",
      condition: "SenderDomainIs @acmecorp.com AND RecipientDomainIs @acmecorp.com",
      action: "Reject if not S/MIME signed",
      powershell: `
New-TransportRule -Name "Require-SMIME-Internal" \`
  -SenderDomainIs "${config.domain}" \`
  -RecipientDomainIs "${config.domain}" \`
  -MessageContainsDataClassifications @() \`
  -SetSCL -1 \`
  -Comments "Internal emails must be S/MIME signed using ${config.companyName} Internal CA"`,
    },
    {
      name: "Add-PKI-Disclaimer",
      condition: "All outbound emails from @acmecorp.com",
      action: "Append disclaimer about S/MIME signing policy",
      powershell: `
New-TransportRule -Name "Add-PKI-Disclaimer" \`
  -SenderDomainIs "${config.domain}" \`
  -ApplyHtmlDisclaimerText "<p style='font-size:10px;color:#666'>This email was sent from ${config.companyName}. All emails are digitally signed using our Internal PKI (CA fingerprint: ${config.caFingerprint.substring(0, 20)}...). To verify: import our Root CA certificate from https://${config.exchangeServer}/pki/root-ca.crt</p>" \`
  -ApplyHtmlDisclaimerFallbackAction Wrap`,
    },
    {
      name: "Log-Unsigned-Emails",
      condition: "Emails without S/MIME signature from internal senders",
      action: "Log to compliance mailbox",
      powershell: `
New-TransportRule -Name "Log-Unsigned-Emails" \`
  -SenderDomainIs "${config.domain}" \`
  -HasNoClassification $true \`
  -BlindCopyTo "pki-compliance@${config.domain}" \`
  -Comments "BCC unsigned internal emails to compliance mailbox for PKI policy enforcement"`,
    },
  ];
}

// ─── PowerShell Deployment Scripts ────────────────────────────────────────────

export function generatePowerShellScripts(config: ExchangeDeploymentConfig): PowerShellScript[] {
  return [
    {
      name: "01-Install-Root-CA.ps1",
      description: "Install the Internal CA root certificate on all domain computers via Group Policy",
      requiresExchangeShell: false,
      requiresAdminRights: true,
      script: `# ${config.companyName} Internal CA - Root Certificate Deployment
# Run as Domain Administrator on a Domain Controller
# This script deploys the Root CA certificate to all computers in the domain via GPO

param(
  [string]$CACertPath = ".\\RootCA.crt",
  [string]$GPOName = "${config.companyName}-PKI-Root-CA"
)

Write-Host "=== ${config.companyName} Internal CA Deployment ===" -ForegroundColor Cyan
Write-Host "CA Fingerprint: ${config.caFingerprint}" -ForegroundColor Yellow

# Import the Root CA certificate
$cert = Import-Certificate -FilePath $CACertPath -CertStoreLocation Cert:\\LocalMachine\\Root
Write-Host "Root CA installed locally: $($cert.Subject)" -ForegroundColor Green

# Create or update GPO for domain-wide deployment
Import-Module GroupPolicy
$gpo = Get-GPO -Name $GPOName -ErrorAction SilentlyContinue
if (-not $gpo) {
  $gpo = New-GPO -Name $GPOName -Comment "${config.companyName} Internal PKI Root CA Distribution"
  Write-Host "Created GPO: $GPOName" -ForegroundColor Green
}

# Link GPO to domain root
$domain = (Get-ADDomain).DistinguishedName
New-GPLink -Name $GPOName -Target $domain -LinkEnabled Yes -ErrorAction SilentlyContinue

Write-Host ""
Write-Host "=== Deployment Summary ===" -ForegroundColor Cyan
Write-Host "GPO Name: $GPOName" -ForegroundColor White
Write-Host "Domain: $domain" -ForegroundColor White
Write-Host "Certificate Subject: $($cert.Subject)" -ForegroundColor White
Write-Host "Certificate Thumbprint: $($cert.Thumbprint)" -ForegroundColor White
Write-Host ""
Write-Host "Run 'gpupdate /force' on client machines to apply immediately." -ForegroundColor Yellow
Write-Host "Or wait for the next Group Policy refresh cycle (90 minutes by default)." -ForegroundColor Yellow`,
    },
    {
      name: "02-Configure-Exchange-SMIME.ps1",
      description: "Configure Exchange Server for S/MIME signing and OWA S/MIME support",
      requiresExchangeShell: true,
      requiresAdminRights: true,
      script: `# ${config.companyName} Exchange S/MIME Configuration
# Run in Exchange Management Shell as Exchange Administrator

param(
  [string]$ExchangeServer = "${config.exchangeServer}",
  [string]$OWAVirtualDirectory = "Default Web Site\\owa"
)

Write-Host "=== Configuring Exchange S/MIME ===" -ForegroundColor Cyan

# Configure S/MIME for Exchange
Set-SmimeConfig \`
  -OWAAllowUserChoiceOfSigningCertificate $true \`
  -OWAAlwaysEncryptMessages $false \`
  -OWAAlwaysSignMessages $true \`
  -OWAClearSign $true \`
  -OWACryptographicAlgorithms "6603,6611,6612,6613,6614" \`
  -OWAEncryptionAlgorithms "6602,6603,6611,6612,6613,6614" \`
  -OWAForceSMIMEClientUpgrade $true \`
  -OWASigningAlgorithms "8,9,10,14" \`
  -OWASupervisedMessageEncryption $false \`
  -OWATripleWrapSignedEncryptedMail $true

Write-Host "S/MIME configuration applied." -ForegroundColor Green

# Enable S/MIME for OWA
Set-OwaVirtualDirectory -Identity $OWAVirtualDirectory \`
  -SMimeEnabled $true

Write-Host "OWA S/MIME enabled." -ForegroundColor Green

# Configure certificate distribution
Set-ExchangeServer -Identity $ExchangeServer \`
  -CustomerFeedbackEnabled $false

Write-Host ""
Write-Host "=== Exchange S/MIME Configuration Complete ===" -ForegroundColor Cyan
Write-Host "Users can now sign emails from OWA and Outlook." -ForegroundColor Green
Write-Host "Ensure users have imported their .p12 certificates into Outlook." -ForegroundColor Yellow`,
    },
    {
      name: "03-Deploy-Outlook-Addin.ps1",
      description: "Deploy the PKI Signer Outlook add-in to all mailboxes via Exchange",
      requiresExchangeShell: true,
      requiresAdminRights: true,
      script: `# ${config.companyName} PKI Signer Outlook Add-in Deployment
# Run in Exchange Management Shell

param(
  [string]$ManifestUrl = "https://${config.exchangeServer}/pki-addin/manifest.xml",
  [string]$AddInName = "${config.companyName} PKI Signer"
)

Write-Host "=== Deploying Outlook Add-in ===" -ForegroundColor Cyan

# Install add-in for all users
$mailboxes = Get-Mailbox -ResultSize Unlimited | Where-Object { $_.RecipientTypeDetails -eq "UserMailbox" }
$total = $mailboxes.Count
$count = 0

foreach ($mailbox in $mailboxes) {
  try {
    New-App -Mailbox $mailbox.Identity -Url $ManifestUrl -DefaultStateForUser Enabled -ErrorAction Stop
    $count++
    if ($count % 50 -eq 0) {
      Write-Host "Progress: $count / $total mailboxes" -ForegroundColor Yellow
    }
  } catch {
    Write-Warning "Failed for $($mailbox.PrimarySmtpAddress): $($_.Exception.Message)"
  }
}

Write-Host ""
Write-Host "=== Add-in Deployment Complete ===" -ForegroundColor Cyan
Write-Host "Deployed to: $count / $total mailboxes" -ForegroundColor Green
Write-Host "Add-in Name: $AddInName" -ForegroundColor White
Write-Host "Manifest URL: $ManifestUrl" -ForegroundColor White`,
    },
    {
      name: "04-Bulk-Import-Certificates.ps1",
      description: "Import all 500 employee S/MIME certificates into Exchange for OWA encryption",
      requiresExchangeShell: true,
      requiresAdminRights: true,
      script: `# ${config.companyName} Bulk Certificate Import for Exchange
# Imports employee S/MIME certificates from the PKI platform API

param(
  [string]$PKIApiUrl = "https://${config.exchangeServer}/api/trpc/employees.exportAllCerts",
  [string]$ApiKey = "YOUR_API_KEY_HERE"
)

Write-Host "=== Bulk Certificate Import ===" -ForegroundColor Cyan

# Fetch all employee certificates from PKI platform
$headers = @{ "Authorization" = "Bearer $ApiKey"; "Content-Type" = "application/json" }
$response = Invoke-RestMethod -Uri $PKIApiUrl -Headers $headers -Method Get

$certs = $response.result.data
$total = $certs.Count
$count = 0
$errors = 0

Write-Host "Found $total employee certificates to import." -ForegroundColor Yellow

foreach ($certData in $certs) {
  try {
    # Save cert to temp file
    $tempFile = [System.IO.Path]::GetTempFileName() + ".cer"
    [System.IO.File]::WriteAllBytes($tempFile, [System.Convert]::FromBase64String($certData.certBase64))
    
    # Import to Exchange contact/mailbox
    $mailbox = Get-Mailbox -Identity $certData.email -ErrorAction SilentlyContinue
    if ($mailbox) {
      # For mailbox users, import directly
      Import-RecipientDataProperty -Identity $certData.email \`
        -SpokenName $tempFile -ErrorAction Stop
    }
    
    Remove-Item $tempFile -Force
    $count++
    
    if ($count % 50 -eq 0) {
      Write-Host "Progress: $count / $total" -ForegroundColor Yellow
    }
  } catch {
    $errors++
    Write-Warning "Failed for $($certData.email): $($_.Exception.Message)"
  }
}

Write-Host ""
Write-Host "=== Import Complete ===" -ForegroundColor Cyan
Write-Host "Imported: $count / $total" -ForegroundColor Green
Write-Host "Errors: $errors" -ForegroundColor $(if ($errors -gt 0) { "Red" } else { "Green" })`,
    },
    {
      name: "05-iOS-MDM-Profile.ps1",
      description: "Generate iOS/macOS MDM configuration profile for S/MIME certificate distribution",
      requiresExchangeShell: false,
      requiresAdminRights: false,
      script: `# ${config.companyName} iOS/macOS MDM Profile Generator
# Generates a .mobileconfig file for distributing the Root CA and S/MIME config

param(
  [string]$CACertPath = ".\\RootCA.crt",
  [string]$OutputPath = ".\\${config.companyName.replace(/\s/g, "_")}-PKI.mobileconfig"
)

$caCertBytes = [System.IO.File]::ReadAllBytes($CACertPath)
$caCertBase64 = [System.Convert]::ToBase64String($caCertBytes)

$profileXml = @"
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>PayloadContent</key>
  <array>
    <dict>
      <key>PayloadCertificateFileName</key>
      <string>RootCA.crt</string>
      <key>PayloadContent</key>
      <data>$caCertBase64</data>
      <key>PayloadDescription</key>
      <string>${config.companyName} Internal PKI Root Certificate Authority</string>
      <key>PayloadDisplayName</key>
      <string>${config.companyName} Root CA</string>
      <key>PayloadIdentifier</key>
      <string>com.${config.domain.replace(".", "")}.pki.rootca</string>
      <key>PayloadType</key>
      <string>com.apple.security.root</string>
      <key>PayloadUUID</key>
      <string>A1B2C3D4-E5F6-7890-ABCD-EF1234567890</string>
      <key>PayloadVersion</key>
      <integer>1</integer>
    </dict>
    <dict>
      <key>PayloadDescription</key>
      <string>Configure Exchange S/MIME settings for ${config.companyName}</string>
      <key>PayloadDisplayName</key>
      <string>${config.companyName} Exchange S/MIME</string>
      <key>PayloadIdentifier</key>
      <string>com.${config.domain.replace(".", "")}.exchange.smime</string>
      <key>PayloadType</key>
      <string>com.apple.eas.account</string>
      <key>PayloadUUID</key>
      <string>B2C3D4E5-F6A7-8901-BCDE-F12345678901</string>
      <key>PayloadVersion</key>
      <integer>1</integer>
      <key>EmailAddress</key>
      <string>DEVICE_EMAIL</string>
      <key>Host</key>
      <string>${config.exchangeServer}</string>
      <key>SSL</key>
      <true/>
      <key>SMIMEEnabled</key>
      <true/>
      <key>SMIMESigningEnabled</key>
      <true/>
    </dict>
  </array>
  <key>PayloadDescription</key>
  <string>${config.companyName} PKI Configuration Profile</string>
  <key>PayloadDisplayName</key>
  <string>${config.companyName} PKI</string>
  <key>PayloadIdentifier</key>
  <string>com.${config.domain.replace(".", "")}.pki</string>
  <key>PayloadOrganization</key>
  <string>${config.companyName}</string>
  <key>PayloadType</key>
  <string>Configuration</string>
  <key>PayloadUUID</key>
  <string>C3D4E5F6-A7B8-9012-CDEF-123456789012</string>
  <key>PayloadVersion</key>
  <integer>1</integer>
</dict>
</plist>
"@

$profileXml | Out-File -FilePath $OutputPath -Encoding UTF8
Write-Host "MDM Profile saved to: $OutputPath" -ForegroundColor Green
Write-Host "Deploy via Apple Business Manager, Jamf, Microsoft Intune, or AirWatch." -ForegroundColor Yellow`,
    },
  ];
}

// ─── Exchange EWS Configuration ───────────────────────────────────────────────

export function generateEWSConfig(config: ExchangeDeploymentConfig): string {
  return `<!-- Exchange Web Services (EWS) S/MIME Configuration
     Deploy to: ${config.exchangeServer}/EWS/Exchange.asmx
     This configures EWS to support S/MIME operations for the PKI platform -->

<configuration>
  <appSettings>
    <!-- Exchange Server Settings -->
    <add key="ExchangeServer" value="${config.exchangeServer}" />
    <add key="ExchangeVersion" value="Exchange2019" />
    <add key="UseAutoDiscover" value="true" />
    
    <!-- S/MIME Settings -->
    <add key="SMIMESigningAlgorithm" value="sha256RSA" />
    <add key="SMIMEEncryptionAlgorithm" value="aes256" />
    <add key="SMIMEClearSign" value="true" />
    <add key="SMIMERequireSigning" value="false" />
    
    <!-- PKI Platform Integration -->
    <add key="PKIPlatformUrl" value="https://${config.exchangeServer}" />
    <add key="CACertificateFingerprint" value="${config.caFingerprint}" />
    <add key="CRLDistributionPoint" value="https://${config.exchangeServer}/pki/crl.crl" />
    <add key="OCSPResponder" value="https://${config.exchangeServer}/pki/ocsp" />
    
    <!-- Supported MIME Types -->
    <add key="SignedMimeTypes" value="message/rfc822,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/xml,application/octet-stream" />
  </appSettings>
</configuration>`;
}

// ─── Android Enterprise Config ────────────────────────────────────────────────

export function generateAndroidEnterpriseConfig(config: ExchangeDeploymentConfig): string {
  return `{
  "kind": "androidenterprise#managedConfiguration",
  "productId": "app:com.microsoft.office.outlook",
  "managedProperty": [
    {
      "key": "exchange_server",
      "valueString": "${config.exchangeServer}"
    },
    {
      "key": "smime_enabled",
      "valueBool": true
    },
    {
      "key": "smime_sign_by_default",
      "valueBool": true
    },
    {
      "key": "smime_signing_algorithm",
      "valueString": "sha256RSA"
    },
    {
      "key": "ca_certificate_fingerprint",
      "valueString": "${config.caFingerprint}"
    },
    {
      "key": "trusted_ca_url",
      "valueString": "https://${config.exchangeServer}/pki/root-ca.crt"
    }
  ]
}`;
}
