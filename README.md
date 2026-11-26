# Enterprise RoPA & Privacy Lineage Platform

Multi-tenant Record of Processing Activities (RoPA), Data Lineage, and DPIA Compliance platform aligned with **India's Digital Personal Data Protection (DPDP) Act 2023**, **ISO/IEC 27701**, and **GDPR Article 30**.

## Core Capabilities

* **Multi-Tenant & Stakeholder Sub-Groups:** Isolate processing registers across organizations and stakeholder groups (`Clients`, `Employees`, `Vendors`, `Minors`, custom sub-groups).
* **4-Step Guided Activity Wizard + Live Rules Preview:** Real-time deterministic evaluation of Risk Score (`Low` / `Medium` / `High` / `Critical`), DPIA triggers, missing Privacy Notice IDs, DPDP Sec. 9 minor safeguards, and DPDP Sec. 11–13 Data Principal rights mechanisms.
* **Interactive & Aggregate Data Lineage (React Flow):** Switch between single-activity data flows and an organization-wide / sub-group architecture map connecting Data Principals, Processing Activities, Internal Systems, and Third-Party Processors.
* **Systems & Third-Party Vendor Catalogs:** Track hosting regions, security controls (TOMs), Data Processing Agreement (DPA) sign-off status, and cross-border transfer safeguards.
* **DPIA & Safeguard Remediation Tracker:** Document Technical & Organizational Measures (TOMs), residual risk notes, and DPIA completion status for High/Critical activities.
* **Immutable Audit & Accountability Log:** Chronological audit trail recording `Created`, `Updated`, `Cloned`, `DPIA Updated`, and `DPO Approved` actions.
* **Standardized Excel Import/Export & Landscape PDF Audit Report:** Downloadable `.xlsx` template, column-mapped bulk ingestion, register export, and print-ready executive RoPA/DPIA summary reports.

## Tech Stack

* **Frontend:** React, TypeScript, Vite, Tailwind CSS, `@xyflow/react`, `lucide-react`
* **Backend:** Python 3.12, FastAPI, SQLAlchemy, Pydantic, Pandas / OpenPyXL
* **Database:** PostgreSQL 17 (`postgres:17-alpine`)
* **Infrastructure:** Docker & Docker Compose

## Quick Start

```bash
docker compose up -d --build

Web Dashboard: http://127.0.0.1:5173

FastAPI Swagger Docs: http://127.0.0.1:8000/docs

### Full End-to-End Verification Checklist
Run through one quick pass on **`[http://127.0.0.1:5173](http://127.0.0.1:5173)`** to confirm everything works smoothly together:
1. **Create / Switch Organization & Sub-Group** in the top bar.
2. **Create a High-Risk Activity** in the wizard (e.g., selecting `PAN Card` or `Minors (Under 18)`) and verify the **Live Rules Preview** flags `DPIA: Required`.
3. **Complete DPIA & DPO Sign-Off** on the right-hand inspector panel, then inspect the **Audit & Accountability Log** timeline below it.
4. **Toggle `Full Map`** on the React Flow canvas to inspect cross-system and cross-vendor connections.
5. **Click `Audit Report`** in the top bar and export a landscape PDF summary.