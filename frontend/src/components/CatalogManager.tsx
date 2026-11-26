import React, { useState } from "react";
import { Server, Globe, ShieldCheck, CheckCircle2, XCircle, Save } from "lucide-react";
import { ChipSelector } from "./ChipSelector";

const API = "http://localhost:8000/api";

const REGIONS = ["India", "European Union", "United States", "Singapore", "United Kingdom", "UAE", "Unknown"];
const CONTROLS = ["AES-256 Encryption", "TLS 1.3", "RBAC", "MFA Enforced", "ISO 27001 Certified", "SOC 2 Type II", "Audit Logging"];
const SAFEGUARDS = ["None", "DPDP Whitelisted Country", "Standard Contractual Clauses (SCCs)", "Binding Corporate Rules (BCRs)", "Explicit Data Principal Consent"];

interface CatalogManagerProps {
  orgName: string;
  systems: any[];
  vendors: any[];
  onRefresh: () => void;
}

export const CatalogManager: React.FC<CatalogManagerProps> = ({ orgName, systems, vendors, onRefresh }) => {
  const [editingSys, setEditingSys] = useState<any | null>(null);
  const [editingVen, setEditingVen] = useState<any | null>(null);

  const saveSystem = async () => {
    if (!editingSys) return;
    await fetch(`${API}/catalogs/systems/${editingSys.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        hosting_region: editingSys.hosting_region,
        owner_dept: editingSys.owner_dept,
        security_controls: editingSys.security_controls
      })
    });
    setEditingSys(null);
    onRefresh();
  };

  const saveVendor = async () => {
    if (!editingVen) return;
    await fetch(`${API}/catalogs/vendors/${editingVen.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        country: editingVen.country,
        dpa_signed: editingVen.dpa_signed,
        transfer_safeguard: editingVen.transfer_safeguard
      })
    });
    setEditingVen(null);
    onRefresh();
  };

  return (
    <main className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 text-xs text-blue-900 flex items-center justify-between">
        <span>
          <strong>Master Asset & Vendor Registry ({orgName}):</strong> Updating a system region or vendor DPA status here automatically recalculates compliance gaps across all linked RoPA activities.
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* SYSTEMS CATALOG */}
        <div className="bg-white rounded-xl shadow border overflow-hidden">
          <div className="bg-slate-900 text-white px-4 py-3 flex items-center gap-2 text-sm font-bold">
            <Server size={16} className="text-emerald-400" /> Internal Systems & Cloud Storage ({systems.length})
          </div>
          <div className="divide-y">
            {systems.length === 0 && (
              <p className="p-6 text-xs text-slate-500 text-center">Systems appear here automatically as you add RoPA activities.</p>
            )}
            {systems.map(sys => (
              <div key={sys.id} className="p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-semibold text-sm text-slate-900">{sys.name}</div>
                    <div className="text-xs text-slate-500 flex items-center gap-2 mt-0.5">
                      <span>Region: <strong className={sys.hosting_region === "Unknown" ? "text-amber-600" : "text-slate-700"}>{sys.hosting_region}</strong></span>
                      <span>•</span>
                      <span>Dept: {sys.owner_dept}</span>
                    </div>
                  </div>
                  <button
                    onClick={() => setEditingSys({ ...sys })}
                    className="px-2.5 py-1 rounded border text-xs font-medium hover:bg-slate-100"
                  >
                    Configure
                  </button>
                </div>
                {sys.security_controls?.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {sys.security_controls.map((c: string) => (
                      <span key={c} className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px]">
                        {c}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* VENDORS CATALOG */}
        <div className="bg-white rounded-xl shadow border overflow-hidden">
          <div className="bg-slate-900 text-white px-4 py-3 flex items-center gap-2 text-sm font-bold">
            <Globe size={16} className="text-amber-400" /> Third-Party Vendors & Processors ({vendors.length})
          </div>
          <div className="divide-y">
            {vendors.length === 0 && (
              <p className="p-6 text-xs text-slate-500 text-center">Vendors appear here automatically as you add RoPA activities.</p>
            )}
            {vendors.map(ven => (
              <div key={ven.id} className="p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-semibold text-sm text-slate-900 flex items-center gap-2">
                      {ven.name}
                      {ven.dpa_signed ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px]">
                          <CheckCircle2 size={11} /> DPA Signed
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-100 text-red-800 text-[11px]">
                          <XCircle size={11} /> No DPA
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      Jurisdiction: <strong>{ven.country}</strong> • Safeguard: <strong>{ven.transfer_safeguard || "None"}</strong>
                    </div>
                  </div>
                  <button
                    onClick={() => setEditingVen({ ...ven })}
                    className="px-2.5 py-1 rounded border text-xs font-medium hover:bg-slate-100"
                  >
                    Configure
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* System Configuration Modal */}
      {editingSys && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl max-w-lg w-full p-6 shadow-xl space-y-4">
            <h3 className="text-base font-bold flex items-center gap-2">
              <ShieldCheck size={18} className="text-blue-600" /> Configure System: {editingSys.name}
            </h3>
            <ChipSelector
              label="Hosting Region / Data Residency"
              options={REGIONS}
              selected={[editingSys.hosting_region]}
              onChange={vals => setEditingSys({ ...editingSys, hosting_region: vals[0] || "India" })}
              multi={false}
            />
            <ChipSelector
              label="Technical & Organizational Measures (TOMs)"
              options={CONTROLS}
              selected={editingSys.security_controls || []}
              onChange={vals => setEditingSys({ ...editingSys, security_controls: vals })}
            />
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setEditingSys(null)} className="px-4 py-1.5 rounded border text-sm">Cancel</button>
              <button onClick={saveSystem} className="px-4 py-1.5 rounded bg-blue-600 text-white text-sm flex items-center gap-1.5">
                <Save size={14} /> Save & Re-Evaluate RoPA
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Vendor Configuration Modal */}
      {editingVen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl max-w-lg w-full p-6 shadow-xl space-y-4">
            <h3 className="text-base font-bold flex items-center gap-2">
              <Globe size={18} className="text-amber-600" /> Configure Vendor: {editingVen.name}
            </h3>
            <ChipSelector
              label="Vendor Processing Country"
              options={REGIONS}
              selected={[editingVen.country]}
              onChange={vals => setEditingVen({ ...editingVen, country: vals[0] || "India" })}
              multi={false}
            />
            <label className="flex items-center gap-2 text-sm bg-slate-50 p-3 rounded-lg border cursor-pointer">
              <input
                type="checkbox"
                checked={editingVen.dpa_signed}
                onChange={e => setEditingVen({ ...editingVen, dpa_signed: e.target.checked })}
              />
              <span className="font-medium">Signed Data Processing Agreement (DPA) on File</span>
            </label>
            <ChipSelector
              label="Cross-Border Transfer Safeguard"
              options={SAFEGUARDS}
              selected={[editingVen.transfer_safeguard || "None"]}
              onChange={vals => setEditingVen({ ...editingVen, transfer_safeguard: vals[0] || "None" })}
              multi={false}
            />
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setEditingVen(null)} className="px-4 py-1.5 rounded border text-sm">Cancel</button>
              <button onClick={saveVendor} className="px-4 py-1.5 rounded bg-blue-600 text-white text-sm flex items-center gap-1.5">
                <Save size={14} /> Save & Re-Evaluate RoPA
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
};