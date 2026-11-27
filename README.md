# Open-Source RoPA & Privacy Lineage Platform

Multi-tenant Record of Processing Activities (RoPA), Data Lineage, and DPIA Compliance platform aligned with **India's Digital Personal Data Protection (DPDP) Act 2023**, **ISO/IEC 27701**, and **GDPR Article 30**.

## Regulatory & Standards References

The deterministic rules engine and risk scoring logic in this project are mapped against public statutory and compliance frameworks:

* **Digital Personal Data Protection (DPDP) Act, 2023 (India):** Section 5 (Notice), Section 6 (Consent), Section 7 (Certain Legitimate Uses), Section 9 (Processing of Personal Data of Children), Section 11–13 (Rights & Duties of Data Principals), and Section 16 (Cross-Border Transfers).
* **ISO/IEC 27701:2019:** Privacy Information Management System (PIMS) requirements for PII Controllers and PII Processors.
* **EU GDPR Article 30:** Standard Record of Processing Activities (RoPA) documentation baseline.

* **Live Demo:** [https://ropa-platform.vercel.app](https://ropa-platform.vercel.app) *(Note: Hosted on Render's free tier—the first request after 15 minutes of inactivity takes ~50 seconds to wake up). And changes made by any user are visble to all.*
* **License:** MIT License (Free & Open Source)

## Why This Project Exists (Open-Source & Zero-AI-Cost Design)

This platform is built as a **free, open-source Record of Processing Activities (RoPA) and DPIA register** tailored specifically for **small and growing organizations** preparing for **India's Digital Personal Data Protection (DPDP) Act, 2023** compliance—without requiring expensive enterprise GRC licenses.

* **Deterministic Rules Engine (No Paid LLM / AI Agents):** Instead of relying on paid LLM APIs or autonomous AI agents that incur recurring token costs and risk hallucinating regulatory obligations, all compliance gap detection, risk scoring, DPIA triggers, and cross-border transfer checks run on a **100% deterministic, zero-cost Python rules engine**. Organizations can self-host it with zero ongoing API bills.
* **Built for Practical DPDPA Record-Keeping:** Helps small teams maintain structured records across business units (`Clients`, `Employees`, `Vendors`), track lawful bases and notice IDs, map data lineage across internal systems and third-party processors, and export audit-ready Excel workbooks or printable PDF reports.

> **Work in Progress / Learning Project:** This repository is an active, evolving learning project built to explore practical privacy engineering, DPDPA compliance workflows, and full-stack architecture. Features and schemas are actively iterated upon and should be reviewed by your legal or DPO team before relying on them for formal regulatory filings.

## Core Capabilities

* **Multi-Tenant & Stakeholder Sub-Groups:** Isolate processing registers across organizations and stakeholder groups (`Clients`, `Employees`, `Vendors`, `Minors`, custom sub-groups), including full tenant deletion.
* **4-Step Guided Activity Wizard + Live Rules Preview:** Real-time deterministic evaluation of Risk Score (`Low` / `Medium` / `High` / `Critical`), DPIA triggers, missing Privacy Notice IDs, DPDP Sec. 9 minor safeguards, and DPDP Sec. 11–13 Data Principal rights mechanisms.
* **Interactive & Aggregate Data Lineage (React Flow):** Switch between single-activity data flows and an organization-wide / sub-group architecture map connecting Data Principals, Processing Activities, Internal Systems, and Third-Party Processors.
* **Systems & Third-Party Vendor Catalogs:** Track hosting regions, security controls (TOMs), Data Processing Agreement (DPA) sign-off status, and cross-border transfer safeguards.
* **DPIA & Safeguard Remediation Tracker:** Document Technical & Organizational Measures (TOMs), residual risk notes, and DPIA completion status for High/Critical activities.
* **Immutable Audit & Accountability Log:** Chronological audit trail recording `Created`, `Updated`, `Cloned`, `DPIA Updated`, and `DPO Approved` actions.
* **Standardized Excel Import/Export & Landscape PDF Audit Report:** Downloadable `.xlsx` template, column-mapped bulk ingestion, register export, and print-ready executive RoPA/DPIA summary reports.

## Tech Stack

* **Frontend:** React, TypeScript, Vite, Tailwind CSS, `@xyflow/react`, `lucide-react`
* **Backend:** Python 3.12, FastAPI, SQLAlchemy, Pydantic, Pandas / OpenPyXL
* **Database:** PostgreSQL 17 (`postgres:17-alpine` locally / Neon Serverless Postgres in production)
* **Infrastructure:** Docker & Docker Compose (Self-Hosted) | Vercel + Render + Neon (Cloud Demo)

## Self-Hosting Quick Start (Docker)

```bash
git clone [https://github.com/BhavyaYadav1234/ropa-platform.git](https://github.com/BhavyaYadav1234/ropa-platform.git)
cd ropa-platform
docker compose up -d --build

Web Dashboard: http://127.0.0.1:5173

FastAPI Swagger Docs: http://127.0.0.1:8000/docs

Full End-to-End Verification Checklist
Run through one quick pass on http://127.0.0.1:5173 (or the live demo) to confirm everything works smoothly together:

Create / Switch Organization & Sub-Group in the top bar.

Create a High-Risk Activity in the wizard (e.g., selecting PAN Card or Minors (Under 18)) and verify the Live Rules Preview flags DPIA: Required.

Complete DPIA & DPO Sign-Off on the right-hand inspector panel, then inspect the Audit & Accountability Log timeline below it.

Toggle Full Map on the React Flow canvas to inspect cross-system and cross-vendor connections.

Click Audit Report in the top bar and export a landscape PDF summary.

## Contributing & Feedback

Since this is an active learning project, contributions, bug reports, and compliance rule suggestions are very welcome!

* **Report a Bug or Suggest a Rule:** Open an issue in the [GitHub Issues](https://github.com/BhavyaYadav1234/ropa-platform/issues) tab.
* **Submit Improvements:** Fork the repository, create a feature branch (`git checkout -b feature/your-idea`), and open a Pull Request.
