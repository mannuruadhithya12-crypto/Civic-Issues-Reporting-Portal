# 05. Authentication Experience Transformation (`AuthShell.js`, `Login.js`, `Register.js`, `ForgotPassword.js`, `ResetPassword.js`)
- Unwrapped auth routes from `CitizenLayout` in `App.js` for edge-to-edge responsive split layout.
- Removed public Admin/Worker login role selection tabs so workspaces route strictly from verified JWT role claims.
- Enforced Citizen-only registration with password strength meter, Terms acknowledgement, and Lucide SVGs (no emojis or fake `25K+` platform figures).
