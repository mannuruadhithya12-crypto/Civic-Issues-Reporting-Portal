# CivicConnect UI/UX 2.0 — Repository & Data Integrity Audit

**Audit Date:** 2026-12-25  
**Scope:** Full MERN repository (`client/src/` & `server/`) across Sprints 1–9 and Gemini Phases G1–G9, cross-referenced against runtime screenshots and automated test baselines.

---

## 1. Existing Page Routes (`client/src/App.js`)

### Citizen / Public Routes (`CitizenLayout`)
- `/` (`Home`)
- `/login` (`Login`), `/register` (`Register`), `/signup` (redirects `/register`), `/forgot-password`, `/reset-password/:token`
- `/submit`, `/report` (`SubmitIssue`)
- `/issues` (`IssuesList`), `/issues/:id` (`IssueDetails`)
- `/map` (`CivicMap`)
- `/notifications` (`Notifications`)
- `/settings` (`Settings`)
- `/help` (`HelpSupport`) — **Defect:** Admin Help & Support sidebar link points here!
- `/profile` (`Profile`)
- `/assistant` (`CitizenAIAssistant`)

### Admin Routes (`RoleProtectedRoute allowedRoles={['admin']}` + `AdminLayout`)
- `/admin` (`AdminDashboard` -> `CommandCenter`)
- `/admin/civic` (`CivicIssuesCenter`)
- `/admin/citizens` (`AdminCitizensCenter`)
- `/admin/report` (`SubmitIssue`)
- `/admin/workers` (`WorkerManagement`)
- `/admin/intelligence` (`IntelligenceCenter`)
- `/admin/ai-analyst` (`AdminAIAnalyst`)
- `/admin/live-map`, `/admin/live_map` (`LiveMapCenter`)
- `/admin/live` (`LiveOperationsCenter`)
- `/admin/reports` (`ReportsCenter`)
- `/admin/notifications` (`AdminNotificationsCenter`)
- `/admin/settings`, `/admin/audit` (`SettingsAuditCenter`)
- **Missing Routes:**
  - `/admin/interventions` (Sprint 7 Intervention Center — backend exists at `/api/admin/interventions`, no dedicated frontend route/screen)
  - `/admin/adaptive` (Sprint 9 Adaptive Intelligence — backend exists at `/api/admin/adaptive`, no dedicated frontend route/screen)
  - `/admin/rl` (Sprint 8 RL Model Center — backend exists at `/api/admin/rl`, no dedicated frontend route/screen)
  - `/admin/help` (Admin Help & Support — currently routes to `/help` inside `CitizenLayout`)

### Worker Routes (`RoleProtectedRoute allowedRoles={['worker']}` + `WorkerLayout`)
- `/worker` (`WorkerDashboard`)
- `/worker/tasks` (`MyTasks`)
- `/worker/tasks/:id` (`TaskDetails`)
- `/worker/tasks/:id/execute` (`TaskExecutionWizard`)
- `/worker/assistant` (`WorkerAIAssistant`)
- `/worker/history` (`TaskHistory`)
- `/worker/profile` (`WorkerProfile`)
- `/worker/notifications` (`WorkerNotifications`)
- `/worker/help` (`WorkerHelp`)
- **Missing Route:**
  - `/worker/map` (Dedicated Task Map route referenced by mobile bottom nav & quick action)

---

## 2. Existing Backend API Mounts (`server/index.js`)

| Prefix | Router | Auth / Role |
|---|---|---|
| `/api/auth` | `routes/auth.js` | Public / Auth |
| `/api/users` | `routes/users.js` | `auth` (includes `PATCH /me`, `POST /me/change-password`) |
| `/api/ai` | `routes/ai.js` | `auth` |
| `/api/issues` | `routes/issues.js` | Mixed (`auth`, `admin`) |
| `/api/citizen/ai-assistant` | `routes/citizenAssistant.js` | `auth` |
| `/api/admin/intelligence` | `routes/intelligence.js` | `auth, admin` |
| `/api/admin/ai-analyst` | `routes/adminAnalyst.js` | `auth, admin` |
| `/api/admin/ai-governance` | `routes/aiGovernance.js` | `auth, admin` |
| `/api/admin/interventions` (+ `/api/interventions`) | `routes/interventions.js` | `auth, admin` |
| `/api/admin/rl` (+ `/api/reinforcement-learning`) | `routes/reinforcementLearning.js` | `auth, admin` |
| `/api/admin/adaptive` (+ `/api/adaptive-intelligence`) | `routes/adaptiveRoutes.js` | `auth, admin` |
| `/api/admin/operations` | `routes/operations.js` | `auth, admin` |
| `/api/admin/dashboard` | `routes/dashboard.js` | `auth, admin` |
| `/api/admin` | `routes/admin.js` | `auth, admin` |
| `/api/dataset-import` | `routes/datasetImport.js` | `auth, admin` |
| `/api/worker` | `routes/workers.js` | `auth` (role check in controller) |
| `/api/worker/ai-assistant` | `routes/workerAssistant.js` | `auth, worker/admin` |
| `/api/notifications` | `routes/notifications.js` | `auth` |
| `/api/announcements` | `routes/announcements.js` | Mixed |
| `/api/support` | `routes/support.js` | Mixed |
| `/api/location` | `routes/location.js` | Public / Auth |
| `/api/analytics` | `routes/analytics.js` | `auth, admin` |
| `/api/decision-support` | `routes/decisionSupport.js` | `auth, admin` |
| `/api/predictions` | `routes/predictions.js` | `auth, admin` |

