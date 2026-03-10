import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { HelpProvider, HelpNode } from "@/components/HelpSystem";
import {
  Server, Mail, FileText, Download, Copy, CheckCircle, AlertTriangle,
  Code, Settings, Shield, Globe, Package, Puzzle, Terminal, BookOpen,
  FileCode, Layers, Zap, Lock, RefreshCw, ChevronRight, ExternalLink
} from "lucide-react";

const MIME_PLUGINS = [
  {
    type: "Email (S/MIME)",
    mimeType: "message/rfc822",
    extension: ".eml / .msg",
    engine: "PKCS#7 CMS SignedData",
    standard: "RFC 5751",
    exchangeSupport: "Native",
    outlookPlugin: "Built-in S/MIME",
    status: "active",
    description: "Signs email messages with the sender's X.509 certificate. The signature is embedded as a multipart/signed MIME structure with a detached .p7s attachment.",
    steps: ["Import .p12 certificate into Windows Certificate Store", "Enable S/MIME in Outlook: File → Options → Trust Center → Email Security", "Select certificate for signing", "Click 'Sign' button when composing"],
  },
  {
    type: "PDF Documents",
    mimeType: "application/pdf",
    extension: ".pdf",
    engine: "PAdES (PDF Advanced Electronic Signatures)",
    standard: "ISO 32000-2 / ETSI EN 319 102",
    exchangeSupport: "Via Adobe Acrobat Add-in",
    outlookPlugin: "Adobe Sign / DocuSign",
    status: "active",
    description: "Embeds a digital signature into the PDF byte range. Supports PAdES-B-B (basic), PAdES-B-T (with timestamp), and PAdES-B-LTA (long-term archival).",
    steps: ["Install Adobe Acrobat or Adobe Sign add-in for Outlook", "Open PDF attachment in Acrobat", "Tools → Certificates → Digitally Sign", "Select signing certificate from Windows Certificate Store"],
  },
  {
    type: "Word Documents",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    extension: ".docx",
    engine: "OOXML Digital Signatures",
    standard: "ECMA-376 / ISO/IEC 29500",
    exchangeSupport: "Native via Office",
    outlookPlugin: "Microsoft Office Built-in",
    status: "active",
    description: "Signs Word documents using the OOXML signature standard. The signature is stored in the _xmlsignatures/ part of the .docx ZIP container.",
    steps: ["Open .docx in Microsoft Word", "File → Info → Protect Document → Add a Digital Signature", "Select signing purpose and certificate", "Save — signature is embedded in the file"],
  },
  {
    type: "Excel Spreadsheets",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    extension: ".xlsx",
    engine: "OOXML Digital Signatures",
    standard: "ECMA-376 / ISO/IEC 29500",
    exchangeSupport: "Native via Office",
    outlookPlugin: "Microsoft Office Built-in",
    status: "active",
    description: "Signs Excel workbooks using the same OOXML signature standard as Word. Protects financial data and reports from tampering.",
    steps: ["Open .xlsx in Microsoft Excel", "File → Info → Protect Workbook → Add a Digital Signature", "Select certificate and sign", "Distribute — recipients see the signature panel"],
  },
  {
    type: "XML Documents",
    mimeType: "application/xml",
    extension: ".xml",
    engine: "XAdES (XML Advanced Electronic Signatures)",
    standard: "ETSI EN 319 132 / W3C XML-DSig",
    exchangeSupport: "Via custom add-in",
    outlookPlugin: "Platform API",
    status: "active",
    description: "Signs XML documents (invoices, legal documents, EDI messages) using XAdES-B enveloped or detached signatures. Supports EN 16931 UBL/CII invoice signing.",
    steps: ["Upload XML to this platform's Advanced Signing page", "Select XAdES format and signing certificate", "Download signed XML", "Attach to email in Outlook"],
  },
  {
    type: "Binary Files",
    mimeType: "application/octet-stream",
    extension: ".exe / .dll / .bin / .zip",
    engine: "CAdES (CMS Advanced Electronic Signatures)",
    standard: "ETSI EN 319 122 / RFC 5652",
    exchangeSupport: "Via platform API",
    outlookPlugin: "Platform API",
    status: "active",
    description: "Creates detached CAdES-B signatures for binary files. The .p7s file is distributed alongside the original file for verification.",
    steps: ["Upload binary file to this platform's Advanced Signing page", "Select CAdES format", "Download original file + .p7s signature file", "Distribute both files together"],
  },
  {
    type: "S/MIME Encrypted",
    mimeType: "application/pkcs7-mime",
    extension: ".p7m",
    engine: "PKCS#7 EnvelopedData",
    standard: "RFC 5751 / RFC 5652",
    exchangeSupport: "Native",
    outlookPlugin: "Built-in S/MIME",
    status: "active",
    description: "Encrypts email content using the recipient's public key. Combined with signing, provides both confidentiality and authenticity.",
    steps: ["Obtain recipient's certificate (from signed email or LDAP)", "In Outlook, click the Encrypt button when composing", "Only the recipient can decrypt with their private key"],
  },
  {
    type: "Timestamped Archives",
    mimeType: "application/zip",
    extension: ".zip / .tar.gz",
    engine: "RFC 3161 Trusted Timestamp",
    standard: "RFC 3161 / ETSI EN 319 421",
    exchangeSupport: "Via platform API",
    outlookPlugin: "Platform API",
    status: "active",
    description: "Adds a trusted timestamp from a TSA (Timestamp Authority) to any file, proving it existed at a specific point in time. Used for long-term archival.",
    steps: ["Upload file to this platform", "Request timestamp from configured TSA", "Download file with embedded timestamp token", "Verify timestamp independently using RFC 3161 tools"],
  },
];

