import { Toaster } from "@/components/ui/sonner";
import Login from "@/pages/Login";
import Unauthorized from "@/pages/Unauthorized";
import ProtectedRoute from "@/components/ProtectedRoute";
import { PERMISSIONS } from "@/lib/permissions";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import { HelpProvider, HelpButton } from "./components/HelpSystem";
// ─── Core Pages ───────────────────────────────────────────────────────────────
import Dashboard from "./pages/Dashboard";
import Documents from "./pages/Documents";
import ValidationResult from "./pages/ValidationResult";
import ValidationReport from "./pages/ValidationReport";
import InspectSignature from "./pages/InspectSignature";
import AuditLogs from "./pages/AuditLogs";
import CertificateManager from "./pages/CertificateManager";
import ComplianceReports from "./pages/ComplianceReports";
import ApiKeys from "./pages/ApiKeys";
import CAProviderSettings from "./pages/CAProviderSettings";
import AdminUsers from "./pages/AdminUsers";
import BlockchainExplorer from "./pages/BlockchainExplorer";
import AIAssistant from "./pages/AIAssistant";
import EidasCompliance from "./pages/EidasCompliance";
import SigningWorkflow from "./pages/SigningWorkflow";
import ValidationWorkflow from "./pages/ValidationWorkflow";
import DocumentHistory from "./pages/DocumentHistory";
import ConfigManagement from "./pages/ConfigManagement";
import KeyPairGenerator from "@/pages/KeyPairGenerator";
import ApplicationVault from "@/pages/ApplicationVault";
// ─── Advanced Tier Pages ──────────────────────────────────────────────────────
import CSRWizard from "@/pages/CSRWizard";
import CertificateImport from "@/pages/CertificateImport";
import InternalCA from "@/pages/InternalCA";
import MultiPartyWorkflow from "@/pages/MultiPartyWorkflow";
import BulkSigning from "@/pages/BulkSigning";
import AdvancedSigning from "@/pages/AdvancedSigning";
import Webhooks from "@/pages/Webhooks";
import EmailSigning from "@/pages/EmailSigning";
import CertificateRenewal from "@/pages/CertificateRenewal";
import SignaturePolicy from "@/pages/SignaturePolicy";
import ExchangePlugins from "@/pages/ExchangePlugins";
import Playground from "@/pages/Playground";
import ZohoPlayground from "@/pages/ZohoPlayground";
import CSRGenerator from "@/pages/CSRGenerator";
import StaffPKI from "@/pages/StaffPKI";
import CAKeyAccessLog from "@/pages/CAKeyAccessLog";
import StaffCertificates from "@/pages/StaffCertificates";
import StaffSignPortal from "@/pages/StaffSignPortal";
import SigningRules from "@/pages/SigningRules";
import UniversalDocumentSigning from "@/pages/UniversalDocumentSigning";
import ErrorLog from "@/pages/ErrorLog";
import CertificateManagement from "@/pages/CertificateManagement";
// ─── Document Routing & Employee Directory ───────────────────────────────────
import EmployeeDirectory from "@/pages/EmployeeDirectory";
import DocumentInbox from "@/pages/DocumentInbox";
// ─── Approval Workflow Pages ─────────────────────────────────────────────────
import ApprovalWorkflows from "@/pages/ApprovalWorkflows";
import WorkflowCreate from "@/pages/WorkflowCreate";
import WorkflowApproval from "@/pages/WorkflowApproval";
// ─── WBS Pages ────────────────────────────────────────────────────────────────
import WorkflowDesigner from "@/pages/WorkflowDesigner";
import DocTypeRegistry from "@/pages/DocTypeRegistry";
import AlertConfig from "@/pages/AlertConfig";
import SlaDashboard from "@/pages/SlaDashboard";
import SystemLogs from "@/pages/SystemLogs";
// SignatureInspectionModule — ADD-ON routes (do NOT modify existing routes)
import InspectHub from "@/pages/inspect/InspectHub";
import InspectSignaturePage from "@/pages/inspect/InspectSignaturePage";
import InspectDocumentPage from "@/pages/inspect/InspectDocumentPage";
import MultiSign from "@/pages/MultiSign";

