import React, { useEffect, useState } from "react";
import { ReactFlow, Background, Controls } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  Download, Upload, PlusCircle, AlertTriangle, CheckCircle,
  ShieldAlert, Building2, Users, FolderPlus, Pencil, Trash2,
  Copy, Search, Server, Stamp, FileSpreadsheet, History, Printer, Network, ShieldCheck
} from "lucide-react";
import { ChipSelector } from "./components/ChipSelector";
import { CatalogManager } from "./components/CatalogManager";

const API = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000/api";

const TARGET_FIELDS = [
  "Sub_Group", "Process_Name", "Department", "Process_Owner", "Purpose",
  "Lawful_Basis", "Notice_ID", "Data_Principals", "Data_Elements",
  "Systems_Used", "Vendors_Used", "Retention_Period"
];

const PRESETS = {
  departments: [
    "HR & People", "Finance & Payroll", "Sales & CRM", "Marketing",
    "IT & Security", "Legal & Compliance", "Operations", "Customer Support"
  ],
  purposes: [
    "Employee Onboarding & KYC", "Payroll & Tax Compliance", "Client Onboarding & KYC",
    "Order Fulfillment & Billing", "Customer Support & Ticketing", "Direct Marketing & Campaigns",
    "Vendor Due Diligence & Payouts", "IT Access & Security Monitoring"
  ],
  dataPrincipals: [
    "Customers / Clients", "Employees", "Job Applicants", "Vendors / Contractors",
    "Minors (Under 18)", "Website Visitors", "Business Partners"
  ],
  dataElementsIdentity: [
    "Full Name", "Aadhaar Number", "PAN Card", "Passport",
    "Voter ID", "Driving License", "Date of Birth", "Photograph"
  ],
  dataElementsContact: [
    "Email Address", "Phone Number", "Residential Address",
    "IP Address", "GPS / Device Location"
  ],
  dataElementsFinancial: [
    "Bank Account & IFSC", "UPI ID", "Credit / Debit Card",
    "Salary & Payslips", "GSTIN", "Tax / Form 16"
  ],
  dataElementsSensitive: [
    "Biometric Data", "Health / Medical Records",
    "Background Check / Police Verification", "Login Credentials / Password"
  ],
  systems: [
    "AWS Mumbai", "Azure Central India", "SAP HR / SuccessFactors",
    "Salesforce CRM", "Zoho Books / Tally", "Google Workspace",
    "Microsoft 365", "Active Directory / Okta", "Internal PostgreSQL DB"
  ],
  vendors: [
    "Razorpay", "PayU", "AWS SES / SendGrid", "Twilio / Gupshup",
    "Digio / Karza (KYC)", "DocuSign", "Workday", "Freshdesk"
  ],
  retentionPeriods: [
    "30 Days", "90 Days", "1 Year", "3 Years", "5 Years",
    "7 Years (Statutory Tax/HR)", "8 Years (RBI / PMLA Mandate)", "Duration of Contract + 1 Year"
  ],
  deletionTriggers: [
    "Automated Scheduled Purge", "End of Employment", "End of Client Contract",
    "Upon Consent Withdrawal", "Account Closure Request", "Manual DPO Review"
  ],
  rightsMechanisms: [
    "Self-Service Privacy Portal",
    "Automated Consent Manager API",
    "DPO Grievance Email Desk",
    "HRMS Employee Self-Service Ticket",
    "Customer Support Privacy Workflow",
    "Not Defined"
  ],
  mitigatingControls: [
    "Encryption at Rest (AES-256)",
    "TLS 1.3 Encryption in Transit",
    "Role-Based Access Control (RBAC)",
    "Data Masking / Tokenization",
    "Verifiable Parental Consent Gate",
    "Automated Retention Purge",
    "SOC 2 Type II / ISO 27001 Vendor Audit"
  ]
};

const getDefaultForm = (subGroup = "Clients") => ({
  sub_group: subGroup,
  process_name: "",
  department: ["IT & Security"],
  process_owner: "",
  purpose: ["Client Onboarding & KYC"],
  lawful_basis: "Consent",
  notice_id: "",
  data_principals: ["Customers / Clients"],
  data_elements: ["Full Name", "Email Address", "Phone Number"],
  systems_used: ["AWS Mumbai"],
  vendors_used: [] as string[],
  retention_period: ["7 Years (Statutory Tax/HR)"],
  deletion_trigger: ["End of Client Contract"],
  automated_profiling: false
});

function previewCompliance(form: any, catalogs: { systems: any[]; vendors: any[] }) {
  const gaps: string[] = [];
  let risk = "Low";
  let dpiaRequired = false;

  const highRiskElements = [
    "Aadhaar Number", "PAN Card", "Passport", "Biometric Data",
    "Health / Medical Records", "Bank Account & IFSC", "Credit / Debit Card"
  ];
  const hasSensitive = form.data_elements.some((el: string) => highRiskElements.includes(el));
  const hasMinors = form.data_principals.includes("Minors (Under 18)");

  if (hasSensitive || hasMinors) {
    risk = "High";
    dpiaRequired = true;
  }
  if (hasMinors && hasSensitive) {
    risk = "Critical";
  }
  if (form.automated_profiling) {
    dpiaRequired = true;
    if (risk === "Low") risk = "Medium";
  }

  if (form.lawful_basis.startsWith("Consent") && !form.notice_id.trim()) {
    gaps.push("Consent selected without a Privacy Notice ID (DPDP Sec. 5 / GDPR Art. 13).");
  }
  if (hasMinors && form.lawful_basis !== "Consent") {
    gaps.push("Processing Minors' data requires verifiable parental Consent (DPDP Sec. 9).");
  }
  if (form.data_elements.length === 0) {
    gaps.push("No data elements selected.");
  }

  form.vendors_used.forEach((vName: string) => {
    const ven = catalogs.vendors.find((v: any) => v.name === vName);
    if (!ven) {
      gaps.push(`Vendor '${vName}' is new—configure DPA & region in Catalogs after saving.`);
    } else if (!ven.dpa_signed) {
      gaps.push(`Vendor '${vName}' has no signed DPA on file.`);
    }
  });

  return { risk, dpiaRequired, gaps };
}

