import os
import io
import json
import pandas as pd
from fastapi import FastAPI, Depends, UploadFile, File, Form, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse, HTMLResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session
from io import BytesIO
from fastapi.responses import StreamingResponse
import pandas as pd

from .database import Base, engine, get_db, SessionLocal
from .models import Organization, ProcessingActivity, SystemCatalog, VendorCatalog, AuditLog
from .rules_engine import evaluate_activity, build_lineage_graph
from .excel_service import generate_excel_report, import_excel_file

Base.metadata.create_all(bind=engine)

app = FastAPI(title="Multi-Tenant Interactive RoPA Platform")

allowed_origins = os.getenv(
    "ALLOWED_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173"
).split(",")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in allowed_origins if o.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Seed a default organization on first boot so the UI works immediately
@app.on_event("startup")
def seed_default_org():
    db = SessionLocal()
    try:
        if db.query(Organization).count() == 0:
            default_org = Organization(
                name="Default Organization",
                industry="IT & Consulting",
                home_jurisdiction="India",
                sub_groups=["Clients", "Employees", "Vendors"]
            )
            db.add(default_org)
            db.commit()
    finally:
        db.close()

class OrgCreate(BaseModel):
    name: str
    industry: str = "Technology"
    home_jurisdiction: str = "India"
    sub_groups: list[str] = ["Clients", "Employees", "Vendors"]

class SubGroupAdd(BaseModel):
    sub_group: str

class ActivityCreate(BaseModel):
    organization_id: int
    sub_group: str = "Clients"
    process_name: str
    department: str
    process_owner: str = "Unassigned"
    purpose: str
    lawful_basis: str
    notice_id: str = ""
    data_principals: list[str] = []
    data_elements: list[str] = []
    systems_used: list[str] = []
    vendors_used: list[str] = []
    retention_period: str = "Not Defined"
    deletion_trigger: str = "End of Contract"
    automated_profiling: bool = False

@app.get("/api/organizations")
def list_organizations(db: Session = Depends(get_db)):
    orgs = db.query(Organization).order_by(Organization.id).all()
    return [
        {
            "id": o.id,
            "name": o.name,
            "industry": o.industry,
            "home_jurisdiction": o.home_jurisdiction,
            "sub_groups": o.sub_groups or ["Clients", "Employees", "Vendors"]
        }
        for o in orgs
    ]

@app.post("/api/organizations")
def create_organization(payload: OrgCreate, db: Session = Depends(get_db)):
    existing = db.query(Organization).filter(Organization.name.ilike(payload.name.strip())).first()
    if existing:
        raise HTTPException(status_code=400, detail="Organization already exists")
    org = Organization(**payload.model_dump())
    db.add(org)
    db.commit()
    db.refresh(org)
    return {"id": org.id, "name": org.name, "sub_groups": org.sub_groups}

@app.delete("/api/organizations/{org_id}")
def delete_organization(org_id: int, db: Session = Depends(get_db)):
    org = db.query(Organization).filter(Organization.id == org_id).first()
    if not org:
        raise HTTPException(status_code=404, detail="Organization not found")

    if db.query(Organization).count() <= 1:
        raise HTTPException(status_code=400, detail="Cannot delete the last remaining organization")

    # Clean up all dependent tenant records before removing the organization
    db.query(AuditLog).filter(AuditLog.organization_id == org_id).delete(synchronize_session=False)
    db.query(ProcessingActivity).filter(ProcessingActivity.organization_id == org_id).delete(synchronize_session=False)
    db.query(SystemCatalog).filter(SystemCatalog.organization_id == org_id).delete(synchronize_session=False)
    db.query(VendorCatalog).filter(VendorCatalog.organization_id == org_id).delete(synchronize_session=False)

    db.delete(org)
    db.commit()
    return {"deleted": True, "id": org_id}

@app.post("/api/organizations/{org_id}/sub-groups")
def add_sub_group(org_id: int, payload: SubGroupAdd, db: Session = Depends(get_db)):
    org = db.query(Organization).filter(Organization.id == org_id).first()
    if not org:
        raise HTTPException(status_code=404, detail="Organization not found")
    groups = list(org.sub_groups or [])
    new_sg = payload.sub_group.strip()
    if new_sg and new_sg not in groups:
        groups.append(new_sg)
        org.sub_groups = groups
        db.commit()
    return {"sub_groups": org.sub_groups}

