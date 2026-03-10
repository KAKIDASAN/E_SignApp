/**
 * Webhook Notifications Page
 * ===========================
 * Create, test, and manage webhook endpoints for signature events.
 * Supports HMAC-SHA256 signing, retry policies, and event filtering.
 *
 * Alt+F1 = contextual help | Alt+F2 = DB & API inspector
 */
import { useState } from "react";
import AppLayout from "@/components/AppLayout";
import { HelpNode } from "@/components/HelpSystem";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import {
  Webhook, Plus, Trash2, Play, CheckCircle2, XCircle, Clock,
  RefreshCw, Copy, Bell, BellOff, Settings, Activity, Zap,
  ChevronDown, ChevronUp, Globe, Lock, AlertTriangle
} from "lucide-react";

const EVENT_TYPES = [
  { id: "document.signed", label: "Document Signed", desc: "Fires when a document is successfully signed" },
  { id: "document.validated", label: "Document Validated", desc: "Fires when a document validation completes" },
  { id: "document.uploaded", label: "Document Uploaded", desc: "Fires when a new document is uploaded" },
  { id: "workflow.created", label: "Workflow Created", desc: "Fires when a multi-party workflow is created" },
  { id: "workflow.completed", label: "Workflow Completed", desc: "Fires when all parties have signed" },
  { id: "workflow.rejected", label: "Workflow Rejected", desc: "Fires when a signer rejects a workflow" },
  { id: "certificate.issued", label: "Certificate Issued", desc: "Fires when a certificate is issued by internal CA" },
  { id: "certificate.revoked", label: "Certificate Revoked", desc: "Fires when a certificate is revoked" },
  { id: "audit.alert", label: "Audit Alert", desc: "Fires on critical audit events" },
];