export default function App() {
  const [orgs, setOrgs] = useState<any[]>([]);
  const [activeOrg, setActiveOrg] = useState<any | null>(null);
  const [activeSubGroup, setActiveSubGroup] = useState<string>("All");

  const [activities, setActivities] = useState<any[]>([]);
  const [catalogs, setCatalogs] = useState<{ systems: any[]; vendors: any[] }>({ systems: [], vendors: [] });
  const [selected, setSelected] = useState<any | null>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [lineageMode, setLineageMode] = useState<"single" | "aggregate">("single");
  const [aggregateLineage, setAggregateLineage] = useState<{ nodes: any[]; edges: any[] }>({ nodes: [], edges: [] });
  const [dpiaForm, setDpiaForm] = useState({
  dpia_status: "Not Started",
  mitigating_controls: [] as string[],
  dpia_notes: ""
});
  const [tab, setTab] = useState<"dashboard" | "wizard" | "catalogs">("dashboard");
  const [step, setStep] = useState(1);

  const [searchQuery, setSearchQuery] = useState("");
  const [kpiFilter, setKpiFilter] = useState<"ALL" | "HIGH_RISK" | "DPIA" | "CROSS_BORDER" | "APPROVED">("ALL");
  const [editingActivity, setEditingActivity] = useState<any | null>(null);

  const [showOrgModal, setShowOrgModal] = useState(false);
  const [newOrg, setNewOrg] = useState({ name: "", industry: "IT & Consulting", home_jurisdiction: "India" });
  const [showSubGroupModal, setShowSubGroupModal] = useState(false);
  const [newSubGroup, setNewSubGroup] = useState("");

  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [excelCols, setExcelCols] = useState<string[]>([]);
  const [colMap, setColMap] = useState<Record<string, string>>({});

  const [form, setForm] = useState(getDefaultForm("Clients"));

  const loadOrgs = async () => {
    const res = await fetch(`${API}/organizations`);
    const data = await res.json();
    setOrgs(data);
    if (data.length > 0 && !activeOrg) {
      setActiveOrg(data[0]);
    } else if (activeOrg) {
      const updated = data.find((o: any) => o.id === activeOrg.id);
      if (updated) setActiveOrg(updated);
    }
  };

  const loadOrgData = async (orgId: number, sg: string, keepSelectedId?: number) => {
    const sgQuery = sg !== "All" ? `&sub_group=${encodeURIComponent(sg)}` : "";
    const [actRes, catRes] = await Promise.all([
      fetch(`${API}/activities?org_id=${orgId}${sgQuery}`),
      fetch(`${API}/catalogs?org_id=${orgId}`)
    ]);
    const actData = await actRes.json();
    const catData = await catRes.json();
    setActivities(actData);
    setCatalogs(catData);
    if (keepSelectedId) {
      const match = actData.find((a: any) => a.id === keepSelectedId);
      setSelected(match || actData[0] || null);
    } else {
      setSelected(actData.length > 0 ? actData[0] : null);
    }
  };

  useEffect(() => { loadOrgs(); }, []);

  useEffect(() => {
    if (activeOrg) {
      loadOrgData(activeOrg.id, activeSubGroup);
      if (!editingActivity) {
        setForm(f => ({
          ...f,
          sub_group: activeSubGroup !== "All" ? activeSubGroup : (activeOrg.sub_groups?.[0] || "Clients")
        }));
      }
    }
  }, [activeOrg, activeSubGroup]);

  useEffect(() => {
  if (!selected?.id) {
    setHistory([]);
    return;
  }
  setDpiaForm({
    dpia_status: selected.dpia_status || "Not Started",
    mitigating_controls: selected.mitigating_controls || [],
    dpia_notes: selected.dpia_notes || ""
  });
  fetch(`${API}/activities/${selected.id}/history`)
    .then(res => res.json())
    .then(data => setHistory(Array.isArray(data) ? data : []))
    .catch(() => setHistory([]));
}, [selected]);

  useEffect(() => {
  if (!activeOrg || lineageMode !== "aggregate") return;
  fetch(`${API}/lineage/aggregate?org_id=${activeOrg.id}&sub_group=${encodeURIComponent(activeSubGroup)}`)
    .then(res => res.json())
    .then(data => setAggregateLineage(data))
    .catch(() => setAggregateLineage({ nodes: [], edges: [] }));
}, [activeOrg, activeSubGroup, activities, lineageMode]);

  const startNewActivity = () => {
    setEditingActivity(null);
    const defaultSg = activeSubGroup !== "All" ? activeSubGroup : (activeOrg?.sub_groups?.[0] || "Clients");
    setForm(getDefaultForm(defaultSg));
    setStep(1);
    setTab("wizard");
  };

  const startEditActivity = (act: any, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setEditingActivity(act);
    setForm({
      sub_group: act.sub_group || "Clients",
      process_name: act.process_name || "",
      department: act.department ? [act.department] : [],
      process_owner: act.process_owner || "",
      purpose: act.purpose ? [act.purpose] : [],
      lawful_basis: act.lawful_basis || "Consent",
      notice_id: act.notice_id || "",
      data_principals: act.data_principals || [],
      data_elements: act.data_elements || [],
      systems_used: act.systems_used || [],
      vendors_used: act.vendors_used || [],
      retention_period: act.retention_period ? [act.retention_period] : [],
      deletion_trigger: act.deletion_trigger ? [act.deletion_trigger] : ["Manual DPO Review"],
      automated_profiling: Boolean(act.automated_profiling)
    });
    setStep(1);
    setTab("wizard");
  };

  const handleCloneActivity = async (act: any, e: React.MouseEvent) => {
    e.stopPropagation();
    const res = await fetch(`${API}/activities/${act.id}/clone`, { method: "POST" });
    const data = await res.json();
    if (activeOrg) loadOrgData(activeOrg.id, activeSubGroup, data.id);
  };

  const handleApproveActivity = async (act: any) => {
    await fetch(`${API}/activities/${act.id}/approve`, { method: "POST" });
    if (activeOrg) loadOrgData(activeOrg.id, activeSubGroup, act.id);
  };

  const handleSaveDpia = async () => {
    if (!selected || !activeOrg) return;
    await fetch(`${API}/activities/${selected.id}/dpia`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(dpiaForm)
    });
    loadOrgData(activeOrg.id, activeSubGroup, selected.id);
  };

  const handleDeleteActivity = async (act: any, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!window.confirm(`Delete "${act.process_name}" (${act.activity_code})?`)) return;
    await fetch(`${API}/activities/${act.id}`, { method: "DELETE" });
    if (activeOrg) loadOrgData(activeOrg.id, activeSubGroup);
  };

  const handleCreateOrg = async () => {
    if (!newOrg.name.trim()) return;
    const res = await fetch(`${API}/organizations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newOrg)
    });
    if (res.ok) {
      const created = await res.json();
      setShowOrgModal(false);
      setNewOrg({ name: "", industry: "IT & Consulting", home_jurisdiction: "India" });
      await loadOrgs();
      setActiveOrg({ ...created, industry: newOrg.industry, home_jurisdiction: newOrg.home_jurisdiction });
      setActiveSubGroup("All");
    }
  };

  const handleDeleteOrg = async () => {
    if (!activeOrg) return;
    if (orgs.length <= 1) {
      alert("At least one organization must remain in the workspace.");
      return;
    }
    const confirmed = window.confirm(
      `Delete tenant "${activeOrg.name}" and ALL its processing activities, systems, vendors, and audit logs? This cannot be undone.`
    );
    if (!confirmed) return;

    const res = await fetch(`${API}/organizations/${activeOrg.id}`, {
      method: "DELETE"
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: "Failed to delete tenant" }));
      alert(err.detail || "Failed to delete tenant");
      return;
    }

    const updatedOrgs = orgs.filter(o => o.id !== activeOrg.id);
    setOrgs(updatedOrgs);
    if (updatedOrgs.length > 0) {
      setActiveOrg(updatedOrgs[0]);
      setActiveSubGroup("All");
    }
  };

  const handleAddSubGroup = async () => {
    if (!activeOrg || !newSubGroup.trim()) return;
    await fetch(`${API}/organizations/${activeOrg.id}/sub-groups`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sub_group: newSubGroup.trim() })
    });
    setNewSubGroup("");
    setShowSubGroupModal(false);
    loadOrgs();
  };

  const handleWizardSubmit = async () => {
    if (!activeOrg) return;
    const selectedPurpose = form.purpose[0] || "Operational Processing";
    const basePayload = {
      sub_group: form.sub_group,
      process_name: form.process_name.trim() || selectedPurpose,
      department: form.department[0] || "General",
      process_owner: form.process_owner.trim() || "Unassigned",
      purpose: selectedPurpose,
      lawful_basis: form.lawful_basis,
      notice_id: form.notice_id.trim(),
      data_principals: form.data_principals,
      data_elements: form.data_elements,
      systems_used: form.systems_used,
      vendors_used: form.vendors_used,
      retention_period: form.retention_period[0] || "Not Defined",
      deletion_trigger: form.deletion_trigger[0] || "Manual DPO Review",
      automated_profiling: form.automated_profiling
    };

    let savedId: number | undefined;
    if (editingActivity) {
      const res = await fetch(`${API}/activities/${editingActivity.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(basePayload)
      });
      const data = await res.json();
      savedId = data.id;
    } else {
      const res = await fetch(`${API}/activities`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...basePayload, organization_id: activeOrg.id })
      });
      const data = await res.json();
      savedId = data.id;
    }

    setEditingActivity(null);
    setTab("dashboard");
    setStep(1);
    loadOrgData(activeOrg.id, activeSubGroup, savedId);
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeOrg) return;
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch(`${API}/excel/inspect-headers`, { method: "POST", body: fd });
    const info = await res.json();

    const autoMap: Record<string, string> = {};
    info.columns.forEach((col: string) => {
      if (TARGET_FIELDS.includes(col)) autoMap[col] = col;
    });

    if (Object.keys(autoMap).length >= 3) {
      await executeExcelImport(file, autoMap);
    } else {
      setPendingFile(file);
      setExcelCols(info.columns);
      setColMap(autoMap);
    }
    e.target.value = "";
  };

  const executeExcelImport = async (file: File, mapping: Record<string, string>) => {
    if (!activeOrg) return;
    const fd = new FormData();
    fd.append("file", file);
    fd.append("org_id", String(activeOrg.id));
    fd.append("default_sub_group", activeSubGroup !== "All" ? activeSubGroup : "Clients");
    fd.append("column_map", JSON.stringify(mapping));
    await fetch(`${API}/excel/import`, { method: "POST", body: fd });
    setPendingFile(null);
    loadOrgData(activeOrg.id, activeSubGroup);
  };

  const filteredActivities = activities.filter(act => {
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      !q ||
      act.process_name.toLowerCase().includes(q) ||
      act.activity_code.toLowerCase().includes(q) ||
      act.department.toLowerCase().includes(q) ||
      (act.data_elements || []).some((el: string) => el.toLowerCase().includes(q));

    if (!matchesSearch) return false;
    if (kpiFilter === "HIGH_RISK") return act.risk_score === "High" || act.risk_score === "Critical";
    if (kpiFilter === "DPIA") return Boolean(act.dpia_required);
    if (kpiFilter === "CROSS_BORDER") return Boolean(act.cross_border_transfer);
    if (kpiFilter === "APPROVED") return act.status === "Approved";
    return true;
  });

  const subGroupsList: string[] = activeOrg?.sub_groups || ["Clients", "Employees", "Vendors"];
  const allSystemOptions = Array.from(new Set([...PRESETS.systems, ...catalogs.systems.map(s => s.name)]));
  const allVendorOptions = Array.from(new Set([...PRESETS.vendors, ...catalogs.vendors.map(v => v.name)]));
  const liveEval = previewCompliance(form, catalogs);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans">
      {/* Top Tenant & Navigation Bar */}
      <header className="bg-slate-900 text-white px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div>
            <h1 className="text-lg font-bold tracking-tight">Enterprise RoPA & Privacy Lineage</h1>
            <p className="text-xs text-slate-400">Multi-Tenant • Stakeholder Registers • DPDP / ISO 27701</p>
          </div>

          <div className="flex items-center gap-2 bg-slate-800 px-3 py-1.5 rounded-lg border border-slate-700">
            <Building2 size={16} className="text-blue-400" />
            <select
              className="bg-transparent text-sm font-medium focus:outline-none"
              value={activeOrg?.id || ""}
              onChange={e => {
                const found = orgs.find(o => o.id === Number(e.target.value));
                if (found) {
                  setActiveOrg(found);
                  setActiveSubGroup("All");
                  setKpiFilter("ALL");
                }
              }}
            >
              {orgs.map(o => (
                <option key={o.id} value={o.id} className="text-slate-900">
                  {o.name} ({o.home_jurisdiction})
                </option>
              ))}
            </select>
            <button
              onClick={() => setShowOrgModal(true)}
              className="text-xs bg-blue-600 hover:bg-blue-500 px-2 py-0.5 rounded ml-1"
            >
              + Org
            </button>

            {orgs.length > 1 && activeOrg && (
  <button
    type="button"
    onClick={handleDeleteOrg}
    title={`Delete ${activeOrg.name}`}
    className="px-2 py-1 rounded bg-red-950/70 hover:bg-red-700 text-red-200 hover:text-white text-xs font-medium flex items-center gap-1 border border-red-800/70 transition"
  >
    <Trash2 size={13} />
  </button>
)}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => { setEditingActivity(null); setTab("dashboard"); }}
            className={`px-3 py-1.5 rounded text-sm ${tab === "dashboard" ? "bg-blue-600" : "bg-slate-800 hover:bg-slate-700"}`}
          >
            Register ({activities.length})
          </button>
          <button
            onClick={() => setTab("catalogs")}
            className={`px-3 py-1.5 rounded text-sm flex items-center gap-1.5 ${tab === "catalogs" ? "bg-blue-600" : "bg-slate-800 hover:bg-slate-700"}`}
          >
            <Server size={15} /> Catalogs ({catalogs.systems.length + catalogs.vendors.length})
          </button>
          <button
            onClick={startNewActivity}
            className="px-3 py-1.5 rounded text-sm bg-emerald-600 hover:bg-emerald-500 flex items-center gap-1.5"
          >
            <PlusCircle size={16} /> New Activity
          </button>
          <a
            href={`${API}/excel/template`}
            className="px-3 py-1.5 rounded text-sm bg-slate-800 hover:bg-slate-700 flex items-center gap-1.5"
            title="Download blank Excel template with sample row"
          >
            <FileSpreadsheet size={15} /> Template
          </a>
          <label className="px-3 py-1.5 rounded text-sm bg-slate-800 hover:bg-slate-700 cursor-pointer flex items-center gap-1.5">
            <Upload size={16} /> Import
            <input type="file" accept=".xlsx,.xls" onChange={handleFileSelect} className="hidden" />
          </label>
          {activeOrg && (
            <a
              href={`${API}/excel/export?org_id=${activeOrg.id}&sub_group=${encodeURIComponent(activeSubGroup)}`}
              className="px-3 py-1.5 rounded text-sm bg-indigo-600 hover:bg-indigo-500 flex items-center gap-1.5"
            >
              <Download size={16} /> Export Excel
            </a>
          )}
          {/* <-- PASTE STEP 3 CODE RIGHT HERE --> */}
          {activeOrg && (
            <a
              href={`${API}/reports/audit?org_id=${activeOrg.id}&sub_group=${encodeURIComponent(activeSubGroup)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded text-sm bg-amber-600 hover:bg-amber-500 flex items-center gap-1.5"
              title="Open printable RoPA & DPIA compliance audit report"
            >
              <Printer size={16} /> Audit Report
            </a>
          )}
        </div>
      </header>

      {/* Sub-Group Navigation Ribbon */}
      <div className="bg-white border-b px-6 py-2.5 flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1 mr-2">
            <Users size={14} /> Sub-Group:
          </span>
          {["All", ...subGroupsList].map(sg => (
            <button
              key={sg}
              onClick={() => setActiveSubGroup(sg)}
              className={`px-3 py-1 rounded-full text-xs font-medium transition ${
                activeSubGroup === sg
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {sg}
            </button>
          ))}
          <button
            onClick={() => setShowSubGroupModal(true)}
            className="px-2.5 py-1 rounded-full text-xs font-medium border border-dashed border-slate-300 text-slate-600 hover:bg-slate-50 flex items-center gap-1"
          >
            <FolderPlus size={13} /> Add Group
          </button>
        </div>
        <div className="text-xs text-slate-500">
          Viewing: <strong>{activeOrg?.name}</strong> → <strong>{activeSubGroup}</strong>
        </div>
      </div>

      {/* Modals */}
      {showOrgModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-6 shadow-xl space-y-4">
            <h2 className="text-lg font-bold">Create Organization Tenant</h2>
            <input
              placeholder="Organization Name (e.g., Acme FinTech Pvt Ltd)"
              className="w-full border p-2 rounded text-sm"
              value={newOrg.name}
              onChange={e => setNewOrg({ ...newOrg, name: e.target.value })}
            />
            <ChipSelector
              label="Primary Jurisdiction"
              options={["India", "European Union (GDPR)", "United Kingdom", "United States", "Singapore", "UAE"]}
              selected={[newOrg.home_jurisdiction]}
              onChange={vals => setNewOrg({ ...newOrg, home_jurisdiction: vals[0] || "India" })}
              multi={false}
            />
            <div className="flex justify-end gap-2">
              <button onClick={() => setShowOrgModal(false)} className="px-4 py-1.5 rounded border text-sm">Cancel</button>
              <button onClick={handleCreateOrg} className="px-4 py-1.5 rounded bg-blue-600 text-white text-sm">Create Tenant</button>
            </div>
          </div>
        </div>
      )}

      {showSubGroupModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl max-w-sm w-full p-6 shadow-xl space-y-4">
            <h2 className="text-lg font-bold">Add Sub-Group to {activeOrg?.name}</h2>
            <ChipSelector
              label="Quick-Pick or Add Custom Sub-Group"
              options={["Job Applicants", "Website Visitors", "Channel Partners", "Contractors", "Patients"]}
              selected={newSubGroup ? [newSubGroup] : []}
              onChange={vals => setNewSubGroup(vals[0] || "")}
              multi={false}
            />
            <div className="flex justify-end gap-2">
              <button onClick={() => setShowSubGroupModal(false)} className="px-4 py-1.5 rounded border text-sm">Cancel</button>
              <button onClick={handleAddSubGroup} className="px-4 py-1.5 rounded bg-blue-600 text-white text-sm">Add Group</button>
            </div>
          </div>
        </div>
      )}

      {pendingFile && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl max-w-lg w-full p-6 shadow-xl space-y-4">
            <h2 className="text-lg font-bold">Map Excel Columns ({activeOrg?.name})</h2>
            <div className="max-h-72 overflow-y-auto space-y-2">
              {excelCols.map(col => (
                <div key={col} className="flex items-center justify-between gap-2 text-sm">
                  <span className="font-medium text-slate-700">{col}</span>
                  <select
                    className="border rounded px-2 py-1"
                    value={colMap[col] || ""}
                    onChange={e => setColMap({ ...colMap, [col]: e.target.value })}
                  >
                    <option value="">-- Ignore --</option>
                    {TARGET_FIELDS.map(tf => <option key={tf} value={tf}>{tf}</option>)}
                  </select>
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setPendingFile(null)} className="px-4 py-1.5 rounded border text-sm">Cancel</button>
              <button onClick={() => executeExcelImport(pendingFile, colMap)} className="px-4 py-1.5 rounded bg-blue-600 text-white text-sm">
                Import & Analyze
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CATALOG MANAGER VIEW */}
      {tab === "catalogs" && activeOrg && (
        <CatalogManager
          orgName={activeOrg.name}
          systems={catalogs.systems}
          vendors={catalogs.vendors}
          onRefresh={() => loadOrgData(activeOrg.id, activeSubGroup)}
        />
      )}

      {/* DASHBOARD VIEW */}
      {tab === "dashboard" && (
        <main className="p-6 space-y-5">
          {/* Clickable KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {[
              { id: "ALL", label: "Total Activities", count: activities.length, color: "border-slate-300" },
              { id: "HIGH_RISK", label: "High / Critical Risk", count: activities.filter(a => a.risk_score === "High" || a.risk_score === "Critical").length, color: "border-orange-400" },
              { id: "DPIA", label: "DPIAs Required", count: activities.filter(a => a.dpia_required).length, color: "border-amber-400" },
              { id: "CROSS_BORDER", label: "Cross-Border Flows", count: activities.filter(a => a.cross_border_transfer).length, color: "border-blue-400" },
              { id: "APPROVED", label: "DPO Approved", count: activities.filter(a => a.status === "Approved").length, color: "border-emerald-400" },
            ].map(card => (
              <button
                key={card.id}
                onClick={() => setKpiFilter(card.id as any)}
                className={`bg-white p-3.5 rounded-xl border-l-4 ${card.color} shadow-xs text-left transition ${
                  kpiFilter === card.id ? "ring-2 ring-blue-600" : "hover:bg-slate-50"
                }`}
              >
                <div className="text-xs text-slate-500 font-medium">{card.label}</div>
                <div className="text-xl font-bold text-slate-900 mt-0.5">{card.count}</div>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left Table + Search */}
            <div className="lg:col-span-7 bg-white rounded-xl shadow border overflow-hidden">
              <div className="p-3 border-b bg-slate-50 flex items-center gap-2">
                <Search size={16} className="text-slate-400" />
                <input
                  placeholder="Search by activity name, ID, department, or data element (e.g., Aadhaar)..."
                  className="bg-transparent text-sm flex-1 focus:outline-none"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                />
                {kpiFilter !== "ALL" && (
                  <button onClick={() => setKpiFilter("ALL")} className="text-xs text-blue-600 hover:underline">
                    Clear Filter
                  </button>
                )}
              </div>

              <table className="w-full text-left text-sm">
                <thead className="bg-slate-100 border-b text-slate-600">
                  <tr>
                    <th className="p-3">ID / Process</th>
                    <th className="p-3">Sub-Group</th>
                    <th className="p-3">Risk</th>
                    <th className="p-3">Status</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredActivities.map(act => (
                    <tr
                      key={act.id}
                      onClick={() => setSelected(act)}
                      className={`border-b cursor-pointer hover:bg-blue-50 ${selected?.id === act.id ? "bg-blue-50/80" : ""}`}
                    >
                      <td className="p-3">
                        <div className="font-semibold text-slate-900">{act.process_name}</div>
                        <div className="text-xs text-slate-500">{act.activity_code} • {act.department}</div>
                      </td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-xs font-medium">
                          {act.sub_group}
                        </span>
                      </td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                          act.risk_score === "Critical" ? "bg-red-100 text-red-800" :
                          act.risk_score === "High" ? "bg-orange-100 text-orange-800" :
                          act.risk_score === "Medium" ? "bg-yellow-100 text-yellow-800" : "bg-green-100 text-green-800"
                        }`}>{act.risk_score}</span>
                      </td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          act.status === "Approved" ? "bg-emerald-100 text-emerald-800" :
                          act.status === "Ready for Approval" ? "bg-blue-100 text-blue-800" : "bg-amber-100 text-amber-800"
                        }`}>
                          {act.status}
                        </span>
                      </td>
                      <td className="p-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={(e) => startEditActivity(act, e)}
                            className="p-1.5 rounded bg-slate-100 hover:bg-blue-100 text-slate-700 hover:text-blue-700"
                            title="Edit Activity"
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            onClick={(e) => handleCloneActivity(act, e)}
                            className="p-1.5 rounded bg-slate-100 hover:bg-indigo-100 text-slate-700 hover:text-indigo-700"
                            title="Clone Activity"
                          >
                            <Copy size={14} />
                          </button>
                          <button
                            onClick={(e) => handleDeleteActivity(act, e)}
                            className="p-1.5 rounded bg-slate-100 hover:bg-red-100 text-slate-700 hover:text-red-700"
                            title="Delete Activity"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Right Inspector Panel */}
            <div className="lg:col-span-5 space-y-4">
              {selected ? (
                <>
                  <div className="bg-white rounded-xl shadow border p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <h3 className="font-bold text-sm flex items-center gap-1.5">
                        <Network size={15} className="text-blue-600" />
                        {lineageMode === "single"
                          ? `Data Lineage [${selected.sub_group}]: ${selected.process_name}`
                          : `Unified Lineage Map: ${activeOrg?.name} (${activeSubGroup})`}
                      </h3>
                      <div className="flex items-center gap-1.5">
                        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-[11px] font-semibold">
                          <button
                            type="button"
                            onClick={() => setLineageMode("single")}
                            className={`px-2 py-0.5 rounded-md transition ${
                              lineageMode === "single" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                            }`}
                          >
                            Single
                          </button>
                          <button
                            type="button"
                            onClick={() => setLineageMode("aggregate")}
                            className={`px-2 py-0.5 rounded-md transition ${
                              lineageMode === "aggregate" ? "bg-blue-600 text-white shadow-xs" : "text-slate-600"
                            }`}
                          >
                            Full Map
                          </button>
                        </div>

                        {lineageMode === "single" && selected.status !== "Approved" && (
                          <button
                            onClick={() => handleApproveActivity(selected)}
                            className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium flex items-center gap-1"
                          >
                            <Stamp size={12} /> DPO Approve
                          </button>
                        )}
                        {lineageMode === "single" && (
                          <button
                            onClick={() => startEditActivity(selected)}
                            className="px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium flex items-center gap-1"
                          >
                            <Pencil size={12} /> Edit
                          </button>
                        )}
                      </div>
                    </div>
                    <div className={`${lineageMode === "aggregate" ? "h-96" : "h-64"} border rounded-lg bg-slate-50 transition-all`}>
                      <ReactFlow
                        key={`${lineageMode}-${activeOrg?.id}-${activeSubGroup}-${selected?.id}`}
                        nodes={lineageMode === "single" ? selected.lineage.nodes : aggregateLineage.nodes}
                        edges={lineageMode === "single" ? selected.lineage.edges : aggregateLineage.edges}
                        fitView
                      >
                        <Background />
                        <Controls />
                      </ReactFlow>
                    </div>
                  </div>

                  <div className="bg-white rounded-xl shadow border p-4 space-y-2">
                    <h3 className="font-bold text-sm flex items-center gap-1.5">
                      <ShieldAlert size={16} className="text-amber-600" /> Auto-Inferred Compliance Findings
                    </h3>
                    <div className="text-xs text-slate-600">
                      <strong>Applicable Standards:</strong> {selected.applicable_frameworks.join(", ")}
                    </div>
                    {selected.compliance_gaps.length === 0 ? (
                      <div className="text-xs text-emerald-700 flex items-center gap-1.5 bg-emerald-50 p-2 rounded">
                        <CheckCircle size={14} /> No compliance gaps detected. Ready for sign-off.
                      </div>
                    ) : (
                      <ul className="space-y-1.5">
                        {selected.compliance_gaps.map((g: string, i: number) => (
                          <li key={i} className="text-xs text-amber-900 bg-amber-50 border border-amber-200 p-2 rounded flex items-start gap-1.5">
                            <AlertTriangle size={14} className="shrink-0 mt-0.5 text-amber-600" /> {g}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {(selected.dpia_required || selected.risk_score === "High" || selected.risk_score === "Critical") && (
                    <div className="bg-white rounded-xl shadow border border-amber-200 p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="font-bold text-sm flex items-center gap-1.5 text-slate-900">
                          <ShieldCheck size={16} className="text-emerald-600" /> DPIA & Technical Safeguards
                        </h3>
                        <select
                          className="border rounded px-2 py-1 text-xs font-semibold bg-slate-50"
                          value={dpiaForm.dpia_status}
                          onChange={e => setDpiaForm({ ...dpiaForm, dpia_status: e.target.value })}
                        >
                          <option value="Not Started">DPIA: Not Started</option>
                          <option value="In Progress">DPIA: In Progress</option>
                          <option value="Completed">DPIA: Completed</option>
                        </select>
                      </div>

                      <ChipSelector
                        label="Applied Technical & Organizational Controls (TOMs)"
                        options={PRESETS.mitigatingControls}
                        selected={dpiaForm.mitigating_controls}
                        onChange={vals => setDpiaForm({ ...dpiaForm, mitigating_controls: vals })}
                        customPlaceholder="Add custom control..."
                      />

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          DPIA Residual Risk & DPO Assessment Notes
                        </label>
                        <textarea
                          rows={2}
                          placeholder="Document necessity, proportionality, and residual risk findings..."
                          className="w-full border border-slate-300 rounded p-2 text-xs"
                          value={dpiaForm.dpia_notes}
                          onChange={e => setDpiaForm({ ...dpiaForm, dpia_notes: e.target.value })}
                        />
                      </div>

                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={handleSaveDpia}
                          className="px-3 py-1.5 rounded bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium"
                        >
                          Save DPIA Assessment
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="bg-white rounded-xl shadow border p-4 space-y-2.5">
                    <h3 className="font-bold text-sm flex items-center gap-1.5 text-slate-800">
                      <History size={16} className="text-blue-600" /> Audit & Accountability Log
                    </h3>
                    {history.length === 0 ? (
                      <p className="text-xs text-slate-400">No recorded history events for this legacy record yet.</p>
                    ) : (
                      <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                        {history.map((h: any) => (
                          <div key={h.id} className="text-xs border-l-2 border-blue-500 pl-2.5 py-0.5">
                            <div className="flex items-center justify-between font-semibold text-slate-800">
                              <span>{h.action} <span className="font-normal text-slate-500">by {h.actor}</span></span>
                              <span className="text-[11px] text-slate-400">{h.created_at}</span>
                            </div>
                            {h.details && <div className="text-[11px] text-slate-600">{h.details}</div>}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="bg-white rounded-xl border p-8 text-center text-sm text-slate-500">
                  No matching activities in <strong>{activeOrg?.name} ({activeSubGroup})</strong>.
                </div>
              )}
            </div>
          </div>
        </main>
      )}

      {/* WIZARD VIEW WITH LIVE RULES PREVIEW */}
      {tab === "wizard" && (
        <main className="max-w-3xl mx-auto my-8 bg-white rounded-xl shadow border p-6 space-y-5">
          <div className="flex items-center justify-between border-b pb-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {editingActivity ? `Editing ${editingActivity.activity_code}: ${editingActivity.process_name}` : `New Processing Activity (${activeOrg?.name})`}
              </h2>
              <p className="text-xs text-slate-500">Select standardized presets across each step to auto-calculate compliance & risk.</p>
            </div>
            {editingActivity && (
              <button
                onClick={() => { setEditingActivity(null); setTab("dashboard"); }}
                className="text-xs px-3 py-1 rounded border text-slate-600 hover:bg-slate-100"
              >
                Cancel Edit
              </button>
            )}
          </div>

          {/* Live Deterministic Compliance Preview Strip */}
          <div className="bg-slate-50 border rounded-lg p-3 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-700">Live Rules Preview:</span>
                <span className={`px-2 py-0.5 rounded-full font-semibold ${
                  liveEval.risk === "Critical" ? "bg-red-100 text-red-800" :
                  liveEval.risk === "High" ? "bg-orange-100 text-orange-800" :
                  liveEval.risk === "Medium" ? "bg-yellow-100 text-yellow-800" : "bg-emerald-100 text-emerald-800"
                }`}>
                  Risk: {liveEval.risk}
                </span>
                <span className={`px-2 py-0.5 rounded-full font-semibold ${
                  liveEval.dpiaRequired ? "bg-amber-100 text-amber-800" : "bg-slate-200 text-slate-700"
                }`}>
                  DPIA: {liveEval.dpiaRequired ? "Required" : "Not Required"}
                </span>
              </div>
              <span className="text-slate-500 font-medium">
                {liveEval.gaps.length === 0 ? "0 gaps detected" : `${liveEval.gaps.length} gap(s) flagged`}
              </span>
            </div>
            {liveEval.gaps.length > 0 && (
              <ul className="text-[11px] text-amber-800 space-y-0.5 pt-1 border-t border-slate-200">
                {liveEval.gaps.map((g, idx) => (
                  <li key={idx}>• {g}</li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex justify-between text-xs font-semibold text-slate-500 border-b pb-3">
            <button type="button" onClick={() => setStep(1)} className={step === 1 ? "text-blue-600" : ""}>1. Context & Lawful Basis</button>
            <button type="button" onClick={() => setStep(2)} className={step === 2 ? "text-blue-600" : ""}>2. Data Principals & Documents</button>
            <button type="button" onClick={() => setStep(3)} className={step === 3 ? "text-blue-600" : ""}>3. Systems & Vendors</button>
            <button type="button" onClick={() => setStep(4)} className={step === 4 ? "text-blue-600" : ""}>4. Retention & Safeguards</button>
          </div>

          {step === 1 && (
            <div className="space-y-4">
              <ChipSelector
                label="Stakeholder Sub-Group"
                options={subGroupsList}
                selected={[form.sub_group]}
                onChange={vals => setForm({ ...form, sub_group: vals[0] || "Clients" })}
                multi={false}
              />

              <ChipSelector
                label="Department"
                options={PRESETS.departments}
                selected={form.department}
                onChange={vals => setForm({ ...form, department: vals })}
                multi={false}
              />

              <ChipSelector
                label="Purpose of Processing (Quick-Select or Custom)"
                options={PRESETS.purposes}
                selected={form.purpose}
                onChange={vals => setForm({ ...form, purpose: vals, process_name: form.process_name || vals[0] || "" })}
                multi={false}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Activity Title</label>
                  <input
                    placeholder="e.g., Employee Payroll Processing"
                    className="w-full border border-slate-300 p-2 rounded text-sm"
                    value={form.process_name}
                    onChange={e => setForm({ ...form, process_name: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Process Owner (Name / Email)</label>
                  <input
                    placeholder="e.g., hr-head@company.com"
                    className="w-full border border-slate-300 p-2 rounded text-sm"
                    value={form.process_owner}
                    onChange={e => setForm({ ...form, process_owner: e.target.value })}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Lawful Basis</label>
                <select
                  className="w-full border border-slate-300 p-2 rounded text-sm bg-white"
                  value={form.lawful_basis}
                  onChange={e => setForm({ ...form, lawful_basis: e.target.value })}
                >
                  <option value="Consent">Consent (DPDP Sec. 6 / GDPR Art. 6(1)(a))</option>
                  <option value="Legitimate Use - Employment (DPDP Sec. 7(i))">Legitimate Use - Employment (DPDP Sec. 7(i))</option>
                  <option value="Legitimate Use - Voluntary (DPDP Sec. 7(a))">Legitimate Use - Voluntary (DPDP Sec. 7(a))</option>
                  <option value="Contractual Necessity">Contractual Necessity</option>
                  <option value="Legal Obligation (DPDP Sec. 7(b))">Legal Obligation (DPDP Sec. 7(b))</option>
                </select>
              </div>

              {form.lawful_basis.startsWith("Consent") && (
                <div>
                  <label className="block text-xs font-semibold text-blue-700 mb-1">Privacy Notice ID / Version (Required for Consent)</label>
                  <input
                    placeholder="e.g., PN-2026-V1 or https://company.com/privacy"
                    className="w-full border border-blue-400 bg-blue-50/40 p-2 rounded text-sm"
                    value={form.notice_id}
                    onChange={e => setForm({ ...form, notice_id: e.target.value })}
                  />
                </div>
              )}
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <ChipSelector
                label="Data Principals (Whose data is processed?)"
                options={PRESETS.dataPrincipals}
                selected={form.data_principals}
                onChange={vals => setForm({ ...form, data_principals: vals })}
              />

              <div className="border-t pt-4 space-y-4">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Select Data Elements & Documents Collected
                </p>

                <ChipSelector
                  label="Identity & Government Documents"
                  options={PRESETS.dataElementsIdentity}
                  selected={form.data_elements}
                  onChange={vals => setForm({ ...form, data_elements: vals })}
                />

                <ChipSelector
                  label="Contact & Location Data"
                  options={PRESETS.dataElementsContact}
                  selected={form.data_elements}
                  onChange={vals => setForm({ ...form, data_elements: vals })}
                />

                <ChipSelector
                  label="Financial & Tax Information"
                  options={PRESETS.dataElementsFinancial}
                  selected={form.data_elements}
                  onChange={vals => setForm({ ...form, data_elements: vals })}
                />

                <ChipSelector
                  label="Sensitive / Special Category Data (Auto-triggers DPIA check)"
                  options={PRESETS.dataElementsSensitive}
                  selected={form.data_elements}
                  onChange={vals => setForm({ ...form, data_elements: vals })}
                />
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-5">
              <ChipSelector
                label="Internal Systems & Cloud Storage Used"
                options={allSystemOptions}
                selected={form.systems_used}
                onChange={vals => setForm({ ...form, systems_used: vals })}
                customPlaceholder="Add internal app or server..."
              />

              <div className="border-t pt-4">
                <ChipSelector
                  label="External Third-Party Vendors / Processors"
                  options={allVendorOptions}
                  selected={form.vendors_used}
                  onChange={vals => setForm({ ...form, vendors_used: vals })}
                  customPlaceholder="Add external vendor..."
                />
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-5">
              <ChipSelector
                label="Retention Period"
                options={PRESETS.retentionPeriods}
                selected={form.retention_period}
                onChange={vals => setForm({ ...form, retention_period: vals })}
                multi={false}
              />

              <ChipSelector
                label="Deletion / Disposal Trigger"
                options={PRESETS.deletionTriggers}
                selected={form.deletion_trigger}
                onChange={vals => setForm({ ...form, deletion_trigger: vals })}
                multi={false}
              />

              <label className="flex items-center gap-2 text-sm bg-slate-50 p-3 rounded-lg border cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.automated_profiling}
                  onChange={e => setForm({ ...form, automated_profiling: e.target.checked })}
                />
                <span>Involves Automated Decision-Making, Scoring, or Profiling</span>
              </label>
            </div>
          )}

          <div className="flex justify-between pt-4 border-t">
            {step > 1 ? <button onClick={() => setStep(step - 1)} className="px-4 py-2 border rounded text-sm">Back</button> : <div />}
            {step < 4 ? (
              <button onClick={() => setStep(step + 1)} className="px-4 py-2 bg-blue-600 text-white rounded text-sm">Next</button>
            ) : (
              <button onClick={handleWizardSubmit} className="px-4 py-2 bg-emerald-600 text-white rounded text-sm font-medium">
                {editingActivity ? "Update & Re-Analyze Record" : `Save to ${activeOrg?.name}`}
              </button>
            )}
          </div>
        </main>
      )}
    </div>
  );
}