@app.get("/api/activities")
def list_activities(
    org_id: int = Query(...),
    sub_group: str | None = Query(default=None),
    db: Session = Depends(get_db)
):
    query = db.query(ProcessingActivity).filter(ProcessingActivity.organization_id == org_id)
    if sub_group and sub_group.lower() != "all":
        query = query.filter(ProcessingActivity.sub_group.ilike(sub_group))
    items = query.order_by(ProcessingActivity.id.desc()).all()
    return [
        {
            "id": a.id,
            "organization_id": a.organization_id,
            "sub_group": a.sub_group,
            "activity_code": a.activity_code,
            "process_name": a.process_name,
            "department": a.department,
            "process_owner": a.process_owner,
            "purpose": a.purpose,
            "lawful_basis": a.lawful_basis,
            "notice_id": a.notice_id,
            "data_principals": a.data_principals,
            "data_elements": a.data_elements,
            "systems_used": a.systems_used,
            "vendors_used": a.vendors_used,
            "retention_period": a.retention_period,
            "deletion_trigger": a.deletion_trigger,
            "rights_mechanism": a.rights_mechanism or "DPO Grievance Email Desk",
            "risk_score": a.risk_score,
            "dpia_required": a.dpia_required,
            "dpia_status": a.dpia_status or "Not Started",
            "mitigating_controls": a.mitigating_controls or [],
            "dpia_notes": a.dpia_notes or "",
            "cross_border_transfer": a.cross_border_transfer,
            "status": a.status,
            "applicable_frameworks": a.applicable_frameworks,
            "compliance_gaps": a.compliance_gaps,
            "lineage": build_lineage_graph(a)
        }
        for a in items
    ]

@app.post("/api/activities")
def create_activity(payload: ActivityCreate, db: Session = Depends(get_db)):
    count = db.query(ProcessingActivity).filter(
        ProcessingActivity.organization_id == payload.organization_id
    ).count() + 1
    act = ProcessingActivity(
        activity_code=f"ROPA-{count:03d}",
        **payload.model_dump()
    )
    evaluate_activity(new_act, db)
    db.add(new_act)
    db.flush()  # <-- Add this line so PostgreSQL assigns new_act.id
    _log_audit(db, new_act.organization_id, new_act.id, "Created", f"Initial Risk: {new_act.risk_score} | Sub-Group: {new_act.sub_group}")
    db.commit()
    db.refresh(new_act)
    return {"id": new_act.id, "activity_code": new_act.activity_code, "risk_score": new_act.risk_score}

class ActivityUpdate(BaseModel):
    sub_group: str
    process_name: str
    department: str
    process_owner: str = "Unassigned"
    purpose: str
    lawful_basis: str
    notice_id: str = ""
    data_principals: list[str] = []
    data_elements: list[str] = []
    systems_used: list[str] = []
    vendors_used: list[str] = []
    retention_period: str = "Not Defined"
    deletion_trigger: str = "End of Contract"
    automated_profiling: bool = False

@app.put("/api/activities/{activity_id}")
def update_activity(activity_id: int, payload: ActivityUpdate, db: Session = Depends(get_db)):
    act = db.query(ProcessingActivity).filter(ProcessingActivity.id == activity_id).first()
    if not act:
        raise HTTPException(status_code=404, detail="Activity not found")

    for field, value in payload.model_dump().items():
        setattr(act, field, value)

    # Re-run compliance inference engine to recalculate risk, DPIA & gaps
    evaluate_activity(act, db)
    _log_audit(db, act.organization_id, act.id, "Updated", f"Recalculated Risk: {act.risk_score} | Gaps: {len(act.compliance_gaps or [])}")
    db.commit()
    db.refresh(act)
    return {"id": act.id, "activity_code": act.activity_code, "risk_score": act.risk_score}

@app.delete("/api/activities/{activity_id}")
def delete_activity(activity_id: int, db: Session = Depends(get_db)):
    act = db.query(ProcessingActivity).filter(ProcessingActivity.id == activity_id).first()
    if not act:
        raise HTTPException(status_code=404, detail="Activity not found")
    db.delete(act)
    db.commit()
    return {"deleted": activity_id}

