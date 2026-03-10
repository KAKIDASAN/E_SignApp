/**
 * Blockchain Approval Explorer
 * ==============================
 * PhD-level chain-of-trust visualizer for multi-party approval workflows.
 * Supports intra-company and inter-company approval chains with tamper detection.
 */

import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { HelpNode } from "@/components/HelpSystem";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import {
  Link2, Shield, CheckCircle2, XCircle, Clock, AlertTriangle,
  Plus, RefreshCw, Eye, ChevronRight, Building2, Users, Hash,
  Lock, Unlock, GitBranch, Activity,
} from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────────────────

interface Block {
  blockId: string;
  blockIndex: number;
  chainId: string;
  previousHash: string;
  blockHash: string;
  documentId: number;
  documentHash: string;
  approverId: number;
  approverName: string;
  approverEmail: string;
  approverOrganization: string;
  approverRole: string;
  companyId: string;
  companyName: string;
  status: string;
  comments: string;
  signatureHex: string;
  merkleRoot: string;
  nonce: string;
  createdAt: Date | string;
}

interface Chain {
  chainId: string;
  chainType: string;
  workflowType: string;
  documentId: number;
  documentName: string;
  title: string;
  description: string;
  requiredApprovals: number;
  thresholdCount: number;
  currentApprovals: number;
  status: string;
  genesisHash: string;
  chainIntegrityValid: boolean;
  blocks: Block[];
  participants: Array<{
    participantId: string;
    name: string;
    email: string;
    organization: string;
    role: string;
    isExternal: boolean;
    approvalOrder: number;
    status: string;
  }>;
  createdAt: Date | string;
  completedAt: Date | string | null;
  complianceLevel: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; cls: string; icon: React.ReactNode }> = {
    active: { label: "Active", cls: "bg-blue-900/50 text-blue-300 border-blue-700", icon: <Activity className="w-3 h-3" /> },
    completed: { label: "Completed", cls: "bg-green-900/50 text-green-300 border-green-700", icon: <CheckCircle2 className="w-3 h-3" /> },
    rejected: { label: "Rejected", cls: "bg-red-900/50 text-red-300 border-red-700", icon: <XCircle className="w-3 h-3" /> },
    expired: { label: "Expired", cls: "bg-slate-700 text-slate-400 border-slate-600", icon: <Clock className="w-3 h-3" /> },
    approved: { label: "Approved", cls: "bg-green-900/50 text-green-300 border-green-700", icon: <CheckCircle2 className="w-3 h-3" /> },
    pending: { label: "Pending", cls: "bg-yellow-900/50 text-yellow-300 border-yellow-700", icon: <Clock className="w-3 h-3" /> },
  };
  const s = map[status] ?? { label: status, cls: "bg-slate-700 text-slate-300 border-slate-600", icon: null };
  return (
    <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border ${s.cls}`}>
      {s.icon}{s.label}
    </span>
  );
}

function HashDisplay({ hash, label }: { hash: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard.writeText(hash);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <div className="flex items-center gap-1.5">
      {label && <span className="text-xs text-slate-500">{label}:</span>}
      <button
        onClick={copy}
        title="Click to copy"
        className="font-mono text-xs text-slate-400 hover:text-blue-400 transition-colors truncate max-w-[160px]"
      >
        {copied ? "Copied!" : `${hash.slice(0, 8)}…${hash.slice(-8)}`}
      </button>
    </div>
  );
}

// ─── Block Visualizer ─────────────────────────────────────────────────────────

function BlockCard({ block, isGenesis }: { block: Block; isGenesis: boolean }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="relative">
      {/* Connector line */}
      {!isGenesis && (
        <div className="absolute -top-4 left-1/2 -translate-x-1/2 w-0.5 h-4 bg-gradient-to-b from-blue-500/50 to-blue-500" />
      )}

      <div
        className={`border rounded-xl overflow-hidden transition-all cursor-pointer ${
          isGenesis
            ? "border-purple-600/50 bg-purple-900/20"
            : block.status === "approved"
            ? "border-green-600/50 bg-green-900/10"
            : block.status === "rejected"
            ? "border-red-600/50 bg-red-900/10"
            : "border-slate-600/50 bg-slate-800/50"
        }`}
        onClick={() => setExpanded(!expanded)}
      >
        {/* Block header */}
        <div className="px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold ${
              isGenesis ? "bg-purple-600 text-white" :
              block.status === "approved" ? "bg-green-600 text-white" :
              block.status === "rejected" ? "bg-red-600 text-white" :
              "bg-slate-600 text-slate-200"
            }`}>
              {isGenesis ? "G" : block.blockIndex}
            </div>
            <div>
              <div className="text-sm font-medium text-slate-200">
                {isGenesis ? "Genesis Block" : block.approverName}
              </div>
              <div className="text-xs text-slate-500">
                {isGenesis ? "Chain Initialization" : `${block.approverRole} · ${block.approverOrganization}`}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge status={block.status} />
            <ChevronRight className={`w-4 h-4 text-slate-500 transition-transform ${expanded ? "rotate-90" : ""}`} />
          </div>
        </div>

        {/* Expanded details */}
        {expanded && (
          <div className="border-t border-slate-700/50 px-4 py-3 space-y-2 bg-slate-900/50">
            <div className="grid grid-cols-2 gap-2 text-xs">
              <HashDisplay hash={block.blockHash} label="Block Hash" />
              <HashDisplay hash={block.previousHash} label="Prev Hash" />
              <HashDisplay hash={block.merkleRoot} label="Merkle Root" />
              <HashDisplay hash={block.signatureHex} label="Signature" />
            </div>
            {block.comments && (
              <div className="text-xs text-slate-400 bg-slate-800 rounded px-2 py-1.5 italic">
                "{block.comments}"
              </div>
            )}
            <div className="text-xs text-slate-500">
              {new Date(block.createdAt).toLocaleString()} · Nonce: {block.nonce.slice(0, 8)}…
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Chain Detail Modal ───────────────────────────────────────────────────────

function ChainDetail({ chain }: { chain: Chain }) {
  const verifyMutation = trpc.blockchain.verify.useMutation({
    onSuccess: (report) => {
      if (report.isValid) {
        toast.success(`Chain integrity verified — ${report.totalBlocks} blocks, all valid.`);
      } else {
        toast.error(`Integrity violation detected! ${report.tamperedBlocks.length} tampered block(s).`);
      }
    },
  });

  const approveMutation = trpc.blockchain.approve.useMutation({
    onSuccess: () => toast.success("Approval submitted successfully."),
    onError: (e) => toast.error(e.message),
  });

  const [comment, setComment] = useState("");

  const progress = chain.requiredApprovals > 0
    ? Math.round((chain.currentApprovals / chain.thresholdCount) * 100)
    : 0;

  return (
    <div className="space-y-6 max-h-[80vh] overflow-y-auto pr-1">
      {/* Chain metadata */}
      <div className="grid grid-cols-2 gap-3">
        {[
          { label: "Chain Type", value: chain.chainType.replace("_", " "), icon: <GitBranch className="w-3.5 h-3.5" /> },
          { label: "Workflow", value: chain.workflowType, icon: <Users className="w-3.5 h-3.5" /> },
          { label: "Compliance", value: chain.complianceLevel, icon: <Shield className="w-3.5 h-3.5" /> },
          { label: "Integrity", value: chain.chainIntegrityValid ? "Valid" : "COMPROMISED", icon: chain.chainIntegrityValid ? <Lock className="w-3.5 h-3.5 text-green-400" /> : <Unlock className="w-3.5 h-3.5 text-red-400" /> },
        ].map(({ label, value, icon }) => (
          <div key={label} className="bg-slate-800 rounded-lg px-3 py-2 flex items-center gap-2">
            <span className="text-slate-400">{icon}</span>
            <div>
              <div className="text-xs text-slate-500">{label}</div>
              <div className="text-sm font-medium text-slate-200 capitalize">{value}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Progress */}
      <HelpNode
        id="BC-PROGRESS"
        title="Approval Progress"
        description="Shows how many approvals have been collected vs. the threshold required to complete the chain. For threshold workflows, the chain completes when the minimum count is reached."
        category="blockchain"
        standard="ETSI TS 119 182-1 (JAdES linked signatures)"
      >
        <div className="bg-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-medium text-slate-200">Approval Progress</span>
            <span className="text-sm text-slate-400">{chain.currentApprovals} / {chain.thresholdCount}</span>
          </div>
          <div className="h-2 bg-slate-700 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                progress >= 100 ? "bg-green-500" : progress > 50 ? "bg-blue-500" : "bg-yellow-500"
              }`}
              style={{ width: `${Math.min(progress, 100)}%` }}
            />
          </div>
          <div className="text-xs text-slate-500 mt-1">{progress}% complete</div>
        </div>
      </HelpNode>

      {/* Participants */}
      <div>
        <h4 className="text-sm font-semibold text-slate-300 mb-2 flex items-center gap-1.5">
          <Users className="w-4 h-4" /> Participants
        </h4>
        <div className="space-y-2">
          {chain.participants.map((p) => (
            <div key={p.participantId} className="flex items-center justify-between bg-slate-800 rounded-lg px-3 py-2">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-full bg-slate-600 flex items-center justify-center text-xs font-bold text-slate-200">
                  {p.name[0]?.toUpperCase()}
                </div>
                <div>
                  <div className="text-sm text-slate-200">{p.name}</div>
                  <div className="text-xs text-slate-500">{p.role} · {p.organization}</div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {p.isExternal && <Badge variant="outline" className="text-xs border-amber-600 text-amber-400">External</Badge>}
                <StatusBadge status={p.status} />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Block chain visualization */}
      <HelpNode
        id="BC-CHAIN-VIZ"
        title="Hash-Linked Block Chain"
        description="Each approval is recorded as a cryptographic block. Every block contains the SHA3-256 hash of the previous block, making the chain tamper-evident. Any modification to a block breaks the hash chain and is immediately detectable."
        category="blockchain"
        standard="SHA3-256 (FIPS 202) · Merkle Tree (RFC 6962)"
      >
        <div>
          <h4 className="text-sm font-semibold text-slate-300 mb-3 flex items-center gap-1.5">
            <Hash className="w-4 h-4" /> Block Chain ({chain.blocks.length} blocks)
          </h4>
          <div className="space-y-4 pl-4 border-l-2 border-slate-700">
            {chain.blocks.map((block) => (
              <BlockCard key={block.blockId} block={block} isGenesis={block.blockIndex === 0} />
            ))}
          </div>
        </div>
      </HelpNode>

      {/* Actions */}
      {chain.status === "active" && (
        <div className="border border-slate-700 rounded-xl p-4 space-y-3">
          <h4 className="text-sm font-semibold text-slate-300">Submit Approval</h4>
          <Textarea
            placeholder="Add your comments..."
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            className="bg-slate-800 border-slate-600 text-slate-200 text-sm resize-none"
            rows={2}
          />
          <div className="flex gap-2">
            <Button
              size="sm"
              className="bg-green-600 hover:bg-green-700 text-white flex-1"
              onClick={() => approveMutation.mutate({ chainId: chain.chainId, status: "approved", comments: comment })}
              disabled={approveMutation.isPending}
            >
              <CheckCircle2 className="w-4 h-4 mr-1" /> Approve
            </Button>
            <Button
              size="sm"
              variant="destructive"
              className="flex-1"
              onClick={() => approveMutation.mutate({ chainId: chain.chainId, status: "rejected", comments: comment })}
              disabled={approveMutation.isPending}
            >
              <XCircle className="w-4 h-4 mr-1" /> Reject
            </Button>
          </div>
        </div>
      )}

      {/* Verify integrity */}
      <Button
        variant="outline"
        size="sm"
        className="w-full border-slate-600 text-slate-300 hover:bg-slate-800"
        onClick={() => verifyMutation.mutate({ chainId: chain.chainId })}
        disabled={verifyMutation.isPending}
      >
        <Shield className={`w-4 h-4 mr-2 ${verifyMutation.isPending ? "animate-spin" : ""}`} />
        {verifyMutation.isPending ? "Verifying…" : "Verify Chain Integrity"}
      </Button>
    </div>
  );
}

// ─── Create Chain Dialog ──────────────────────────────────────────────────────

function CreateChainDialog({ onCreated }: { onCreated: () => void }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    documentId: 1,
    documentName: "",
    title: "",
    description: "",
    chainType: "intra_company" as const,
    workflowType: "sequential" as const,
    complianceLevel: "basic" as const,
    thresholdCount: 1,
    expiresInDays: 30,
  });
  const [participants, setParticipants] = useState([
    { name: "", email: "", organization: "", role: "", isExternal: false, approvalOrder: 1 },
  ]);

  const createMutation = trpc.blockchain.create.useMutation({
    onSuccess: () => {
      toast.success("Approval chain created successfully.");
      setOpen(false);
      onCreated();
    },
    onError: (e) => toast.error(e.message),
  });

  const addParticipant = () => setParticipants([...participants, { name: "", email: "", organization: "", role: "", isExternal: false, approvalOrder: participants.length + 1 }]);
  const removeParticipant = (i: number) => setParticipants(participants.filter((_, idx) => idx !== i));

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="bg-blue-600 hover:bg-blue-700 text-white">
          <Plus className="w-4 h-4 mr-2" /> New Approval Chain
        </Button>
      </DialogTrigger>
      <DialogContent className="bg-slate-900 border-slate-700 text-slate-200 max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-slate-100 flex items-center gap-2">
            <Link2 className="w-5 h-5 text-blue-400" /> Create Approval Chain
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 mt-2">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-slate-400 text-xs">Document ID</Label>
              <Input
                type="number"
                value={form.documentId}
                onChange={(e) => setForm({ ...form, documentId: Number(e.target.value) })}
                className="bg-slate-800 border-slate-600 text-slate-200 mt-1"
              />
            </div>
            <div>
              <Label className="text-slate-400 text-xs">Document Name</Label>
              <Input
                value={form.documentName}
                onChange={(e) => setForm({ ...form, documentName: e.target.value })}
                placeholder="e.g., Contract_Q1_2026.pdf"
                className="bg-slate-800 border-slate-600 text-slate-200 mt-1"
              />
            </div>
          </div>

          <div>
            <Label className="text-slate-400 text-xs">Chain Title</Label>
            <Input
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g., Q1 2026 Contract Approval"
              className="bg-slate-800 border-slate-600 text-slate-200 mt-1"
            />
          </div>

          <div>
            <Label className="text-slate-400 text-xs">Description</Label>
            <Textarea
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Describe the purpose of this approval chain..."
              className="bg-slate-800 border-slate-600 text-slate-200 mt-1 resize-none"
              rows={2}
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <Label className="text-slate-400 text-xs">Chain Type</Label>
              <Select value={form.chainType} onValueChange={(v) => setForm({ ...form, chainType: v as typeof form.chainType })}>
                <SelectTrigger className="bg-slate-800 border-slate-600 text-slate-200 mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-slate-800 border-slate-600">
                  <SelectItem value="intra_company">Intra-Company</SelectItem>
                  <SelectItem value="inter_company">Inter-Company</SelectItem>
                  <SelectItem value="regulatory">Regulatory</SelectItem>
                  <SelectItem value="notarial">Notarial</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-slate-400 text-xs">Workflow Type</Label>
              <Select value={form.workflowType} onValueChange={(v) => setForm({ ...form, workflowType: v as typeof form.workflowType })}>
                <SelectTrigger className="bg-slate-800 border-slate-600 text-slate-200 mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-slate-800 border-slate-600">
                  <SelectItem value="sequential">Sequential</SelectItem>
                  <SelectItem value="parallel">Parallel</SelectItem>
                  <SelectItem value="threshold">Threshold</SelectItem>
                  <SelectItem value="hierarchical">Hierarchical</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-slate-400 text-xs">Compliance Level</Label>
              <Select value={form.complianceLevel} onValueChange={(v) => setForm({ ...form, complianceLevel: v as typeof form.complianceLevel })}>
                <SelectTrigger className="bg-slate-800 border-slate-600 text-slate-200 mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-slate-800 border-slate-600">
                  <SelectItem value="basic">Basic</SelectItem>
                  <SelectItem value="advanced">Advanced</SelectItem>
                  <SelectItem value="qualified">Qualified</SelectItem>
                  <SelectItem value="regulatory">Regulatory</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {(form.workflowType as string) === "threshold" && (
            <div>
              <Label className="text-slate-400 text-xs">Threshold Count (min approvals needed)</Label>
              <Input
                type="number"
                min={1}
                value={form.thresholdCount}
                onChange={(e) => setForm({ ...form, thresholdCount: Number(e.target.value) })}
                className="bg-slate-800 border-slate-600 text-slate-200 mt-1"
              />
            </div>
          )}

          {/* Participants */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <Label className="text-slate-400 text-xs">Participants</Label>
              <Button size="sm" variant="outline" className="h-6 text-xs border-slate-600 text-slate-300" onClick={addParticipant}>
                <Plus className="w-3 h-3 mr-1" /> Add
              </Button>
            </div>
            <div className="space-y-2">
              {participants.map((p, i) => (
                <div key={i} className="bg-slate-800 rounded-lg p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-400">Participant {i + 1}</span>
                    {participants.length > 1 && (
                      <button onClick={() => removeParticipant(i)} className="text-red-400 hover:text-red-300 text-xs">Remove</button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      placeholder="Full Name"
                      value={p.name}
                      onChange={(e) => {
                        const updated = [...participants];
                        updated[i] = { ...updated[i], name: e.target.value };
                        setParticipants(updated);
                      }}
                      className="bg-slate-700 border-slate-600 text-slate-200 text-xs h-8"
                    />
                    <Input
                      placeholder="Email"
                      type="email"
                      value={p.email}
                      onChange={(e) => {
                        const updated = [...participants];
                        updated[i] = { ...updated[i], email: e.target.value };
                        setParticipants(updated);
                      }}
                      className="bg-slate-700 border-slate-600 text-slate-200 text-xs h-8"
                    />
                    <Input
                      placeholder="Organization"
                      value={p.organization}
                      onChange={(e) => {
                        const updated = [...participants];
                        updated[i] = { ...updated[i], organization: e.target.value };
                        setParticipants(updated);
                      }}
                      className="bg-slate-700 border-slate-600 text-slate-200 text-xs h-8"
                    />
                    <Input
                      placeholder="Role (e.g., CFO)"
                      value={p.role}
                      onChange={(e) => {
                        const updated = [...participants];
                        updated[i] = { ...updated[i], role: e.target.value };
                        setParticipants(updated);
                      }}
                      className="bg-slate-700 border-slate-600 text-slate-200 text-xs h-8"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-xs text-slate-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={p.isExternal}
                      onChange={(e) => {
                        const updated = [...participants];
                        updated[i] = { ...updated[i], isExternal: e.target.checked };
                        setParticipants(updated);
                      }}
                      className="accent-blue-500"
                    />
                    External / Inter-company participant
                  </label>
                </div>
              ))}
            </div>
          </div>

          <Button
            className="w-full bg-blue-600 hover:bg-blue-700 text-white"
            onClick={() => createMutation.mutate({ ...form, participants })}
            disabled={createMutation.isPending || !form.title || !form.documentName}
          >
            {createMutation.isPending ? "Creating…" : "Create Approval Chain"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function BlockchainExplorer() {
  const [selectedChain, setSelectedChain] = useState<Chain | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);

  const { data: stats } = trpc.blockchain.stats.useQuery();
  const { data: listData, refetch, isLoading } = trpc.blockchain.list.useQuery({ limit: 50, offset: 0 });

  const chains = listData?.chains ?? [];

  const chainTypeIcon = (type: string) => {
    if (type === "inter_company") return <Building2 className="w-4 h-4 text-amber-400" />;
    if (type === "regulatory") return <Shield className="w-4 h-4 text-purple-400" />;
    return <Users className="w-4 h-4 text-blue-400" />;
  };

  return (
    <div className="p-6 space-y-6 bg-slate-950 min-h-screen">
      {/* Header */}
      <HelpNode
        id="BC-HEADER"
        title="Blockchain Approval Explorer"
        description="A tamper-evident, hash-linked approval system for multi-party document signing workflows. Each approval is recorded as an immutable block using SHA3-256 hashing with Merkle tree integrity verification."
        category="blockchain"
        standard="SHA3-256 (FIPS 202) · Merkle Trees (RFC 6962) · ETSI TS 119 182-1"
      >
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-100 flex items-center gap-2">
              <Link2 className="w-6 h-6 text-blue-400" />
              Blockchain Approval Explorer
            </h1>
            <p className="text-slate-400 text-sm mt-1">
              Immutable hash-linked approval chains · SHA3-256 · Merkle tree integrity
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="border-slate-600 text-slate-300 hover:bg-slate-800"
              onClick={() => refetch()}
            >
              <RefreshCw className="w-4 h-4 mr-1" /> Refresh
            </Button>
            <CreateChainDialog onCreated={() => refetch()} />
          </div>
        </div>
      </HelpNode>

      {/* Stats */}
      {stats && (
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
          {[
            { label: "Total Chains", value: stats.totalChains, color: "text-slate-200" },
            { label: "Active", value: stats.activeChains, color: "text-blue-400" },
            { label: "Completed", value: stats.completedChains, color: "text-green-400" },
            { label: "Rejected", value: stats.rejectedChains, color: "text-red-400" },
            { label: "Total Blocks", value: stats.totalBlocks, color: "text-purple-400" },
            { label: "Intra-Company", value: stats.intraCompanyChains, color: "text-cyan-400" },
            { label: "Violations", value: stats.integrityViolations, color: stats.integrityViolations > 0 ? "text-red-500" : "text-green-400" },
          ].map(({ label, value, color }) => (
            <Card key={label} className="bg-slate-900 border-slate-700">
              <CardContent className="p-3 text-center">
                <div className={`text-2xl font-bold ${color}`}>{value}</div>
                <div className="text-xs text-slate-500 mt-0.5">{label}</div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Chain list */}
      <Card className="bg-slate-900 border-slate-700">
        <CardHeader className="pb-3">
          <CardTitle className="text-slate-200 text-base flex items-center gap-2">
            <GitBranch className="w-4 h-4 text-blue-400" />
            Approval Chains
            <span className="text-xs text-slate-500 font-normal ml-1">({chains.length})</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="text-center py-8 text-slate-500 text-sm">Loading chains…</div>
          ) : chains.length === 0 ? (
            <div className="text-center py-12 text-slate-500">
              <Link2 className="w-10 h-10 mx-auto mb-3 opacity-30" />
              <p className="text-sm">No approval chains yet.</p>
              <p className="text-xs mt-1">Create your first chain to start a multi-party approval workflow.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {chains.map((chain) => (
                <HelpNode
                  key={chain.chainId}
                  id={`CHAIN-${chain.chainId.slice(0, 6)}`}
                  title={chain.title}
                  description={`A ${chain.chainType.replace("_", "-")} ${chain.workflowType} approval chain with ${chain.requiredApprovals} participant(s). Genesis hash: ${chain.genesisHash?.slice(0, 16)}…`}
                  category="blockchain"
                >
                  <div
                    className="flex items-center justify-between p-4 bg-slate-800 rounded-xl hover:bg-slate-700/80 cursor-pointer transition-colors border border-slate-700/50 hover:border-slate-600"
                    onClick={() => { setSelectedChain(chain as Chain); setDetailOpen(true); }}
                  >
                    <div className="flex items-center gap-3">
                      {chainTypeIcon(chain.chainType)}
                      <div>
                        <div className="text-sm font-medium text-slate-200">{chain.title}</div>
                        <div className="text-xs text-slate-500">
                          {chain.documentName} · {chain.workflowType} · {chain.blocks.length} blocks
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <div className="text-xs text-slate-400">{chain.currentApprovals}/{chain.thresholdCount} approvals</div>
                        <div className="text-xs text-slate-500">{new Date(chain.createdAt).toLocaleDateString()}</div>
                      </div>
                      <StatusBadge status={chain.status} />
                      {chain.chainIntegrityValid ? (
                        <Lock className="w-4 h-4 text-green-400" aria-label="Chain integrity valid" />
                      ) : (
                        <Unlock className="w-4 h-4 text-red-400" aria-label="Chain integrity COMPROMISED" />
                      )}
                      <Eye className="w-4 h-4 text-slate-500" />
                    </div>
                  </div>
                </HelpNode>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Detail modal */}
      <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
        <DialogContent className="bg-slate-900 border-slate-700 text-slate-200 max-w-2xl">
          {selectedChain && (
            <>
              <DialogHeader>
                <DialogTitle className="text-slate-100 flex items-center gap-2">
                  <Link2 className="w-5 h-5 text-blue-400" />
                  {selectedChain.title}
                </DialogTitle>
              </DialogHeader>
              <ChainDetail chain={selectedChain} />
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
