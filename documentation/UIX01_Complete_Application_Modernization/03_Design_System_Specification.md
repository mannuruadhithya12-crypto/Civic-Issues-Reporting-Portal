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
