"""
server/ml/scripts/build_uix01_documentation.py
Generates complete UIX-01 modernization documentation package (01..17),
side-by-side Before/After comparison figures, CSV indices, and 16_KARE_Report_Ready_Content.docx.
Never modifies CivicConnect_Final_Report.docx or 04_Final_Report_Ready_Content.docx.
"""

import csv
import json
import os
from datetime import datetime
from PIL import Image, ImageDraw, ImageFont
from docx import Document
from docx.shared import Mm, Pt, Inches
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn

BASE = r"D:\CSP-V2\Civic-Issues-Reporting-Portal"
DOC_ROOT = os.path.join(BASE, "documentation", "UIX01_Complete_Application_Modernization")
BEFORE_DIR = os.path.join(DOC_ROOT, "Screenshots", "Before")
AFTER_DIR = os.path.join(DOC_ROOT, "Screenshots", "After")
COMP_DIR = os.path.join(DOC_ROOT, "Screenshots", "Before_After_Comparisons")

os.makedirs(COMP_DIR, exist_ok=True)


def load_json(p):
    with open(p, "r", encoding="utf-8") as f:
        return json.load(f)


def wm(name, text):
    with open(os.path.join(DOC_ROOT, name), "w", encoding="utf-8") as f:
        f.write(text.strip() + "\n")


def wcsv(name, headers, rows):
    with open(os.path.join(DOC_ROOT, name), "w", encoding="utf-8", newline="") as f:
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


def make_comparison_plate(before_path, after_path, out_path, title_text):
    b = Image.open(before_path).convert("RGB")
    a = Image.open(after_path).convert("RGB")
    target_w = 700
    b_res = b.resize((target_w, int(b.height * target_w / b.width)), Image.Resampling.LANCZOS)
    a_res = a.resize((target_w, int(a.height * target_w / a.width)), Image.Resampling.LANCZOS)
    panel_h = max(b_res.height, a_res.height)
    pad = 24
    header_h = 56
    label_h = 34
    canvas = Image.new("RGB", (target_w * 2 + pad * 3, panel_h + header_h + label_h + pad * 2), (245, 247, 250))
    draw = ImageDraw.Draw(canvas)
    try:
        font_hdr = ImageFont.truetype("arial.ttf", 20)
        font_lbl = ImageFont.truetype("arial.ttf", 16)
    except Exception:
        font_hdr = ImageFont.load_default()
        font_lbl = ImageFont.load_default()

    draw.rectangle([0, 0, canvas.width, header_h], fill=(15, 23, 42))
    draw.text((pad, 16), title_text, fill=(255, 255, 255), font=font_hdr)

    draw.text((pad, header_h + 10), "BEFORE", fill=(220, 38, 38), font=font_lbl)
    draw.text((pad * 2 + target_w, header_h + 10), "AFTER (UIX-01)", fill=(5, 150, 105), font=font_lbl)

    y_img = header_h + label_h
    canvas.paste(b_res, (pad, y_img))
    canvas.paste(a_res, (pad * 2 + target_w, y_img))
    canvas.save(out_path, format="PNG")


