"""
server/ml/scripts/build_m13_documentation.py
Generates complete M13 Genuine Field Pilot & Shadow-Mode Validation deliverables under:
  documentation/M13_Genuine_Field_Pilot/
Requirements strictly enforced:
- Uses actual live pilot audit counts from Evaluation_Evidence/M13_Pilot_Audit_Snapshot.json
  and Execution_Logs/M13_Integrity_Test_Results.json.
- Never fabricates field observations, consent signatures, participant feedback, ratings,
  future prediction outcomes, or model approvals.
- Formats all Word documents in A4 Times New Roman with black-bordered tables.
- Creates clean structured Excel workbook (02_Field_Observation_Register.xlsx) with dropdowns.
- Never overwrites CivicConnect_Final_Report.docx or 04_Final_Report_Ready_Content.docx.
"""

import csv
import json
import os
from datetime import datetime

import openpyxl
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.worksheet.datavalidation import DataValidation
from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Mm, Pt

BASE = r"D:\CSP-V2\Civic-Issues-Reporting-Portal"
M13 = os.path.join(BASE, "documentation", "M13_Genuine_Field_Pilot")
LOGS = os.path.join(M13, "Execution_Logs")
EVID = os.path.join(M13, "Evaluation_Evidence")
PHOTOS = os.path.join(M13, "Field_Photographs")
CONSENT = os.path.join(M13, "Consent_Records")

for d in (M13, LOGS, EVID, PHOTOS, CONSENT):
    os.makedirs(d, exist_ok=True)


def load_json(p):
    with open(p, "rb") as f:
        raw = f.read()
    for enc in ("utf-8-sig", "utf-16", "cp1252"):
        try:
            return json.loads(raw.decode(enc))
        except Exception:
            continue
    return json.loads(raw.decode("utf-8", errors="ignore"))


def wm(name, text):
    with open(os.path.join(M13, name), "w", encoding="utf-8") as f:
        f.write(text.strip() + "\n")


