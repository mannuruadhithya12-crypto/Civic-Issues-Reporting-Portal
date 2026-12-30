# 11. WCAG 2.2 AA & Interaction Accessibility Audit
- Added global `:focus-visible` `2px solid #2563EB` keyboard focus ring and `prefers-reduced-motion: reduce` support in `client/src/styles/globals.css`.
- Verified interactive FAQ accordion `aria-expanded` transitions, accessible `<label htmlFor>` bindings across auth forms, `aria-label` landmarks on KPI sections and password visibility toggles, and `>=4.5:1` foreground text contrast (`#0F172A` / `#475569` on `#FFFFFF` / `#F5F7FA`).
