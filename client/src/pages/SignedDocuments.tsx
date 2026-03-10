import DashboardLayout from "@/components/DashboardLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { trpc } from "@/lib/trpc";
import { FileText, ExternalLink, Loader2, PenLine, Calendar, Hash } from "lucide-react";
import { useLocation } from "wouter";

export default function SignedDocuments() {
  const [, navigate] = useLocation();
  const { data: docs = [], isLoading } = trpc.signing.list.useQuery();

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
              <FileText className="h-6 w-6 text-primary" />
              Signed Documents
            </h1>
            <p className="text-muted-foreground mt-1">All documents you have signed with a digital certificate.</p>
          </div>
          <Button onClick={() => navigate("/sign")}>
            <PenLine className="h-4 w-4 mr-2" /> Sign Document
          </Button>
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center h-40 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin mr-2" /> Loading...</div>
        ) : docs.length === 0 ? (
          <Card className="border-border bg-card">
            <CardContent className="flex flex-col items-center justify-center h-48 text-muted-foreground">
              <FileText className="h-10 w-10 mb-3 opacity-30" />
              <p className="font-medium">No signed documents yet</p>
              <Button className="mt-3" onClick={() => navigate("/sign")}>Sign your first document</Button>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {docs.map((doc) => (
              <Card key={doc.id} className="border-border bg-card hover:border-primary/30 transition-colors">
                <CardContent className="pt-4">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-start gap-3 flex-1 min-w-0">
                      <div className="mt-0.5 p-2 rounded-lg bg-green-500/10">
                        <PenLine className="h-4 w-4 text-green-400" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-semibold text-foreground">{doc.originalName}</h3>
                          <Badge className="text-xs bg-green-500/20 text-green-300 border-green-500/30">Signed</Badge>
                          {doc.timestampUsed && <Badge variant="outline" className="text-xs border-blue-500/40 text-blue-400">Timestamped</Badge>}
                        </div>
                        <div className="flex items-center gap-4 mt-1 text-xs text-muted-foreground flex-wrap">
                          {doc.signerName && <span>Signer: {doc.signerName}</span>}
                          {doc.algorithm && <span>Algorithm: {doc.algorithm}</span>}
                          <span className="flex items-center gap-1"><Calendar className="h-3 w-3" /> {new Date(doc.signedAt).toLocaleString()}</span>
                        </div>
                        {doc.signatureHash && (
                          <div className="flex items-center gap-1 mt-1">
                            <Hash className="h-3 w-3 text-muted-foreground" />
                            <code className="text-xs font-mono text-muted-foreground">{doc.signatureHash.substring(0, 32)}...</code>
                          </div>
                        )}
                      </div>
                    </div>
                    <Button variant="outline" size="sm" asChild className="shrink-0">
                      <a href={doc.signedFileUrl ?? undefined} target="_blank" rel="noopener noreferrer">
                        <ExternalLink className="h-3 w-3 mr-1" /> Download
                      </a>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
