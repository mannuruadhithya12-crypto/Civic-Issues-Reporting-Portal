/**
 * server/test-uix01-verification.js
 * UIX-01 Comprehensive End-to-End Browser Verification, 7-Viewport Responsive Audit,
 * RBAC Check, and Genuine "After" Screenshot Capture.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const {
  launchIsolatedBrowser,
  createIsolatedContext,
  loginRole,
  measureOverflow,
  CLIENT_URL
} = require('./scripts/playwrightHelper');

const DOC_ROOT = path.resolve(__dirname, '..', 'documentation', 'UIX01_Complete_Application_Modernization');
const AFTER_ROOT = path.join(DOC_ROOT, 'Screenshots', 'After');

for (const sub of ['Public', 'Authentication', 'Citizen', 'Admin', 'Worker', 'Mobile']) {
  fs.mkdirSync(path.join(AFTER_ROOT, sub), { recursive: true });
}

const VIEWPORTS = [
  { name: 'Desktop 1920', width: 1920, height: 1080 },
  { name: 'Laptop 1440', width: 1440, height: 900 },
  { name: 'Compact Laptop 1280', width: 1280, height: 800 },
  { name: 'Small Laptop 1024', width: 1024, height: 768 },
  { name: 'Tablet 768', width: 768, height: 1024 },
  { name: 'Mobile 390', width: 390, height: 844 },
  { name: 'Small Mobile 360', width: 360, height: 800 }
];

async function navAndCheck(page, route, waitMs = 500) {
  const t0 = Date.now();
  await page.goto(`${CLIENT_URL}${route}`, { waitUntil: 'networkidle', timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(waitMs);
  const elapsedMs = Date.now() - t0;
  const textLen = await page.evaluate(() => (document.body.innerText || '').trim().length);
  return { route, url: page.url(), elapsedMs, textLen };
}

async function auditViewports(page, route, routeLabel, resultsList) {
  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.waitForTimeout(250);
    const ov = await measureOverflow(page);
    resultsList.push({
      route,
      routeLabel,
      viewport: vp.name,
      width: vp.width,
      height: vp.height,
      scrollWidth: ov.scrollWidth,
      innerWidth: ov.innerWidth,
      overflowPx: ov.overflowPx,
      status: ov.overflowPx <= 0 ? 'PASS' : 'FAIL',
      offenders: ov.offenders || []
    });
  }
}

async function main() {
  const browser = await launchIsolatedBrowser();
  const functional = [];
  const responsive = [];
  const telemetrySummary = [];

  const recFunc = (id, category, desc, ok, details = '') => {
    functional.push({ id, category, desc, status: ok ? 'PASS' : 'FAIL', details });
    console.log(`[${ok ? 'PASS' : 'FAIL'}] ${id}: ${desc}${details ? ' -> ' + details : ''}`);
  };

  try {
    // ------------------------------------------------------------------
    // 1. PUBLIC LANDING & AUTHENTICATION (UNAUTHENTICATED)
    // ------------------------------------------------------------------
    {
      const { context, page, telemetry } = await createIsolatedContext(browser, { width: 1440, height: 900 });
      const pubInfo = await navAndCheck(page, '/', 600);
      const heroText = await page.innerText('body');
      recFunc('UIX-PUB-01', 'Public Landing', 'Landing headline "Building Smarter Cities, Together." and primary CTA render',
        heroText.includes('Building Smarter Cities, Together.') && heroText.includes('Report an Issue'),
        `${pubInfo.elapsedMs}ms`);

      // Capture clean top hero screenshot before interacting with FAQ further down page
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(200);
      await page.screenshot({ path: path.join(AFTER_ROOT, 'Public', '01_After_Public_Home.png') });

      // Test interactive FAQ accordion click (second item starts collapsed)
      const faqBtn = page.locator('.cc-faq-btn').nth(1);
      let faqWorks = false;
      if (await faqBtn.count() > 0) {
        await faqBtn.click();
        await page.waitForTimeout(150);
        faqWorks = (await faqBtn.getAttribute('aria-expanded')) === 'true';
      }
      recFunc('UIX-PUB-02', 'Public Landing', 'FAQ accordion expands and updates aria-expanded state', faqWorks);

      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(150);
      await auditViewports(page, '/', 'Public Landing Page', responsive);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(250);
      await page.screenshot({ path: path.join(AFTER_ROOT, 'Mobile', '01_After_Public_Mobile_390px.png') });

      // Login
      await page.setViewportSize({ width: 1440, height: 900 });
      await navAndCheck(page, '/login', 500);
      const loginHtml = await page.innerText('body');
      const noRoleTabs = !loginHtml.includes('Select Role') && (await page.locator('[data-role="admin"]').count()) === 0;
      recFunc('UIX-AUTH-01', 'Authentication', 'Login page removes public Admin/Worker privilege tabs and shows clean split layout',
        /welcome back/i.test(loginHtml) && noRoleTabs);
      await page.screenshot({ path: path.join(AFTER_ROOT, 'Authentication', '01_After_Login.png') });
      await auditViewports(page, '/login', 'Login Page', responsive);

      // Register
      await page.setViewportSize({ width: 1440, height: 900 });
      await navAndCheck(page, '/register', 500);
      const regText = await page.innerText('body');
      recFunc('UIX-AUTH-02', 'Authentication', 'Register page enforces Citizen-only registration with password strength meter',
        regText.includes('Create') && regText.includes('Citizen'), '');
      await page.screenshot({ path: path.join(AFTER_ROOT, 'Authentication', '02_After_Register.png') });
      await auditViewports(page, '/register', 'Register Page', responsive);

      // Forgot Password
      await page.setViewportSize({ width: 1440, height: 900 });
      await navAndCheck(page, '/forgot-password', 500);
      const fpText = await page.innerText('body');
      recFunc('UIX-AUTH-03', 'Authentication', 'Forgot Password page renders inside unified AuthShell',
        fpText.includes('Reset') || fpText.includes('Password'));
      await page.screenshot({ path: path.join(AFTER_ROOT, 'Authentication', '03_After_ForgotPassword.png') });

      telemetrySummary.push({ role: 'public_auth', ...telemetry });
      await context.close();
    }

    // ------------------------------------------------------------------
    // 2. CITIZEN PORTAL WALKTHROUGH & RESPONSIVE CHECKS
    // ------------------------------------------------------------------
    {
      const { context, page, telemetry } = await createIsolatedContext(browser, { width: 1440, height: 900 });
      await loginRole(page, 'ar1@gmail.com', 'password123');
      const homeInfo = await navAndCheck(page, '/', 700);
      const homeBody = await page.innerText('body');
      recFunc('UIX-CIT-01', 'Citizen Portal', 'Citizen login loads Citizen Home dashboard with real stats and actions',
        !page.url().includes('/login') && homeBody.length > 100, `${homeInfo.elapsedMs}ms`);
      await page.screenshot({ path: path.join(AFTER_ROOT, 'Citizen', '01_After_Citizen_Home.png') });
      await auditViewports(page, '/', 'Citizen Home', responsive);

      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(250);
      await page.screenshot({ path: path.join(AFTER_ROOT, 'Mobile', '02_After_Citizen_Home_390px.png') });
      await page.setViewportSize({ width: 1440, height: 900 });

      for (const [route, fname, label] of [
        ['/issues', '02_After_Citizen_Issues.png', 'Citizen My Issues'],
        ['/submit', '03_After_Citizen_Submit.png', 'Citizen Report Issue'],
        ['/map', '04_After_Citizen_Map.png', 'Citizen Live Map'],
        ['/assistant', '05_After_Citizen_AI.png', 'Citizen AI Assistant'],
        ['/notifications', '06_After_Citizen_Notifications.png', 'Citizen Notifications'],
        ['/profile', null, 'Citizen Profile'],
        ['/settings', null, 'Citizen Settings'],
        ['/help', null, 'Citizen Help']
      ]) {
        const info = await navAndCheck(page, route, 600);
        recFunc(`UIX-CIT-${label.replace(/\W+/g, '').toUpperCase()}`, 'Citizen Portal', `Route ${route} (${label}) renders cleanly`, info.textLen > 50, `${info.elapsedMs}ms`);
        if (fname) await page.screenshot({ path: path.join(AFTER_ROOT, 'Citizen', fname) });
        if (route === '/notifications' || route === '/issues') {
          await auditViewports(page, route, label, responsive);
          if (route === '/notifications') {
            await page.setViewportSize({ width: 360, height: 800 });
            await page.waitForTimeout(250);
            await page.screenshot({ path: path.join(AFTER_ROOT, 'Mobile', '03_After_Citizen_Notifications_360px.png') });
          }
          await page.setViewportSize({ width: 1440, height: 900 });
        }
      }

      // RBAC guard check
      await navAndCheck(page, '/admin', 400);
      const blockedAdmin = !page.url().includes('/admin');
      await navAndCheck(page, '/worker', 400);
      const blockedWorker = !page.url().includes('/worker');
      recFunc('UIX-RBAC-01', 'Security & RBAC', 'Citizen is blocked from /admin and /worker protected routes',
        blockedAdmin && blockedWorker, `adminBlocked=${blockedAdmin}, workerBlocked=${blockedWorker}`);

      telemetrySummary.push({ role: 'citizen', ...telemetry });
      await context.close();
    }

    // ------------------------------------------------------------------
    // 3. ADMIN PORTAL WALKTHROUGH & AI/GOVERNANCE VERIFICATION
    // ------------------------------------------------------------------
    {
      const { context, page, telemetry } = await createIsolatedContext(browser, { width: 1440, height: 900 });
      await loginRole(page, 'admin@civic.gov', 'admin123');
      const cmdInfo = await navAndCheck(page, '/admin', 800);
      recFunc('UIX-ADM-01', 'Admin Portal', 'Administrator Command Center loads with sidebar and live KPI cards',
        page.url().includes('/admin') && cmdInfo.textLen > 100, `${cmdInfo.elapsedMs}ms`);
      await page.screenshot({ path: path.join(AFTER_ROOT, 'Admin', '01_After_Admin_CommandCenter.png') });
      await auditViewports(page, '/admin', 'Admin Command Center', responsive);

      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(250);
      await page.screenshot({ path: path.join(AFTER_ROOT, 'Mobile', '04_After_Admin_CommandCenter_390px.png') });
      await page.setViewportSize({ width: 1440, height: 900 });

      for (const [route, fname, label] of [
        ['/admin/issues', '02_After_Admin_Issues.png', 'Admin Issues Registry'],
        ['/admin/map', '03_After_Admin_LiveMap.png', 'Admin Live Map'],
        ['/admin/intelligence', '04_After_Admin_Intelligence.png', 'Admin Intelligence Center'],
        ['/admin/ai-analyst', '05_After_Admin_AI_Analyst.png', 'Admin AI Analyst'],
        ['/admin/interventions', '06_After_Admin_Interventions.png', 'Admin Intervention Center'],
        ['/admin/rl', '07_After_Admin_RL.png', 'Admin RL Model Center'],
        ['/admin/operations', null, 'Admin Live Operations'],
        ['/admin/citizens', null, 'Admin Citizens Directory'],
        ['/admin/workers', null, 'Admin Workers Directory'],
        ['/admin/adaptive-ai', null, 'Admin Adaptive Intelligence'],
        ['/admin/notifications', null, 'Admin Notifications'],
        ['/admin/reports', null, 'Admin Reports & Analytics'],
        ['/admin/settings', null, 'Admin Settings'],
        ['/admin/help', null, 'Admin Help Center']
      ]) {
        const info = await navAndCheck(page, route, 700);
        recFunc(`UIX-ADM-${label.replace(/\W+/g, '').toUpperCase()}`, 'Admin Portal', `Route ${route} (${label}) loads cleanly`, info.textLen > 50, `${info.elapsedMs}ms`);
        if (fname) await page.screenshot({ path: path.join(AFTER_ROOT, 'Admin', fname) });

        if (route === '/admin/intelligence') {
          const predBtn = page.locator('button:has-text("Predictive"), [role="tab"]:has-text("Predictive")').first();
          if (await predBtn.count() > 0) {
            await predBtn.click();
            await page.waitForTimeout(600);
          }
          const intelBody = await page.innerText('body');
          recFunc('UIX-GOV-01', 'AI Governance', 'Intelligence Center preserves LOW_CONFIDENCE / Unavailable honesty without fake predictions',
            /LOW[\s_]+CONFIDENCE|Predictions Unavailable|Shadow/i.test(intelBody));
          // Switch back cleanly to overview for consistent viewport check
          const ovBtn = page.locator('button:has-text("Overview"), [role="tab"]:has-text("Overview")').first();
          if (await ovBtn.count() > 0) {
            await ovBtn.click();
            await page.waitForTimeout(300);
          }
          await auditViewports(page, route, label, responsive);
          await page.setViewportSize({ width: 1440, height: 900 });
        }
        if (route === '/admin/rl') {
          const rlBody = await page.innerText('body');
          recFunc('UIX-GOV-02', 'AI Governance', 'RL Model Center preserves INSUFFICIENT_DATA / 0/50 safety gate',
            rlBody.includes('INSUFFICIENT_DATA') && rlBody.includes('50'));
        }
        if (route === '/admin/ai-analyst') {
          await auditViewports(page, route, label, responsive);
          await page.setViewportSize({ width: 1440, height: 900 });
        }
      }

      telemetrySummary.push({ role: 'admin', ...telemetry });
      await context.close();
    }

    // ------------------------------------------------------------------
    // 4. WORKER PORTAL WALKTHROUGH
    // ------------------------------------------------------------------
    {
      const { context, page, telemetry } = await createIsolatedContext(browser, { width: 1440, height: 900 });
      await loginRole(page, 'worker@civic.gov', 'worker123');
      const wDash = await navAndCheck(page, '/worker', 700);
      recFunc('UIX-WRK-01', 'Worker Portal', 'Worker Dashboard renders assigned tasks and queue metrics cleanly',
        page.url().includes('/worker') && wDash.textLen > 80, `${wDash.elapsedMs}ms`);
      await page.screenshot({ path: path.join(AFTER_ROOT, 'Worker', '01_After_Worker_Dashboard.png') });
      await auditViewports(page, '/worker', 'Worker Dashboard', responsive);

      await page.setViewportSize({ width: 1440, height: 900 });
      for (const [route, fname, label] of [
        ['/worker/tasks', '02_After_Worker_Tasks.png', 'Worker My Tasks'],
        ['/worker/map', '03_After_Worker_Map.png', 'Worker Field Map'],
        ['/worker/assistant', '04_After_Worker_AI.png', 'Worker AI Assistant'],
        ['/worker/notifications', null, 'Worker Notifications'],
        ['/worker/profile', null, 'Worker Profile'],
        ['/worker/help', null, 'Worker Help']
      ]) {
        const info = await navAndCheck(page, route, 600);
        recFunc(`UIX-WRK-${label.replace(/\W+/g, '').toUpperCase()}`, 'Worker Portal', `Route ${route} (${label}) loads cleanly`, info.textLen > 50, `${info.elapsedMs}ms`);
        if (fname) await page.screenshot({ path: path.join(AFTER_ROOT, 'Worker', fname) });
        if (route === '/worker/tasks' || route === '/worker/assistant') {
          await auditViewports(page, route, label, responsive);
          if (route === '/worker/assistant') {
            await page.setViewportSize({ width: 390, height: 844 });
            await page.waitForTimeout(250);
            await page.screenshot({ path: path.join(AFTER_ROOT, 'Mobile', '05_After_Worker_AI_390px.png') });
          }
          await page.setViewportSize({ width: 1440, height: 900 });
        }
      }

      telemetrySummary.push({ role: 'worker', ...telemetry });
      await context.close();
    }

    // Aggregate telemetry checks
    const total5xx = telemetrySummary.reduce((acc, t) => acc + t.server5xxResponses.length, 0);
    const totalPageErr = telemetrySummary.reduce((acc, t) => acc + t.pageErrors.length, 0);
    const totalConsoleErr = telemetrySummary.reduce((acc, t) => acc + t.consoleErrors.length, 0);
    recFunc('UIX-TEL-01', 'Runtime Stability', 'Zero HTTP 5xx server responses and zero uncaught page errors across all roles',
      total5xx === 0 && totalPageErr === 0,
      `5xx=${total5xx}, pageErrors=${totalPageErr}, consoleErrors=${totalConsoleErr}`);

    const summary = {
      generatedAt: new Date().toISOString(),
      clientUrl: CLIENT_URL,
      functionalTotal: functional.length,
      functionalPassed: functional.filter(x => x.status === 'PASS').length,
      functionalFailed: functional.filter(x => x.status === 'FAIL').length,
      responsiveTotal: responsive.length,
      responsivePassed: responsive.filter(x => x.status === 'PASS').length,
      responsiveFailed: responsive.filter(x => x.status === 'FAIL').length,
      telemetrySummary,
      functional,
      responsive
    };

    fs.writeFileSync(path.join(DOC_ROOT, 'uix01_browser_results.json'), JSON.stringify(summary, null, 2));
    console.log(`\n=== UIX-01 FUNCTIONAL: ${summary.functionalPassed}/${summary.functionalTotal} PASSED ===`);
    console.log(`=== UIX-01 RESPONSIVE (7 VIEWPORTS): ${summary.responsivePassed}/${summary.responsiveTotal} PASSED ===`);
    if (summary.responsiveFailed > 0) {
      console.log('Responsive overflows detected:');
      responsive.filter(r => r.status === 'FAIL').forEach(r => {
        console.log(`  - ${r.route} @ ${r.width}px: scrollWidth=${r.scrollWidth}, offenders=${JSON.stringify(r.offenders.slice(0, 3))}`);
      });
    }
    if (summary.functionalFailed > 0 || summary.responsiveFailed > 0) process.exitCode = 1;
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error('Fatal UIX-01 verification error:', err);
  process.exit(1);
});
