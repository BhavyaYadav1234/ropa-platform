from sqlalchemy import Column, Integer, String, Boolean, DateTime, JSON, Text, ForeignKey, UniqueConstraint
from sqlalchemy.sql import func
from .database import Base


class Organization(Base):
    __tablename__ = "organizations"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(150), unique=True, nullable=False, index=True)
    industry = Column(String(100), default="Technology")
    home_jurisdiction = Column(String(100), default="India")
    sub_groups = Column(JSON, default=lambda: ["Clients", "Employees", "Vendors"])
    created_at = Column(DateTime(timezone=True), server_default=func.now())

class SystemCatalog(Base):
    __tablename__ = "systems_catalog"
    id = Column(Integer, primary_key=True, index=True)
    organization_id = Column(Integer, ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(150), nullable=False, index=True)
    hosting_region = Column(String(100), default="India")
    owner_dept = Column(String(100), default="IT")
    security_controls = Column(JSON, default=list)
    __table_args__ = (UniqueConstraint("organization_id", "name", name="uq_org_system"),)

class VendorCatalog(Base):
    __tablename__ = "vendors_catalog"
    id = Column(Integer, primary_key=True, index=True)
    organization_id = Column(Integer, ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(150), nullable=False, index=True)
    country = Column(String(100), default="India")
    dpa_signed = Column(Boolean, default=False)
    transfer_safeguard = Column(String(150), default="None")
    __table_args__ = (UniqueConstraint("organization_id", "name", name="uq_org_vendor"),)

class ProcessingActivity(Base):
    __tablename__ = "processing_activities"
    id = Column(Integer, primary_key=True, index=True)
    organization_id = Column(Integer, ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True)
    sub_group = Column(String(100), nullable=False, default="Clients", index=True)  # Clients, Employees, Vendors
    activity_code = Column(String(50), index=True)
    process_name = Column(String(200), nullable=False)
    department = Column(String(100), nullable=False)
    process_owner = Column(String(150), default="Unassigned")
    purpose = Column(Text, nullable=False)
    lawful_basis = Column(String(100), nullable=False)
    notice_id = Column(String(100), default="")

    data_principals = Column(JSON, default=list)
    data_elements = Column(JSON, default=list)
    systems_used = Column(JSON, default=list)
    vendors_used = Column(JSON, default=list)

    retention_period = Column(String(100), default="Not Defined")
    deletion_trigger = Column(String(150), default="Manual Review")
    rights_mechanism = Column(String, default="DPO Grievance Email Desk")
    dpia_status = Column(String, default="Not Started")  # Not Started, In Progress, Completed
    mitigating_controls = Column(JSON, default=list)    # e.g. ["Encryption at Rest (AES-256)", "Role-Based Access Control"]
    dpia_notes = Column(String, default="")
    automated_profiling = Column(Boolean, default=False)
    status = Column(String(50), default="Draft")

    # Auto-inferred fields
    is_sensitive = Column(Boolean, default=False)
    involves_minors = Column(Boolean, default=False)
    cross_border_transfer = Column(Boolean, default=False)
    dpia_required = Column(Boolean, default=False)
    risk_score = Column(String(20), default="Low")
    applicable_frameworks = Column(JSON, default=list)
    compliance_gaps = Column(JSON, default=list)

    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
    __table_args__ = (UniqueConstraint("organization_id", "activity_code", name="uq_org_activity_code"),)

class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    organization_id = Column(Integer, ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False)
    activity_id = Column(Integer, ForeignKey("processing_activities.id", ondelete="CASCADE"), nullable=False)
    action = Column(String, nullable=False)        # Created, Updated, Cloned, DPO Approved, Re-Evaluated
    actor = Column(String, default="DPO / Admin")
    details = Column(String, default="")
    created_at = Column(DateTime(timezone=True), server_default=func.now())