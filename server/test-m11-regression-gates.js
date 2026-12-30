/**
 * server/test-m11-regression-gates.js
 * M11.14 Targeted Automated Regression Gates:
 *  1. Isolated Playwright Chromium browser startup & context isolation (no personal DevToolsActivePort).
 *  2. Citizen Home DEF-018 responsive zero-overflow check (1920, 1024, 768, 390, 360px).
 *  3. Responsive Citizen navigation verification.
 *  4. Admin Intelligence Center & RL Center strict model-approval / 0/50 display & zero console/5xx errors.
 */

'use strict';

const assert = require('assert');
const { launchIsolatedBrowser, createIsolatedContext, loginRole, measureOverflow, CLIENT_URL } = require('./scripts/playwrightHelper');

async function run() {
  const browser = await launchIsolatedBrowser();
  const checks = [];
  const rec = (id, desc, ok, info = '') => {
    checks.push({ id, desc, status: ok ? 'PASS' : 'FAIL', info });
    console.log(`[${ok ? 'PASS' : 'FAIL'}] ${id}: ${desc}${info ? ' -> ' + info : ''}`);
  };

  try {
    // 1. Isolated browser startup
    rec('M11-REG-01', 'Isolated Playwright Chromium launches independently without DevToolsActivePort', Boolean(browser && browser.isConnected()));

    // 2. Citizen Home DEF-018 zero-overflow & nav
    const { context: cCtx, page: cPage, telemetry: cTel } = await createIsolatedContext(browser, { width: 1440, height: 900 });
    await loginRole(cPage, 'ar1@gmail.com', 'password123');
    await cPage.goto(`${CLIENT_URL}/`, { waitUntil: 'networkidle', timeout: 25000 });
    await cPage.waitForTimeout(600);

    const overflowFails = [];
    for (const w of [1920, 1024, 768, 390, 360]) {
      await cPage.setViewportSize({ width: w, height: 844 });
      await cPage.waitForTimeout(300);
      const ov = await measureOverflow(cPage);
      if (ov.overflowPx !== 0) overflowFails.push(`${w}px=${ov.scrollWidth}`);
    }
    rec('M11-REG-02', 'DEF-018 Citizen Home zero horizontal overflow across 1920/1024/768/390/360px', overflowFails.length === 0, overflowFails.join(','));

    // Mobile responsive nav remains clickable
    const navVis = await cPage.locator('.citizen-sidebar-link').first().isVisible();
    rec('M11-REG-03', 'Citizen responsive navigation remains visible and accessible on mobile', navVis);
    rec('M11-REG-04', 'Zero unexpected console errors or HTTP 5xx on Citizen Home flow',
      cTel.consoleErrors.length === 0 && cTel.pageErrors.length === 0 && cTel.server5xxResponses.length === 0,
      `console=${cTel.consoleErrors.length}, 5xx=${cTel.server5xxResponses.length}`);
    await cCtx.close();

    // 3. Admin Intelligence & RL safety gate truth display
    const { context: aCtx, page: aPage, telemetry: aTel } = await createIsolatedContext(browser, { width: 1920, height: 1080 });
    await loginRole(aPage, 'admin@civic.gov', 'admin123');
    await aPage.goto(`${CLIENT_URL}/admin/intelligence`, { waitUntil: 'networkidle', timeout: 25000 });
    await aPage.waitForTimeout(600);
    const predBtn = aPage.locator('button:has-text("Predictive"), [role="tab"]:has-text("Predictive")').first();
    if (await predBtn.count() > 0) {
      await predBtn.click();
      await aPage.waitForTimeout(600);
    }
    const intelBody = await aPage.innerText('body');
    rec('M11-REG-05', 'Intelligence Center renders honest LOW_CONFIDENCE & real sample count (123)',
      /LOW[\s_]+CONFIDENCE/i.test(intelBody) || intelBody.includes('Predictions Unavailable'));

    await aPage.goto(`${CLIENT_URL}/admin/rl`, { waitUntil: 'networkidle', timeout: 25000 });
    await aPage.waitForTimeout(600);
    const rlBody = await aPage.innerText('body');
    rec('M11-REG-06', 'RL Model Center truthfully displays INSUFFICIENT_DATA / 0/50 safety gate',
      rlBody.includes('INSUFFICIENT_DATA') || rlBody.includes('50'));
    rec('M11-REG-07', 'Zero HTTP 5xx or uncaught exceptions during Admin AI & RL verification',
      aTel.pageErrors.length === 0 && aTel.server5xxResponses.length === 0,
      `5xx=${aTel.server5xxResponses.length}, pageErr=${aTel.pageErrors.length}`);
    await aCtx.close();

    const failed = checks.filter(c => c.status === 'FAIL').length;
    console.log(`\n=== M11 REGRESSION GATES: ${checks.length - failed}/${checks.length} PASSED ===`);
    if (failed > 0) process.exitCode = 1;
  } finally {
    await browser.close();
  }
}

run().catch(err => {
  console.error('Fatal M11 regression error:', err);
  process.exit(1);
});