const PS_SCRIPT_SMIME = `# Exchange Server S/MIME Configuration Script
# Run as Exchange Administrator on Exchange Server 2016/2019/Online
# Requires Exchange Management Shell

# Step 1: Enable S/MIME for all mailboxes in the organisation
Get-Mailbox -ResultSize Unlimited | Set-Mailbox -SMIMEEnabled $true

# Step 2: Configure S/MIME policy for OWA (Outlook Web App)
$OWAPolicy = Get-OwaMailboxPolicy -Identity "OwaMailboxPolicy-Default"
Set-OwaMailboxPolicy -Identity $OWAPolicy.Identity \\
  -SMIMEEnabled $true \\
  -SignedSMIMEEnabled $true \\
  -EncryptedSMIMEEnabled $true

# Step 3: Publish employee certificates to Active Directory (GAL)
# Run this after provisioning certificates in this platform
# Requires: employee_certificates.csv exported from Employee Management page
$csvPath = "C:\\PKI\\employee_certificates.csv"
$certs = Import-Csv $csvPath

foreach ($emp in $certs) {
  $certBytes = [Convert]::FromBase64String($emp.certBase64)
  $mailbox = Get-Mailbox -Identity $emp.email -ErrorAction SilentlyContinue
  if ($mailbox) {
    Set-Mailbox -Identity $emp.email -UserCertificate $certBytes
    Write-Host "Published cert for $($emp.email)" -ForegroundColor Green
  }
}

# Step 4: Deploy Root CA certificate via Group Policy
# Import the Internal CA root certificate to Trusted Root CAs
$rootCertPath = "C:\\PKI\\InternalCA-Root.cer"
certutil -addstore "Root" $rootCertPath
Write-Host "Root CA deployed to local machine" -ForegroundColor Green

# Step 5: Verify S/MIME configuration
Get-Mailbox -ResultSize 10 | Get-MailboxSmimeConfig | 
  Select-Object Identity, SMIMEEnabled, SignedSMIMEEnabled
`;

const PS_SCRIPT_GPO = `# Group Policy: Deploy Root CA Certificate to All Domain Computers
# Run as Domain Administrator

# Option A: Using certutil (run on each machine or via GPO startup script)
certutil -addstore -enterprise "Root" "\\\\DC01\\SYSVOL\\domain.com\\PKI\\InternalCA-Root.cer"

# Option B: Using PowerShell GPO (preferred for large deployments)
# 1. Open Group Policy Management Console (gpmc.msc)
# 2. Create new GPO: "PKI - Deploy Internal Root CA"
# 3. Navigate to: Computer Configuration > Windows Settings > 
#    Security Settings > Public Key Policies > Trusted Root Certification Authorities
# 4. Right-click > Import > select InternalCA-Root.cer
# 5. Link GPO to the domain or specific OUs

# Option C: Using SCCM/Intune for hybrid environments
# Upload InternalCA-Root.cer as a Trusted Certificate profile in Intune
# Assign to All Devices group

# Verify deployment on a client machine:
Get-ChildItem Cert:\\LocalMachine\\Root | Where-Object { $_.Subject -like "*Internal CA*" }
`;