function Router() {
  return (
    <Switch>
      {/* Auth */}
      <Route path="/login" component={Login} />
      <Route path="/unauthorized" component={Unauthorized} />
      {/* Core — protected routes */}
      <Route path="/"><ProtectedRoute permission={PERMISSIONS.DASHBOARD}><Dashboard /></ProtectedRoute></Route>
      <Route path="/dashboard"><ProtectedRoute permission={PERMISSIONS.DASHBOARD}><Dashboard /></ProtectedRoute></Route>
      <Route path="/documents"><ProtectedRoute permission={PERMISSIONS.DOCUMENT_HISTORY}><Documents /></ProtectedRoute></Route>
      <Route path="/documents/:id"><ProtectedRoute permission={PERMISSIONS.DOCUMENT_HISTORY}><ValidationResult /></ProtectedRoute></Route>
      <Route path="/report/:documentId"><ProtectedRoute permission={PERMISSIONS.VALIDATE_SIGNATURE}><ValidationReport /></ProtectedRoute></Route>
      <Route path="/inspect-signature"><ProtectedRoute permission={PERMISSIONS.VALIDATE_SIGNATURE}><InspectSignature /></ProtectedRoute></Route>
      <Route path="/audit-logs"><ProtectedRoute permission={PERMISSIONS.AUDIT_LOGS}><AuditLogs /></ProtectedRoute></Route>
      <Route path="/certificates"><ProtectedRoute permission={PERMISSIONS.CERTIFICATES}><CertificateManager /></ProtectedRoute></Route>
      <Route path="/compliance"><ProtectedRoute permission={PERMISSIONS.COMPLIANCE_REPORTS}><ComplianceReports /></ProtectedRoute></Route>
      <Route path="/eidas"><ProtectedRoute permission={PERMISSIONS.EIDAS}><EidasCompliance /></ProtectedRoute></Route>
      <Route path="/blockchain"><ProtectedRoute permission={PERMISSIONS.BLOCKCHAIN}><BlockchainExplorer /></ProtectedRoute></Route>
      <Route path="/ai-assistant"><ProtectedRoute permission={PERMISSIONS.AI_ASSISTANT}><AIAssistant /></ProtectedRoute></Route>
      <Route path="/sign"><ProtectedRoute permission={PERMISSIONS.SIGN_DOCUMENT}><SigningWorkflow /></ProtectedRoute></Route>
      <Route path="/validate"><ProtectedRoute permission={PERMISSIONS.VALIDATE_SIGNATURE}><ValidationWorkflow /></ProtectedRoute></Route>
      <Route path="/history"><ProtectedRoute permission={PERMISSIONS.DOCUMENT_HISTORY}><DocumentHistory /></ProtectedRoute></Route>
      <Route path="/config"><ProtectedRoute permission={PERMISSIONS.CONFIG}><ConfigManagement /></ProtectedRoute></Route>
      <Route path="/keys"><ProtectedRoute permission={PERMISSIONS.KEY_GENERATOR}><KeyPairGenerator /></ProtectedRoute></Route>
      <Route path="/vault"><ProtectedRoute permission={PERMISSIONS.KEY_VAULT}><ApplicationVault /></ProtectedRoute></Route>
      <Route path="/api-keys"><ProtectedRoute permission={PERMISSIONS.API_KEYS}><ApiKeys /></ProtectedRoute></Route>
      {/* Advanced Tier */}
      <Route path="/advanced-signing"><ProtectedRoute permission={PERMISSIONS.ADVANCED_SIGNING}><AdvancedSigning /></ProtectedRoute></Route>
      <Route path="/bulk-signing"><ProtectedRoute permission={PERMISSIONS.BULK_SIGNING}><BulkSigning /></ProtectedRoute></Route>
      <Route path="/csr-wizard"><ProtectedRoute permission={PERMISSIONS.CSR_WIZARD}><CSRWizard /></ProtectedRoute></Route>
      <Route path="/cert-import"><ProtectedRoute permission={PERMISSIONS.CERT_IMPORT}><CertificateImport /></ProtectedRoute></Route>
      <Route path="/internal-ca"><ProtectedRoute permission={PERMISSIONS.INTERNAL_CA}><InternalCA /></ProtectedRoute></Route>
      <Route path="/workflows"><ProtectedRoute permission={PERMISSIONS.WORKFLOWS}><MultiPartyWorkflow /></ProtectedRoute></Route>
      <Route path="/webhooks"><ProtectedRoute permission={PERMISSIONS.WEBHOOKS}><Webhooks /></ProtectedRoute></Route>
      <Route path="/email-signing"><ProtectedRoute permission={PERMISSIONS.EMAIL_SIGNING}><EmailSigning /></ProtectedRoute></Route>
      <Route path="/cert-renewal"><ProtectedRoute permission={PERMISSIONS.CERT_RENEWAL}><CertificateRenewal /></ProtectedRoute></Route>
      <Route path="/signature-policies"><ProtectedRoute permission={PERMISSIONS.SIGNATURE_POLICIES}><SignaturePolicy /></ProtectedRoute></Route>
      <Route path="/staff-pki"><ProtectedRoute permission={PERMISSIONS.STAFF_PKI}><StaffPKI /></ProtectedRoute></Route>
      <Route path="/ca-key-access-log"><ProtectedRoute permission={PERMISSIONS.STAFF_PKI}><CAKeyAccessLog /></ProtectedRoute></Route>
      <Route path="/staff-certificates"><ProtectedRoute permission={PERMISSIONS.STAFF_PKI}><StaffCertificates /></ProtectedRoute></Route>
      <Route path="/staff-sign-portal"><ProtectedRoute><StaffSignPortal /></ProtectedRoute></Route>
      <Route path="/signing-rules"><ProtectedRoute permission={PERMISSIONS.SIGNING_RULES}><SigningRules /></ProtectedRoute></Route>
      <Route path="/sign-documents"><ProtectedRoute permission={PERMISSIONS.SIGN_DOCUMENT}><UniversalDocumentSigning /></ProtectedRoute></Route>
      <Route path="/error-log"><ProtectedRoute permission={PERMISSIONS.SYSTEM_LOGS}><ErrorLog /></ProtectedRoute></Route>
      <Route path="/exchange-plugins"><ProtectedRoute permission={PERMISSIONS.EXCHANGE_PLUGINS}><ExchangePlugins /></ProtectedRoute></Route>
      <Route path="/playground"><ProtectedRoute permission={PERMISSIONS.PLAYGROUND}><Playground /></ProtectedRoute></Route>
      <Route path="/zoho-playground"><ProtectedRoute permission={PERMISSIONS.PLAYGROUND}><ZohoPlayground /></ProtectedRoute></Route>
      <Route path="/csr-generator"><ProtectedRoute permission={PERMISSIONS.CSR_WIZARD}><CSRGenerator /></ProtectedRoute></Route>
      <Route path="/certificate-management"><ProtectedRoute permission={PERMISSIONS.CERT_IMPORT}><CertificateManagement /></ProtectedRoute></Route>
      {/* Document Routing & Employee Directory */}
      <Route path="/employee-directory"><ProtectedRoute permission={PERMISSIONS.EMPLOYEE_DIRECTORY}><EmployeeDirectory /></ProtectedRoute></Route>
      <Route path="/inbox"><ProtectedRoute permission={PERMISSIONS.DOCUMENT_INBOX}><DocumentInbox /></ProtectedRoute></Route>
      {/* Approval Workflow */}
      <Route path="/approval-workflows"><ProtectedRoute permission={PERMISSIONS.APPROVAL_WORKFLOW}><ApprovalWorkflows /></ProtectedRoute></Route>
      <Route path="/approval-workflows/create"><ProtectedRoute permission={PERMISSIONS.APPROVAL_WORKFLOW}><WorkflowCreate /></ProtectedRoute></Route>
      <Route path="/approval/:id"><ProtectedRoute permission={PERMISSIONS.APPROVAL_WORKFLOW}><WorkflowApproval /></ProtectedRoute></Route>
      {/* WBS Pages */}
      <Route path="/workflow-designer"><ProtectedRoute permission={PERMISSIONS.WORKFLOW_DESIGNER}><WorkflowDesigner /></ProtectedRoute></Route>
      <Route path="/doc-types"><ProtectedRoute permission={PERMISSIONS.DOC_TYPES}><DocTypeRegistry /></ProtectedRoute></Route>
      <Route path="/alert-config"><ProtectedRoute permission={PERMISSIONS.CONFIG}><AlertConfig /></ProtectedRoute></Route>
      <Route path="/sla-dashboard"><ProtectedRoute permission={PERMISSIONS.SLA_DASHBOARD}><SlaDashboard /></ProtectedRoute></Route>
      <Route path="/system-logs"><ProtectedRoute permission={PERMISSIONS.SYSTEM_LOGS}><SystemLogs /></ProtectedRoute></Route>
      {/* Admin */}
      <Route path="/ca-provider"><ProtectedRoute permission={PERMISSIONS.CA_PROVIDER}><CAProviderSettings /></ProtectedRoute></Route>
      <Route path="/admin/users"><ProtectedRoute permission={PERMISSIONS.USER_MANAGEMENT}><AdminUsers /></ProtectedRoute></Route>
      {/* SignatureInspectionModule — ADD-ON routes */}
      <Route path="/inspect"><ProtectedRoute><InspectHub /></ProtectedRoute></Route>
      <Route path="/inspect/signature"><ProtectedRoute><InspectSignaturePage /></ProtectedRoute></Route>
      <Route path="/inspect/document"><ProtectedRoute><InspectDocumentPage /></ProtectedRoute></Route>
      <Route path="/multi-sign"><ProtectedRoute permission={PERMISSIONS.SIGN_DOCUMENT}><MultiSign /></ProtectedRoute></Route>
      <Route path="/404" component={NotFound} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="dark">
        <TooltipProvider>
          <HelpProvider>
            <Toaster />
            <Router />
            <HelpButton />
          </HelpProvider>
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