---

## 3. Hardcoded Data & Ground-Truth Integrity Defects

1. **Geographic Mismatch (`LiveMapCenter.js`, `adminCommandCenterController.js`)**:
   - `LiveMapCenter.js` initializes `<MapContainer center={[40.7128, -74.0060]}>` (New York) and defaults `timeRangeFilter` to `'24h'`. When recent 24h markers are empty, `MapBoundsComponent` has zero points and leaves the map centered on New York while nearby issues are in Bengaluru (`12.9716, 77.5946`).
   - `adminCommandCenterController.js` falls back to `40.7128, -74.0060` when coordinates are missing instead of configured service region (`12.9716, 77.5946`).
2. **RL Safety Threshold Discrepancy (`SystemSettings.js` vs `reinforcementLearning.js`)**:
   - `server/config/reinforcementLearning.js` sets `minimumEligibleTransitions: 50` (enforced by `rlDataQualityService.js`).
   - `server/models/SystemSettings.js` sets `minRequiredRLTransitions: { default: 25 }` and `server/routes/admin.js` permits `PUT /api/admin/settings` to overwrite `minRequiredRLTransitions` without floor enforcement.
3. **Fabricated KPI Counts, Trends, & Sparklines**:
   - `adminLiveMapController.js`: hardcodes `trend: 12 / 8 / 25 / 5 / -18` and fake sparklines (`[190, 200, 215...]`).
   - `adminNotificationsController.js`: hardcodes `'↑ 20% vs last week'` and fake sparkline arrays.
   - `adminCitizensController.js`: uses `allCitizensCount || 12480`, `activeCitizensCount || 2340`, `thirtyDaysAgoCount || 458`, `recentReportsCount || 1120`, `totalCommentsCount || 3680`, plus fake `'↑ 8% vs last month'` and fake sparklines.
   - `adminCommandCenterController.js`: hardcodes `activeWorkersSparkline = [60, 65...]` and `slaSparkline = [15, 18...]`, and `fieldVehiclesCount = Math.max(..., 8)`.
   - `IntelligenceCenter.js`: renders fallback `|| 12%`, `|| 8%`, `|| 27%`, `|| 15%` and static `<svg>` sparkline `<path>` curves.
   - `WorkerDashboard.js`: hardcodes `'42% of total'` / `'42%'` bar and `'67% this week'` / `'67%'` bar instead of real calculated percentages.
   - `MyTasks.js`: hardcodes `'Showing 1–5 of 24 tasks'`, hardcoded pagination `[1,2,3,4,5]`, and fallback counts `12`, `5`, `4`, `8`, `2`, `6`, `4`, `16`.
4. **Fictional Vehicles, GPS Positions, & Worker Metadata**:
   - `adminLiveMapController.js` & `adminLiveOperationsController.js`: invent hardcoded `FIELD_VEHICLES` (`VH-01`..`VH-06` in `Central District`, `Riverside Area`, `West End`, `Eastwood`) and generate synthetic lat/lng offsets around `12.9716, 77.5946` for workers and vehicles.
   - `adminLiveOperationsController.js`: falls back `onDuty || 14`, `onBreak || 3`, `offDuty || 2`, `delayed || 1`.
5. **Worker Profile Fabrications (`WorkerProfile.js`)**:
   - Initials use `name.substring(0, 2)` (`"RA"` for `"Rajesh Kumar"` instead of `"RK"`).
   - Hardcoded `"4.8 ★"` rating, synthetic `#WK-...` ID, placeholder `+1 (555) 000-0000`, and `Total Tasks` only counts completed tasks.
6. **Placeholder Photographs & Wrong Category Mapping (`WorkerDashboard.js`, `MyTasks.js`)**:
   - Every task without uploaded evidence displays the exact same Unsplash pothole image (`photo-1515162816999-a0c47dc192f7`).
   - `getCategoryTags` falls back `subCategory` to `'Street Light'` for every department not containing `'Road'`, `'Sanitation'`, or `'Water'` (causing `'Potholes'`, `'Drainage issues'`, `'Illegal parking'`, and `'Noise pollution'` to be tagged `'Street Light'`).
7. **Completed Tasks Showing "Due Today" (`MyTasks.js`, `WorkerDashboard.js`)**:
   - `dueLabel` checks priority (`high`/`urgent`) regardless of whether the task is `resolved` or `closed`, causing Completed tasks to display `"Due Today"`.
8. **Admin Notifications Perspective & Raw Event Titles (`adminNotificationsController.js`)**:
   - Shows worker-perspective text (`"You have been assigned to: ..."`) and raw event names (`"An update occurred: issue.created"`) on the Admin Notifications view.
