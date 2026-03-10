import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import DashboardLayout from "./components/DashboardLayout";
import Home from "./pages/Home";
import Dashboard from "./pages/Dashboard";
import UploadValidate from "./pages/UploadValidate";
import ValidationReport from "./pages/ValidationReport";
import CertificateViewer from "./pages/CertificateViewer";
import SignatureDetails from "./pages/SignatureDetails";
import AuditLogs from "./pages/AuditLogs";
import UserManagement from "./pages/UserManagement";
import ValidationList from "./pages/ValidationList";
import KeyGenerator from "./pages/KeyGenerator";
import KeyVault from "./pages/KeyVault";
import PkiCertificates from "./pages/PkiCertificates";
import InternalCA from "./pages/InternalCA";
import SignDocument from "./pages/SignDocument";
import SignedDocuments from "./pages/SignedDocuments";
import Workflows from "./pages/Workflows";
import ComplianceReports from "./pages/ComplianceReports";
import ApiKeys from "./pages/ApiKeys";
import WebhooksPage from "./pages/WebhooksPage";
import AdminSettings from "./pages/AdminSettings";
import StaffPkiManagement from "./pages/StaffPkiManagement";
import BulkSigning from "./pages/BulkSigning";
import CsrWizard from "./pages/CsrWizard";
import EmailSigning from "./pages/EmailSigning";
import CertRenewal from "./pages/CertRenewal";
import EidasMatrix from "./pages/EidasMatrix";
import CaProvider from "./pages/CaProvider";
import SignaturePolicies from "./pages/SignaturePolicies";
import VerificationReport from "./pages/VerificationReport";

function AppRoutes() {
  return (
    <Switch>
      {/* Public landing – no layout */}
      <Route path="/" component={Home} />

      {/* All protected routes share a single DashboardLayout */}
      <Route>
        <DashboardLayout>
          <Switch>
            <Route path="/dashboard" component={Dashboard} />

            {/* Signature Validation */}
            <Route path="/upload" component={UploadValidate} />
            <Route path="/validations" component={ValidationList} />
            <Route path="/report/:documentId" component={ValidationReport} />
            <Route path="/certificate/:signatureId" component={CertificateViewer} />
            <Route path="/signature/:signatureId" component={SignatureDetails} />
            <Route path="/verification-reports" component={VerificationReport} />

            {/* Key Management */}
            <Route path="/keys/generate" component={KeyGenerator} />
            <Route path="/keys/vault" component={KeyVault} />

            {/* Certificate Management */}
            <Route path="/certificates" component={PkiCertificates} />
            <Route path="/certificates/ca" component={InternalCA} />
            <Route path="/certificates/csr" component={CsrWizard} />
            <Route path="/certificates/renewal" component={CertRenewal} />
            <Route path="/certificates/staff" component={StaffPkiManagement} />

            {/* Document Signing */}
            <Route path="/sign" component={SignDocument} />
            <Route path="/signed-documents" component={SignedDocuments} />
            <Route path="/bulk-signing" component={BulkSigning} />

            {/* Workflows */}
            <Route path="/workflows" component={Workflows} />

            {/* Compliance & Reports */}
            <Route path="/compliance" component={ComplianceReports} />
            <Route path="/eidas" component={EidasMatrix} />

            {/* Integration */}
            <Route path="/api-keys" component={ApiKeys} />
            <Route path="/webhooks" component={WebhooksPage} />
            <Route path="/email-signing" component={EmailSigning} />

            {/* Admin */}
            <Route path="/audit-logs" component={AuditLogs} />
            <Route path="/users" component={UserManagement} />
            <Route path="/admin/settings" component={AdminSettings} />
            <Route path="/admin/ca-providers" component={CaProvider} />
            <Route path="/admin/signature-policies" component={SignaturePolicies} />

            <Route path="/404" component={NotFound} />
            <Route component={NotFound} />
          </Switch>
        </DashboardLayout>
      </Route>
    </Switch>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="dark">
        <TooltipProvider>
          <Toaster />
          <AppRoutes />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
