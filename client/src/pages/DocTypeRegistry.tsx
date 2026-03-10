import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { FileText, Settings, RefreshCw, CheckCircle, XCircle } from "lucide-react";

const CATEGORY_COLORS: Record<string, string> = {
  document: "bg-blue-100 text-blue-700",
  spreadsheet: "bg-green-100 text-green-700",
  presentation: "bg-orange-100 text-orange-700",
  cad: "bg-purple-100 text-purple-700",
  email: "bg-yellow-100 text-yellow-700",
  archive: "bg-gray-100 text-gray-700",
  image: "bg-pink-100 text-pink-700",
  data: "bg-teal-100 text-teal-700",
};

export default function DocTypeRegistry() {
  
  const [tab, setTab] = useState("types");
  const [editType, setEditType] = useState<any>(null);
  const [categoryFilter, setCategoryFilter] = useState("all");

  const { data: docTypes, refetch } = trpc.docTypes.list.useQuery({
    category: categoryFilter !== "all" ? categoryFilter : undefined,
  });
  const { data: sigMatrix } = trpc.docTypes.getSignatureMatrix.useQuery();

  const updateType = trpc.docTypes.update.useMutation({
    onSuccess: () => { refetch(); setEditType(null); toast.success("Document type updated"); },
    onError: (e) => toast.error("Error: " + e.message),
  });

  const categories = ["document", "spreadsheet", "presentation", "cad", "email", "archive", "image", "data"];

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-6 py-4 border-b">
        <div className="flex items-center gap-3">
          <FileText className="h-6 w-6 text-primary" />
          <div>
            <h1 className="text-xl font-semibold">Document Type Registry</h1>
            <p className="text-sm text-muted-foreground">
              Manage supported document formats, signature methods, and workflow compatibility
            </p>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={() => refetch()}>
          <RefreshCw className="h-4 w-4 mr-1" /> Refresh
        </Button>
      </div>

      <Tabs value={tab} onValueChange={setTab} className="flex-1 flex flex-col overflow-hidden">
        <TabsList className="mx-6 mt-4 w-fit">
          <TabsTrigger value="types"><FileText className="h-4 w-4 mr-1" />Document Types</TabsTrigger>
          <TabsTrigger value="matrix"><Settings className="h-4 w-4 mr-1" />Signature Matrix</TabsTrigger>
        </TabsList>

        {/* Document Types */}
        <TabsContent value="types" className="flex-1 overflow-auto px-6 pb-4">
          <div className="flex gap-2 my-3">
            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger className="w-44"><SelectValue placeholder="All Categories" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Categories</SelectItem>
                {categories.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            {!docTypes?.length && (
              <div className="text-center py-12 text-muted-foreground">
                <FileText className="h-12 w-12 mx-auto mb-3 opacity-30" />
                <p>No document types found.</p>
              </div>
            )}
            {docTypes?.map((dt: any) => (
              <Card key={dt.code} className="cursor-pointer hover:shadow-md transition-shadow"
                onClick={() => setEditType({ ...dt })}>
                <CardContent className="flex items-center gap-4 py-3">
                  <div className="w-12 h-12 rounded-lg bg-muted flex items-center justify-center text-xs font-bold uppercase flex-shrink-0">
                    {dt.extension ?? dt.code.substring(0, 4)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-sm">{dt.label}</div>
                    <div className="text-xs text-muted-foreground">{dt.mimeType}</div>
                    <div className="flex gap-1 mt-1 flex-wrap">
                      {dt.signatureMethods?.split(",").map((m: string) => (
                        <Badge key={m} variant="outline" className="text-xs">{m.trim()}</Badge>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <Badge className={CATEGORY_COLORS[dt.category] ?? "bg-gray-100 text-gray-700"}>{dt.category}</Badge>
                    <div className="flex gap-1 text-xs">
                      {dt.canPreview ? <span className="text-green-600 flex items-center gap-0.5"><CheckCircle className="h-3 w-3" />Preview</span> : null}
                      {dt.canSign ? <span className="text-blue-600 flex items-center gap-0.5"><CheckCircle className="h-3 w-3" />Sign</span> : null}
                      {dt.requiresConversion ? <span className="text-yellow-600 flex items-center gap-0.5"><Settings className="h-3 w-3" />Convert</span> : null}
                    </div>
                  </div>
                  <Switch checked={!!dt.enabled} onClick={(e) => e.stopPropagation()}
                    onCheckedChange={(v) => updateType.mutate({ code: dt.code, enabled: v })} />
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        {/* Signature Matrix */}
        <TabsContent value="matrix" className="flex-1 overflow-auto px-6 pb-4">
          <p className="text-sm text-muted-foreground mt-3 mb-4">
            Signature method compatibility matrix across all document types.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-muted">
                  <th className="text-left p-2 border font-medium">Document Type</th>
                  <th className="p-2 border font-medium">PAdES (PDF)</th>
                  <th className="p-2 border font-medium">CAdES</th>
                  <th className="p-2 border font-medium">XAdES</th>
                  <th className="p-2 border font-medium">PKCS#7</th>
                  <th className="p-2 border font-medium">S/MIME</th>
                  <th className="p-2 border font-medium">XML-DSig</th>
                  <th className="p-2 border font-medium">Detached</th>
                </tr>
              </thead>
              <tbody>
                {sigMatrix?.map((row: any) => (
                  <tr key={row.code} className="hover:bg-muted/30">
                    <td className="p-2 border font-medium">{row.label}</td>
                    {["pades", "cades", "xades", "pkcs7", "smime", "xmldsig", "detached"].map(m => (
                      <td key={m} className="p-2 border text-center">
                        {row.methods?.includes(m)
                          ? <CheckCircle className="h-4 w-4 text-green-500 mx-auto" />
                          : <XCircle className="h-4 w-4 text-gray-300 mx-auto" />}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TabsContent>
      </Tabs>

      {/* Edit Type Dialog */}
      <Dialog open={!!editType} onOpenChange={(o) => !o && setEditType(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Edit Document Type: {editType?.label}</DialogTitle></DialogHeader>
          {editType && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label>Label</Label>
                  <Input value={editType.label} onChange={(e) => setEditType((t: any) => ({ ...t, label: e.target.value }))} />
                </div>
                <div>
                  <Label>Extension</Label>
                  <Input value={editType.extension ?? ""} onChange={(e) => setEditType((t: any) => ({ ...t, extension: e.target.value }))} />
                </div>
              </div>
              <div>
                <Label>Signature Methods (comma-separated)</Label>
                <Input value={editType.signatureMethods ?? ""} onChange={(e) => setEditType((t: any) => ({ ...t, signatureMethods: e.target.value }))}
                  placeholder="pades,cades,pkcs7" />
              </div>
              <div className="flex gap-6">
                <div className="flex items-center gap-2">
                  <Switch checked={!!editType.canPreview} onCheckedChange={(v) => setEditType((t: any) => ({ ...t, canPreview: v }))} />
                  <Label>Can Preview</Label>
                </div>
                <div className="flex items-center gap-2">
                  <Switch checked={!!editType.canSign} onCheckedChange={(v) => setEditType((t: any) => ({ ...t, canSign: v }))} />
                  <Label>Can Sign</Label>
                </div>
                <div className="flex items-center gap-2">
                  <Switch checked={!!editType.requiresConversion} onCheckedChange={(v) => setEditType((t: any) => ({ ...t, requiresConversion: v }))} />
                  <Label>Requires Conversion</Label>
                </div>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditType(null)}>Cancel</Button>
            <Button onClick={() => editType && updateType.mutate({
              code: editType.code,
              label: editType.label,
              extension: editType.extension,
              signatureMethods: editType.signatureMethods,
              canPreview: editType.canPreview,
              canSign: editType.canSign,
              requiresConversion: editType.requiresConversion,
            })} disabled={updateType.isPending}>
              {updateType.isPending ? "Saving…" : "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
