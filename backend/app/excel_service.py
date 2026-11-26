import io
import pandas as pd
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from sqlalchemy.orm import Session
from .models import ProcessingActivity, SystemCatalog, VendorCatalog, Organization
from .rules_engine import evaluate_activity

RISK_COLORS = {
    "Critical": "FCA5A5",
    "High": "FDBA74",
    "Medium": "FDE047",
    "Low": "86EFAC"
}

HEADERS_ROPA = [
    "Activity_Code", "Sub_Group", "Process_Name", "Department", "Process_Owner", "Purpose",
    "Lawful_Basis", "Notice_ID", "Data_Principals", "Data_Elements",
    "Systems_Used", "Vendors_Used", "Retention_Period", "Deletion_Trigger",
    "Automated_Profiling", "Risk_Score", "DPIA_Required", "Cross_Border",
    "Status", "Applicable_Frameworks", "Auto_Detected_Gaps"
]

def _activity_to_row(act: ProcessingActivity) -> list:
    return [
        act.activity_code,
        act.sub_group,
        act.process_name,
        act.department,
        act.process_owner,
        act.purpose,
        act.lawful_basis,
        act.notice_id,
        ", ".join(act.data_principals or []),
        ", ".join(act.data_elements or []),
        ", ".join(act.systems_used or []),
        ", ".join(act.vendors_used or []),
        act.retention_period,
        act.deletion_trigger,
        "Yes" if act.automated_profiling else "No",
        act.risk_score,
        "Yes" if act.dpia_required else "No",
        "Yes" if act.cross_border_transfer else "No",
        act.status,
        ", ".join(act.applicable_frameworks or []),
        " | ".join(act.compliance_gaps or ["None"])
    ]

def generate_excel_report(db: Session, org_id: int, sub_group: str | None = None) -> bytes:
    org = db.query(Organization).filter(Organization.id == org_id).first()
    wb = Workbook()
    header_fill = PatternFill("solid", fgColor="1E293B")
    header_font = Font(bold=True, color="FFFFFF", size=11)
    thin_border = Border(
        left=Side(style="thin", color="CBD5E1"),
        right=Side(style="thin", color="CBD5E1"),
        top=Side(style="thin", color="CBD5E1"),
        bottom=Side(style="thin", color="CBD5E1"),
    )

    query = db.query(ProcessingActivity).filter(ProcessingActivity.organization_id == org_id)
    if sub_group and sub_group.lower() != "all":
        query = query.filter(ProcessingActivity.sub_group.ilike(sub_group))
    activities = query.order_by(ProcessingActivity.id).all()

    # TAB 1: Master RoPA Register for this Tenant
    ws1 = wb.active
    ws1.title = "1_RoPA_Register"
    ws1.append(HEADERS_ROPA)
    for act in activities:
        ws1.append(_activity_to_row(act))

    # Sub-Group Dedicated Tabs (Clients, Employees, Vendors) when exporting full org
    created_sheets = [ws1]
    if not sub_group or sub_group.lower() == "all":
        for sg in (org.sub_groups if org else ["Clients", "Employees", "Vendors"]):
            ws_sg = wb.create_sheet(f"{sg[:25]}_RoPA")
            ws_sg.append(HEADERS_ROPA)
            for act in [a for a in activities if (a.sub_group or "").lower() == sg.lower()]:
                ws_sg.append(_activity_to_row(act))
            created_sheets.append(ws_sg)

    # Systems Catalog Tab (Tenant-Scoped)
    ws_sys = wb.create_sheet("Systems_Catalog")
    ws_sys.append(["System_Name", "Hosting_Region", "Owner_Department", "Security_Controls"])
    for s in db.query(SystemCatalog).filter(SystemCatalog.organization_id == org_id).all():
        ws_sys.append([s.name, s.hosting_region, s.owner_dept, ", ".join(s.security_controls or [])])
    created_sheets.append(ws_sys)

    # Vendors Catalog Tab (Tenant-Scoped)
    ws_ven = wb.create_sheet("Vendors_Catalog")
    ws_ven.append(["Vendor_Name", "Country", "DPA_Signed", "Transfer_Safeguard"])
    for v in db.query(VendorCatalog).filter(VendorCatalog.organization_id == org_id).all():
        ws_ven.append([v.name, v.country, "Yes" if v.dpa_signed else "No", v.transfer_safeguard])
    created_sheets.append(ws_ven)

    for ws in created_sheets:
        ws.freeze_panes = "A2"
        for cell in ws[1]:
            cell.fill = header_fill
            cell.font = header_font
            cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        for row in ws.iter_rows(min_row=2):
            for cell in row:
                cell.border = thin_border
                cell.alignment = Alignment(vertical="top", wrap_text=True)
                if ws.title.endswith("RoPA") or ws.title == "1_RoPA_Register":
                    if cell.column == 16 and cell.value in RISK_COLORS:
                        cell.fill = PatternFill("solid", fgColor=RISK_COLORS[cell.value])
        for col in ws.columns:
            ws.column_dimensions[col[0].column_letter].width = 22

    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return buf.read()


