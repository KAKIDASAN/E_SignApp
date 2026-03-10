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

function Router() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/dashboard" component={Dashboard} />
      <Route path="/upload" component={UploadValidate} />
      <Route path="/validations" component={ValidationList} />
      <Route path="/report/:documentId" component={ValidationReport} />
      <Route path="/certificate/:signatureId" component={CertificateViewer} />
      <Route path="/signature/:signatureId" component={SignatureDetails} />
      <Route path="/audit-logs" component={AuditLogs} />
      <Route path="/users" component={UserManagement} />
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
