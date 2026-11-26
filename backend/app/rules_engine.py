from sqlalchemy.orm import Session
from .models import ProcessingActivity, SystemCatalog, VendorCatalog, Organization

SENSITIVE_KEYWORDS = {
    "aadhaar", "pan", "passport", "biometric", "fingerprint", "face",
    "health", "medical", "diagnosis", "genetic", "caste", "religion",
    "sexual", "political", "credit card", "cvv", "bank account", "password", "salary"
}

FINANCIAL_KEYWORDS = {"credit card", "cvv", "bank account", "upi", "ifsc", "pan", "salary"}
MINOR_KEYWORDS = {"minor", "child", "children", "student", "under 18", "juvenile"}

def evaluate_activity(activity: ProcessingActivity, db: Session) -> ProcessingActivity:
    org = db.query(Organization).filter(Organization.id == activity.organization_id).first()
    home_jurisdiction = (org.home_jurisdiction if org else "India").lower()

    gaps = []
    frameworks = {"DPDP Act 2023", "ISO/IEC 27701"}
    risk_points = 0

    elements_lower = [e.strip().lower() for e in (activity.data_elements or [])]
    principals_lower = [p.strip().lower() for p in (activity.data_principals or [])]
    purpose_lower = (activity.purpose or "").lower()
    basis_lower = (activity.lawful_basis or "").lower()
    sub_group_lower = (activity.sub_group or "clients").lower()

    # 1. Sub-Group Specific Checks
    if sub_group_lower == "employees" and "consent" in basis_lower:
        gaps.append("DPDP Sec. 7(i) Advisory: Employee data is typically processed under 'Certain Legitimate Uses (Employment)' rather than Consent (which can be withdrawn).")

    if sub_group_lower == "vendors" and len(activity.vendors_used or []) == 0:
        gaps.append("Vendor Sub-Group Gap: Specify the third-party vendor/entity under 'External Vendors'.")

    # 2. Sensitive Data & PCI/Health Frameworks
    matched_sensitive = [e for e in elements_lower if any(kw in e for kw in SENSITIVE_KEYWORDS)]
    activity.is_sensitive = len(matched_sensitive) > 0
    if activity.is_sensitive:
        risk_points += 3
        frameworks.add("GDPR Art. 9 / SPDI")

    if any(any(kw in e for kw in FINANCIAL_KEYWORDS) for e in elements_lower):
        frameworks.add("PCI-DSS / RBI Guidelines")
        risk_points += 2

    # 3. Minors / Children's Data
    activity.involves_minors = any(any(kw in p for kw in MINOR_KEYWORDS) for p in principals_lower)
    if activity.involves_minors:
        risk_points += 4
        gaps.append("DPDP Sec. 9: Verifiable parental consent & tracking ban required for minors' data.")

    # 4. Tenant-Scoped Systems & Vendors Lookup
    cross_border = False
    for sys_name in (activity.systems_used or []):
        sys_obj = db.query(SystemCatalog).filter(
            SystemCatalog.organization_id == activity.organization_id,
            SystemCatalog.name.ilike(sys_name.strip())
        ).first()
        if not sys_obj:
            sys_obj = SystemCatalog(
                organization_id=activity.organization_id,
                name=sys_name.strip(),
                hosting_region="Unknown"
            )
            db.add(sys_obj)
            db.flush()
            gaps.append(f"System '{sys_name}' auto-registered under {org.name if org else 'Tenant'} with Unknown region.")
        elif sys_obj.hosting_region.lower() not in (home_jurisdiction, "unknown"):
            cross_border = True

    for v_name in (activity.vendors_used or []):
        v_obj = db.query(VendorCatalog).filter(
            VendorCatalog.organization_id == activity.organization_id,
            VendorCatalog.name.ilike(v_name.strip())
        ).first()
        if not v_obj:
            v_obj = VendorCatalog(
                organization_id=activity.organization_id,
                name=v_name.strip(),
                country="Unknown",
                dpa_signed=False
            )
            db.add(v_obj)
            db.flush()
            gaps.append(f"Vendor '{v_name}' auto-added—missing Data Processing Agreement (DPA) verification.")
        else:
            if not v_obj.dpa_signed:
                gaps.append(f"DPDP Sec. 8(2): Vendor '{v_name}' has no signed DPA on file.")
                risk_points += 2
            if v_obj.country.lower() not in (home_jurisdiction, "unknown"):
                cross_border = True
                if v_obj.transfer_safeguard in ("None", "", None):
                    gaps.append(f"Cross-border transfer to '{v_name}' ({v_obj.country}) lacks a transfer safeguard.")
                    risk_points += 2

    activity.cross_border_transfer = cross_border
    if cross_border:
        risk_points += 2

    # 5. Lawful Basis & Notice Contradiction Checks
    if "consent" in basis_lower and not (activity.notice_id or "").strip():
        gaps.append("DPDP Sec. 5: Lawful basis is Consent, but Privacy Notice ID is missing.")
        risk_points += 2

    if ("marketing" in purpose_lower or "promotional" in purpose_lower) and "legal obligation" in basis_lower:
        gaps.append("Invalid Lawful Basis: Direct marketing cannot rely on 'Legal Obligation'.")
        risk_points += 3

    if not activity.retention_period or activity.retention_period.lower() in ("not defined", "indefinite", "forever", ""):
        gaps.append("Storage Limitation Gap: Retention period is indefinite or undefined.")
        risk_points += 2

    # 6. Automated DPIA & Risk Score
    activity.dpia_required = bool(
        activity.is_sensitive or activity.involves_minors or activity.automated_profiling or risk_points >= 6
    )
    if activity.dpia_required:
        gaps.append("Mandatory DPIA Triggered: High-risk/sensitive processing requires a completed DPIA.")

    if risk_points >= 8:
        activity.risk_score = "Critical"
    elif risk_points >= 5:
        activity.risk_score = "High"
    elif risk_points >= 2:
        activity.risk_score = "Medium"
    else:
        activity.risk_score = "Low"

    activity.applicable_frameworks = sorted(list(frameworks))
    activity.compliance_gaps = gaps
    activity.status = "Needs Action" if len(gaps) > 0 else "Ready for Approval"
    return activity