class SystemUpdate(BaseModel):
    hosting_region: str
    owner_dept: str = "IT"
    security_controls: list[str] = []

class VendorUpdate(BaseModel):
    country: str
    dpa_signed: bool
    transfer_safeguard: str = "None"

def _recalculate_org_activities(org_id: int, db: Session):
    """Re-evaluates all RoPA activities in an org after a System or Vendor catalog update."""
    activities = db.query(ProcessingActivity).filter(ProcessingActivity.organization_id == org_id).all()
    for act in activities:
        if act.status != "Approved":
            evaluate_activity(act, db)

@app.get("/api/catalogs")
def get_catalogs(org_id: int = Query(...), db: Session = Depends(get_db)):
    systems = db.query(SystemCatalog).filter(SystemCatalog.organization_id == org_id).order_by(SystemCatalog.name).all()
    vendors = db.query(VendorCatalog).filter(VendorCatalog.organization_id == org_id).order_by(VendorCatalog.name).all()
    return {
        "systems": [
            {
                "id": s.id,
                "name": s.name,
                "hosting_region": s.hosting_region,
                "owner_dept": s.owner_dept,
                "security_controls": s.security_controls or []
            }
            for s in systems
        ],
        "vendors": [
            {
                "id": v.id,
                "name": v.name,
                "country": v.country,
                "dpa_signed": v.dpa_signed,
                "transfer_safeguard": v.transfer_safeguard
            }
            for v in vendors
        ]
    }

@app.put("/api/catalogs/systems/{system_id}")
def update_system(system_id: int, payload: SystemUpdate, db: Session = Depends(get_db)):
    sys_obj = db.query(SystemCatalog).filter(SystemCatalog.id == system_id).first()
    if not sys_obj:
        raise HTTPException(status_code=404, detail="System not found")
    sys_obj.hosting_region = payload.hosting_region
    sys_obj.owner_dept = payload.owner_dept
    sys_obj.security_controls = payload.security_controls
    db.flush()
    _recalculate_org_activities(sys_obj.organization_id, db)
    db.commit()
    return {"updated": sys_obj.id}

@app.put("/api/catalogs/vendors/{vendor_id}")
def update_vendor(vendor_id: int, payload: VendorUpdate, db: Session = Depends(get_db)):
    ven_obj = db.query(VendorCatalog).filter(VendorCatalog.id == vendor_id).first()
    if not ven_obj:
        raise HTTPException(status_code=404, detail="Vendor not found")
    ven_obj.country = payload.country
    ven_obj.dpa_signed = payload.dpa_signed
    ven_obj.transfer_safeguard = payload.transfer_safeguard
    db.flush()
    _recalculate_org_activities(ven_obj.organization_id, db)
    db.commit()
    return {"updated": ven_obj.id}

@app.post("/api/activities/{activity_id}/clone")
def clone_activity(activity_id: int, db: Session = Depends(get_db)):
    orig = db.query(ProcessingActivity).filter(ProcessingActivity.id == activity_id).first()
    if not orig:
        raise HTTPException(status_code=404, detail="Activity not found")
    count = db.query(ProcessingActivity).filter(
        ProcessingActivity.organization_id == orig.organization_id
    ).count() + 1
    cloned = ProcessingActivity(
        organization_id=orig.organization_id,
        sub_group=orig.sub_group,
        activity_code=f"ROPA-{count:03d}",
        process_name=f"{orig.process_name} (Copy)",
        department=orig.department,
        process_owner=orig.process_owner,
        purpose=orig.purpose,
        lawful_basis=orig.lawful_basis,
        notice_id=orig.notice_id,
        data_principals=list(orig.data_principals or []),
        data_elements=list(orig.data_elements or []),
        systems_used=list(orig.systems_used or []),
        vendors_used=list(orig.vendors_used or []),
        retention_period=orig.retention_period,
        deletion_trigger=orig.deletion_trigger,
        automated_profiling=orig.automated_profiling,
    )
    evaluate_activity(cloned, db)
    db.add(cloned)
    db.flush()  # <-- Add this line so PostgreSQL assigns cloned.id
    _log_audit(db, cloned.organization_id, cloned.id, "Cloned", f"Cloned from {orig.activity_code}")
    db.commit()
    db.refresh(cloned)
    return {"id": cloned.id, "activity_code": cloned.activity_code}