9. **Unverified Support Phone Number (`WorkerHelp.js`)**:
   - Displays hardcoded unverified phone `"1-800-CIVIC-OPS"` and relies on emojis (`📖`, `📞`, `🚨`) without real support ticket integration.
10. **Predictive Intelligence Hardcoded Areas (`intelligenceController.js`)**:
    - Lines 210–214 return hardcoded areas (`Central District`, `Riverside Area`, `West End`) instead of querying `predictGeographicRisk()`.
11. **Broken Trends Data Binding (`IntelligenceCenter.js` vs `intelligenceController.js`)**:
    - `intelligenceController.js` returns `trends: trendPoints` (array), whereas `IntelligenceCenter.js` reads `dashboardData?.trends?.points || []`, causing the Civic Issue Trends chart to always show empty!

---

## 4. Broken Navigation, Non-Functional Buttons & Missing Screens

- **Admin Help & Support (`/help`)**: `AdminLayout.js` routes `Help & Support` to `/help`, which is mounted inside `CitizenLayout`.
- **Worker Profile Save Button (`WorkerProfile.js`)**: `<form onSubmit={(e) => e.preventDefault()}>` and `<button type="button">Save Changes</button>` do nothing — neither personal info nor password change submits to `/api/users/me` or `/api/users/me/change-password`.
- **Worker Header Search (`WorkerLayout.js`)**: Top search bar input has no `value`, `onChange`, or `onSubmit` handler.
- **Worker Notifications Hardcoded Local Fallbacks (`WorkerLayout.js`, `WorkerNotifications.js`)**: Falls back to `2` unread count on error and shows fake demo task cards (`#TASK-00123`, `Main Street`) if demo list triggers.
- **Duplicate / Legacy Unused Components**:
  - `client/src/components/DecisionSupport/` and `client/src/components/PredictiveIntelligence/` and `client/src/components/CivicIntelligence/` are disconnected from `IntelligenceCenter.js`.
  - Sprint 7 (`interventions`), Sprint 8 (`reinforcementLearning`), and Sprint 9 (`adaptiveRoutes`) have complete backend controllers/routes, yet zero dedicated screens or navigation links in `AdminLayout` / `AdminDashboard`.
  - `App.js` retains an unused `Navbar` component referencing `/profile` and old styles.

---

## 5. Layout Overflow & CSS Conflicts

- **Worker AI Field Assistant Horizontal Overflow (`workerAIAssistant.css`)**:
  - `.worker-assistant-main` uses `grid-template-columns: 320px 1fr` without `min-width: 0` on `.worker-chat-pane` or `.worker-assistant-main > *`.
  - `.worker-quick-chips` uses `overflow-x: auto; white-space: nowrap;` inside that unconstrained `1fr` track, forcing the chat pane to expand to ~1200px wide and clip outside the viewport.
- **Inconsistent Design Tokens & Iconography**:
  - `tokens.css` defines `--color-primary-500: #6366f1`, `admin.css` uses `#2563eb` / `#0066ff`, `worker.css` uses `#1976d2` / `#0066FF`.
  - Many Admin and Worker headers/cards rely on raw Unicode emojis instead of unified SVG/Lucide-style icons.
  - Missing mobile bottom navigation bar in `WorkerLayout.js` and missing collapsible sidebar / mobile drawer in `AdminLayout.js`.

---

## 6. Security & Governance Concerns

- `SystemSettings` `PUT /api/admin/settings` permits reducing `minRequiredRLTransitions` below `50`.
- `analyticsController.js` / `adminCommandCenterController.js` CSV exports need explicit CSV formula injection sanitization (`=`, `+`, `-`, `@` prefix escaping).
- `LiveMapCenter.js` `window.open('/api/admin/command-center/export?format=csv')` does not send the `Authorization: Bearer <token>` header! Using `api.get(..., { responseType: 'blob' })` is required so authenticated admin export works properly.
- `IntelligenceCenter.js` `window.prompt()` for custom range and `AdminDashboard.js` `alert()` calls degrade UX and lack proper modal/toast controls.
- Baseline Jest test suite (`npm test -- --watchAll=false`) currently shows 2 failed suites (`admin-ai-analyst.test.js`, `worker-ai-assistant.test.js`) due to recent assistant markup/copy modifications.

---

## 7. Missing Loading / Error / Empty States

- `WorkerManagement.js` lacks empty states for filtered searches, loading indicator on duty toggle/export, and shows "Just now" hardcoded for `Last Active` instead of actual `worker.updatedAt` / `lastLogin`.
- `IntelligenceCenter.js` collapses all 6 intelligence domains into a cramped bottom row without dedicated tabs.
- `LiveOperationsCenter.js` lacks honest polling labels, stale timestamps, retry controls, and cleanup interval guarantees.
- `AdminAIAnalyst.js` lacks the collapsible conversation history sidebar wired to `/api/admin/ai-analyst/conversations` and live backend status badge.
