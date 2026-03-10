import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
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

function Router() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/dashboard" component={Dashboard} />

      {/* Signature Validation */}
      <Route path="/upload" component={UploadValidate} />
      <Route path="/validations" component={ValidationList} />
      <Route path="/report/:documentId" component={ValidationReport} />
      <Route path="/certificate/:signatureId" component={CertificateViewer} />
      <Route path="/signature/:signatureId" component={SignatureDetails} />

      {/* Key Management */}
      <Route path="/keys/generate" component={KeyGenerator} />
      <Route path="/keys/vault" component={KeyVault} />

      {/* Certificate Management */}
      <Route path="/certificates" component={PkiCertificates} />
      <Route path="/certificates/ca" component={InternalCA} />

      {/* Document Signing */}
      <Route path="/sign" component={SignDocument} />
      <Route path="/signed-documents" component={SignedDocuments} />

      {/* Workflows */}
      <Route path="/workflows" component={Workflows} />

      {/* Compliance & Reports */}
      <Route path="/compliance" component={ComplianceReports} />

      {/* Integration */}
      <Route path="/api-keys" component={ApiKeys} />
      <Route path="/webhooks" component={WebhooksPage} />

      {/* Admin */}
      <Route path="/audit-logs" component={AuditLogs} />
      <Route path="/users" component={UserManagement} />
      <Route path="/admin/settings" component={AdminSettings} />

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
          <Toaster />
          <Router />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
