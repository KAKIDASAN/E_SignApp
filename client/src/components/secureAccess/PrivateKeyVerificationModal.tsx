import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import PrivateKeyUploadComponent from "./PrivateKeyUploadComponent";
import PrivateKeyPasteComponent from "./PrivateKeyPasteComponent";

export type PendingAccessDocument = {
  accessId: number;
  documentId: number;
  originalName: string;
  fileUrl: string;
  fileKey: string;
  mimeType: string | null;
  fileSize: number;
  algorithm: string;
  department: string | null;
  createdAt: string;
};

type PrivateKeyVerificationModalProps = {
  open: boolean;
  onClose: () => void;
  document: PendingAccessDocument | null;
  onVerified?: (documentId: number) => void;
};

export default function PrivateKeyVerificationModal({
  open,
  onClose,
  document,
  onVerified,
}: PrivateKeyVerificationModalProps) {
  const [tab, setTab] = useState("upload");
  const [privateKeyPem, setPrivateKeyPem] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);

  useEffect(() => {
    if (!open) {
      setPrivateKeyPem("");
      setPassphrase("");
      setError(null);
      setTab("upload");
    }
  }, [open]);

  const handleVerify = async () => {
    if (!document || !privateKeyPem.trim()) return;
    setVerifying(true);
    setError(null);
    try {
      const verifyRes = await fetch("/api/verify-private-key", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          documentId: document.documentId,
          privateKeyPem,
          passphrase: passphrase || undefined,
        }),
      });

      if (!verifyRes.ok) {
        const err = await verifyRes.json().catch(() => ({}));
        throw new Error(err.error || "Verification failed");
      }

      const verifyData = await verifyRes.json();
      if (!verifyData.match) {
        throw new Error("Invalid Private Key");
      }

      const accessRes = await fetch("/api/document/access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ documentId: document.documentId }),
      });

      if (!accessRes.ok) {
        const err = await accessRes.json().catch(() => ({}));
        throw new Error(err.error || "Access update failed");
      }

      onVerified?.(document.documentId);
      if (document.fileUrl) {
        window.open(document.fileUrl, "_blank");
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid Private Key");
    } finally {
      setVerifying(false);
      setPrivateKeyPem("");
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="bg-slate-900 border-slate-700 text-slate-200 max-w-xl">
        <DialogHeader>
          <DialogTitle className="text-white">Verify Private Key</DialogTitle>
          <DialogDescription className="text-slate-400">
            Upload or paste your private key to access this document. The key is processed in memory only.
          </DialogDescription>
        </DialogHeader>

        {document && (
          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-xs text-slate-400">
            <div className="flex justify-between gap-2">
              <span className="text-slate-300">{document.originalName}</span>
              <span>{document.algorithm}</span>
            </div>
            {document.department && <div className="mt-1">Department: {document.department}</div>}
          </div>
        )}

        <Tabs value={tab} onValueChange={setTab} className="mt-2">
          <TabsList className="bg-slate-800 border-slate-700">
            <TabsTrigger value="upload">Upload .pem</TabsTrigger>
            <TabsTrigger value="paste">Paste Key</TabsTrigger>
          </TabsList>
          <TabsContent value="upload" className="mt-4">
            <PrivateKeyUploadComponent onKeyLoaded={setPrivateKeyPem} />
          </TabsContent>
          <TabsContent value="paste" className="mt-4">
            <PrivateKeyPasteComponent value={privateKeyPem} onChange={setPrivateKeyPem} />
          </TabsContent>
        </Tabs>

        <div className="space-y-2">
          <Label className="text-slate-300 text-sm">Passphrase (optional)</Label>
          <Input
            type="password"
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            placeholder="If your private key is encrypted"
            className="bg-slate-800 border-slate-700 text-slate-200"
          />
        </div>

        {error && (
          <div className="text-sm text-red-400 bg-red-500/10 border border-red-500/30 rounded-md p-2">
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-2">
          <Button variant="outline" onClick={onClose} className="border-slate-700 text-slate-300">
            Cancel
          </Button>
          <Button
            onClick={handleVerify}
            disabled={verifying || !privateKeyPem.trim()}
            className="bg-blue-600 hover:bg-blue-700"
          >
            {verifying ? "Verifying..." : "Verify & Open"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
