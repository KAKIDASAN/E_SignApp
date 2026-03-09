import DashboardLayout from "@/components/DashboardLayout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { format } from "date-fns";
import { CheckCircle, Eye, FileSignature, Loader2, ShieldCheck } from "lucide-react";
import { useLocation } from "wouter";

export default function Signatures() {
  return (
    <DashboardLayout>
      <SignaturesContent />
    </DashboardLayout>
  );
}

function SignaturesContent() {
  const [, setLocation] = useLocation();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";

  const { data: docs, isLoading } = trpc.documents.list.useQuery({
    allUsers: isAdmin,
    limit: 100,
  });

  const signedDocs = docs?.filter((d) => d.status === "signed") ?? [];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Signatures</h1>
          <p className="text-muted-foreground text-sm mt-1">
            View and verify digital signatures on documents
          </p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <FileSignature className="h-4 w-4 text-primary" />
            Signed Documents ({signedDocs.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-8 text-center">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground mx-auto" />
            </div>
          ) : signedDocs.length === 0 ? (
            <div className="p-12 text-center">
              <FileSignature className="h-12 w-12 text-muted-foreground/30 mx-auto mb-4" />
              <p className="text-muted-foreground font-medium">No signed documents yet</p>
              <p className="text-sm text-muted-foreground mt-1">
                Upload and verify a document, then sign it to see it here
              </p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/30">
                  <TableHead>Document</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="hidden md:table-cell">Signed Date</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {signedDocs.map((doc) => (
                  <SignatureRow
                    key={doc.id}
                    doc={doc}
                    onView={() => setLocation(`/documents/${doc.id}`)}
                  />
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function SignatureRow({
  doc,
  onView,
}: {
  doc: { id: number; title: string; originalName: string | null; status: string; createdAt: Date };
  onView: () => void;
}) {
  const { data: sigs } = trpc.signatures.getByDocument.useQuery({ documentId: doc.id });

  return (
    <TableRow className="hover:bg-muted/20">
      <TableCell>
        <div className="flex items-center gap-3">
          <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-emerald-50 shrink-0">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="min-w-0">
            <p className="font-medium text-sm truncate max-w-[200px]">{doc.title}</p>
            <p className="text-xs text-muted-foreground">{sigs?.length ?? 0} signature(s)</p>
          </div>
        </div>
      </TableCell>
      <TableCell>
        <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200 border text-xs gap-1">
          <CheckCircle className="h-3 w-3" />
          Signed
        </Badge>
      </TableCell>
      <TableCell className="hidden md:table-cell text-sm text-muted-foreground">
        {sigs && sigs[0] ? format(new Date(sigs[0].signatureTime), "PPp") : "—"}
      </TableCell>
      <TableCell className="text-right">
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onView}>
          <Eye className="h-4 w-4" />
        </Button>
      </TableCell>
    </TableRow>
  );
}