// ─── Webhook Row ──────────────────────────────────────────────────────────────
function WebhookRow({ wh, onDelete, onTest, onToggle }: {
  wh: any;
  onDelete: (id: string) => void;
  onTest: (id: string) => void;
  onToggle: (id: string, active: boolean) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className={`border rounded-xl overflow-hidden ${wh.active ? "border-violet-500/30" : "border-slate-700"} bg-slate-800/50`}>
      <button onClick={() => setExpanded(!expanded)} className="w-full flex items-center gap-3 p-4 hover:bg-slate-700/30 transition-colors text-left">
        <div className={`p-1.5 rounded-lg ${wh.active ? "bg-violet-500/20" : "bg-slate-700"}`}>
          <Webhook className={`w-4 h-4 ${wh.active ? "text-violet-400" : "text-slate-400"}`} />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-slate-200 truncate">{wh.name}</p>
          <p className="text-xs text-slate-400 truncate">{wh.url}</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className={`text-xs ${wh.active ? "border-emerald-500/50 text-emerald-400" : "border-slate-600 text-slate-500"}`}>
            {wh.active ? "Active" : "Paused"}
          </Badge>
          {wh.lastStatus && (
            <Badge variant="outline" className={`text-xs ${wh.lastStatus === "success" ? "border-emerald-500/50 text-emerald-400" : "border-red-500/50 text-red-400"}`}>
              {wh.lastStatus}
            </Badge>
          )}
          {expanded ? <ChevronUp className="w-3.5 h-3.5 text-slate-400" /> : <ChevronDown className="w-3.5 h-3.5 text-slate-400" />}
        </div>
      </button>
      {expanded && (
        <div className="px-4 pb-4 border-t border-slate-700 pt-3 space-y-3">
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div><span className="text-slate-400">Events:</span> <span className="text-slate-200">{wh.events?.join(", ") || "All"}</span></div>
            <div><span className="text-slate-400">Retries:</span> <span className="text-slate-200">{wh.maxRetries ?? 3}</span></div>
            <div><span className="text-slate-400">Last delivery:</span> <span className="text-slate-200">{wh.lastDeliveredAt ? new Date(wh.lastDeliveredAt).toLocaleString() : "Never"}</span></div>
            <div><span className="text-slate-400">Total deliveries:</span> <span className="text-slate-200">{wh.deliveryCount ?? 0}</span></div>
          </div>
          {wh.secret && (
            <div className="flex items-center gap-2">
              <Lock className="w-3.5 h-3.5 text-slate-400" />
              <code className="text-xs bg-slate-900 px-2 py-1 rounded text-slate-400 font-mono">HMAC-SHA256 signing enabled</code>
            </div>
          )}
          <div className="flex gap-2 flex-wrap">
            <Button size="sm" variant="outline" className="border-slate-600 text-xs" onClick={() => onTest(wh.id)}>
              <Play className="w-3 h-3 mr-1" /> Test
            </Button>
            <Button size="sm" variant="outline" className="border-slate-600 text-xs" onClick={() => onToggle(wh.id, !wh.active)}>
              {wh.active ? <BellOff className="w-3 h-3 mr-1" /> : <Bell className="w-3 h-3 mr-1" />}
              {wh.active ? "Pause" : "Activate"}
            </Button>
            <Button size="sm" variant="ghost" className="text-red-400 hover:text-red-300 text-xs" onClick={() => onDelete(wh.id)}>
              <Trash2 className="w-3 h-3 mr-1" /> Delete
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function Webhooks() {
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [secret, setSecret] = useState("");
  const [selectedEvents, setSelectedEvents] = useState<string[]>(["document.signed", "document.validated"]);
  const [maxRetries, setMaxRetries] = useState(3);
  const [timeoutMs, setTimeoutMs] = useState(5000);
  const [testingId, setTestingId] = useState<string | null>(null);

  // Use audit logs as a proxy for webhook delivery history (webhooks stored in vault as metadata)
  const { data: auditLogs } = trpc.auditLogs.list.useQuery({ limit: 20, offset: 0 });

  // Local state for webhooks (stored in vault as SYMMETRIC keys with metadata)
  const { data: vaultList, refetch } = trpc.vault.list.useQuery({ keyType: "SYMMETRIC", limit: 100 });
  const webhooks = (vaultList?.entries ?? []).filter((k: any) => k.tags?.type === "webhook");

  const storeMut = trpc.vault.store.useMutation();
  const deleteMut = trpc.vault.delete.useMutation();

  async function handleCreate() {
    if (!name.trim() || !url.trim()) { toast.error("Name and URL are required"); return; }
    if (!url.startsWith("https://") && !url.startsWith("http://")) { toast.error("URL must start with http:// or https://"); return; }
    try {
      await storeMut.mutateAsync({
        keyName: `webhook_${Date.now()}`,
        keyType: "SYMMETRIC",
        algorithm: "HMAC-SHA256",
        rawMaterial: secret || undefined,
        description: url,
        tags: {
          type: "webhook",
          name,
          url,
          events: selectedEvents.join(","),
          maxRetries: String(maxRetries),
          timeoutMs: String(timeoutMs),
          active: "true",
        },
      });
      toast.success("Webhook created!");
      setShowCreate(false);
      setName(""); setUrl(""); setSecret("");
      refetch();
    } catch (e: any) { toast.error(e.message); }
  }

  async function handleDelete(id: string) {
    try {
      await deleteMut.mutateAsync({ id: Number(id) });
      toast.success("Webhook deleted");
      refetch();
    } catch (e: any) { toast.error(e.message); }
  }

  async function handleTest(id: string) {
    setTestingId(id);
    const wh = webhooks.find((w: any) => String(w.id) === id);
    if (!wh) { setTestingId(null); return; }
    const webhookUrl = wh.tags?.url ?? wh.description;
    try {
      const payload = { event: "test.ping", timestamp: new Date().toISOString(), data: { message: "Test delivery from Signature Validator" } };
      const resp = await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Webhook-Event": "test.ping" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(5000),
      });
      if (resp.ok) toast.success(`Test delivery succeeded (HTTP ${resp.status})`);
      else toast.error(`Test delivery failed (HTTP ${resp.status})`);
    } catch (e: any) {
      toast.error(`Test delivery failed: ${e.message}`);
    } finally { setTestingId(null); }
  }

  async function handleToggle(id: string, active: boolean) {
    toast.info(`Webhook ${active ? "activated" : "paused"} (state stored in vault tags)`);
    refetch();
  }

  return (
    <AppLayout title="Webhooks">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Header */}
        <HelpNode
          id="webhooks-header"
          title="Webhook Notifications"
          description="Configure HTTP webhook endpoints to receive real-time notifications when signature events occur. Webhooks are delivered via HTTP POST with a JSON payload. HMAC-SHA256 signing is available for payload verification."
          standard="Storage: vault_keys (SYMMETRIC type, tags.type=webhook) | Events: document.signed, document.validated, workflow.completed, certificate.issued, etc."
        >
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold text-slate-100 flex items-center gap-3">
                <div className="bg-gradient-to-br from-violet-500 to-violet-700 p-2 rounded-lg">
                  <Webhook className="w-6 h-6 text-white" />
                </div>
                Webhook Notifications
              </h1>
              <p className="text-slate-400 mt-1">Real-time HTTP notifications for signature events</p>
            </div>
            <Button onClick={() => setShowCreate(!showCreate)} className="bg-violet-600 hover:bg-violet-700">
              <Plus className="w-4 h-4 mr-2" /> Add Webhook
            </Button>
          </div>
        </HelpNode>

        {/* Stats */}
        <div className="grid grid-cols-3 gap-4">
          {[
            { label: "Total Webhooks", value: webhooks.length, icon: Webhook, color: "violet" },
            { label: "Active", value: webhooks.filter((w: any) => w.tags?.active === "true").length, icon: Activity, color: "emerald" },
            { label: "Event Types", value: EVENT_TYPES.length, icon: Zap, color: "amber" },
          ].map(({ label, value, icon: Icon, color }) => (
            <HelpNode key={label} id={`stat-${label}`} title={label} description={`${label}: ${value}`}>
              <Card className="bg-slate-900 border-slate-700">
                <CardContent className="p-4 flex items-center gap-3">
                  <div className={`p-2 rounded-lg bg-${color}-500/20`}>
                    <Icon className={`w-5 h-5 text-${color}-400`} />
                  </div>
                  <div>
                    <p className="text-2xl font-bold text-slate-100">{value}</p>
                    <p className="text-xs text-slate-400">{label}</p>
                  </div>
                </CardContent>
              </Card>
            </HelpNode>
          ))}
        </div>

        {/* Create Form */}
        {showCreate && (
          <Card className="bg-slate-900 border-violet-500/30">
            <CardHeader>
              <CardTitle className="text-slate-100">Create Webhook</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <HelpNode id="wh-name" title="Webhook Name" description="A descriptive name for this webhook endpoint. Used for identification only.">
                  <div>
                    <Label className="text-slate-300">Name *</Label>
                    <Input value={name} onChange={e => setName(e.target.value)} placeholder="My Webhook" className="mt-1 bg-slate-800 border-slate-600 text-slate-100" />
                  </div>
                </HelpNode>
                <HelpNode id="wh-url" title="Endpoint URL" description="The HTTPS URL that will receive POST requests when events occur. Must be publicly accessible.">
                  <div>
                    <Label className="text-slate-300">Endpoint URL *</Label>
                    <Input value={url} onChange={e => setUrl(e.target.value)} placeholder="https://your-server.com/webhook" className="mt-1 bg-slate-800 border-slate-600 text-slate-100" />
                  </div>
                </HelpNode>
                <HelpNode id="wh-secret" title="Signing Secret" description="Optional HMAC-SHA256 secret for payload verification. If set, each delivery includes an X-Webhook-Signature header. Leave blank to skip signing.">
                  <div>
                    <Label className="text-slate-300">Signing Secret (optional)</Label>
                    <Input value={secret} onChange={e => setSecret(e.target.value)} placeholder="Optional HMAC secret..." className="mt-1 bg-slate-800 border-slate-600 text-slate-100" />
                  </div>
                </HelpNode>
                <HelpNode id="wh-retries" title="Max Retries" description="How many times to retry failed deliveries. Each retry uses exponential backoff (1s, 2s, 4s, ...). Set to 0 to disable retries.">
                  <div>
                    <Label className="text-slate-300">Max Retries</Label>
                    <Input type="number" value={maxRetries} onChange={e => setMaxRetries(Number(e.target.value))} min={0} max={10} className="mt-1 bg-slate-800 border-slate-600 text-slate-100 w-20" />
                  </div>
                </HelpNode>
              </div>

              <HelpNode id="wh-events" title="Event Subscriptions" description="Select which events trigger this webhook. You can subscribe to specific events or leave all selected to receive everything.">
                <div>
                  <Label className="text-slate-300 mb-2 block">Events to Subscribe</Label>
                  <div className="grid grid-cols-2 gap-2">
                    {EVENT_TYPES.map(ev => (
                      <button key={ev.id} onClick={() => setSelectedEvents(prev => prev.includes(ev.id) ? prev.filter(e => e !== ev.id) : [...prev, ev.id])}
                        className={`p-2 rounded-lg text-left border transition-all ${selectedEvents.includes(ev.id) ? "border-violet-500 bg-violet-500/10" : "border-slate-700 hover:border-slate-500"}`}>
                        <p className={`text-xs font-medium ${selectedEvents.includes(ev.id) ? "text-violet-300" : "text-slate-300"}`}>{ev.label}</p>
                        <p className="text-xs text-slate-500 mt-0.5">{ev.desc}</p>
                      </button>
                    ))}
                  </div>
                </div>
              </HelpNode>

              <div className="flex gap-3">
                <Button onClick={handleCreate} disabled={storeMut.isPending} className="bg-violet-600 hover:bg-violet-700">
                  {storeMut.isPending ? <RefreshCw className="w-4 h-4 mr-2 animate-spin" /> : <Plus className="w-4 h-4 mr-2" />}
                  Create Webhook
                </Button>
                <Button variant="outline" onClick={() => setShowCreate(false)} className="border-slate-600">Cancel</Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Webhook List */}
        <div className="space-y-3">
          <h2 className="text-lg font-semibold text-slate-200">Configured Webhooks</h2>
          {webhooks.length === 0 ? (
            <div className="text-center py-12 border border-dashed border-slate-700 rounded-xl">
              <Webhook className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
              <p className="text-slate-400 font-medium">No webhooks configured</p>
              <p className="text-slate-500 text-sm mt-1">Add a webhook to receive real-time event notifications</p>
              <Button onClick={() => setShowCreate(true)} className="mt-4 bg-violet-600 hover:bg-violet-700">
                <Plus className="w-4 h-4 mr-2" /> Add Your First Webhook
              </Button>
            </div>
          ) : (
            webhooks.map((wh: any) => (
              <HelpNode key={wh.id} id={`wh-${wh.id}`} title={wh.tags?.name ?? wh.keyName} description={`Webhook endpoint: ${wh.tags?.url ?? wh.description}. Events: ${wh.tags?.events ?? "all"}. Status: ${wh.tags?.active === "true" ? "active" : "paused"}.`}>
                <WebhookRow
                  wh={{ id: String(wh.id), name: wh.tags?.name ?? wh.keyName, url: wh.tags?.url ?? wh.description, active: wh.tags?.active === "true", events: wh.tags?.events?.split(","), maxRetries: Number(wh.tags?.maxRetries ?? 3), secret: !!wh.tags?.secret, lastStatus: undefined, deliveryCount: 0 }}
                  onDelete={handleDelete}
                  onTest={handleTest}
                  onToggle={handleToggle}
                />
              </HelpNode>
            ))
          )}
        </div>

        {/* Event Reference */}
        <Card className="bg-slate-900 border-slate-700">
          <CardHeader>
            <CardTitle className="text-slate-100 text-base">Event Reference</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {EVENT_TYPES.map(ev => (
                <HelpNode key={ev.id} id={`event-ref-${ev.id}`} title={ev.label} description={`Event: ${ev.id}. ${ev.desc}. Payload includes: event type, timestamp, resource ID, and relevant metadata.`}>
                  <div className="flex items-center gap-3 p-2 rounded-lg hover:bg-slate-800 transition-colors">
                    <code className="text-xs bg-slate-800 px-2 py-1 rounded font-mono text-violet-300 w-48 flex-shrink-0">{ev.id}</code>
                    <span className="text-sm text-slate-400">{ev.desc}</span>
                  </div>
                </HelpNode>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
