import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Bell, Mail, MessageSquare, RefreshCw, Send, CheckCircle, XCircle, Clock } from "lucide-react";

const CHANNEL_ICONS: Record<string, any> = { email: Mail, sms: MessageSquare };

const STATUS_COLORS: Record<string, string> = {
  sent: "bg-green-100 text-green-700",
  failed: "bg-red-100 text-red-700",
  pending: "bg-yellow-100 text-yellow-700",
};

export default function AlertConfig() {
  
  const [tab, setTab] = useState("events");
  const [editTemplate, setEditTemplate] = useState<any>(null);
  const [testDialog, setTestDialog] = useState<any>(null);
  const [testEmail, setTestEmail] = useState("");
  const [testPhone, setTestPhone] = useState("");

  const { data: events, refetch: refetchEvents } = trpc.alerts.getEvents.useQuery();
  const { data: templates, refetch: refetchTemplates } = trpc.alerts.getTemplates.useQuery({});
  const { data: deliveryLog } = trpc.alerts.getDeliveryLog.useQuery({});

  const updateEvent = trpc.alerts.updateEvent.useMutation({
    onSuccess: () => refetchEvents(),
    onError: (e) => toast.error("Error: " + e.message),
  });

  const upsertTemplate = trpc.alerts.upsertTemplate.useMutation({
    onSuccess: () => { refetchTemplates(); setEditTemplate(null); toast.success("Template saved"); },
    onError: (e) => toast.error("Error: " + e.message),
  });

  const testFire = trpc.alerts.testFire.useMutation({
    onSuccess: () => { setTestDialog(null); toast.success("Test alert fired"); },
    onError: (e) => toast.error("Error: " + e.message),
  });

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-6 py-4 border-b">
        <div className="flex items-center gap-3">
          <Bell className="h-6 w-6 text-primary" />
          <div>
            <h1 className="text-xl font-semibold">Alert Engine</h1>
            <p className="text-sm text-muted-foreground">Configure SMS and email alerts for positive and negative events</p>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={() => { refetchEvents(); refetchTemplates(); }}>
          <RefreshCw className="h-4 w-4 mr-1" /> Refresh
        </Button>
      </div>

      <Tabs value={tab} onValueChange={setTab} className="flex-1 flex flex-col overflow-hidden">
        <TabsList className="mx-6 mt-4 w-fit">
          <TabsTrigger value="events"><Bell className="h-4 w-4 mr-1" />Events</TabsTrigger>
          <TabsTrigger value="templates"><Mail className="h-4 w-4 mr-1" />Templates</TabsTrigger>
          <TabsTrigger value="delivery"><CheckCircle className="h-4 w-4 mr-1" />Delivery Log</TabsTrigger>
        </TabsList>

        {/* Events */}
        <TabsContent value="events" className="flex-1 overflow-auto px-6 pb-4">
          <p className="text-sm text-muted-foreground mt-3 mb-4">
            Enable or disable alerts for each event type. Positive events (green) fire on success; negative events (red) fire on failure or breach.
          </p>
          <div className="space-y-2">
            {!events?.length && (
              <div className="text-center py-12 text-muted-foreground">
                <Bell className="h-12 w-12 mx-auto mb-3 opacity-30" />
                <p>No alert events configured.</p>
              </div>
            )}
            {events?.map((ev: any) => (
              <Card key={ev.code}>
                <CardContent className="flex items-center gap-4 py-3">
                  <div className={`w-2 h-10 rounded-full flex-shrink-0 ${ev.sentiment === "positive" ? "bg-green-500" : "bg-red-500"}`} />
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-sm">{ev.label}</div>
                    <div className="text-xs text-muted-foreground">{ev.code} · {ev.category}</div>
                    <div className="flex gap-1 mt-1">
                      {ev.channels?.split(",").map((ch: string) => {
                        const Icon = CHANNEL_ICONS[ch.trim()] ?? Bell;
                        return <Badge key={ch} variant="outline" className="text-xs gap-1"><Icon className="h-3 w-3" />{ch.trim()}</Badge>;
                      })}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <Switch
                      checked={!!ev.enabled}
                      onCheckedChange={(v) => updateEvent.mutate({ eventCode: ev.code, enabled: v })}
                    />
                    <Button size="sm" variant="outline" onClick={() => setTestDialog(ev)}>
                      <Send className="h-3 w-3 mr-1" /> Test
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        {/* Templates */}
        <TabsContent value="templates" className="flex-1 overflow-auto px-6 pb-4">
          <p className="text-sm text-muted-foreground mt-3 mb-4">
            Edit email and SMS templates. Use <code className="bg-muted px-1 rounded">{"{{variable}}"}</code> placeholders for dynamic content.
          </p>
          <div className="space-y-2">
            {!templates?.length && (
              <div className="text-center py-12 text-muted-foreground">
                <Mail className="h-12 w-12 mx-auto mb-3 opacity-30" />
                <p>No templates configured.</p>
              </div>
            )}
            {templates?.map((t: any) => (
              <Card key={`${t.eventCode}-${t.channel}`} className="cursor-pointer hover:shadow-md transition-shadow"
                onClick={() => setEditTemplate({ ...t })}>
                <CardContent className="flex items-center gap-4 py-3">
                  {t.channel === "email" ? <Mail className="h-5 w-5 text-blue-500" /> : <MessageSquare className="h-5 w-5 text-green-500" />}
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-sm">{t.eventCode} — {t.channel}</div>
                    {t.subject && <div className="text-xs text-muted-foreground">Subject: {t.subject}</div>}
                    <div className="text-xs text-muted-foreground truncate mt-0.5">{t.bodyTemplate?.substring(0, 80)}…</div>
                  </div>
                  <Badge variant="outline">{t.language ?? "en"}</Badge>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        {/* Delivery Log */}
        <TabsContent value="delivery" className="flex-1 overflow-auto px-6 pb-4">
          <div className="space-y-1 mt-3">
            {!deliveryLog?.length && (
              <div className="text-center py-12 text-muted-foreground">
                <Clock className="h-12 w-12 mx-auto mb-3 opacity-30" />
                <p>No delivery records yet.</p>
              </div>
            )}
            {deliveryLog?.map((d: any) => (
              <div key={d.id} className="flex items-center gap-3 py-2 px-4 border rounded-lg text-sm hover:bg-muted/30">
                <div className="text-xs text-muted-foreground w-36 flex-shrink-0">
                  {new Date(d.sentAt).toLocaleString()}
                </div>
                <Badge className={STATUS_COLORS[d.status] ?? "bg-gray-100 text-gray-700"}>{d.status}</Badge>
                <div className="flex-1 min-w-0">
                  <span className="font-medium">{d.eventCode}</span>
                  <span className="text-muted-foreground"> → {d.recipient}</span>
                </div>
                <Badge variant="outline" className="text-xs">{d.channel}</Badge>
                {d.errorMessage && (
                  <span className="text-xs text-red-600 truncate max-w-32">{d.errorMessage}</span>
                )}
              </div>
            ))}
          </div>
        </TabsContent>
      </Tabs>

      {/* Edit Template Dialog */}
      <Dialog open={!!editTemplate} onOpenChange={(o) => !o && setEditTemplate(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>Edit Alert Template</DialogTitle></DialogHeader>
          {editTemplate && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label>Event Code</Label>
                  <Input value={editTemplate.eventCode} readOnly className="bg-muted" />
                </div>
                <div>
                  <Label>Channel</Label>
                  <Input value={editTemplate.channel} readOnly className="bg-muted" />
                </div>
              </div>
              {editTemplate.channel === "email" && (
                <div>
                  <Label>Subject</Label>
                  <Input value={editTemplate.subject ?? ""} onChange={(e) => setEditTemplate((t: any) => ({ ...t, subject: e.target.value }))} />
                </div>
              )}
              <div>
                <Label>Body Template</Label>
                <Textarea value={editTemplate.bodyTemplate ?? ""} rows={8}
                  onChange={(e) => setEditTemplate((t: any) => ({ ...t, bodyTemplate: e.target.value }))} />
                <p className="text-xs text-muted-foreground mt-1">
                  Available variables: <code>{"{{entityId}}"}</code>, <code>{"{{actorName}}"}</code>, <code>{"{{timestamp}}"}</code>, <code>{"{{dueAt}}"}</code>, <code>{"{{entityType}}"}</code>
                </p>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditTemplate(null)}>Cancel</Button>
            <Button onClick={() => editTemplate && upsertTemplate.mutate({
              eventCode: editTemplate.eventCode,
              channel: editTemplate.channel,
              subject: editTemplate.subject,
              bodyTemplate: editTemplate.bodyTemplate,
            })} disabled={upsertTemplate.isPending}>
              {upsertTemplate.isPending ? "Saving…" : "Save Template"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Test Fire Dialog */}
      <Dialog open={!!testDialog} onOpenChange={(o) => !o && setTestDialog(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Test Alert: {testDialog?.label}</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Recipient Email (optional)</Label>
              <Input value={testEmail} onChange={(e) => setTestEmail(e.target.value)} placeholder="test@example.com" />
            </div>
            <div>
              <Label>Recipient Phone (optional)</Label>
              <Input value={testPhone} onChange={(e) => setTestPhone(e.target.value)} placeholder="+1234567890" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTestDialog(null)}>Cancel</Button>
            <Button onClick={() => testDialog && testFire.mutate({
              eventCode: testDialog.code,
              recipientEmail: testEmail || undefined,
              recipientPhone: testPhone || undefined,
            })} disabled={testFire.isPending}>
              {testFire.isPending ? "Firing…" : "Fire Test Alert"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