def _split_csv_cell(val) -> list[str]:
    if pd.isna(val) or str(val).strip() == "":
        return []
    return [item.strip() for item in str(val).split(",") if item.strip()]


def import_excel_file(
    file_bytes: bytes,
    db: Session,
    org_id: int,
    default_sub_group: str = "Clients",
    column_map: dict | None = None
) -> dict:
    excel_data = pd.ExcelFile(io.BytesIO(file_bytes))

    # 1. Import Systems Catalog (Tenant-Scoped)
    if "Systems_Catalog" in excel_data.sheet_names or "2_Systems_Catalog" in excel_data.sheet_names:
        s_sheet = "Systems_Catalog" if "Systems_Catalog" in excel_data.sheet_names else "2_Systems_Catalog"
        df_sys = pd.read_excel(excel_data, s_sheet).fillna("")
        for _, r in df_sys.iterrows():
            name = str(r.get("System_Name", "")).strip()
            if not name:
                continue
            sys_obj = db.query(SystemCatalog).filter(
                SystemCatalog.organization_id == org_id, SystemCatalog.name.ilike(name)
            ).first()
            if not sys_obj:
                sys_obj = SystemCatalog(organization_id=org_id, name=name)
                db.add(sys_obj)
            sys_obj.hosting_region = str(r.get("Hosting_Region", "India")).strip() or "India"
            sys_obj.owner_dept = str(r.get("Owner_Department", "IT")).strip()
            sys_obj.security_controls = _split_csv_cell(r.get("Security_Controls", ""))
        db.flush()

    # 2. Import Vendors Catalog (Tenant-Scoped)
    if "Vendors_Catalog" in excel_data.sheet_names or "3_Vendors_Catalog" in excel_data.sheet_names:
        v_sheet = "Vendors_Catalog" if "Vendors_Catalog" in excel_data.sheet_names else "3_Vendors_Catalog"
        df_ven = pd.read_excel(excel_data, v_sheet).fillna("")
        for _, r in df_ven.iterrows():
            name = str(r.get("Vendor_Name", "")).strip()
            if not name:
                continue
            ven_obj = db.query(VendorCatalog).filter(
                VendorCatalog.organization_id == org_id, VendorCatalog.name.ilike(name)
            ).first()
            if not ven_obj:
                ven_obj = VendorCatalog(organization_id=org_id, name=name)
                db.add(ven_obj)
            ven_obj.country = str(r.get("Country", "India")).strip() or "India"
            ven_obj.dpa_signed = str(r.get("DPA_Signed", "")).strip().lower() in ("yes", "true", "1")
            ven_obj.transfer_safeguard = str(r.get("Transfer_Safeguard", "None")).strip()
        db.flush()

    # 3. Import RoPA Activities
    target_sheet = "1_RoPA_Register" if "1_RoPA_Register" in excel_data.sheet_names else excel_data.sheet_names[0]
    df_ropa = pd.read_excel(excel_data, target_sheet).fillna("")

    if column_map:
        df_ropa = df_ropa.rename(columns=column_map)

    imported_count = 0
    for _, row in df_ropa.iterrows():
        p_name = str(row.get("Process_Name", "")).strip()
        if not p_name:
            continue

        code = str(row.get("Activity_Code", "")).strip()
        act = db.query(ProcessingActivity).filter(
            ProcessingActivity.organization_id == org_id,
            ProcessingActivity.activity_code == code
        ).first() if code else None

        if not act:
            count = db.query(ProcessingActivity).filter(ProcessingActivity.organization_id == org_id).count() + 1
            act = ProcessingActivity(
                organization_id=org_id,
                activity_code=code or f"ROPA-{count:03d}"
            )
            db.add(act)

        row_sg = str(row.get("Sub_Group", "")).strip()
        act.sub_group = row_sg if row_sg else (default_sub_group if default_sub_group != "All" else "Clients")
        act.process_name = p_name
        act.department = str(row.get("Department", "General")).strip() or "General"
        act.process_owner = str(row.get("Process_Owner", "Unassigned")).strip()
        act.purpose = str(row.get("Purpose", "Operational Processing")).strip()
        act.lawful_basis = str(row.get("Lawful_Basis", "Consent")).strip()
        act.notice_id = str(row.get("Notice_ID", "")).strip()
        act.data_principals = _split_csv_cell(row.get("Data_Principals", ""))
        act.data_elements = _split_csv_cell(row.get("Data_Elements", ""))
        act.systems_used = _split_csv_cell(row.get("Systems_Used", ""))
        act.vendors_used = _split_csv_cell(row.get("Vendors_Used", ""))
        act.retention_period = str(row.get("Retention_Period", "Not Defined")).strip()
        act.deletion_trigger = str(row.get("Deletion_Trigger", "Manual Review")).strip()
        act.automated_profiling = str(row.get("Automated_Profiling", "")).strip().lower() in ("yes", "true", "1")

        evaluate_activity(act, db)
        imported_count += 1

    db.commit()
    return {"imported": imported_count, "sheet_used": target_sheet}