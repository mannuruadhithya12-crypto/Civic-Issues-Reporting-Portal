# Evidence & Artifact Index

All artifacts below are stored inside `documentation/KARE_Field_Case_Study/` and reflect genuinely observed execution outputs captured on **2026-12-26** at Git commit `c84fd37acb84ab8226553a40e80ac63ae7398763` (`main`) plus verified defect fixes.

## 1. Documentation, Matrices & Data Snapshots
| Artifact Path | Contents | Capture Source |
|---|---|---|
| `01_API_Dataset_Integration.md` | Section 1 verified resources, Gemini/Map/DB/ML/RL analysis & dataset tables | Audited repo, live APIs & DB |
| `02_Testing_and_Demonstration.md` | Section 2 unit/integration/E2E/Playwright results, KARE table, RF F1 analysis & demonstration log | Parsed real logs & Playwright |
| `03_Declaration_of_Supporting_Documents.md` | Section 3 unsigned academic declaration & verification tables | Exact KARE template |
| `04_Final_Report_Ready_Content.docx` | Formatted A4 Times New Roman Word report (Sections 1–3, black-bordered tables, embedded Figures 1.1–2.4, blank signatures) | Generated via `python-docx 1.2.0` |
| `05_Technical_Resource_Inventory.csv` | 16 external/internal technologies, official URLs, versions & statuses | Verified `package.json` + runs |
| `06_Test_Execution_Summary.csv` | KARE test category summary (`453` planned [`444` + `9` security], `449` executed, `449` passed, `0` failed, `4` not executed) | Computed directly from logs |
| `07_Detailed_Test_Cases.csv` | Unique test ID ledger mapped 1:1 across Unit, Integration, System & Usability | Parsed from actual execution logs |
| `08_Defect_and_Correction_Summary.csv` | Complete defect register (`DEF-001`–`DEF-017`, all resolved & retested PASS) | Observed during testing & Playwright |
| `09_Database_Statistics.json` | Read-only snapshot of all 27 MongoDB collections, indexes & RL health (`76` clean issues, `0/50` RL transitions) | Captured post-cleanup |
| `10_Official_Documentation_References.md` | Official vendor documentation links & owning modules | Verified URLs |
| `12_Random_Forest_Evaluation_Report.md` | Empirical chronological & rolling-window evaluation of RF predictor (`LOW_CONFIDENCE`, balanced accuracy & F1 diagnosis) | Read-only DB & ML audit |
| `13_MongoDB_Connectivity_Report.md` | DNS SRV & multi-resolver shard `NXDOMAIN` root-cause report + safe Atlas reconnection guide | Verified `10.25.233.8`, `8.8.8.8`, `1.1.1.1` |
| `14_Beneficiary_Evaluation_Forms.docx` | Printable A4 Times New Roman Citizen, Worker & Admin usability sheets (blank, `PENDING`) | Generated via `python-docx 1.2.0` |
| `15_RL_Data_Collection_Protocol.md` | Production DQN `50`-transition safety-gate verification & municipal pilot data checklist | Audited RL & intervention code |
| `16_Final_Project_Closure_Report.md` | Complete closure summary of Tasks 1–8 & F1–F7 prerequisites | Final QA & evidence synthesis |
| `17_Production_Deployment_Verification.md` | Production deployment readiness checklist, explicit DB fail-fast gate & migration/rollback guide | Verified server hardening & F1 pre-flight audit |
| `18_Field_Evaluation_Report.md` | Role-based human field evaluation report (`PENDING / NOT_EXECUTED` template; zero fabricated responses) | Linked to `14_Beneficiary_Evaluation_Forms.docx` |
| `19_Final_Model_Evaluation_Report.md` | Multi-model F3 chronological comparison (RF, Weighted LogReg, Stump, Heuristic) & F4 DQN validation | Empirical 154-window benchmark & RL health |

## 2. Supporting Technical Documents (`Supporting_Documents/`)
- `Integration_Architecture.svg`, `Integration_Architecture.mmd`, `Integration_Architecture.png` — End-to-end verified multi-tier architecture diagram
- `Masked_Configuration.png` — Live Chrome screenshot of Admin Settings -> AI Configuration showing `Configured (READY)`, `gemini-2.5-flash`, zero exposed API keys
- `API_Request_Response_Examples.json` — 10 live sanitized REST API request/response captures (redacted PII & secrets)
- `Dataset_Structure.md` — 27-collection schema overview & anonymized `issues` sample record
- `Data_Preprocessing.md` — 12-stage implemented data preprocessing & RL encoding specification

## 3. Execution Logs (`Execution_Logs/`)
- `Backend_Test_Results.txt` — Raw output from all 17 isolated backend suites (`369/369` assertions + `test-predictions.js` & `test-dqn.js` passed cleanly post-closure)
- `Legacy_Tests_Migration_Results.txt` — Raw output from all 7 migrated legacy integration suites (`7/7` exit 0 in isolated `MongoMemoryServer`)
- `Security_Hardening_Results.txt` — Raw output from all 9 scoped security hardening checks (`9/9` pass: prod JWT >= 32-char enforcement, Helmet/OSM CSP, spoofed XFF `429` throttle)
- `Frontend_Test_Results.txt` — Raw Jest output (`7/7` suites, `35/35` tests passed)
- `E2E_Test_Results.txt` — Raw isolated Citizen -> Admin -> Worker -> Audit API lifecycle (`8/8` passed)
- `Browser_Walkthrough_Results.txt` & `.json` — Playwright Chrome walkthroughs (`37/37` routes, `5/5` responsive viewports on Citizen `/notifications`, Worker, and Admin `390px`, `0` HTTP 5xx errors, `40` screenshots)
- `Gemini_Smoke_Test.txt` — Real live Google Gemini API diagnostic & smoke verification
- `Production_Build_Results.txt` — React production `npm run build` compilation log (`exit 0`)

## 4. Captured Application Screenshots (`Screenshots/`) — 39 Role Screens + Masked Config (40 Total)
- **Citizen (`Screenshots/Citizen/`, 12 screens)**: `01_Login.png`, `02_Register.png`, `03_Citizen_Dashboard.png`, `04_Report_Issue.png`, `05_My_Issues.png`, `06_Civic_Map.png`, `07_Notifications.png`, `08_Citizen_AI_Assistant.png`, `09_Profile.png`, `10_Settings.png`, `11_Help_Support.png`, `12_Notifications_Mobile_390px.png`
- **Admin (`Screenshots/Admin/`, 18 screens)**: `01_Command_Center.png` through `17_Help_Support.png`, plus `18_Admin_AI_Analyst_Mobile_390px.png`
- **Worker (`Screenshots/Worker/`, 9 screens)**: `01_Worker_Dashboard.png` through `08_Help_Support.png`, plus `09_AI_Assistant_Mobile_390px.png`

## 5. Legitimately Pending / Unexecuted Items (Zero Fabrication)
| Item | Status | Authentic Reason |
|---|---|---|
| Human Beneficiary Cohort Feedback (`USB-FIELD-01..03`) | `PENDING / NOT_EXECUTED` | No live human citizens, workers, or municipal administrators surveyed yet (blank printable forms generated in `14_Beneficiary_Evaluation_Forms.docx`) |
| Production DQN Model Training (`SYS-RL-PROD-TRAIN`) | `NOT_EXECUTED (BLOCKED)` | Legitimately blocked by safety gate (`0/50` eligible live transitions -> `INSUFFICIENT_DATA`) |
