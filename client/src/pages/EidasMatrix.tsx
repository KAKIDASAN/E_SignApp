import { useState } from "react";
import { trpc } from "@/lib/trpc";
import DashboardLayout from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Globe, CheckCircle2, XCircle, AlertCircle, RefreshCw } from "lucide-react";

const EIDAS_LEVELS = ["QES", "AdES", "SES"] as const;
const COUNTRIES = [
  { code: "DE", name: "Germany" }, { code: "FR", name: "France" }, { code: "IT", name: "Italy" },
  { code: "ES", name: "Spain" }, { code: "NL", name: "Netherlands" }, { code: "BE", name: "Belgium" },
  { code: "PL", name: "Poland" }, { code: "SE", name: "Sweden" }, { code: "AT", name: "Austria" },
  { code: "PT", name: "Portugal" }, { code: "CZ", name: "Czech Republic" }, { code: "HU", name: "Hungary" },
  { code: "RO", name: "Romania" }, { code: "GR", name: "Greece" }, { code: "DK", name: "Denmark" },
  { code: "FI", name: "Finland" }, { code: "SK", name: "Slovakia" }, { code: "HR", name: "Croatia" },
  { code: "BG", name: "Bulgaria" }, { code: "LT", name: "Lithuania" }, { code: "LV", name: "Latvia" },
  { code: "EE", name: "Estonia" }, { code: "SI", name: "Slovenia" }, { code: "CY", name: "Cyprus" },
  { code: "LU", name: "Luxembourg" }, { code: "MT", name: "Malta" }, { code: "IE", name: "Ireland" },
];

const statusIcon = {
  supported: <CheckCircle2 className="h-4 w-4 text-green-400" />,
  partial: <AlertCircle className="h-4 w-4 text-yellow-400" />,
  unsupported: <XCircle className="h-4 w-4 text-red-400" />,
};

export default function EidasMatrix() {
  const [editing, setEditing] = useState<{ country: string; level: string } | null>(null);
  const { data: matrix = [], refetch } = trpc.eidas.list.useQuery();

  const upsertMutation = trpc.eidas.upsert.useMutation({
    onSuccess: () => { toast.success("eIDAS status updated"); setEditing(null); refetch(); },
    onError: (e: { message: string }) => toast.error(e.message),
  });

  const getStatus = (countryCode: string, level: string): string => {
    const entry = (matrix as any[]).find((m: any) => m.countryCode === countryCode && m.signatureLevel === level);
    return entry?.status ?? "unsupported";
  };

  const cycleStatus = (countryCode: string, level: string) => {
    const current = getStatus(countryCode, level);
    const next = current === "supported" ? "partial" : current === "partial" ? "unsupported" : "supported";
    upsertMutation.mutate({ country: countryCode, level, status: next });
  };

  return (
    <DashboardLayout>
      <div className="p-6 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
              <Globe className="h-6 w-6 text-primary" /> eIDAS 2.0 Compliance Matrix
            </h1>
            <p className="text-muted-foreground mt-1">Track eIDAS signature level support across EU member states</p>
          </div>
          <Button variant="outline" size="sm" onClick={() => refetch()}><RefreshCw className="h-4 w-4 mr-2" />Refresh</Button>
        </div>

        <div className="grid grid-cols-3 gap-4">
          {EIDAS_LEVELS.map(level => {
            const supported = COUNTRIES.filter(c => getStatus(c.code, level) === "supported").length;
            return (
              <Card key={level}>
                <CardContent className="pt-6">
                  <div className="text-2xl font-bold text-green-400">{supported}/{COUNTRIES.length}</div>
                  <div className="text-sm text-muted-foreground">{level} Supported</div>
                </CardContent>
              </Card>
            );
          })}
        </div>

        <div className="flex gap-4 text-sm">
          <div className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-green-400" /> Fully Supported</div>
          <div className="flex items-center gap-2"><AlertCircle className="h-4 w-4 text-yellow-400" /> Partial Support</div>
          <div className="flex items-center gap-2"><XCircle className="h-4 w-4 text-red-400" /> Not Supported</div>
          <div className="text-muted-foreground ml-2">Click any cell to cycle status</div>
        </div>

        <Card>
          <CardHeader><CardTitle>EU Member State Compliance Matrix</CardTitle></CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b">
                    <th className="text-left py-3 px-4 font-medium text-muted-foreground">Country</th>
                    {EIDAS_LEVELS.map(level => (
                      <th key={level} className="text-center py-3 px-4 font-medium text-muted-foreground">{level}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {COUNTRIES.map(country => (
                    <tr key={country.code} className="border-b hover:bg-accent/20 transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className="text-xs w-8 justify-center">{country.code}</Badge>
                          <span>{country.name}</span>
                        </div>
                      </td>
                      {EIDAS_LEVELS.map(level => {
                        const status = getStatus(country.code, level);
                        return (
                          <td key={level} className="py-3 px-4 text-center">
                            <button
                              onClick={() => cycleStatus(country.code, level)}
                              className="inline-flex items-center justify-center h-8 w-8 rounded hover:bg-accent/50 transition-colors"
                              title={`${country.name} - ${level}: ${status}. Click to change.`}
                            >
                              {statusIcon[status as keyof typeof statusIcon] ?? statusIcon.unsupported}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