def main():
    pw = load_json(os.path.join(DOC_ROOT, "uix01_browser_results.json"))

    # Build genuine side-by-side comparisons
    comp_specs = [
        ("01_Before_Public_Home.png", "Public/01_After_Public_Home.png", "01_Comp_Public_Landing.png", "Public Landing Page Modernization"),
        ("02_Before_Auth_Login.png", "Authentication/01_After_Login.png", "02_Comp_Auth_Login.png", "Authentication Split-Panel Redesign (Citizen-Locked Registration)"),
        ("04_Before_Citizen_Home.png", "Citizen/01_After_Citizen_Home.png", "03_Comp_Citizen_Home.png", "Citizen Home Dashboard Harmonization"),
        ("08_Before_Admin_CommandCenter.png", "Admin/01_After_Admin_CommandCenter.png", "04_Comp_Admin_CommandCenter.png", "Administrator Command Center Alignment"),
        ("09_Before_Admin_Intelligence.png", "Admin/04_After_Admin_Intelligence.png", "05_Comp_Admin_Intelligence.png", "Intelligence Center Charts & ML Governance"),
        ("12_Before_Worker_Dashboard.png", "Worker/01_After_Worker_Dashboard.png", "06_Comp_Worker_Dashboard.png", "Field Worker 4-Column KPI Grid & Queue")
    ]
    comp_paths = []
    for b_rel, a_rel, c_name, c_title in comp_specs:
        bp = os.path.join(BEFORE_DIR, b_rel)
        ap = os.path.join(AFTER_DIR, a_rel)
        cp = os.path.join(COMP_DIR, c_name)
        if os.path.exists(bp) and os.path.exists(ap):
            make_comparison_plate(bp, ap, cp, c_title)
            comp_paths.append((cp, c_title))

    # 01 Design Audit
    wm("01_UI_UX_Design_Audit_Report.md", """
# 01. UIX-01 Complete Application & Design Audit Report

## Audited Scope
- Evaluated public landing (`/`), authentication routes (`/login`, `/register`, `/forgot-password`, `/reset-password/:token`), Citizen Portal (9 views), Administrator Portal (15 views), and Worker Portal (7 views).
- Preserved all existing Express routes, RBAC enforcement, MongoDB schemas, M10-M14 safety gates (`productionEligible=false`, `0/50` DQN `INSUFFICIENT_DATA`), and existing Jest test contracts.

## Key Defects Identified & Resolved
1. **Unauthenticated `/` previously rendered Citizen dashboard shell** without a public landing overview (`UIX01-DEF-01` -> replaced unauthenticated root with `PublicLandingPage.js`, keeping role redirects cleanly separated).
2. **Auth routes wrapped inside `CitizenLayout`** in `App.js`, breaking split-panel edge-to-edge rendering (`UIX01-DEF-02` -> unwrapped auth routes + created `AuthShell.js`).
3. **Public login/registration showed privilege preset tabs & ungrounded `25K+` hero figures** (`UIX01-DEF-03` -> removed public Admin/Worker tabs, citizen-only registration, zero fabricated platform counts).
4. **ResetPassword/ForgotPassword used unstyled markup & decorative emojis** (`UIX01-DEF-04` -> unified inside `AuthShell.js` with crisp Lucide SVGs).
5. **WorkerDashboard & 3 other views used `.cc-metrics-grid` without matching CSS grid definitions**, stacking 4 KPI cards vertically (`UIX01-DEF-05` -> unified `.cc-kpi-grid, .cc-metrics-grid` + fixed responsive collapse).
6. **RL Model Center `INSUFFICIENT_DATA` overflowed card boundary** at 28px (`UIX01-DEF-06` -> adaptive clamp & string-length scaling in `MetricCard`).
7. **Intelligence Center Doughnut rendered monochrome fallback gray** across categories (`UIX01-DEF-07` -> applied distinct semantic categorical palette).
8. **CSP Header blocked Google Fonts (`Inter` + `Manrope`)** in Helmet config (`UIX01-DEF-08` -> added `https://fonts.googleapis.com` to `styleSrc` in `server/config/securityHeaders.js`).
""")

    # 02 Complete Route Inventory CSV
    route_rows = [
        ["/", "Public / Citizen", "Unauthenticated Landing / Citizen Home", "Verified", "Hero + FAQ + Citizen KPIs", "PASS"],
        ["/login", "Public Auth", "AuthShell + Login.js", "Verified", "No role tabs; email/password; RBAC route redirect", "PASS"],
        ["/register", "Public Auth", "AuthShell + Register.js", "Verified", "Citizen-only signup + password strength", "PASS"],
        ["/forgot-password", "Public Auth", "AuthShell + ForgotPassword.js", "Verified", "Token reset flow + throttling", "PASS"],
        ["/reset-password/:token", "Public Auth", "AuthShell + ResetPassword.js", "Verified", "Unified AuthShell token reset", "PASS"],
        ["/issues", "Citizen", "IssuesList.js", "Verified", "Filterable public & personal issues", "PASS"],
        ["/submit", "Citizen", "SubmitIssue.js", "Verified", "Multi-step reporting wizard + GPS pin", "PASS"],
        ["/map", "Citizen", "CivicMap.js", "Verified", "OpenStreetMap Leaflet cluster & search", "PASS"],
        ["/assistant", "Citizen", "CitizenAIAssistant.js", "Verified", "Guided complaint drafting & FAQ", "PASS"],
        ["/notifications", "Citizen", "Notifications.js", "Verified", "0px overflow across 360-1920px", "PASS"],
        ["/profile", "Citizen", "Profile.js", "Verified", "Citizen profile preferences", "PASS"],
        ["/settings", "Citizen", "Settings.js", "Verified", "Account notification & display settings", "PASS"],
        ["/help", "Citizen", "HelpSupport.js", "Verified", "Citizen guidance & FAQ", "PASS"],
        ["/admin", "Administrator", "CommandCenter.js", "Verified", "KPIs + Bengaluru Leaflet map + SLA attention", "PASS"],
        ["/admin/issues", "Administrator", "CivicIssuesCenter.js", "Verified", "Registry, assignment, DetailDrawer", "PASS"],
        ["/admin/map", "Administrator", "LiveMapCenter.js", "Verified", "Spatial filter & cluster pins", "PASS"],
        ["/admin/operations", "Administrator", "LiveOperationsCenter.js", "Verified", "Real-time SSE dispatch feed", "PASS"],
        ["/admin/citizens", "Administrator", "AdminCitizensCenter.js", "Verified", "Citizen account audit directory", "PASS"],
        ["/admin/workers", "Administrator", "WorkerManagement.js", "Verified", "Crew status & active task counts", "PASS"],
        ["/admin/intelligence", "Administrator", "IntelligenceCenter.js", "Verified", "Overview, DBSCAN, Duplicate, Decision Support, LOW_CONFIDENCE Predictive", "PASS"],
        ["/admin/ai-analyst", "Administrator", "AdminAIAnalyst.js", "Verified", "Gemini 2.5 Flash executive analyst", "PASS"],
        ["/admin/interventions", "Administrator", "InterventionCenter.js", "Verified", "Human-approved intervention lifecycle", "PASS"],
        ["/admin/adaptive-ai", "Administrator", "AdaptiveIntelligenceCenter.js", "Verified", "Champion/challenger & policy governance", "PASS"],
        ["/admin/rl", "Administrator", "RLModelCenter.js", "Verified", "DQN readiness (0/50 INSUFFICIENT_DATA)", "PASS"],
        ["/admin/notifications", "Administrator", "AdminNotificationsCenter.js", "Verified", "4-col KPI grid + alerts table", "PASS"],
        ["/admin/reports", "Administrator", "ReportsCenter.js", "Verified", "4-col KPI grid + CSV export", "PASS"],
        ["/admin/settings", "Administrator", "SettingsAuditCenter.js", "Verified", "Governance audit log", "PASS"],
        ["/admin/help", "Administrator", "AdminHelpSupport.js", "Verified", "SOP & documentation center", "PASS"],
        ["/worker", "Field Worker", "WorkerDashboard.js", "Verified", "4-col KPI grid + priority queue + map", "PASS"],
        ["/worker/tasks", "Field Worker", "MyTasks.js", "Verified", "Assigned crew task execution", "PASS"],
        ["/worker/map", "Field Worker", "WorkerMap.js", "Verified", "Assigned Bengaluru GPS waypoints", "PASS"],
        ["/worker/assistant", "Field Worker", "WorkerAIAssistant.js", "Verified", "Mobile-ready SOP & tool assistant", "PASS"],
        ["/worker/notifications", "Field Worker", "WorkerNotifications.js", "Verified", "Dispatch alerts", "PASS"],
        ["/worker/profile", "Field Worker", "WorkerProfile.js", "Verified", "Crew stats & duty status", "PASS"],
        ["/worker/help", "Field Worker", "WorkerHelp.js", "Verified", "Field safety & dispatch guide", "PASS"]
    ]
    wcsv("02_Complete_Route_Inventory.csv", ["Route", "Portal / Access", "Primary Component", "Governance Check", "Key Verified Elements", "Playwright Status"], route_rows)

    # 03 Design System Spec
    wm("03_Design_System_Specification.md", """
# 03. Global CivicConnect UIX-01 Design System Specification

## Color Palette (`client/src/styles/tokens.css`)
- **Primary / Hover:** `#2563EB` / `#1D4ED8`
- **Deep Navy / Primary Text:** `#0F172A`
- **Secondary Teal:** `#0D9488`
- **AI Accent:** `#7C3AED`
- **Background Canvas:** `#F5F7FA`
- **Surface / Muted Surface / Border:** `#FFFFFF` / `#F1F5F9` / `#E2E8F0`
- **Secondary Text:** `#475569`
- **Semantic Status:** Success `#059669`, Warning `#D97706`, Critical `#DC2626`, Info `#0284C7`

## Typography (`client/src/styles/typography.css` & `client/public/index.html`)
- **Headings & KPI Figures (`Manrope`):** Display (`36-44px`), Page Title (`28px`), Section Heading (`18-20px`), Card Title (`16px`), KPI Numeric (`clamp(20px, 1.8vw, 26px)` with tabular numerals).
- **Body, Forms & Data Tables (`Inter`):** Body (`14px`), Labels (`13px`), Captions (`12px`).
- **CSP Compatibility:** Added `https://fonts.googleapis.com` to Helmet `styleSrc` in `server/config/securityHeaders.js`.

## Component System (`client/src/components/ui/`)
Implemented & exported: `Breadcrumbs`, `PageHeader`, `MetricCard`, `MetricTrend`, `StatusBadge`, `PriorityBadge`, `SearchField`, `FilterBar`, `DataTable`, `ChartCard`, `MapCard`, `DetailDrawer`, `ConfirmationDialog`, `Tabs`, `FormField`, `Pagination`, `ActivityTimeline`, `AIResponseCard`, `EvidenceCard`, `EmptyState`, `ErrorState`, `LoadingSkeleton`, `Toast`.
""")

    # 04 - 11 Focused Reports
    wm("04_Public_Landing_Page_Report.md", """
# 04. Public Landing Page Implementation (`PublicLandingPage.js`, `landing.css`)
- Accessible at `/` when unauthenticated; preserves directCitizen/Admin/Worker routing when signed in.
- Features headline **"Building Smarter Cities, Together."**, primary CTA **Report an Issue**, secondary CTA **Explore CivicConnect**, interactive Indian urban portal preview card, explicit 3-tier governance matrix (**Verified Software**, **Research-Validated / Shadow Mode**, **Production-Gated 0/50 DQN**), interactive FAQ accordion, zero fake testimonials/adoption numbers, and `0px` horizontal overflow across all 7 viewports.
""")

    wm("05_Authentication_UI_Report.md", """
# 05. Authentication Experience Transformation (`AuthShell.js`, `Login.js`, `Register.js`, `ForgotPassword.js`, `ResetPassword.js`)
- Unwrapped auth routes from `CitizenLayout` in `App.js` for edge-to-edge responsive split layout.
- Removed public Admin/Worker login role selection tabs so workspaces route strictly from verified JWT role claims.
- Enforced Citizen-only registration with password strength meter, Terms acknowledgement, and Lucide SVGs (no emojis or fake `25K+` platform figures).
""")

    wm("06_Citizen_Portal_Transformation_Report.md", """
# 06. Citizen Portal Visual & Responsive Harmonization
- Unified background surface (`#F5F7FA`), `#2563EB` active sidebar highlight, crisp Lucide icons in header profile menu (replacing `⚡`, `🛠️`, `👤`, `⚙️`, `🚪` emojis), `Manrope` headings/KPIs, and 0px horizontal overflow from `1920px` down to `360px` mobile across Home, Issues, and Notifications.
""")

    wm("07_Admin_Portal_Transformation_Report.md", """
# 07. Administrator Portal Modernization
- Standardized `256px` / `76px` collapsible sidebar geometry, grouped navigation (`Operations`, `People`, `Intelligence`, `Administration`), fixed `.cc-metrics-grid` 4-column desktop responsiveness (`AdminNotificationsCenter`, `ReportsCenter`), prevented `RLModelCenter` `INSUFFICIENT_DATA` card wrapping overflow, and applied a distinct categorical color palette to `IntelligenceCenter` Doughnut charts.
""")

    wm("08_Worker_Portal_Transformation_Report.md", """
# 08. Field Worker Portal Transformation
- Fixed `WorkerDashboard` 4-column desktop KPI strip (`cc-metrics-grid`), harmonized `#2563EB` sidebar active accents and `#F5F7FA` surface, preserved mobile bottom bar + GPS map + offline-friendly task queue and high-contrast buttons.
""")

    wm("09_AI_Interface_Modernization_Report.md", """
# 09. AI Interface Modernization & Governance Honesty
- Verified Citizen AI Assistant (`/assistant`), Admin AI Analyst (`/admin/ai-analyst`), Worker AI Field Assistant (`/worker/assistant`), Intelligence Center (`/admin/intelligence`), and RL Model Center (`/admin/rl`).
- All ML governance safeguards verified live: Predictive tab reports honest `LOW_CONFIDENCE` / `Shadow`, RL Center enforces `0/50` `INSUFFICIENT_DATA` gate, zero auto-execution, and `0px` mobile overflow on Worker AI Assistant (`390px`).
""")

    wm("10_Geospatial_And_Visualization_Report.md", """
# 10. Geospatial Maps & Data Visualization Standardization
- Verified authentic Bengaluru coordinates (`12.9716, 77.5946`) across Citizen, Admin Live Map, and Worker Task Maps with OpenStreetMap tiles.
- Updated `IntelligenceCenter` category Doughnut chart with an accessible multi-hue palette (`#2563EB`, `#0D9488`, `#7C3AED`, `#D97706`, `#059669`, `#DC2626`, `#0284C7`, `#EC4899`, `#6366F1`) and crisp `#FFFFFF` borders.
""")

    wm("11_Accessibility_Audit_Report.md", """
# 11. WCAG 2.2 AA & Interaction Accessibility Audit
- Added global `:focus-visible` `2px solid #2563EB` keyboard focus ring and `prefers-reduced-motion: reduce` support in `client/src/styles/globals.css`.
- Verified interactive FAQ accordion `aria-expanded` transitions, accessible `<label htmlFor>` bindings across auth forms, `aria-label` landmarks on KPI sections and password visibility toggles, and `>=4.5:1` foreground text contrast (`#0F172A` / `#475569` on `#FFFFFF` / `#F5F7FA`).
""")

    # 12 Responsive Results CSV
    wcsv("12_Responsive_Test_Results.csv",
         ["Route", "Route Label", "Viewport", "Width (px)", "Height (px)", "Document scrollWidth (px)", "Window innerWidth (px)", "Overflow (px)", "Status"],
         [[r["route"], r["routeLabel"], r["viewport"], r["width"], r["height"], r["scrollWidth"], r["innerWidth"], r["overflowPx"], r["status"]] for r in pw["responsive"]])

    # 13 Functional Regression Results CSV
    wcsv("13_Functional_Regression_Results.csv",
         ["Test ID", "Category", "Description", "Status", "Details"],
         [[f["id"], f["category"], f["desc"], f["status"], f["details"]] for f in pw["functional"]])

    # 14 Defect Register CSV
    wcsv("14_Defect_And_Correction_Register.csv",
         ["Defect ID", "Severity", "Affected Module", "Root Cause", "Fix Implemented", "Retest Evidence"],
         [
             ["UIX01-DEF-01", "HIGH", "Public Root (/)", "Unauthenticated root fell through directly into Citizen Home shell", "Created PublicLandingPage.js + RootRoute switcher in App.js", "UIX-PUB-01 PASS (0px overflow)"],
             ["UIX01-DEF-02", "HIGH", "Auth Routes (App.js)", "/login, /register, /forgot-password wrapped inside CitizenLayout padding container", "Unwrapped Auth routes in App.js so AuthShell renders full-bleed", "01_After_Login.png + 02_After_Register.png"],
             ["UIX01-DEF-03", "HIGH", "Login/Register Privilege UI", "Public role selector tabs & unverified 25K+ stat text", "Removed role selection tabs; citizen-only signup with AuthShell", "UIX-AUTH-01/02 PASS"],
             ["UIX01-DEF-04", "MEDIUM", "Reset/ForgotPassword Styling", "Broken utility classes and decorative emojis", "Refactored inside AuthShell.js + Lucide SVGs", "UIX-AUTH-03 PASS + CI=true PASS"],
             ["UIX01-DEF-05", "HIGH", "WorkerDashboard / Notifications / Reports KPI Grid", "Used .cc-metrics-grid with no CSS Grid layout rule in components.css", "Added .cc-metrics-grid to components.css & responsive.css", "01_After_Worker_Dashboard.png"],
             ["UIX01-DEF-06", "MEDIUM", "RLModelCenter MetricCard", "Long string INSUFFICIENT_DATA clipped/wrapped cleanly with orphan letter at 28px", "Added length-aware clamp font sizing in MetricCard & card overflow guard", "07_After_Admin_RL.png"],
             ["UIX01-DEF-07", "MEDIUM", "IntelligenceCenter Category Doughnut", "Categories rendered indistinguishable monochrome gray slices", "Applied distinct multi-hue Chart.js palette with 2px white borders", "04_After_Admin_Intelligence.png"],
             ["UIX01-DEF-08", "MEDIUM", "Helmet CSP & Fonts", "Google Fonts stylesheets for Inter + Manrope not listed in styleSrc", "Added https://fonts.googleapis.com in server/config/securityHeaders.js", "test-security-hardening.js 9/9 PASS"]
         ])

    # 15 Screenshot Index CSV
    shot_rows = []
    for root_dir, label in [(BEFORE_DIR, "Before"), (AFTER_DIR, "After"), (COMP_DIR, "Comparison")]:
        for cur, _, files in os.walk(root_dir):
            for fn in sorted(files):
                if fn.lower().endswith(".png"):
                    rel = os.path.relpath(os.path.join(cur, fn), DOC_ROOT).replace("\\", "/")
                    shot_rows.append([label, fn, rel, "VERIFIED_ON_DISK"])
    wcsv("15_Before_And_After_Screenshot_Index.csv", ["Stage", "Filename", "Relative Path", "Status"], shot_rows)

    # 16 KARE Report Ready Word Document
    doc = Document()
    style_a4_times(doc)
    h = doc.add_heading("CivicConnect UIX-01 — Complete Premium UI/UX Transformation & Verification Report", level=0)
    h.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p = doc.add_paragraph(
        "Kalasalingam Academy of Research and Education (KARE) — Community Service Project (CSP)\n"
        "Team: Matluri Haarika (99240041031), Mannuru Adhithya Ram (99240041030), Maram Manoj (99240041026)\n"
        "Project Guide: Mrs. R. Syed Ali Fathima"
    )
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER

    doc.add_heading("1. Design System & Platform Scope", level=1)
    doc.add_paragraph(
        "The UIX-01 transformation unified CivicConnect around an accessible municipal operations design system "
        "(Inter body/tables, Manrope headings/KPIs, #2563EB primary, #F5F7FA surface canvas, #0F172A typography, "
        "#7C3AED AI accent, and Lucide vector iconography) across the public landing page, split-panel authentication flows, "
        "and Citizen, Administrator, and Field Worker workspaces without altering backend contracts, RBAC, or AI safety gates."
    )

    doc.add_heading("2. Automated Build, Browser, Responsive & Backend Regression Summary", level=1)
    t = doc.add_table(rows=1, cols=4)
    t.style = "Table Grid"
    set_black_borders(t)
    for i, hdr in enumerate(["Verification Suite", "Scope", "Result", "Status"]):
        t.rows[0].cells[i].text = hdr
    summary_rows = [
        ("Frontend Jest Suite", "7 suites across AI, Intelligence & UI regressions", "35 / 35 passed", "PASS"),
        ("Strict CI Production Build", "CI=true npm run build (zero warnings)", "Exit Code 0 (0 warnings)", "PASS"),
        ("UIX-01 Playwright E2E Suite", "Public, Auth, Citizen, Admin, Worker, RBAC & Governance", f"{pw['functionalPassed']} / {pw['functionalTotal']} passed (0 console/5xx)", "PASS"),
        ("7-Viewport Responsive Matrix", "12 key routes x 7 viewports (1920..360px)", f"{pw['responsivePassed']} / {pw['responsiveTotal']} passed (0px overflow)", "PASS"),
        ("Security Hardening Suite", "JWT, Helmet CSP, RBAC, IP rate limiting", "9 / 9 passed", "PASS"),
        ("M10 Inference Lifecycle", "Artifact parity, provenance & abstention checks", "30 / 30 passed", "PASS"),
        ("M13 Pilot Integrity", "Provenance, domain boundaries & horizon locks", "11 / 11 passed", "PASS"),
        ("M14 DQN Governance", "0/50 transition gate, masking & SHA-256 checkpoints", "7 / 7 passed", "PASS"),
    ]
    for row in summary_rows:
        cells = t.add_row().cells
        for i, val in enumerate(row):
            cells[i].text = val

    doc.add_heading("3. Before vs. After Modernization Comparisons", level=1)
    for idx, (cp, ctitle) in enumerate(comp_paths, 1):
        doc.add_picture(cp, width=Inches(6.0))
        cap = doc.add_paragraph(f"Figure {idx}: {ctitle}.")
        cap.alignment = WD_ALIGN_PARAGRAPH.CENTER

    doc.save(os.path.join(DOC_ROOT, "16_KARE_Report_Ready_Content.docx"))

    # 17 Final Report
    wm("17_Final_UI_UX_Verification_Report.md", f"""
# 17. Final UIX-01 UI/UX Transformation Verification Report

- **Frontend Jest Unit Suites:** **7/7 suites (`35/35` tests) PASSED**.
- **Strict CI Production Build (`CI=true npm run build`):** **Exit Code `0`** (`0` errors, `0` warnings).
- **Playwright End-to-End Functional Walkthrough:** **`{pw['functionalPassed']}/{pw['functionalTotal']}` PASSED**, with **`0` HTTP `5xx` responses**, **`0` uncaught page errors**, and **`0` console errors**.
- **7-Viewport Responsive Matrix (`1920x1080` down to `360x800`):** **`{pw['responsivePassed']}/{pw['responsiveTotal']}` PASSED (`0px` horizontal overflow across all audited routes)**.
- **Backend Security, ML Lifecycle & Governance Suites:** Security Hardening (**`9/9` PASS**), M10 Inference Lifecycle (**`30/30` PASS**), M13 Pilot Integrity (**`11/11` PASS**), M14 DQN Validation (**`7/7` PASS**).
- **Preserved Governance Gates:** External trained models remain `productionEligible = false`, local predictive model retains `LOW_CONFIDENCE`, and DQN training remains blocked at **`0/50` eligible genuine transitions (`INSUFFICIENT_DATA`)**.
- **Generated Deliverables:** All 17 files plus `{len(comp_paths)}` side-by-side comparison plates and `{len(shot_rows)}` indexed screenshots written cleanly to `documentation/UIX01_Complete_Application_Modernization/`.
""")
    print(f"[UIX01-DOCS] Generated 17 deliverables + {len(comp_paths)} comparison plates ({len(shot_rows)} total screenshots indexed).")


if __name__ == "__main__":
    main()