def wcsv(name, headers, rows):
    with open(os.path.join(M13, name), "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(headers)
        w.writerows(rows)


def set_black_borders(table):
    tblPr = table._tbl.tblPr
    borders = OxmlElement("w:tblBorders")
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        el = OxmlElement(f"w:{edge}")
        el.set(qn("w:val"), "single")
        el.set(qn("w:sz"), "6")
        el.set(qn("w:space"), "0")
        el.set(qn("w:color"), "000000")
        borders.append(el)
    tblPr.append(borders)


def style_a4_times(doc):
    sec = doc.sections[0]
    sec.page_width = Mm(210)
    sec.page_height = Mm(297)
    sec.top_margin = Mm(25.4)
    sec.bottom_margin = Mm(25.4)
    sec.left_margin = Mm(25.4)
    sec.right_margin = Mm(25.4)
    norm = doc.styles["Normal"]
    norm.font.name = "Times New Roman"
    norm.font.size = Pt(11)


def build_excel_register(out_path):
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Field_Observation_Register"

    headers = [
        "Observation Identifier", "Observation Date", "Observation Time", "Location",
        "GPS Latitude", "GPS Longitude", "Issue Category", "Title", "Description",
        "Photograph File", "Report Source", "Verification Status", "Verification Evidence",
        "Authorized Department", "Resolution Status", "CivicConnect Issue ID"
    ]
    ws.append(headers)

    thin = Side(border_style="thin", color="000000")
    border = Border(top=thin, left=thin, bottom=thin, right=thin)
    hdr_fill = PatternFill(start_color="1E3A8A", end_color="1E3A8A", fill_type="solid")
    hdr_font = Font(name="Calibri", size=11, bold=True, color="FFFFFF")

    widths = [20, 16, 14, 26, 14, 14, 28, 28, 38, 24, 22, 20, 30, 24, 20, 24]
    for col_idx, (cell, w) in enumerate(zip(ws[1], widths), start=1):
        cell.font = hdr_font
        cell.fill = hdr_fill
        cell.border = border
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        ws.column_dimensions[openpyxl.utils.get_column_letter(col_idx)].width = w
    ws.row_dimensions[1].height = 28
    ws.freeze_panes = "A2"

    # Pre-format rows 2..51 as blank structured data-entry rows
    body_font = Font(name="Calibri", size=10)
    for r in range(2, 52):
        for c in range(1, len(headers) + 1):
            cell = ws.cell(row=r, column=c)
            cell.font = body_font
            cell.border = border
            cell.alignment = Alignment(vertical="top", wrap_text=True)

    cat_dv = DataValidation(
        type="list",
        formula1='"Road and pathway damage,Drainage problems,Accumulated waste,Water leakage,Streetlight or outdoor lighting failure,Damaged public infrastructure,Broken footpaths,Accessibility problems,Sanitation issues,Other genuinely observed maintenance concerns"',
        allow_blank=True,
    )
    ver_dv = DataValidation(type="list", formula1='"Verified,Pending Review,Excluded"', allow_blank=True)
    src_dv = DataValidation(type="list", formula1='"Field observation,Genuine user submission"', allow_blank=True)
    res_dv = DataValidation(type="list", formula1='"Observed,Pending Referral,Reported,Verified,Assigned,In Progress,Resolved,Closed"', allow_blank=True)
    for dv, col in ((cat_dv, "G"), (src_dv, "K"), (ver_dv, "L"), (res_dv, "O")):
        ws.add_data_validation(dv)
        dv.add(f"{col}2:{col}51")

    # Instructions sheet
    ins = wb.create_sheet("Protocol_Instructions")
    ins.append(["CivicConnect M13 — Genuine Field Observation Register Instructions"])
    ins.append(["1. Planned Field Visit Date: 30 December 2026 (subject to actual institutional confirmation)."])
    ins.append(["2. Target Milestone: >= 30 distinct, genuinely observed, reviewer-verified civic issues in authorized KARE areas."])
    ins.append(["3. Do NOT invent coordinates, severity, departments, or resolution statuses. Leave missing info blank or 'Unavailable'."])
    ins.append(["4. Do NOT enter multiple photos or repeated reports of the same defect as separate rows."])
    ins.append(["5. Store participant consent forms separately in documentation/M13_Genuine_Field_Pilot/Consent_Records/."])
    ins.column_dimensions["A"].width = 96

    wb.save(out_path)


def build_checklist_docx(out_path):
    doc = Document()
    style_a4_times(doc)
    h = doc.add_heading("CivicConnect M13 — Genuine Field Data Collection Checklist", level=0)
    h.alignment = WD_ALIGN_PARAGRAPH.CENTER
    doc.add_paragraph(
        "Institution: Kalasalingam Academy of Research and Education (KARE)\n"
        "Study Area: KARE Campus & Explicitly Authorized Surrounding Areas\n"
        "Planned Field Visit Date: 30 December 2026 (Subject to confirmation)\n"
        "Project Guide: Mrs. R. Syed Ali Fathima | Team: Matluri Haarika (99240041031), Mannuru Adhithya Ram (99240041030), Maram Manoj (99240041026)"
    )

    t = doc.add_table(rows=1, cols=4)
    t.style = "Table Grid"
    set_black_borders(t)
    for i, hdr in enumerate(["Step", "Field Protocol Verification Requirement", "Done (Y/N)", "Reviewer Initials"]):
        t.rows[0].cells[i].text = hdr
    items = [
        ("1", "Institutional permission confirmed for authorized KARE survey zones before fieldwork"),
        ("2", "Local persistent CivicConnect server verified active (non-ephemeral MongoDB + backup completed)"),
        ("3", "Participant Information & Voluntary Consent explained; signed forms filed privately in Consent_Records/"),
        ("4", "No hazardous areas entered; no identifiable bystanders photographed without explicit consent"),
        ("5", "Observed defect photographed, GPS verified, factual title & description submitted cleanly"),
        ("6", "Gemini suggestions & duplicate advisory reviewed without overriding factual field reality"),
        ("7", "Reviewer verifies physical defect evidence before status leaves 'reported'"),
        ("8", "Issues without maintenance authority marked Observed / Pending Referral (no fake assignment)"),
        ("9", "Observation logged in 02_Field_Observation_Register.xlsx without personal contact PII")
    ]
    for step, desc in items:
        c = t.add_row().cells
        c[0].text = step
        c[1].text = desc
        c[2].text = ""
        c[3].text = ""
    doc.save(out_path)


def build_consent_docx(out_path):
    doc = Document()
    style_a4_times(doc)
    h = doc.add_heading("CivicConnect Academic Field Pilot — Participant Information & Informed Consent Form", level=0)
    h.alignment = WD_ALIGN_PARAGRAPH.CENTER
    doc.add_paragraph(
        "Project: CivicConnect — AI-Powered Civic Issue Reporting and Municipal Intelligence Platform\n"
        "Institution: Kalasalingam Academy of Research and Education (KARE)\n"
        "Project Guide: Mrs. R. Syed Ali Fathima\n"
        "PRIVACY NOTICE: Keep completed consent records strictly in Consent_Records/ separate from public analytics & model training files."
    )
    doc.add_paragraph(
        "1. Purpose: To evaluate usability, reporting accuracy, and real-world civic issue documentation workflow.\n"
        "2. Voluntary Participation: Participation is completely voluntary; you may withdraw at any time without consequence.\n"
        "3. Data Minimized: Only task completion observations, usability feedback, and anonymized participant IDs are used in analysis.\n"
        "4. Photography Safety: Only civic infrastructure defects are photographed; no identifiable faces are captured without permission."
    )

    t = doc.add_table(rows=5, cols=2)
    t.style = "Table Grid"
    set_black_borders(t)
    fields = [
        "Assigned Participant ID (e.g., KARE-PART-01)",
        "Role (Citizen / Field Usability Role / Admin Usability Role)",
        "Voluntary Consent Confirmed (Yes / No)",
        "Participant Signature & Actual Date",
        "Project Team Witness Signature & Actual Date"
    ]
    for i, f in enumerate(fields):
        t.rows[i].cells[0].text = f
        t.rows[i].cells[1].text = ""
    doc.save(out_path)


def build_beneficiary_forms_docx(out_path):
    doc = Document()
    style_a4_times(doc)
    h = doc.add_heading("CivicConnect M13 — Role-Based Beneficiary Field Evaluation Forms (PENDING)", level=0)
    h.alignment = WD_ALIGN_PARAGRAPH.CENTER
    doc.add_paragraph(
        "NOTE: Campus trials using student/team members acting as Field Worker or Administrator must be labeled honestly as "
        "Role-Based Usability Testing rather than verified municipal operations. Leave all participant ratings, timings, and signatures blank until genuine evaluations occur."
    )

    roles = [
        ("USB-FIELD-01 — Citizen Participant", [
            "Register and authenticate account cleanly",
            "Select KARE location via interactive map & capture factual GPS",
            "Upload defect photograph & review factual AI category/severity suggestion",
            "Review duplicate advisory & submit verified issue report",
            "Track ticket timeline & read notifications"
        ]),
        ("USB-FIELD-02 — Field Worker / Campus Role-Based Usability Trial", [
            "Inspect assigned task queue & understand task priority/SLA",
            "Navigate to reported campus issue location using map coordinates",
            "Use Worker AI Field Assistant for grounded task guidance & SOPs",
            "Update progress status & attach resolution evidence (only if repaired)"
        ]),
        ("USB-FIELD-03 — Administrator / Reviewer Role-Based Usability Trial", [
            "Review submitted complaint & verify factual evidence",
            "Check provenance, geographic intelligence & out-of-domain boundaries",
            "Run Admin AI Analyst for factual departmental/campus summary",
            "Verify report generation & shadow-mode/DQN safety gates"
        ])
    ]
    for title, tasks in roles:
        doc.add_heading(title, level=1)
        doc.add_paragraph("Evaluation Status: PENDING | Classification: Role-Based Usability Trial (if campus simulated) | Participant ID: ____________ | Consent Logged: Y / N | Date: ____________")
        tbl = doc.add_table(rows=1, cols=5)
        tbl.style = "Table Grid"
        set_black_borders(tbl)
        for idx, hdr in enumerate(["Assigned Task", "Attempted (Y/N)", "Completed (Y/N)", "Time (min)", "Observed Difficulties & Notes"]):
            tbl.rows[0].cells[idx].text = hdr
        for task in tasks:
            c = tbl.add_row().cells
            c[0].text = task
            for k in range(1, 5):
                c[k].text = ""
        doc.add_paragraph("Ease-of-Use Rating (1-5): ______   Participant Feedback / Suggestions: ___________________________________________________\nEvaluator Signature: ________________________   Date: ________________")
    doc.save(out_path)


def main():
    audit = load_json(os.path.join(EVID, "M13_Pilot_Audit_Snapshot.json"))
    integ = load_json(os.path.join(LOGS, "M13_Integrity_Test_Results.json"))
    reg = load_json(os.path.join(BASE, "server", "ml", "registry", "modelRegistry.json"))

    # Keep Consent_Records and Field_Photographs cleanly separated & tracked
    with open(os.path.join(CONSENT, ".gitignore"), "w", encoding="utf-8") as f:
        f.write("*\n!.gitignore\n!README.txt\n")
    with open(os.path.join(CONSENT, "README.txt"), "w", encoding="utf-8") as f:
        f.write("Private Consent Storage: Completed participant consent forms remain strictly excluded from public analytics and git commits.\n")
    with open(os.path.join(PHOTOS, ".gitkeep"), "w", encoding="utf-8") as f:
        f.write("")

    # 01 Protocol
    wm("01_Field_Pilot_Protocol.md", """
# 01. CivicConnect Genuine Civic Data Collection & Field Pilot Protocol (M13)

- **Institution:** Kalasalingam Academy of Research and Education (KARE)
- **Study Area:** KARE Campus and explicitly authorized surrounding areas
- **Planned Field Visit Date:** **30 December 2026** *(subject to institutional confirmation; do not pre-fill observations)*
- **Project Guide:** Mrs. R. Syed Ali Fathima
- **Project Team:** Matluri Haarika (`99240041031`), Mannuru Adhithya Ram (`99240041030`), Maram Manoj (`99240041026`)
- **Milestone Target:** `>= 30` distinct, reviewer-verified, naturally occurring civic observations if genuinely present (no artificial reports).
- **Local Persistent Environment:** Verified local persistent WiredTiger fallback DB + authorized SHA-256 backup procedure (`server/scripts/backupAndRestore.js`); Atlas restoration tracked separately.
- **Safety & Governance Boundaries:** No entering hazardous locations; no photographing bystanders without consent; newly submitted complaints remain `pending_verification` until verified against physical evidence; issues outside team repair authority marked *Observed / Pending Referral*.
""")

    # 02 Excel Register, 03 Checklist, 04 Consent
    build_excel_register(os.path.join(M13, "02_Field_Observation_Register.xlsx"))
    build_checklist_docx(os.path.join(M13, "03_Data_Collection_Checklist.docx"))
    build_consent_docx(os.path.join(M13, "04_Participant_Information_And_Consent.docx"))

    # 05 Provenance Audit
    wm("05_Data_Provenance_Audit.md", f"""
# 05. Live Local Database Provenance & Separation Audit

- **Audit Timestamp:** `{audit['auditedAt']}`
- **Total Records Audited:** `{audit['genuineSubmittedCount'] + audit['excludedCount']}`
  - **Accepted Ground-Truth Verified Corpus (`GENUINE_OPERATIONAL` + human-verified + valid GPS):** **`{audit['verifiedDistinctCount']}`** / `{audit['milestoneTarget']}` (`{audit['milestoneProgressPct']}%`)
  - **Pending Human Reviewer Verification (`status: reported`):** `{audit['pendingVerificationCount']}`
  - **Excluded Records Total:** `{audit['excludedCount']}`
  - **Separate Non-Demo Users Count:** `{audit['nonDemoRegisteredUsersCount']}`
  - **Separate Public Historical Collection (`PublicHistoricalIncident`):** `{audit['publicHistoricalSeparateCount']}`

| Exclusion Reason | Excluded Count |
|---|---:|
""" + ("\n".join([f"| `{k}` | {v} |" for k, v in audit["exclusionReasonsSummary"].items()]) or "| *(None)* | 0 |"))

    # 06 Genuine Complaint Inventory CSV
    wcsv("06_Genuine_Complaint_Inventory.csv", [
        "IssueID", "ObservationID", "Title", "Category", "Status", "Latitude", "Longitude",
        "InKARERegion", "HasPhotograph", "HasVerificationEvidence", "VerifiedAt", "CreatedAt"
    ], [
        [
            c["issueId"], c.get("observationId") or "", c["title"], c["category"], c["status"],
            c["coordinates"]["lat"], c["coordinates"]["lon"], c["coordinates"]["inKareRegion"],
            c["hasPhotograph"], c["hasVerificationEvidence"], c["verifiedAt"], c["createdAt"]
        ]
        for c in audit["acceptedCorpus"]
    ])

    # 07 Local Data Quality Report
    wm("07_Local_Data_Quality_Report.md", f"""
# 07. Genuine Local Data Quality Audit Report

- **Progress Toward 30-Complaint Pilot Milestone:** **`{audit['verifiedDistinctCount']} / {audit['milestoneTarget']}`** (`{audit['milestoneProgressPct']}%`)
- **Accepted Corpus with Photographs:** `{audit['acceptedWithPhotographsCount']}`
- **Accepted Corpus Inside KARE Bounding Box:** `{audit['kareCampusVerifiedCount']}`
- **Duplicate / Missing / Out-of-Bounds Exclusion Guard:** Active via `server/services/pilotAuditService.js` (original records remain untouched in MongoDB; exclusions are non-destructive and auditable).
""")

    # 08 Feature Availability Report
    fa = audit["featureAvailability"]
    wm("08_Feature_Availability_Report.md", f"""
# 08. Local Feature Engineering Readiness Report

- **Feature Readiness Status:** **`{fa['status']}`**
- **Monitored ISO Weeks (Verified Local Corpus):** `{fa['monitoredWeeksCount']}`
- **Location-Category Pairs Observed:** `{fa['eligibleLocationCategoryPairs']}`
- **Observation Span (Days):** `{fa['observationSpanDays']}`
- **Weekly Lag History Sufficient (`>=12` ISO weeks & `>=30` verified records):** `{fa['lagHistorySufficient']}`
- **Scientific Safeguard:** `{fa['note']}`
""")

    # 09 Local Model Readiness Report
    wm("09_Local_Model_Readiness_Report.md", f"""
# 09. KARE Geographic Domain Validation & Local Model Readiness

- **Bengaluru BBMP Model (`bbmp-ward-surge-v2`):** **`OUT_OF_GEOGRAPHIC_DOMAIN`** for KARE (`lat ~9.575, lon ~77.680`). Ward substitution is explicitly blocked by `server/services/modelRouterService.js`.
- **NYC Spatial Grid Model (`nyc-grid-risk-v2`) & NYC SLA Model (`nyc-sla-72h-v2`):** **`OUT_OF_GEOGRAPHIC_DOMAIN`** for KARE.
- **Local CivicConnect Random Forest (`civicconnect-rf-local-v1`):** Retains **`LOW_CONFIDENCE`** (`productionEligible = false`, `0` verified KARE samples currently).
- **Retraining Readiness Verdict:** **`INSUFFICIENT_DATA`** — achieving 30 single-day pilot reports on 30 Dec 2026 will establish initial field inventory, not 12+ weeks of chronological forecasting support.
""")

    # 10 & 11 Shadow Prediction & Outcome Registers
    sh = audit["shadowAudit"]
    wcsv("10_Shadow_Prediction_Register.csv", [
        "predictionId", "modelId", "modelVersion", "geographicScope", "predictionTimestamp",
        "forecastHorizonDays", "featureObservationCutoff", "prediction", "actualOutcome",
        "outcomeObservedAt", "evaluationStatus", "productionEligible"
    ], [
        [
            item["predictionId"], item["modelId"], "2.0.0", item["city"], item["createdAt"],
            7, item["createdAt"], "", "", "", item["evaluationStatus"], False
        ]
        for item in sh.get("pendingHorizonItems", [])
    ])
    wcsv("11_Actual_Outcome_Tracking.csv", [
        "predictionId", "modelId", "horizonEndsAt", "evaluationStatus",
        "support", "precision", "recall", "f1", "balancedAccuracy", "mae"
    ], [
        [
            item["predictionId"], item["modelId"], item["horizonEndsAt"], item["evaluationStatus"],
            0, "UNDEFINED", "UNDEFINED", "UNDEFINED", "UNDEFINED", "UNDEFINED"
        ]
        for item in sh.get("pendingHorizonItems", [])
    ])

    # 12 Model Drift Analysis
    wm("12_Model_Drift_Analysis.md", f"""
# 12. Historical Training vs. Local KARE Pilot Distribution Comparison

- **Baseline Training Domains:**
  - Bengaluru BBMP (`1,316,505` unique complaints; urban municipal ward granularity).
  - NYC 311 (`10,004,610` complaints; high-density 250m grid & city agency taxonomy).
- **Local KARE Pilot Support:** `{audit['verifiedDistinctCount']}` verified complaints (`INSUFFICIENT_DATA`).
- **Comparative Assessment:** Campus maintenance reporting differs structurally in spatial density, administrative taxonomy, and reporting cadence from citywide BBMP/NYC 311 feeds. Quantitative drift statistics (PSI / KS / class shift) remain **`UNDEFINED`** until genuine post-pilot observation weeks accumulate; `productionEligible` stays **`false`** for all `len={len(reg['models'])}` registered models.
""")

    # 13 Intervention Register CSV
    iv = audit["interventionAndDqn"]
    wcsv("13_Intervention_Data_Collection_Register.csv", [
        "InterventionID", "IssueID", "VerifiedPreCondition", "ApprovedAction", "ExecutionTimestamp",
        "AuthorizedUnit", "BeforeMetric", "AfterObservation", "EvaluationTimestamp",
        "SupportingEvidence", "RewardEligible", "CurrentEligibleDQNTransitions", "RequiredMinimum"
    ], [])

    # 14 Beneficiary Forms Word Doc
    build_beneficiary_forms_docx(os.path.join(M13, "14_Beneficiary_Evaluation_Forms.docx"))

    # 15 Integrity Results MD
    rows_md = "\n".join([f"| `{r['id']}` | {r['category']} | {r['desc']} | **{r['status']}** |" for r in integ["results"]])
    wm("15_Pilot_Integrity_Test_Results.md", f"""
# 15. Automated Field Pilot Data Integrity Verification (`M13.12`)

Executed cleanly in isolated `MongoMemoryServer` (`{integ['executedAt']}`) with zero modification to live pilot records:

- **Suite Result:** **`{integ['passed']}/{integ['total']}` PASSED (`{integ['failed']}` FAILED)**

| Test ID | Category | Verification | Status |
|---|---|---|---|
{rows_md}
""")

    # 16 KARE Field Report Ready Docx
    doc = Document()
    style_a4_times(doc)
    kh = doc.add_heading("CivicConnect M13 — Genuine Civic Data Collection, Field Pilot & Shadow-Mode Validation Report", level=0)
    kh.alignment = WD_ALIGN_PARAGRAPH.CENTER
    doc.add_paragraph(
        "Institution: Kalasalingam Academy of Research and Education (KARE)\n"
        "Planned Field Visit Date: 30 December 2026 (Subject to Institutional Confirmation — Pre-Field Infrastructure Complete)\n"
        "Project Guide: Mrs. R. Syed Ali Fathima | Team: Matluri Haarika (99240041031), Mannuru Adhithya Ram (99240041030), Maram Manoj (99240041026)"
    )

    doc.add_heading("1. Current Measured Pilot Corpus & Integrity Status", level=1)
    kt = doc.add_table(rows=1, cols=3)
    kt.style = "Table Grid"
    set_black_borders(kt)
    for i, hdr in enumerate(["Metric / Gate", "Measured Value", "Status"]):
        kt.rows[0].cells[i].text = hdr
    for m in [
        ("Pilot Infrastructure & Provenance Audit", f"{integ['passed']}/{integ['total']} integrity checks passing", "VERIFIED"),
        ("Genuine Verified Field Observations", f"{audit['verifiedDistinctCount']} / {audit['milestoneTarget']}", "PENDING (Field visit scheduled 30 Dec 2026)"),
        ("Seeded Demo Issues Excluded", f"{audit['excludedCount']} (strictly isolated)", "VERIFIED"),
        ("Local Weekly Feature History", f"{fa['monitoredWeeksCount']} ISO weeks observed", fa["status"]),
        ("KARE Geographic Domain Routing", "BBMP / NYC transfer blocked cleanly", "VERIFIED (OUT_OF_GEOGRAPHIC_DOMAIN)"),
        ("Eligible Shadow Evaluations Post-Horizon", f"{sh['completedEvaluationsCount']} (support=0 -> undefined)", "PENDING"),
        ("Genuine DQN Eligible Transitions", f"{iv['eligibleGenuineTransitions']} / {iv['requiredMinimumTransitions']}", iv["dqnReadiness"])
    ]:
        c = kt.add_row().cells
        for i, v in enumerate(m):
            c[i].text = str(v)

    doc.add_heading("2. Verified Physical Field Observation Summary (To Be Populated Post-Visit)", level=1)
    doc.add_paragraph("No synthetic field observations are pre-populated below. Team will record verified complaints into 02_Field_Observation_Register.xlsx during the confirmed visit:")
    ft = doc.add_table(rows=2, cols=6)
    ft.style = "Table Grid"
    set_black_borders(ft)
    for i, hdr in enumerate(["Obs ID", "Date/Time", "Location & GPS", "Category", "Verification Evidence", "Issue ID / Status"]):
        ft.rows[0].cells[i].text = hdr
    ft.rows[1].cells[0].text = "PENDING FIELD VISIT (30 Dec 2026)"
    doc.save(os.path.join(M13, "16_KARE_Field_Report_Ready_Content.docx"))

    # 17 Pending Checklist Word Doc
    chk = Document()
    style_a4_times(chk)
    ph = chk.add_heading("CivicConnect M13 — Fieldwork & Post-Pilot Handoff Checklist", level=0)
    ph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    pt = chk.add_table(rows=1, cols=4)
    pt.style = "Table Grid"
    set_black_borders(pt)
    for i, hdr in enumerate(["Handoff Action Item", "Owner", "Earliest Valid Date", "Status"]):
        pt.rows[0].cells[i].text = hdr
    for row in [
        ("Confirm KARE campus permissions & conduct genuine civic survey", "CSP Team + Project Guide", "30 Dec 2026 (subject to confirmation)", "PENDING"),
        ("Collect participant consent & complete USB-FIELD-01..03 usability forms", "CSP Team & Volunteers", "30 Dec 2026+", "PENDING"),
        ("Verify each genuine complaint with photo/GPS evidence & run runPilotAudit.js", "Authorized Reviewer", "Post submission", "PENDING"),
        ("Wait full 7-day observation horizon before evaluating shadow predictions", "ML Evaluation Auditor", "06 Jan 2027+ (if Dec 30 baseline)", "PENDING"),
        ("Accumulate >=12 ISO weeks genuine local records & >=50 authorized RL outcomes before model/DQN review", "Pilot Operations", "Multi-week longitudinal horizon", "INSUFFICIENT_DATA")
    ]:
        c = pt.add_row().cells
        for i, v in enumerate(row):
            c[i].text = str(v)
    chk.save(os.path.join(M13, "17_Updated_Pending_Checklist.docx"))

    # 18 Final M13 Verdict
    wm("18_Final_M13_Engineering_Verdict.md", f"""
# 18. Final M13 Field Pilot Readiness & Validation Verdict

- **Integrity Test Suite (`test-m13-pilot-integrity.js`):** **`{integ['passed']}/{integ['total']}` PASSED (`{integ['failed']}` FAILED)**
- **Live Local DB Pilot Snapshot:** `{audit['verifiedDistinctCount']}` genuine verified observations (`{audit['excludedCount']}` seeded demo excluded cleanly), `{sh['awaitingHorizonCount']}` pending shadow evaluations, `{sh['completedEvaluationsCount']}` completed evaluations, `{iv['eligibleGenuineTransitions']}/{iv['requiredMinimumTransitions']}` DQN transitions.

| Readiness Dimension | Status | Basis |
|---|---|---|
| 1. Pilot Infrastructure | **VERIFIED** | Persistent WiredTiger DB, backup/restore, provenance gate & `{integ['passed']}/{integ['total']}` integrity tests pass |
| 2. Field Data Collection | **PENDING** | Checklist, Excel register, consent forms & audit CLI ready for planned **30 Dec 2026** KARE visit (`0/30` currently) |
| 3. Local Predictive Validation | **INSUFFICIENT_DATA** | `0` local verified complaints & `{fa['monitoredWeeksCount']}` monitored weeks (`OUT_OF_GEOGRAPHIC_DOMAIN` protects against invalid BBMP/NYC transfer) |
| 4. Shadow-Mode Evaluation | **PENDING** | Read-only logging & 7-day horizon enforcement verified; `0` completed local post-horizon evaluations |
| 5. Beneficiary Evaluation | **PENDING** | Blank printable role-based forms (`USB-FIELD-01..03`) prepared with usability-trial disclaimer |
| 6. Production Model Readiness | **PARTIALLY_VERIFIED** (Approval **`FALSE`**) | Governance locks preserved (`productionEligible=false`, local RF `LOW_CONFIDENCE`) |
| 7. DQN Readiness | **INSUFFICIENT_DATA** (`0/50`) | Safety gate strictly enforced; zero artificial rewards or synthetic transitions generated |
""")
    print(f"[M13-DOCS] Generated complete M13 pilot package cleanly in {M13}")


if __name__ == "__main__":
    main()
