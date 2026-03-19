import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import { HelpProvider, HelpButton } from "./components/HelpSystem";
import Dashboard from "./pages/Dashboard";
import Documents from "./pages/Documents";
import ValidationResult from "./pages/ValidationResult";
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
import KeyValidator from "@/pages/KeyValidator";
import ApplicationVault from "@/pages/ApplicationVault";
// ─── New Tier Pages ────────────────────────────────────────────────────────────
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
import SigningRules from "@/pages/SigningRules";
import UniversalDocumentSigning from "@/pages/UniversalDocumentSigning";
import ErrorLog from "@/pages/ErrorLog";
import CertificateManagement from "@/pages/CertificateManagement";
import Login from "@/pages/Login";
// ─── WBS Pages ────────────────────────────────────────────────────────────────
import WorkflowDesigner from "@/pages/WorkflowDesigner";
import DocTypeRegistry from "@/pages/DocTypeRegistry";
import AlertConfig from "@/pages/AlertConfig";
import SlaDashboard from "@/pages/SlaDashboard";
import SystemLogs from "@/pages/SystemLogs";

function Router() {
  return (
    <Switch>
      {/* Core */}
      <Route path="/" component={Dashboard} />
      <Route path="/documents" component={Documents} />
      <Route path="/documents/:id" component={ValidationResult} />
      <Route path="/login" component={Login} />
      <Route path="/audit-logs" component={AuditLogs} />
      <Route path="/certificates" component={CertificateManager} />
      <Route path="/compliance" component={ComplianceReports} />
      <Route path="/eidas" component={EidasCompliance} />
      <Route path="/blockchain" component={BlockchainExplorer} />
      <Route path="/ai-assistant" component={AIAssistant} />
      <Route path="/sign" component={SigningWorkflow} />
      <Route path="/validate" component={ValidationWorkflow} />
      <Route path="/history" component={DocumentHistory} />
      <Route path="/config" component={ConfigManagement} />
      <Route path="/keys" component={KeyPairGenerator} />
      <Route path="/key-validator" component={KeyValidator} />
      <Route path="/vault" component={ApplicationVault} />
      <Route path="/api-keys" component={ApiKeys} />
      {/* Advanced Tier */}
      <Route path="/advanced-signing" component={AdvancedSigning} />
      <Route path="/bulk-signing" component={BulkSigning} />
      <Route path="/csr-wizard" component={CSRWizard} />
      <Route path="/cert-import" component={CertificateImport} />
      <Route path="/internal-ca" component={InternalCA} />
      <Route path="/workflows" component={MultiPartyWorkflow} />
      <Route path="/webhooks" component={Webhooks} />
      <Route path="/email-signing" component={EmailSigning} />
      <Route path="/cert-renewal" component={CertificateRenewal} />
      <Route path="/signature-policies" component={SignaturePolicy} />
      <Route path="/staff-pki" component={StaffPKI} />
      <Route path="/ca-key-access-log" component={CAKeyAccessLog} />
      <Route path="/staff-certificates" component={StaffCertificates} />
      <Route path="/signing-rules" component={SigningRules} />
      <Route path="/sign-documents" component={UniversalDocumentSigning} />
      <Route path="/error-log" component={ErrorLog} />
      <Route path="/exchange-plugins" component={ExchangePlugins} />
      <Route path="/playground" component={Playground} />
      <Route path="/zoho-playground" component={ZohoPlayground} />
      <Route path="/csr-generator" component={CSRGenerator} />
      <Route path="/certificate-management" component={CertificateManagement} />
      {/* WBS Pages */}
      <Route path="/workflow-designer" component={WorkflowDesigner} />
      <Route path="/doc-types" component={DocTypeRegistry} />
      <Route path="/alert-config" component={AlertConfig} />
      <Route path="/sla-dashboard" component={SlaDashboard} />
      <Route path="/system-logs" component={SystemLogs} />
      {/* Admin */}
      <Route path="/ca-provider" component={CAProviderSettings} />
      <Route path="/admin/users" component={AdminUsers} />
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