const MANIFEST_TEMPLATE = (orgName: string, appId: string) => `<?xml version="1.0" encoding="UTF-8"?>
<OfficeApp xmlns="http://schemas.microsoft.com/office/appforoffice/1.1"
           xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
           xsi:type="MailApp">
  <Id>${appId}</Id>
  <Version>1.0.0.0</Version>
  <ProviderName>${orgName}</ProviderName>
  <DefaultLocale>en-US</DefaultLocale>
  <DisplayName DefaultValue="${orgName} Digital Signature Validator"/>
  <Description DefaultValue="Validate and sign emails with ${orgName} S/MIME certificates"/>
  <IconUrl DefaultValue="https://your-platform-url/icon-64.png"/>
  <HighResolutionIconUrl DefaultValue="https://your-platform-url/icon-128.png"/>
  <SupportUrl DefaultValue="https://your-platform-url/support"/>
  <AppDomains>
    <AppDomain>https://your-platform-url</AppDomain>
  </AppDomains>
  <Hosts>
    <Host Name="Mailbox"/>
  </Hosts>
  <Requirements>
    <Sets>
      <Set Name="MailBox" MinVersion="1.1"/>
    </Sets>
  </Requirements>
  <FormSettings>
    <Form xsi:type="ItemRead">
      <DesktopSettings>
        <SourceLocation DefaultValue="https://your-platform-url/outlook-addin/read"/>
        <RequestedHeight>250</RequestedHeight>
      </DesktopSettings>
    </Form>
    <Form xsi:type="ItemEdit">
      <DesktopSettings>
        <SourceLocation DefaultValue="https://your-platform-url/outlook-addin/compose"/>
        <RequestedHeight>250</RequestedHeight>
      </DesktopSettings>
    </Form>
  </FormSettings>
  <Permissions>ReadWriteMailbox</Permissions>
  <Rule xsi:type="RuleCollection" Mode="Or">
    <Rule xsi:type="ItemIs" ItemType="Message" FormType="Read"/>
    <Rule xsi:type="ItemIs" ItemType="Message" FormType="Edit"/>
  </Rule>
  <DisableEntityHighlighting>false</DisableEntityHighlighting>
</OfficeApp>`;

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      size="sm"
      variant="ghost"
      className="h-7 text-zinc-400 hover:text-white"
      onClick={() => {
        navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
    >
      {copied ? <CheckCircle className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
      {copied ? "Copied" : "Copy"}
    </Button>
  );
}

export default function ExchangePlugins() {
  const [orgName, setOrgName] = useState("Acme Corporation");
  const [appId, setAppId] = useState<string>(() => crypto.randomUUID());
  const [activeTab, setActiveTab] = useState("mime");

  const downloadScript = (content: string, filename: string) => {
    const blob = new Blob([content], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Downloaded ${filename}`);
  };

  return (
    <HelpProvider>
      <div className="p-6 space-y-6 max-w-[1600px] mx-auto">
        {/* Header */}
        <HelpNode
          id="exchange-header"
          title="Exchange & Outlook Plugin Integration"
          description="Configure Microsoft Exchange Server and Outlook for S/MIME digital signing. Includes MIME type plugin registry, PowerShell deployment scripts, Group Policy templates, and Outlook add-in manifests for all document types."
        >
          <div className="flex items-center justify-between flex-wrap gap-4">
            <div>
              <h1 className="text-2xl font-bold text-white flex items-center gap-2">
                <Server className="w-7 h-7 text-blue-400" />
                Exchange & Outlook Plugin Integration
              </h1>
              <p className="text-zinc-400 text-sm mt-1">
                S/MIME configuration, MIME type handlers, PowerShell scripts, and Outlook add-in manifests
              </p>
            </div>
            <div className="flex gap-2">
              <Badge className="bg-emerald-500/20 text-emerald-400 border-emerald-500/30">
                <CheckCircle className="w-3 h-3 mr-1" />Exchange 2016/2019/Online
              </Badge>
              <Badge className="bg-blue-500/20 text-blue-400 border-blue-500/30">
                <Mail className="w-3 h-3 mr-1" />Outlook 2016+
              </Badge>
            </div>
          </div>
        </HelpNode>

        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="bg-zinc-800 border border-zinc-700">
            <TabsTrigger value="mime" className="data-[state=active]:bg-zinc-700">
              <Layers className="w-4 h-4 mr-1" />MIME Type Registry
            </TabsTrigger>
            <TabsTrigger value="exchange" className="data-[state=active]:bg-zinc-700">
              <Server className="w-4 h-4 mr-1" />Exchange Setup
            </TabsTrigger>
            <TabsTrigger value="gpo" className="data-[state=active]:bg-zinc-700">
              <Globe className="w-4 h-4 mr-1" />Group Policy
            </TabsTrigger>
            <TabsTrigger value="addin" className="data-[state=active]:bg-zinc-700">
              <Puzzle className="w-4 h-4 mr-1" />Outlook Add-in
            </TabsTrigger>
            <TabsTrigger value="checklist" className="data-[state=active]:bg-zinc-700">
              <CheckCircle className="w-4 h-4 mr-1" />Deployment Checklist
            </TabsTrigger>
          </TabsList>

          {/* ── MIME Type Registry ── */}
          <TabsContent value="mime" className="space-y-4">
            <HelpNode
              id="mime-registry"
              title="MIME Type Plugin Registry"
              description="Complete registry of all supported document types, their MIME types, signing engines, standards, and how they integrate with Exchange and Outlook. Each entry shows the exact steps to enable signing for that document type."
            >
              <div className="space-y-3">
                {MIME_PLUGINS.map((plugin) => (
                  <Card key={plugin.type} className="bg-zinc-900 border-zinc-700">
                    <CardContent className="p-4">
                      <div className="flex items-start justify-between flex-wrap gap-3">
                        <div className="flex items-start gap-3 flex-1">
                          <div className="w-10 h-10 rounded-lg bg-blue-500/20 flex items-center justify-center flex-shrink-0">
                            <FileText className="w-5 h-5 text-blue-400" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-white font-semibold">{plugin.type}</h3>
                              <Badge className="bg-emerald-500/20 text-emerald-400 border-emerald-500/30 text-xs">
                                {plugin.status}
                              </Badge>
                              <Badge className="bg-zinc-700 text-zinc-300 text-xs">{plugin.extension}</Badge>
                            </div>
                            <p className="text-zinc-400 text-sm mt-1">{plugin.description}</p>
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mt-3">
                              {[
                                { label: "MIME Type", value: plugin.mimeType },
                                { label: "Engine", value: plugin.engine },
                                { label: "Standard", value: plugin.standard },
                                { label: "Exchange Support", value: plugin.exchangeSupport },
                              ].map(({ label, value }) => (
                                <div key={label} className="bg-zinc-800 rounded p-2">
                                  <div className="text-zinc-500 text-xs">{label}</div>
                                  <div className="text-zinc-300 text-xs font-medium mt-0.5 truncate">{value}</div>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                        <div className="w-full md:w-64 bg-zinc-800 rounded-lg p-3">
                          <h4 className="text-zinc-400 text-xs font-medium mb-2 flex items-center gap-1">
                            <Terminal className="w-3 h-3" />Setup Steps
                          </h4>
                          <ol className="space-y-1">
                            {plugin.steps.map((step, i) => (
                              <li key={i} className="text-zinc-500 text-xs flex items-start gap-1">
                                <span className="text-blue-400 font-bold flex-shrink-0">{i + 1}.</span>
                                {step}
                              </li>
                            ))}
                          </ol>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </HelpNode>
          </TabsContent>

          {/* ── Exchange Setup ── */}
          <TabsContent value="exchange" className="space-y-4">
            <HelpNode
              id="exchange-setup"
              title="Exchange Server S/MIME Configuration"
              description="PowerShell script to enable S/MIME on Exchange Server, publish employee certificates to the Global Address List (GAL), and configure Outlook Web App (OWA) S/MIME policies. Run as Exchange Administrator."
            >
              <Card className="bg-zinc-900 border-zinc-700">
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-white flex items-center gap-2">
                      <Terminal className="w-5 h-5 text-emerald-400" />
                      Exchange S/MIME Setup Script
                    </CardTitle>
                    <div className="flex gap-2">
                      <CopyButton text={PS_SCRIPT_SMIME} />
                      <Button
                        size="sm"
                        variant="outline"
                        className="border-zinc-600 text-zinc-300"
                        onClick={() => downloadScript(PS_SCRIPT_SMIME, "Configure-Exchange-SMIME.ps1")}
                      >
                        <Download className="w-4 h-4 mr-1" />Download .ps1
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <pre className="bg-zinc-950 rounded-lg p-4 text-xs text-emerald-300 font-mono overflow-x-auto whitespace-pre-wrap leading-relaxed">
                    {PS_SCRIPT_SMIME}
                  </pre>
                  <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-3">
                    {[
                      { title: "Prerequisites", items: ["Exchange Server 2016/2019 or Exchange Online", "Exchange Management Shell (EMS)", "Domain Admin or Exchange Admin role", "employee_certificates.csv from Employee Management page"] },
                      { title: "What this script does", items: ["Enables S/MIME for all 500 mailboxes", "Configures OWA S/MIME policy", "Publishes certificates to Active Directory GAL", "Deploys Root CA to local machine trust store"] },
                      { title: "After running", items: ["Employees can sign emails in Outlook immediately", "OWA users can sign via browser S/MIME control", "External recipients see 'Trusted' signature", "Signed emails are verified automatically"] },
                    ].map((box) => (
                      <div key={box.title} className="bg-zinc-800 rounded-lg p-3">
                        <h4 className="text-zinc-300 font-medium text-sm mb-2">{box.title}</h4>
                        <ul className="space-y-1">
                          {box.items.map((item) => (
                            <li key={item} className="text-zinc-500 text-xs flex items-start gap-1">
                              <ChevronRight className="w-3 h-3 text-blue-400 mt-0.5 flex-shrink-0" />{item}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </HelpNode>
          </TabsContent>

          {/* ── Group Policy ── */}
          <TabsContent value="gpo" className="space-y-4">
            <HelpNode
              id="gpo-setup"
              title="Group Policy: Root CA Deployment"
              description="Deploy the Internal CA root certificate to all domain computers via Group Policy. This makes all employee certificates automatically trusted by every Windows machine in the domain."
            >
              <Card className="bg-zinc-900 border-zinc-700">
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-white flex items-center gap-2">
                      <Globe className="w-5 h-5 text-blue-400" />
                      Group Policy Root CA Deployment
                    </CardTitle>
                    <div className="flex gap-2">
                      <CopyButton text={PS_SCRIPT_GPO} />
                      <Button
                        size="sm"
                        variant="outline"
                        className="border-zinc-600 text-zinc-300"
                        onClick={() => downloadScript(PS_SCRIPT_GPO, "Deploy-RootCA-GPO.ps1")}
                      >
                        <Download className="w-4 h-4 mr-1" />Download .ps1
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <pre className="bg-zinc-950 rounded-lg p-4 text-xs text-blue-300 font-mono overflow-x-auto whitespace-pre-wrap leading-relaxed">
                    {PS_SCRIPT_GPO}
                  </pre>
                  <div className="mt-4 bg-yellow-500/10 border border-yellow-500/30 rounded-lg p-3">
                    <h4 className="text-yellow-300 font-medium text-sm mb-2 flex items-center gap-1">
                      <AlertTriangle className="w-4 h-4" />Important Notes
                    </h4>
                    <ul className="space-y-1">
                      {[
                        "Export the Internal CA root certificate from the Internal CA page before running this script",
                        "Group Policy changes propagate within 90 minutes or immediately with 'gpupdate /force'",
                        "For Exchange Online / Microsoft 365, use Intune Certificate Profiles instead of GPO",
                        "Mobile devices (iOS, Android) require MDM profile deployment for the Root CA",
                        "macOS devices require the Root CA to be added via MDM or manually in Keychain Access",
                      ].map((note) => (
                        <li key={note} className="text-yellow-300/80 text-xs flex items-start gap-1">
                          <ChevronRight className="w-3 h-3 mt-0.5 flex-shrink-0" />{note}
                        </li>
                      ))}
                    </ul>
                  </div>
                </CardContent>
              </Card>
            </HelpNode>
          </TabsContent>

          {/* ── Outlook Add-in ── */}
          <TabsContent value="addin" className="space-y-4">
            <HelpNode
              id="addin-manifest"
              title="Outlook Add-in Manifest Generator"
              description="Generate an Outlook Web Add-in manifest XML file that integrates this platform directly into Outlook. The add-in appears in the Outlook ribbon and allows employees to validate signatures and sign documents without leaving Outlook."
            >
              <Card className="bg-zinc-900 border-zinc-700">
                <CardHeader>
                  <CardTitle className="text-white flex items-center gap-2">
                    <Puzzle className="w-5 h-5 text-purple-400" />
                    Outlook Add-in Manifest Generator
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="text-zinc-400 text-sm mb-1 block">Organisation Name</label>
                      <Input
                        value={orgName}
                        onChange={(e) => setOrgName(e.target.value)}
                        className="bg-zinc-800 border-zinc-700 text-white"
                        placeholder="Acme Corporation"
                      />
                    </div>
                    <div>
                      <label className="text-zinc-400 text-sm mb-1 block">Add-in App ID (GUID)</label>
                      <div className="flex gap-2">
                        <Input
                          value={appId}
                          onChange={(e) => setAppId(e.target.value)}
                          className="bg-zinc-800 border-zinc-700 text-white font-mono text-xs"
                        />
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setAppId(crypto.randomUUID() as string)}
                          className="border-zinc-600 text-zinc-300 flex-shrink-0"
                        >
                          <RefreshCw className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                  </div>

                  <div className="flex gap-2">
                    <CopyButton text={MANIFEST_TEMPLATE(orgName, appId)} />
                    <Button
                      size="sm"
                      variant="outline"
                      className="border-zinc-600 text-zinc-300"
                      onClick={() => downloadScript(MANIFEST_TEMPLATE(orgName, appId), "outlook-addin-manifest.xml")}
                    >
                      <Download className="w-4 h-4 mr-1" />Download manifest.xml
                    </Button>
                  </div>

                  <pre className="bg-zinc-950 rounded-lg p-4 text-xs text-purple-300 font-mono overflow-x-auto whitespace-pre-wrap leading-relaxed max-h-80">
                    {MANIFEST_TEMPLATE(orgName, appId)}
                  </pre>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="bg-zinc-800 rounded-lg p-3">
                      <h4 className="text-zinc-300 font-medium text-sm mb-2">Deploy via Exchange Admin Center</h4>
                      <ol className="space-y-1">
                        {[
                          "Download the manifest.xml file above",
                          "Go to Exchange Admin Center → Organization → Add-ins",
                          "Click '+' → Add from file",
                          "Upload manifest.xml",
                          "Set availability to 'Mandatory, always enabled' for all users",
                          "Add-in appears in Outlook ribbon within 24 hours",
                        ].map((step, i) => (
                          <li key={i} className="text-zinc-500 text-xs flex items-start gap-1">
                            <span className="text-purple-400 font-bold flex-shrink-0">{i + 1}.</span>{step}
                          </li>
                        ))}
                      </ol>
                    </div>
                    <div className="bg-zinc-800 rounded-lg p-3">
                      <h4 className="text-zinc-300 font-medium text-sm mb-2">Deploy via Microsoft 365 Admin</h4>
                      <ol className="space-y-1">
                        {[
                          "Go to Microsoft 365 Admin Center → Settings → Integrated apps",
                          "Click 'Upload custom apps'",
                          "Select 'Office Add-in' and upload manifest.xml",
                          "Assign to specific users, groups, or entire organisation",
                          "Users see the add-in in Outlook desktop and web",
                          "Update the manifest URL to point to your deployed platform",
                        ].map((step, i) => (
                          <li key={i} className="text-zinc-500 text-xs flex items-start gap-1">
                            <span className="text-purple-400 font-bold flex-shrink-0">{i + 1}.</span>{step}
                          </li>
                        ))}
                      </ol>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </HelpNode>
          </TabsContent>

          {/* ── Deployment Checklist ── */}
          <TabsContent value="checklist" className="space-y-4">
            <HelpNode
              id="deployment-checklist"
              title="Full Deployment Checklist"
              description="Step-by-step checklist for deploying the complete 500-employee S/MIME PKI system with Microsoft Exchange. Follow in order for a successful deployment."
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[
                  {
                    phase: "Phase 1: PKI Infrastructure",
                    color: "border-blue-500/30 bg-blue-500/5",
                    titleColor: "text-blue-400",
                    items: [
                      { done: true, text: "Internal CA initialized (Root CA + Intermediate CA)" },
                      { done: true, text: "500 employees seeded in database" },
                      { done: false, text: "Bulk provision all 500 employees (Employee Management → Bulk Operations)" },
                      { done: false, text: "Export employee certificates CSV (Employee Management → Export All Certs)" },
                      { done: false, text: "Export Internal CA Root certificate (Internal CA page)" },
                    ],
                  },
                  {
                    phase: "Phase 2: Exchange Server",
                    color: "border-emerald-500/30 bg-emerald-500/5",
                    titleColor: "text-emerald-400",
                    items: [
                      { done: false, text: "Download Configure-Exchange-SMIME.ps1 (Exchange Setup tab)" },
                      { done: false, text: "Run script on Exchange Server as Exchange Admin" },
                      { done: false, text: "Verify S/MIME enabled: Get-Mailbox | Get-MailboxSmimeConfig" },
                      { done: false, text: "Publish certificates to GAL (script step 3)" },
                      { done: false, text: "Test OWA S/MIME signing in browser" },
                    ],
                  },
                  {
                    phase: "Phase 3: Group Policy",
                    color: "border-purple-500/30 bg-purple-500/5",
                    titleColor: "text-purple-400",
                    items: [
                      { done: false, text: "Download Deploy-RootCA-GPO.ps1 (Group Policy tab)" },
                      { done: false, text: "Create GPO: 'PKI - Deploy Internal Root CA'" },
                      { done: false, text: "Import Root CA certificate into GPO Trusted Root CAs" },
                      { done: false, text: "Link GPO to domain or target OUs" },
                      { done: false, text: "Run 'gpupdate /force' on test machine and verify" },
                    ],
                  },
                  {
                    phase: "Phase 4: Outlook Clients",
                    color: "border-yellow-500/30 bg-yellow-500/5",
                    titleColor: "text-yellow-400",
                    items: [
                      { done: false, text: "Export .p12 backup for each employee (Employee Management)" },
                      { done: false, text: "Import .p12 into Windows Certificate Store on each PC" },
                      { done: false, text: "Configure Outlook: File → Options → Trust Center → Email Security" },
                      { done: false, text: "Test signing: compose email, click Sign, send to test mailbox" },
                      { done: false, text: "Verify signature in received email (green seal icon)" },
                    ],
                  },
                  {
                    phase: "Phase 5: Outlook Add-in",
                    color: "border-orange-500/30 bg-orange-500/5",
                    titleColor: "text-orange-400",
                    items: [
                      { done: false, text: "Generate manifest.xml with your org name (Add-in tab)" },
                      { done: false, text: "Update SourceLocation URLs to your deployed platform URL" },
                      { done: false, text: "Deploy via Exchange Admin Center or M365 Admin" },
                      { done: false, text: "Assign to all 500 employees" },
                      { done: false, text: "Test add-in appears in Outlook ribbon" },
                    ],
                  },
                  {
                    phase: "Phase 6: Mobile & Other Clients",
                    color: "border-pink-500/30 bg-pink-500/5",
                    titleColor: "text-pink-400",
                    items: [
                      { done: false, text: "Deploy Root CA via Intune MDM profile (iOS/Android)" },
                      { done: false, text: "Configure iOS Mail: Settings → Mail → Accounts → Advanced → S/MIME" },
                      { done: false, text: "Configure Android: install cert via Settings → Security" },
                      { done: false, text: "macOS: import Root CA in Keychain Access → System" },
                      { done: false, text: "Test cross-platform signature verification" },
                    ],
                  },
                ].map((phase) => (
                  <Card key={phase.phase} className={`border ${phase.color}`}>
                    <CardHeader className="pb-2">
                      <CardTitle className={`text-sm ${phase.titleColor}`}>{phase.phase}</CardTitle>
                    </CardHeader>
                    <CardContent className="pt-0">
                      <ul className="space-y-2">
                        {phase.items.map((item) => (
                          <li key={item.text} className="flex items-start gap-2">
                            {item.done ? (
                              <CheckCircle className="w-4 h-4 text-emerald-400 mt-0.5 flex-shrink-0" />
                            ) : (
                              <div className="w-4 h-4 rounded border border-zinc-600 mt-0.5 flex-shrink-0" />
                            )}
                            <span className={`text-xs ${item.done ? "text-zinc-400 line-through" : "text-zinc-300"}`}>
                              {item.text}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </HelpNode>
          </TabsContent>
        </Tabs>
      </div>
    </HelpProvider>
  );
}