@app.post("/api/activities/{activity_id}/approve")
def approve_activity(activity_id: int, db: Session = Depends(get_db)):
    act = db.query(ProcessingActivity).filter(ProcessingActivity.id == activity_id).first()
    if not act:
        raise HTTPException(status_code=404, detail="Activity not found")
    act.status = "Approved"
    _log_audit(db, act.organization_id, act.id, "DPO Approved", f"Signed off with {len(act.compliance_gaps or [])} open gap(s)", actor="DPO")
    db.commit()
    return {"id": act.id, "status": act.status}

class DPIAUpdate(BaseModel):
    dpia_status: str
    mitigating_controls: list[str] = []
    dpia_notes: str = ""

@app.put("/api/activities/{activity_id}/dpia")
def update_activity_dpia(activity_id: int, payload: DPIAUpdate, db: Session = Depends(get_db)):
    act = db.query(ProcessingActivity).filter(ProcessingActivity.id == activity_id).first()
    if not act:
        raise HTTPException(status_code=404, detail="Activity not found")

    act.dpia_status = payload.dpia_status
    act.mitigating_controls = payload.mitigating_controls
    act.dpia_notes = payload.dpia_notes.strip()

    _log_audit(
        db,
        act.organization_id,
        act.id,
        "DPIA Updated",
        f"Status: {act.dpia_status} | Controls: {len(act.mitigating_controls)}",
        actor="Privacy / DPIA Lead"
    )
    db.commit()
    return {"id": act.id, "dpia_status": act.dpia_status}

@app.post("/api/excel/inspect-headers")
async def inspect_excel_headers(file: UploadFile = File(...)):
    content = await file.read()
    xl = pd.ExcelFile(io.BytesIO(content))
    sheet = "1_RoPA_Register" if "1_RoPA_Register" in xl.sheet_names else xl.sheet_names[0]
    df = pd.read_excel(xl, sheet, nrows=1)
    return {"sheet": sheet, "columns": list(df.columns)}

@app.post("/api/excel/import")
async def upload_excel(
    file: UploadFile = File(...),
    org_id: int = Form(...),
    default_sub_group: str = Form(default="Clients"),
    column_map: str = Form(default="{}"),
    db: Session = Depends(get_db)
):
    content = await file.read()
    mapping = json.loads(column_map) if column_map else None
    return import_excel_file(content, db, org_id=org_id, default_sub_group=default_sub_group, column_map=mapping)

@app.get("/api/excel/export")
def download_excel(
    org_id: int = Query(...),
    sub_group: str | None = Query(default=None),
    db: Session = Depends(get_db)
):
    org = db.query(Organization).filter(Organization.id == org_id).first()
    safe_name = (org.name if org else "Organization").replace(" ", "_")
    suffix = f"_{sub_group}" if sub_group and sub_group != "All" else "_Full"
    xlsx_bytes = generate_excel_report(db, org_id=org_id, sub_group=sub_group)
    return StreamingResponse(
        io.BytesIO(xlsx_bytes),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename={safe_name}{suffix}_RoPA.xlsx"}
    )

@app.get("/api/excel/template")
def download_excel_template():
    columns = [
        "Sub_Group", "Process_Name", "Department", "Process_Owner", "Purpose",
        "Lawful_Basis", "Notice_ID", "Data_Principals", "Data_Elements",
        "Systems_Used", "Vendors_Used", "Retention_Period"
    ]
    sample_row = [{
        "Sub_Group": "Employees",
        "Process_Name": "Employee Payroll & Statutory Compliance",
        "Department": "Finance & Payroll",
        "Process_Owner": "payroll-lead@company.com",
        "Purpose": "Payroll & Tax Compliance",
        "Lawful_Basis": "Legitimate Use - Employment (DPDP Sec. 7(i))",
        "Notice_ID": "PN-EMP-2026",
        "Data_Principals": "Employees",
        "Data_Elements": "Full Name, PAN Card, Bank Account & IFSC, Salary & Payslips",
        "Systems_Used": "SAP HR / SuccessFactors, Zoho Books / Tally",
        "Vendors_Used": "",
        "Retention_Period": "7 Years (Statutory Tax/HR)"
    }]
    df = pd.DataFrame(sample_row, columns=columns)
    buf = BytesIO()
    with pd.ExcelWriter(buf, engine="openpyxl") as writer:
        df.to_excel(writer, index=False, sheet_name="RoPA_Template")
    buf.seek(0)
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": "attachment; filename=RoPA_Import_Template.xlsx"}
    )