def build_lineage_graph(activity: ProcessingActivity) -> dict:
    nodes = []
    edges = []

    center_id = f"act-{activity.id}"
    nodes.append({
        "id": center_id,
        "position": {"x": 320, "y": 150},
        "data": {"label": f"[{activity.sub_group}] {activity.process_name}\n({activity.lawful_basis})"},
        "style": {"background": "#1e293b", "color": "#fff", "borderRadius": "8px", "padding": "10px", "fontWeight": "bold"}
    })

    for idx, principal in enumerate(activity.data_principals or [activity.sub_group]):
        nid = f"prin-{idx}"
        nodes.append({
            "id": nid,
            "position": {"x": 20, "y": 50 + idx * 90},
            "data": {"label": f"{principal}"},
            "style": {"background": "#e0f2fe", "border": "1px solid #0284c7", "borderRadius": "6px"}
        })
        edges.append({"id": f"e-{nid}-{center_id}", "source": nid, "target": center_id, "label": ", ".join((activity.data_elements or [])[:3])})

    for idx, sys_name in enumerate(activity.systems_used or []):
        nid = f"sys-{idx}"
        nodes.append({
            "id": nid,
            "position": {"x": 650, "y": 40 + idx * 85},
            "data": {"label": f"{sys_name}"},
            "style": {"background": "#dcfce7", "border": "1px solid #16a34a", "borderRadius": "6px"}
        })
        edges.append({"id": f"e-{center_id}-{nid}", "source": center_id, "target": nid, "label": "Stores/Processes"})

    for idx, v_name in enumerate(activity.vendors_used or []):
        nid = f"ven-{idx}"
        nodes.append({
            "id": nid,
            "position": {"x": 650, "y": 240 + idx * 85},
            "data": {"label": f"{v_name}"},
            "style": {"background": "#fef3c7", "border": "1px solid #d97706", "borderRadius": "6px"}
        })
        edges.append({"id": f"e-{center_id}-{nid}", "source": center_id, "target": nid, "label": "Shares With", "animated": True})

    return {"nodes": nodes, "edges": edges}