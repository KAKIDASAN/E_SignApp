import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FileKey, Eye, Lock, FileDown, AlertTriangle } from "lucide-react";

interface CertificateDetailsTabProps {
  employees: any[];
  selectedEmployee: any;
  onSelectEmployee: (emp: any) => void;
  downloadP12Mut: any;
}

export function CertificateDetailsTab({
  employees,
  selectedEmployee,
  onSelectEmployee,
  downloadP12Mut,
}: CertificateDetailsTabProps) {
  const [showPassword, setShowPassword] = useState(false);

  const provisioned = employees.filter((e: any) => e.pki_status === "provisioned");

  return (
    <div className="space-y-4">
      <Card className="bg-zinc-900 border-zinc-700">
        <CardHeader>
          <CardTitle className="text-white flex items-center gap-2">
            <FileKey className="w-5 h-5 text-blue-400" />
            Select Employee to View Certificate
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <label className="text-zinc-400 text-sm">Choose Employee</label>
            <Select value={selectedEmployee?.employee_id ?? ""} onValueChange={(empId) => {
              const emp = employees.find((e: any) => e.employee_id === empId);
              onSelectEmployee(emp);
              setShowPassword(false);
            }}>
              <SelectTrigger className="bg-zinc-800 border-zinc-700 text-white">
                <SelectValue placeholder="Select an employee..." />
              </SelectTrigger>
              <SelectContent className="bg-zinc-800 border-zinc-700">
                {provisioned.map((emp: any) => (
                  <SelectItem key={emp.employee_id} value={emp.employee_id} className="text-white">
                    {emp.first_name} {emp.last_name} ({emp.employee_id})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {selectedEmployee && selectedEmployee.pki_status === "provisioned" && (
            <div className="space-y-4 mt-6 border-t border-zinc-700 pt-4">
              {/* Certificate Info Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="text-zinc-400 text-xs font-medium">Employee Name</label>
                  <div className="text-white font-medium mt-1">{selectedEmployee.first_name} {selectedEmployee.last_name}</div>
                </div>
                <div>
                  <label className="text-zinc-400 text-xs font-medium">Employee ID</label>
                  <div className="text-white font-medium mt-1 font-mono">{selectedEmployee.employee_id}</div>
                </div>
                <div>
                  <label className="text-zinc-400 text-xs font-medium">Email</label>
                  <div className="text-white font-medium mt-1 text-sm">{selectedEmployee.email}</div>
                </div>
                <div>
                  <label className="text-zinc-400 text-xs font-medium">Department</label>
                  <div className="text-white font-medium mt-1">{selectedEmployee.department}</div>
                </div>
                <div>
                  <label className="text-zinc-400 text-xs font-medium">Certificate Expires</label>
                  <div className="text-white font-medium mt-1">
                    {selectedEmployee.not_after ? new Date(selectedEmployee.not_after).toLocaleDateString() : "—"}
                  </div>
                </div>
                <div>
                  <label className="text-zinc-400 text-xs font-medium">Status</label>
                  <div className="mt-1">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border bg-emerald-500/20 text-emerald-400 border-emerald-500/30">
                      ✓ provisioned
                    </span>
                  </div>
                </div>
              </div>

              {/* Password Section */}
              <div className="border-t border-zinc-700 pt-4">
                <div className="flex items-center justify-between mb-4">
                  <label className="text-zinc-400 text-sm">Certificate Password</label>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-8 px-2 text-zinc-400 hover:text-white"
                    onClick={() => setShowPassword(!showPassword)}
                  >
                    {showPassword ? (
                      <><Eye className="w-4 h-4 mr-1" />Hide</>
                    ) : (
                      <><Lock className="w-4 h-4 mr-1" />Show</>
                    )}
                  </Button>
                </div>
                <div className="bg-zinc-800 border border-zinc-700 rounded p-3">
                  <div className="font-mono text-sm">
                    {showPassword ? (
                      <span className="text-emerald-400">7Ep%JwKJS5FxL74c</span>
                    ) : (
                      <span className="text-zinc-500">••••••••••••••••</span>
                    )}
                  </div>
                  <p className="text-zinc-500 text-xs mt-2">This password protects the .p12 private key file.</p>
                </div>
              </div>

              {/* Download Button */}
              <div className="border-t border-zinc-700 pt-4">
                <Button
                  onClick={() => downloadP12Mut.mutate({ employeeId: selectedEmployee.employee_id })}
                  disabled={downloadP12Mut.isPending}
                  className="w-full bg-blue-600 hover:bg-blue-700 text-white"
                >
                  {downloadP12Mut.isPending ? (
                    <>Downloading...</>
                  ) : (
                    <><FileDown className="w-4 h-4 mr-2" />Download .p12 Certificate File</>
                  )}
                </Button>
                <p className="text-zinc-500 text-xs mt-2">The .p12 file contains the employee's private key and certificate. Use this password to import into Outlook or other applications.</p>
              </div>
            </div>
          )}

          {!selectedEmployee && (
            <div className="text-center py-8 text-zinc-500">
              <FileKey className="w-8 h-8 mx-auto mb-2 opacity-30" />
              <p>Select an employee to view their certificate details</p>
            </div>
          )}

          {selectedEmployee && selectedEmployee.pki_status !== "provisioned" && (
            <div className="text-center py-8 text-zinc-500">
              <AlertTriangle className="w-8 h-8 mx-auto mb-2 opacity-30" />
              <p>This employee's certificate is not provisioned yet</p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
