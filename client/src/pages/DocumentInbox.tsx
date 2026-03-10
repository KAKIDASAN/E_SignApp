import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import {
  Card, CardContent, CardHeader, CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Inbox, Send, Key, Eye, PenLine, XCircle, CheckCircle2,
  Clock, FileText, User, Calendar, AlertCircle, ChevronRight,
  History, Shield, ArrowRight, ExternalLink, RefreshCw,
} from "lucide-react";
import { toast } from "sonner";

const STATUS_CONFIG: Record<string, { label: string; color: string; icon: any }> = {
  pending: { label: "Pending", color: "bg-yellow-500/20 text-yellow-400 border-yellow-500/30", icon: Clock },
  viewed: { label: "Viewed", color: "bg-blue-500/20 text-blue-400 border-blue-500/30", icon: Eye },
  signed: { label: "Signed", color: "bg-green-500/20 text-green-400 border-green-500/30", icon: CheckCircle2 },
  rejected: { label: "Rejected", color: "bg-red-500/20 text-red-400 border-red-500/30", icon: XCircle },
  forwarded: { label: "Forwarded", color: "bg-purple-500/20 text-purple-400 border-purple-500/30", icon: ArrowRight },
};

function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_CONFIG[status] ?? STATUS_CONFIG.pending;
  const Icon = cfg.icon;
  return (
    <Badge variant="outline" className={`text-xs ${cfg.color}`}>
      <Icon className="h-3 w-3 mr-1" />
      {cfg.label}
    </Badge>
  );
}

function formatDate(d: any) {
  if (!d) return "—";
  return new Date(d).toLocaleString();
}

