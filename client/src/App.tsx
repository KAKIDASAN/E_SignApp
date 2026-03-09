import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import Dashboard from "./pages/Dashboard";
import Documents from "./pages/Documents";
import DocumentDetail from "./pages/DocumentDetail";
import DocumentUpload from "./pages/DocumentUpload";
import Signatures from "./pages/Signatures";
import AuditLogs from "./pages/AuditLogs";
import UserManagement from "./pages/UserManagement";
import Certificates from "./pages/Certificates";
import Home from "./pages/Home";

function Router() {
  return (
    <Switch>
      <Route path={"/"} component={Home} />
      <Route path={"/dashboard"} component={Dashboard} />
      <Route path={"/documents"} component={Documents} />
      <Route path={"/documents/upload"} component={DocumentUpload} />
      <Route path={"/documents/:id"} component={DocumentDetail} />
      <Route path={"/signatures"} component={Signatures} />
      <Route path={"/audit-logs"} component={AuditLogs} />
      <Route path={"/users"} component={UserManagement} />
      <Route path={"/certificates"} component={Certificates} />
      <Route path={"/404"} component={NotFound} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="light">
        <TooltipProvider>
          <Toaster />
          <Router />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