def _log_audit(db: Session, org_id: int, activity_id: int, action: str, details: str = "", actor: str = "Compliance Lead"):
    entry = AuditLog(
        organization_id=org_id,
        activity_id=activity_id,
        action=action,
        actor=actor,
        details=details
    )
    db.add(entry)

@app.get("/api/activities/{activity_id}/history")
def get_activity_history(activity_id: int, db: Session = Depends(get_db)):
    logs = (
        db.query(AuditLog)
        .filter(AuditLog.activity_id == activity_id)
        .order_by(AuditLog.created_at.desc())
        .all()
    )
    return [
        {
            "id": log.id,
            "action": log.action,
            "actor": log.actor,
            "details": log.details,
            "created_at": log.created_at.strftime("%Y-%m-%d %H:%M IST") if log.created_at else "Just now"
        }
        for log in logs
    ]

from datetime import datetime
import html as html_lib

@app.get("/api/reports/audit", response_class=HTMLResponse)
def generate_audit_report(
    org_id: int = Query(...),
    sub_group: str = Query("All"),
    db: Session = Depends(get_db)
):
    org = db.query(Organization).filter(Organization.id == org_id).first()
    if not org:
        raise HTTPException(status_code=404, detail="Organization not found")

    query = db.query(ProcessingActivity).filter(ProcessingActivity.organization_id == org_id)
    if sub_group and sub_group != "All":
        query = query.filter(ProcessingActivity.sub_group == sub_group)
    activities = query.order_by(ProcessingActivity.id.asc()).all()

    systems = db.query(SystemCatalog).filter(SystemCatalog.organization_id == org_id).all()
    vendors = db.query(VendorCatalog).filter(VendorCatalog.organization_id == org_id).all()

    total = len(activities)
    high_crit = sum(1 for a in activities if a.risk_score in ("High", "Critical"))
    dpia_count = sum(1 for a in activities if a.dpia_required)
    cross_border = sum(1 for a in activities if a.cross_border_transfer)
    approved = sum(1 for a in activities if a.status == "Approved")
    generated_at = datetime.now().strftime("%d %b %Y, %I:%M %p IST")

    def esc(val):
        return html_lib.escape(str(val or "-"))

    activity_rows = ""
    for a in activities:
        gaps_html = (
            "<span style='color:#047857;font-weight:600;'>None (Ready)</span>"
            if not a.compliance_gaps
            else "<ul style='margin:0;padding-left:16px;color:#b45309;'>"
            + "".join(f"<li>{esc(g)}</li>" for g in a.compliance_gaps)
            + "</ul>"
        )
        risk_color = (
            "#991b1b" if a.risk_score == "Critical"
            else "#c2410c" if a.risk_score == "High"
            else "#a16207" if a.risk_score == "Medium"
            else "#15803d"
        )
        activity_rows += f"""
        <tr>
          <td><strong>{esc(a.activity_code)}</strong><br/><span style="color:#475569;">{esc(a.process_name)}</span></td>
          <td>{esc(a.sub_group)}<br/><span style="color:#64748b;font-size:11px;">{esc(a.department)}</span></td>
          <td>{esc(a.lawful_basis)}<br/><span style="color:#64748b;font-size:11px;">Notice: {esc(a.notice_id)}</span></td>
          <td>{esc(", ".join(a.data_elements or []))}</td>
          <td>
            <strong>Systems:</strong> {esc(", ".join(a.systems_used or []))}<br/>
            <strong>Vendors:</strong> {esc(", ".join(a.vendors_used or []))}
          </td>
          <td>{esc(a.retention_period)}<br/><span style="color:#64748b;font-size:11px;">{esc(a.deletion_trigger)}</span></td>
          <td>
            <span style="color:{risk_color};font-weight:700;">{esc(a.risk_score)}</span><br/>
            <span style="font-size:11px;">DPIA: {"Required (" + esc(a.dpia_status or "Not Started") + ")" if a.dpia_required else "No"}</span><br/>
            <span style="font-size:11px;">Status: {esc(a.status)}</span>
            {f"<br/><span style='font-size:10px;color:#0369a1;'>Controls: {esc(', '.join(a.mitigating_controls))}</span>" if a.mitigating_controls else ""}
          </td>
          <td>{gaps_html}</td>
        </tr>
        """

    if not activity_rows:
        activity_rows = "<tr><td colspan='8' style='text-align:center;padding:20px;color:#64748b;'>No processing activities recorded for this filter.</td></tr>"

    vendor_rows = "".join(
        f"""
        <tr>
          <td><strong>{esc(v.name)}</strong></td>
          <td>{esc(v.country)}</td>
          <td>{"<span style='color:#047857;font-weight:600;'>Signed</span>" if v.dpa_signed else "<span style='color:#b91c1c;font-weight:600;'>Missing</span>"}</td>
          <td>{esc(v.transfer_safeguard)}</td>
        </tr>
        """
        for v in vendors
    ) or "<tr><td colspan='4' style='color:#64748b;'>No external vendors registered.</td></tr>"

    system_rows = "".join(
        f"""
        <tr>
          <td><strong>{esc(s.name)}</strong></td>
          <td>{esc(s.hosting_region)}</td>
          <td>{esc(s.owner_dept)}</td>
          <td>{esc(", ".join(s.security_controls or []))}</td>
        </tr>
        """
        for s in systems
    ) or "<tr><td colspan='4' style='color:#64748b;'>No internal systems registered.</td></tr>"

    html_content = f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>RoPA & DPIA Audit Report - {esc(org.name)}</title>
  <style>
    body {{ font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 0; padding: 24px; background: #f8fafc; }}
    .toolbar {{ background: #0f172a; color: #fff; padding: 12px 20px; border-radius: 8px; display: flex; justify-content: space-between; align-items: center; margin-bottom: 24px; }}
    .btn-print {{ background: #2563eb; color: #fff; border: none; padding: 8px 16px; border-radius: 6px; font-weight: 600; cursor: pointer; }}
    .sheet {{ background: #fff; padding: 32px; border-radius: 10px; box-shadow: 0 1px 4px rgba(0,0,0,0.08); max-width: 1200px; margin: 0 auto; }}
    .header {{ border-bottom: 2px solid #0f172a; padding-bottom: 16px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: flex-end; }}
    .kpis {{ display: grid; grid-template-columns: repeat(5, 1fr); gap: 12px; margin-bottom: 24px; }}
    .kpi {{ border: 1px solid #e2e8f0; border-left: 4px solid #2563eb; padding: 12px; border-radius: 6px; }}
    .kpi-label {{ font-size: 11px; color: #64748b; text-transform: uppercase; font-weight: 600; }}
    .kpi-val {{ font-size: 22px; font-weight: 700; margin-top: 4px; }}
    h2 {{ font-size: 15px; text-transform: uppercase; letter-spacing: 0.04em; color: #1e293b; border-bottom: 1px solid #cbd5e1; padding-bottom: 6px; margin-top: 28px; }}
    table {{ width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 10px; }}
    th, td {{ border: 1px solid #cbd5e1; padding: 8px; text-align: left; vertical-align: top; }}
    th {{ background: #f1f5f9; font-weight: 700; color: #334155; }}
    .grid-2 {{ display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }}
    .signoff {{ margin-top: 36px; border-top: 1px solid #cbd5e1; padding-top: 16px; display: flex; justify-content: space-between; font-size: 12px; color: #475569; }}
    @media print {{
      body {{ background: #fff; padding: 0; }}
      .toolbar {{ display: none; }}
      .sheet {{ box-shadow: none; padding: 0; max-width: 100%; }}
      @page {{ size: landscape; margin: 12mm; }}
    }}
  </style>
</head>
<body>
  <div class="toolbar">
    <span><strong>Audit Report Preview</strong> — Ready for Landscape PDF Export</span>
    <button class="btn-print" onclick="window.print()">Print / Save as PDF</button>
  </div>

  <div class="sheet">
    <div class="header">
      <div>
        <div style="font-size:11px;font-weight:700;color:#2563eb;text-transform:uppercase;">DPDP Act 2023 • ISO/IEC 27701 • GDPR Article 30</div>
        <h1 style="margin:4px 0 0 0;font-size:22px;">Record of Processing Activities (RoPA) & DPIA Audit Summary</h1>
        <div style="font-size:13px;color:#475569;margin-top:4px;">
          Organization: <strong>{esc(org.name)}</strong> • Jurisdiction: <strong>{esc(org.home_jurisdiction)}</strong> • Scope: <strong>{esc(sub_group)}</strong>
        </div>
      </div>
      <div style="text-align:right;font-size:12px;color:#64748b;">
        Generated: <strong>{generated_at}</strong>
      </div>
    </div>

    <div class="kpis">
      <div class="kpi"><div class="kpi-label">Total Activities</div><div class="kpi-val">{total}</div></div>
      <div class="kpi" style="border-left-color:#ea580c;"><div class="kpi-label">High / Critical Risk</div><div class="kpi-val">{high_crit}</div></div>
      <div class="kpi" style="border-left-color:#d97706;"><div class="kpi-label">DPIAs Required</div><div class="kpi-val">{dpia_count}</div></div>
      <div class="kpi" style="border-left-color:#0284c7;"><div class="kpi-label">Cross-Border Flows</div><div class="kpi-val">{cross_border}</div></div>
      <div class="kpi" style="border-left-color:#059669;"><div class="kpi-label">DPO Approved</div><div class="kpi-val">{approved} / {total}</div></div>
    </div>

    <h2>1. Processing Activities Register & Gap Assessment</h2>
    <table>
      <thead>
        <tr>
          <th style="width:13%;">Code & Activity</th>
          <th style="width:10%;">Group / Dept</th>
          <th style="width:13%;">Lawful Basis</th>
          <th style="width:14%;">Personal Data Elements</th>
          <th style="width:14%;">Systems & Vendors</th>
          <th style="width:11%;">Retention</th>
          <th style="width:10%;">Risk & Status</th>
          <th style="width:15%;">Compliance Findings</th>
        </tr>
      </thead>
      <tbody>{activity_rows}</tbody>
    </table>

    <div class="grid-2">
      <div>
        <h2>2. Internal Systems & Security Measures</h2>
        <table>
          <thead><tr><th>System</th><th>Region</th><th>Owner</th><th>Controls (TOMs)</th></tr></thead>
          <tbody>{system_rows}</tbody>
        </table>
      </div>
      <div>
        <h2>3. Third-Party Processors & Cross-Border Safeguards</h2>
        <table>
          <thead><tr><th>Vendor</th><th>Country</th><th>DPA Status</th><th>Safeguard</th></tr></thead>
          <tbody>{vendor_rows}</tbody>
        </table>
      </div>
    </div>

    <div class="signoff">
      <div>Prepared By: ___________________________ (GRC / Privacy Lead)</div>
      <div>Reviewed & Approved By: ___________________________ (Data Protection Officer)</div>
      <div>Date: ___________________</div>
    </div>
  </div>
</body>
</html>"""
    return HTMLResponse(content=html_content)

@app.get("/api/lineage/aggregate")
def get_aggregate_lineage(
    org_id: int = Query(...),
    sub_group: str = Query("All"),
    db: Session = Depends(get_db)
):
    query = db.query(ProcessingActivity).filter(ProcessingActivity.organization_id == org_id)
    if sub_group and sub_group != "All":
        query = query.filter(ProcessingActivity.sub_group == sub_group)
    activities = query.order_by(ProcessingActivity.id.asc()).all()

    vendors_map = {
        v.name: v
        for v in db.query(VendorCatalog).filter(VendorCatalog.organization_id == org_id).all()
    }

    nodes = []
    edges = []
    seen_nodes = set()
    seen_edges = set()

    principals_list = []
    systems_list = []
    vendors_list = []

    for a in activities:
        for p in (a.data_principals or []):
            if p not in principals_list:
                principals_list.append(p)
        for s in (a.systems_used or []):
            if s not in systems_list:
                systems_list.append(s)
        for v in (a.vendors_used or []):
            if v not in vendors_list:
                vendors_list.append(v)

    # Column 1 (x=20): Data Principals
    for idx, p in enumerate(principals_list):
        nid = f"agg-p-{p}"
        seen_nodes.add(nid)
        nodes.append({
            "id": nid,
            "position": {"x": 20, "y": idx * 95 + 30},
            "data": {"label": f"Principals:\n{p}"},
            "style": {
                "background": "#eff6ff",
                "border": "1.5px solid #3b82f6",
                "borderRadius": "8px",
                "fontSize": "11px",
                "fontWeight": "600",
                "width": 160
            }
        })

    # Column 2 (x=260): Processing Activities
    for idx, a in enumerate(activities):
        nid = f"agg-a-{a.id}"
        seen_nodes.add(nid)
        is_high = a.risk_score in ("High", "Critical")
        nodes.append({
            "id": nid,
            "position": {"x": 260, "y": idx * 105 + 20},
            "data": {"label": f"{a.activity_code}: {a.process_name}\n[{a.risk_score} Risk]"},
            "style": {
                "background": "#fef2f2" if is_high else "#f0fdf4",
                "border": f"1.5px solid {'#ef4444' if is_high else '#22c55e'}",
                "borderRadius": "8px",
                "fontSize": "11px",
                "fontWeight": "600",
                "width": 200
            }
        })

        for p in (a.data_principals or []):
            eid = f"e-p-{p}-a-{a.id}"
            if eid not in seen_edges:
                seen_edges.add(eid)
                edges.append({
                    "id": eid,
                    "source": f"agg-p-{p}",
                    "target": nid,
                    "animated": True
                })

        for s in (a.systems_used or []):
            eid = f"e-a-{a.id}-s-{s}"
            if eid not in seen_edges:
                seen_edges.add(eid)
                edges.append({
                    "id": eid,
                    "source": nid,
                    "target": f"agg-s-{s}"
                })

        for v in (a.vendors_used or []):
            eid = f"e-a-{a.id}-v-{v}"
            if eid not in seen_edges:
                seen_edges.add(eid)
                edges.append({
                    "id": eid,
                    "source": nid,
                    "target": f"agg-v-{v}",
                    "animated": True,
                    "style": {"stroke": "#d97706"}
                })

    # Column 3 (x=540): Shared Internal Systems
    for idx, s in enumerate(systems_list):
        nid = f"agg-s-{s}"
        if nid not in seen_nodes:
            seen_nodes.add(nid)
            nodes.append({
                "id": nid,
                "position": {"x": 540, "y": idx * 95 + 30},
                "data": {"label": f"System:\n{s}"},
                "style": {
                    "background": "#f8fafc",
                    "border": "1.5px solid #475569",
                    "borderRadius": "8px",
                    "fontSize": "11px",
                    "fontWeight": "600",
                    "width": 165
                }
            })

    # Column 4 (x=780): Third-Party Vendors / Processors
    for idx, v in enumerate(vendors_list):
        nid = f"agg-v-{v}"
        if nid not in seen_nodes:
            seen_nodes.add(nid)
            v_obj = vendors_map.get(v)
            country = v_obj.country if v_obj else "Unverified"
            nodes.append({
                "id": nid,
                "position": {"x": 780, "y": idx * 95 + 30},
                "data": {"label": f"Vendor: {v}\n({country})"},
                "style": {
                    "background": "#fffbeb",
                    "border": "1.5px solid #d97706",
                    "borderRadius": "8px",
                    "fontSize": "11px",
                    "fontWeight": "600",
                    "width": 175
                }
            })

    return {"nodes": nodes, "edges": edges}

#docker exec -t ropa_postgres pg_dump -U ropa_admin ropa_db > ropa_backup.sql
#for sql snapshots, use pg_dump with -Fc for compressed format and restore with pg_restore