export default function DocumentInbox() {
  const { user } = useAuth();
  const utils = trpc.useUtils();

  // Access key verification state
  const [verifyDialogOpen, setVerifyDialogOpen] = useState(false);
  const [selectedRouting, setSelectedRouting] = useState<any>(null);
  const [accessKey, setAccessKey] = useState("");
  const [unlockedRouting, setUnlockedRouting] = useState<any>(null);

  // Sign/Reject dialog
  const [actionDialogOpen, setActionDialogOpen] = useState(false);
  const [actionType, setActionType] = useState<"sign" | "reject">("sign");
  const [rejectReason, setRejectReason] = useState("");
  const [forwardToUserId, setForwardToUserId] = useState<number | undefined>();
  const [forwardMessage, setForwardMessage] = useState("");

  // Detail/Audit dialog
  const [detailDialogOpen, setDetailDialogOpen] = useState(false);
  const [detailRoutingId, setDetailRoutingId] = useState<number | null>(null);

  const { data: inbox = [], isLoading: inboxLoading, refetch: refetchInbox } = trpc.routing.myInbox.useQuery();
  const { data: sent = [], isLoading: sentLoading, refetch: refetchSent } = trpc.routing.mySent.useQuery();
  const { data: employees = [] } = trpc.employees.list.useQuery();
  const { data: detail } = trpc.routing.getDetail.useQuery(
    { routingId: detailRoutingId! },
    { enabled: !!detailRoutingId }
  );

  const verifyMutation = trpc.routing.verifyAccessKey.useMutation({
    onSuccess: (data) => {
      setUnlockedRouting(data.routing);
      toast.success("Access granted", { description: "Document unlocked successfully." });
    },
    onError: (err) => {
      toast.error("Invalid access key", { description: err.message });
    },
  });

  const signMutation = trpc.routing.signAndForward.useMutation({
    onSuccess: (data) => {
      toast.success("Document signed!", { description: data.nextAccessKey ? `Forwarded. New access key: ${data.nextAccessKey}` : "Document signed successfully." });
      setActionDialogOpen(false);
      setUnlockedRouting(null);
      setVerifyDialogOpen(false);
      utils.routing.myInbox.invalidate();
      utils.routing.mySent.invalidate();
    },
    onError: (err) => {
      toast.error("Signing failed", { description: err.message });
    },
  });

  const rejectMutation = trpc.routing.reject.useMutation({
    onSuccess: () => {
      toast.success("Document rejected", { description: "The sender has been notified." });
      setActionDialogOpen(false);
      setUnlockedRouting(null);
      setVerifyDialogOpen(false);
      utils.routing.myInbox.invalidate();
    },
    onError: (err) => {
      toast.error("Rejection failed", { description: err.message });
    },
  });

  const openVerify = (routing: any) => {
    setSelectedRouting(routing);
    setAccessKey("");
    setUnlockedRouting(null);
    setVerifyDialogOpen(true);
  };

  const handleVerify = () => {
    if (!selectedRouting || !accessKey.trim()) return;
    verifyMutation.mutate({ routingId: selectedRouting.id, accessKey: accessKey.trim() });
  };

  const openAction = (type: "sign" | "reject") => {
    setActionType(type);
    setRejectReason("");
    setForwardToUserId(undefined);
    setForwardMessage("");
    setActionDialogOpen(true);
  };

  const handleSign = () => {
    if (!unlockedRouting) return;
    signMutation.mutate({
      routingId: unlockedRouting.id,
      forwardToUserId,
      forwardMessage: forwardMessage || undefined,
    });
  };

  const handleReject = () => {
    if (!unlockedRouting || !rejectReason.trim()) return;
    rejectMutation.mutate({ routingId: unlockedRouting.id, reason: rejectReason.trim() });
  };

  const openDetail = (routingId: number) => {
    setDetailRoutingId(routingId);
    setDetailDialogOpen(true);
  };

  const otherEmployees = employees.filter((e: any) => e.id !== user?.id);

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-indigo-500/20">
            <Inbox className="h-6 w-6 text-indigo-400" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-white">Document Inbox</h1>
            <p className="text-slate-400 text-sm">Documents routed to you for review and signature</p>
          </div>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => { refetchInbox(); refetchSent(); }}
          className="text-slate-400 hover:text-white"
        >
          <RefreshCw className="h-4 w-4 mr-1" /> Refresh
        </Button>
      </div>

      <Tabs defaultValue="inbox" className="space-y-4">
        <TabsList className="bg-slate-800 border border-slate-700">
          <TabsTrigger value="inbox" className="data-[state=active]:bg-slate-700">
            <Inbox className="h-4 w-4 mr-2" />
            Inbox
            {inbox.filter((r: any) => r.status === "pending" || r.status === "viewed").length > 0 && (
              <Badge className="ml-2 bg-blue-600 text-white text-xs px-1.5 py-0">
                {inbox.filter((r: any) => r.status === "pending" || r.status === "viewed").length}
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="sent" className="data-[state=active]:bg-slate-700">
            <Send className="h-4 w-4 mr-2" />
            Sent
          </TabsTrigger>
        </TabsList>

        {/* INBOX TAB */}
        <TabsContent value="inbox">
          <Card className="bg-slate-800/50 border-slate-700">
            <CardContent className="p-0">
              {inboxLoading ? (
                <div className="flex items-center justify-center py-16 text-slate-400">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-400 mr-3" />
                  Loading inbox...
                </div>
              ) : inbox.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-slate-400">
                  <Inbox className="h-12 w-12 mb-3 opacity-40" />
                  <p className="text-lg font-medium">Your inbox is empty</p>
                  <p className="text-sm">Documents routed to you will appear here</p>
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow className="border-slate-700 hover:bg-transparent">
                      <TableHead className="text-slate-400">Document</TableHead>
                      <TableHead className="text-slate-400">From</TableHead>
                      <TableHead className="text-slate-400">Step</TableHead>
                      <TableHead className="text-slate-400">Status</TableHead>
                      <TableHead className="text-slate-400">Received</TableHead>
                      <TableHead className="text-slate-400 text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {inbox.map((r: any) => (
                      <TableRow key={r.id} className="border-slate-700 hover:bg-slate-700/30">
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <FileText className="h-4 w-4 text-slate-400" />
                            <div>
                              <p className="text-white font-medium">{r.documentName}</p>
                              {r.message && <p className="text-slate-400 text-xs truncate max-w-[200px]">{r.message}</p>}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div>
                            <p className="text-white text-sm">{r.fromUserName ?? "—"}</p>
                            <p className="text-slate-400 text-xs">{r.fromDesignation ?? ""}</p>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-slate-300 border-slate-600 text-xs">
                            Step {r.stepNumber}
                          </Badge>
                        </TableCell>
                        <TableCell><StatusBadge status={r.status} /></TableCell>
                        <TableCell className="text-slate-400 text-sm">{formatDate(r.sentAt)}</TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-2">
                            {(r.status === "pending" || r.status === "viewed") && (
                              <Button
                                size="sm"
                                onClick={() => openVerify(r)}
                                className="bg-indigo-600 hover:bg-indigo-700 text-white"
                              >
                                <Key className="h-3 w-3 mr-1" />
                                {r.status === "viewed" ? "Open" : "Unlock"}
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => openDetail(r.id)}
                              className="text-slate-400 hover:text-white"
                            >
                              <History className="h-3 w-3" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* SENT TAB */}
        <TabsContent value="sent">
          <Card className="bg-slate-800/50 border-slate-700">
            <CardContent className="p-0">
              {sentLoading ? (
                <div className="flex items-center justify-center py-16 text-slate-400">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-400 mr-3" />
                  Loading sent items...
                </div>
              ) : sent.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-slate-400">
                  <Send className="h-12 w-12 mb-3 opacity-40" />
                  <p className="text-lg font-medium">No sent documents</p>
                  <p className="text-sm">Documents you route to others will appear here</p>
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow className="border-slate-700 hover:bg-transparent">
                      <TableHead className="text-slate-400">Document</TableHead>
                      <TableHead className="text-slate-400">To</TableHead>
                      <TableHead className="text-slate-400">Step</TableHead>
                      <TableHead className="text-slate-400">Status</TableHead>
                      <TableHead className="text-slate-400">Sent</TableHead>
                      <TableHead className="text-slate-400 text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {sent.map((r: any) => (
                      <TableRow key={r.id} className="border-slate-700 hover:bg-slate-700/30">
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <FileText className="h-4 w-4 text-slate-400" />
                            <div>
                              <p className="text-white font-medium">{r.documentName}</p>
                              {r.documentUrl && (
                                <a href={r.documentUrl} target="_blank" rel="noopener noreferrer"
                                  className="text-blue-400 text-xs flex items-center gap-1 hover:underline">
                                  <ExternalLink className="h-3 w-3" /> View Document
                                </a>
                              )}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div>
                            <p className="text-white text-sm">{r.toUserName ?? "—"}</p>
                            <p className="text-slate-400 text-xs">{r.toDesignation ?? ""}</p>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-slate-300 border-slate-600 text-xs">
                            Step {r.stepNumber}
                          </Badge>
                        </TableCell>
                        <TableCell><StatusBadge status={r.status} /></TableCell>
                        <TableCell className="text-slate-400 text-sm">{formatDate(r.sentAt)}</TableCell>
                        <TableCell className="text-right">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => openDetail(r.id)}
                            className="text-slate-400 hover:text-white"
                          >
                            <History className="h-3 w-3 mr-1" /> Audit Trail
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* ─── Access Key Verification Dialog ─── */}
      <Dialog open={verifyDialogOpen} onOpenChange={(open) => { if (!open) { setVerifyDialogOpen(false); setUnlockedRouting(null); } }}>
        <DialogContent className="bg-slate-800 border-slate-700 text-white max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Key className="h-5 w-5 text-indigo-400" />
              {unlockedRouting ? "Document Unlocked" : "Enter Access Key"}
            </DialogTitle>
          </DialogHeader>

          {!unlockedRouting ? (
            <div className="space-y-4">
              <div className="bg-slate-900/50 rounded-lg p-3">
                <p className="text-white font-medium">{selectedRouting?.documentName}</p>
                <p className="text-slate-400 text-sm">From: {selectedRouting?.fromUserName} · {selectedRouting?.fromDesignation}</p>
                {selectedRouting?.message && (
                  <p className="text-slate-300 text-sm mt-2 italic">"{selectedRouting.message}"</p>
                )}
              </div>

              <div className="space-y-2">
                <Label className="text-slate-300">Access Key</Label>
                <Input
                  placeholder="XXXX-XXXX-XXXX"
                  value={accessKey}
                  onChange={(e) => setAccessKey(e.target.value.toUpperCase())}
                  onKeyDown={(e) => e.key === "Enter" && handleVerify()}
                  className="bg-slate-900 border-slate-600 text-white font-mono text-center text-lg tracking-widest"
                  maxLength={14}
                />
                <p className="text-slate-500 text-xs">Enter the access key provided by the sender via a secure channel.</p>
              </div>

              <div className="bg-yellow-500/10 border border-yellow-500/20 rounded-lg p-3 text-sm text-yellow-300">
                <AlertCircle className="h-4 w-4 inline mr-1" />
                Three failed attempts will be logged in the audit trail.
              </div>

              <DialogFooter>
                <Button variant="ghost" onClick={() => setVerifyDialogOpen(false)} className="text-slate-400">Cancel</Button>
                <Button
                  onClick={handleVerify}
                  disabled={!accessKey.trim() || verifyMutation.isPending}
                  className="bg-indigo-600 hover:bg-indigo-700"
                >
                  {verifyMutation.isPending ? "Verifying..." : "Unlock Document"}
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Document Info */}
              <div className="bg-green-500/10 border border-green-500/20 rounded-lg p-3 flex items-center gap-3">
                <CheckCircle2 className="h-6 w-6 text-green-400 shrink-0" />
                <div>
                  <p className="text-white font-medium">{unlockedRouting.documentName}</p>
                  <p className="text-green-400 text-sm">Document unlocked — ready for review</p>
                </div>
              </div>

              {/* Document Link */}
              {unlockedRouting.documentUrl && (
                <a
                  href={unlockedRouting.documentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 bg-slate-900 border border-slate-600 rounded-lg p-3 text-blue-400 hover:text-blue-300 hover:border-blue-500/50 transition-colors"
                >
                  <ExternalLink className="h-4 w-4" />
                  <span className="text-sm">Open Document</span>
                  <ChevronRight className="h-4 w-4 ml-auto" />
                </a>
              )}

              {/* Sender Info */}
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="bg-slate-900/50 rounded-lg p-3">
                  <p className="text-slate-400 text-xs mb-1">From</p>
                  <p className="text-white">{unlockedRouting.fromUserName}</p>
                  <p className="text-slate-400 text-xs">{unlockedRouting.fromDesignation}</p>
                </div>
                <div className="bg-slate-900/50 rounded-lg p-3">
                  <p className="text-slate-400 text-xs mb-1">Received</p>
                  <p className="text-white text-xs">{formatDate(unlockedRouting.sentAt)}</p>
                  <Badge variant="outline" className="mt-1 text-xs border-slate-600 text-slate-300">
                    Step {unlockedRouting.stepNumber}
                  </Badge>
                </div>
              </div>

              {/* Actions */}
              <div className="flex gap-3 pt-2">
                <Button
                  onClick={() => openAction("reject")}
                  variant="outline"
                  className="flex-1 border-red-500/30 text-red-400 hover:bg-red-500/10"
                >
                  <XCircle className="h-4 w-4 mr-2" />
                  Reject
                </Button>
                <Button
                  onClick={() => openAction("sign")}
                  className="flex-1 bg-green-600 hover:bg-green-700 text-white"
                >
                  <PenLine className="h-4 w-4 mr-2" />
                  Sign Document
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ─── Sign / Reject Action Dialog ─── */}
      <Dialog open={actionDialogOpen} onOpenChange={setActionDialogOpen}>
        <DialogContent className="bg-slate-800 border-slate-700 text-white max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {actionType === "sign" ? (
                <><PenLine className="h-5 w-5 text-green-400" /> Sign Document</>
              ) : (
                <><XCircle className="h-5 w-5 text-red-400" /> Reject Document</>
              )}
            </DialogTitle>
          </DialogHeader>

          {actionType === "sign" ? (
            <div className="space-y-4">
              <div className="bg-slate-900/50 rounded-lg p-3">
                <p className="text-white font-medium">{unlockedRouting?.documentName}</p>
                <p className="text-slate-400 text-sm">Your digital signature will be recorded with a timestamp.</p>
              </div>

              <div className="space-y-2">
                <Label className="text-slate-300">Forward to next signer (optional)</Label>
                <select
                  value={forwardToUserId ?? ""}
                  onChange={(e) => setForwardToUserId(e.target.value ? Number(e.target.value) : undefined)}
                  className="w-full bg-slate-900 border border-slate-600 text-white rounded-md px-3 py-2 text-sm"
                >
                  <option value="">— Do not forward (final signature) —</option>
                  {otherEmployees.map((e: any) => (
                    <option key={e.id} value={e.id}>
                      {e.name} {e.designation ? `· ${e.designation}` : ""}
                    </option>
                  ))}
                </select>
              </div>

              {forwardToUserId && (
                <div className="space-y-2">
                  <Label className="text-slate-300">Message to next signer (optional)</Label>
                  <Textarea
                    placeholder="Please review and sign by..."
                    value={forwardMessage}
                    onChange={(e) => setForwardMessage(e.target.value)}
                    className="bg-slate-900 border-slate-600 text-white resize-none"
                    rows={2}
                  />
                  <div className="bg-blue-500/10 border border-blue-500/20 rounded-lg p-2 text-xs text-blue-300">
                    <AlertCircle className="h-3 w-3 inline mr-1" />
                    A new access key will be generated for the next signer.
                  </div>
                </div>
              )}

              <div className="bg-green-500/10 border border-green-500/20 rounded-lg p-3 text-sm text-green-300 flex items-start gap-2">
                <Shield className="h-4 w-4 shrink-0 mt-0.5" />
                <span>By signing, you confirm that you have reviewed the document and approve its contents. Your identity, timestamp, and document hash will be recorded.</span>
              </div>

              <DialogFooter>
                <Button variant="ghost" onClick={() => setActionDialogOpen(false)} className="text-slate-400">Cancel</Button>
                <Button
                  onClick={handleSign}
                  disabled={signMutation.isPending}
                  className="bg-green-600 hover:bg-green-700"
                >
                  {signMutation.isPending ? "Signing..." : "Confirm Signature"}
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="bg-slate-900/50 rounded-lg p-3">
                <p className="text-white font-medium">{unlockedRouting?.documentName}</p>
                <p className="text-slate-400 text-sm">The sender will be notified of the rejection.</p>
              </div>

              <div className="space-y-2">
                <Label className="text-slate-300">Reason for rejection <span className="text-red-400">*</span></Label>
                <Textarea
                  placeholder="Please provide a reason for rejecting this document..."
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  className="bg-slate-900 border-slate-600 text-white resize-none"
                  rows={3}
                />
              </div>

              <DialogFooter>
                <Button variant="ghost" onClick={() => setActionDialogOpen(false)} className="text-slate-400">Cancel</Button>
                <Button
                  onClick={handleReject}
                  disabled={!rejectReason.trim() || rejectMutation.isPending}
                  className="bg-red-600 hover:bg-red-700"
                >
                  {rejectMutation.isPending ? "Rejecting..." : "Confirm Rejection"}
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ─── Audit Trail Dialog ─── */}
      <Dialog open={detailDialogOpen} onOpenChange={setDetailDialogOpen}>
        <DialogContent className="bg-slate-800 border-slate-700 text-white max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <History className="h-5 w-5 text-slate-400" />
              Routing Detail & Audit Trail
            </DialogTitle>
          </DialogHeader>

          {detail ? (
            <div className="space-y-4 max-h-[60vh] overflow-y-auto">
              {/* Routing Summary */}
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="bg-slate-900/50 rounded-lg p-3">
                  <p className="text-slate-400 text-xs mb-1">Document</p>
                  <p className="text-white font-medium">{detail.routing.documentName}</p>
                </div>
                <div className="bg-slate-900/50 rounded-lg p-3">
                  <p className="text-slate-400 text-xs mb-1">Status</p>
                  <StatusBadge status={detail.routing.status} />
                </div>
                <div className="bg-slate-900/50 rounded-lg p-3">
                  <p className="text-slate-400 text-xs mb-1">From</p>
                  <p className="text-white">{detail.routing.fromUserName}</p>
                  <p className="text-slate-400 text-xs">{detail.routing.fromDesignation}</p>
                </div>
                <div className="bg-slate-900/50 rounded-lg p-3">
                  <p className="text-slate-400 text-xs mb-1">To</p>
                  <p className="text-white">{detail.routing.toUserName}</p>
                  <p className="text-slate-400 text-xs">{detail.routing.toDesignation}</p>
                </div>
              </div>

              {/* Signature Info */}
              {detail.routing.signedAt && (
                <div className="bg-green-500/10 border border-green-500/20 rounded-lg p-3 text-sm">
                  <p className="text-green-400 font-medium mb-1 flex items-center gap-1">
                    <CheckCircle2 className="h-4 w-4" /> Signed
                  </p>
                  <p className="text-slate-300">At: {formatDate(detail.routing.signedAt)}</p>
                  {detail.routing.signerCertSubject && (
                    <p className="text-slate-400 text-xs mt-1">Cert: {detail.routing.signerCertSubject}</p>
                  )}
                  {detail.routing.documentHashAtSign && (
                    <p className="text-slate-400 text-xs font-mono">Hash: {detail.routing.documentHashAtSign.slice(0, 32)}...</p>
                  )}
                </div>
              )}

              {/* Audit Trail */}
              <div>
                <p className="text-slate-400 text-xs uppercase tracking-wider mb-2">Audit Trail</p>
                <div className="space-y-2">
                  {detail.audit.length === 0 ? (
                    <p className="text-slate-500 text-sm text-center py-4">No audit entries yet</p>
                  ) : (
                    detail.audit.map((entry: any, i: number) => (
                      <div key={i} className="flex items-start gap-3 bg-slate-900/50 rounded-lg p-3">
                        <div className="h-2 w-2 rounded-full bg-blue-400 mt-2 shrink-0" />
                        <div className="flex-1">
                          <div className="flex items-center justify-between">
                            <p className="text-white text-sm font-medium">{entry.action.replace(/_/g, " ")}</p>
                            <p className="text-slate-500 text-xs">{formatDate(entry.createdAt)}</p>
                          </div>
                          {entry.detail && <p className="text-slate-400 text-xs mt-0.5">{entry.detail}</p>}
                          {entry.userName && <p className="text-slate-500 text-xs">by {entry.userName}</p>}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-center py-8 text-slate-400">
              <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-slate-400 mr-3" />
              Loading...
            </div>
          )}

          <DialogFooter>
            <Button variant="ghost" onClick={() => setDetailDialogOpen(false)} className="text-slate-400">Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
