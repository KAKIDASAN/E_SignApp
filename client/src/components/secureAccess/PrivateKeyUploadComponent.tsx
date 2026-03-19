import { useState } from "react";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";

type PrivateKeyUploadProps = {
  onKeyLoaded: (pem: string) => void;
};

export default function PrivateKeyUploadComponent({ onKeyLoaded }: PrivateKeyUploadProps) {
  const [fileName, setFileName] = useState<string>("");

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const text = await file.text();
    onKeyLoaded(text);
  };

  return (
    <div className="space-y-2">
      <Label className="text-slate-300 text-sm">Upload Private Key (.pem)</Label>
      <Input
        type="file"
        accept=".pem,.key"
        onChange={handleFileChange}
        className="bg-slate-800 border-slate-700 text-slate-200"
      />
      {fileName && (
        <p className="text-xs text-slate-500">Loaded: {fileName}</p>
      )}
    </div>
  );
}
