import { useCallback, useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { RefreshCw, ShieldCheck } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import PrivateKeyVerificationModal, { type PendingAccessDocument } from "./PrivateKeyVerificationModal";

export default function PendingDocumentsCard() {
  const [documents, setDocuments] = useState<PendingAccessDocument[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedDoc, setSelectedDoc] = useState<PendingAccessDocument | null>(null);

  const loadPending = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/documents/pending", { credentials: "include" });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to load pending documents");
      }
      const data = await res.json();
      setDocuments(data.documents ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load pending documents");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPending();
  }, [loadPending]);

  const handleVerified = (documentId: number) => {
    setDocuments((prev) => prev.filter((d) => d.documentId !== documentId));
  };

  return (
    <>
      <Card className="border-border">
        <CardHeader className="pb-2 flex flex-row items-center justify-between">
          <CardTitle className="text-sm font-semibold text-muted-foreground flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-indigo-500" />
            Pending Documents
          </CardTitle>
          <Button variant="ghost" size="sm" onClick={loadPending} className="text-slate-400">
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </Button>
        </CardHeader>
        <CardContent>
          {error && (
            <div className="text-sm text-red-400 bg-red-500/10 border border-red-500/30 rounded-md p-2">
              {error}
            </div>
          )}
          {!error && documents.length === 0 && !loading && (
            <p className="text-sm text-slate-500">No pending documents require private key verification.</p>
          )}
          <div className="space-y-3">
            {documents.map((doc) => (
              <div key={doc.accessId} className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950/50 p-3">
                <div>
                  <p className="text-sm text-slate-200 font-medium">{doc.originalName}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {doc.algorithm}{doc.department ? ` | ${doc.department}` : ""} | Requested {formatDistanceToNow(new Date(doc.createdAt), { addSuffix: true })}
                  </p>
                </div>
                <Button size="sm" className="bg-indigo-600 hover:bg-indigo-700" onClick={() => setSelectedDoc(doc)}>
                  Verify & Open
                </Button>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <PrivateKeyVerificationModal
        open={!!selectedDoc}
        document={selectedDoc}
        onClose={() => setSelectedDoc(null)}
        onVerified={handleVerified}
      />
    </>
  );
}
