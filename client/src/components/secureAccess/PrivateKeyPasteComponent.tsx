import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type PrivateKeyPasteProps = {
  value: string;
  onChange: (pem: string) => void;
};

export default function PrivateKeyPasteComponent({ value, onChange }: PrivateKeyPasteProps) {
  return (
    <div className="space-y-2">
      <Label className="text-slate-300 text-sm">Paste Private Key (PEM)</Label>
      <Textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----"
        rows={8}
        className="bg-slate-800 border-slate-700 text-slate-200 font-mono"
      />
    </div>
  );
}
