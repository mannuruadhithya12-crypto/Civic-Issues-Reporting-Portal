# 11. Page Performance & Automated Accessibility Checks (M11.12)

*(Note: Automated checks inspect keyboard focusable controls, broken image dimensions, `alt` attributes, and unnamed icon buttons; they do not substitute for a formal WCAG human audit.)*

| Role | Route | Nav Load Time | Images | Focusable Controls |
|---|---|---:|---:|---:|
| Citizen | `/` | 1533 ms | 155 (broken: 0) | 28 |
| Citizen | `/issues` | 1357 ms | 0 (broken: 0) | 25 |
| Citizen | `/map` | 1640 ms | 24 (broken: 0) | 30 |
| Citizen | `/submit` | 1343 ms | 0 (broken: 0) | 20 |
| Citizen | `/assistant` | 1357 ms | 0 (broken: 0) | 21 |
| Citizen | `/notifications` | 1372 ms | 0 (broken: 0) | 24 |
| Citizen | `/profile` | 1387 ms | 0 (broken: 0) | 37 |
| Citizen | `/settings` | 1366 ms | 0 (broken: 0) | 26 |
| Citizen | `/help` | 1397 ms | 0 (broken: 0) | 35 |
| Admin | `/admin` | 2884 ms | 10 (broken: 0) | 47 |
| Admin | `/admin/civic` | 1465 ms | 0 (broken: 0) | 51 |
| Admin | `/admin/citizens` | 1457 ms | 0 (broken: 0) | 42 |
| Admin | `/admin/workers` | 1419 ms | 0 (broken: 0) | 52 |
| Admin | `/admin/live-map` | 1623 ms | 15 (broken: 0) | 50 |
| Admin | `/admin/live` | 1578 ms | 8 (broken: 0) | 83 |
| Admin | `/admin/intelligence` | 1648 ms | 0 (broken: 0) | 37 |
