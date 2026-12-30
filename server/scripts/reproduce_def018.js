/**
 * server/scripts/reproduce_def018.js
 * M11.4 Reproduces Citizen Home horizontal overflow (DEF-018) across 1920, 1440, 1280, 1024, 768, 390, 360px
 * and captures pre-fix before screenshots + exact offending selectors.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { launchIsolatedBrowser, createIsolatedContext, loginRole, measureOverflow, CLIENT_URL } = require('./playwrightHelper');

const OUT_DIR = path.resolve(__dirname, '../../documentation/M11_Final_Application_Verification/Screenshots/Defect_Before_After');
const LOG_OUT = path.resolve(__dirname, '../../documentation/M11_Final_Application_Verification/Execution_Logs/DEF018_Before_Measurements.json');

const VIEWPORTS = [
  { width: 1920, height: 1080 },
  { width: 1440, height: 900 },
  { width: 1280, height: 720 },
  { width: 1024, height: 768 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 },
  { width: 360, height: 800 }
];

async function run() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const browser = await launchIsolatedBrowser();
  const measurements = [];

  try {
    const { context, page } = await createIsolatedContext(browser, { width: 1440, height: 900 });
    await loginRole(page, 'ar1@gmail.com', 'password123');
    await page.goto(`${CLIENT_URL}/`, { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForTimeout(1000);

    for (const vp of VIEWPORTS) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(450);
      const m = await measureOverflow(page);
      measurements.push({ viewport: `${vp.width}x${vp.height}`, ...m });
      console.log(`Viewport ${vp.width}x${vp.height}: scrollWidth=${m.scrollWidth}, innerWidth=${m.innerWidth}, overflow=${m.overflowPx}px`);
      if (m.offenders.length > 0) {
        console.log('  Top offenders:', m.offenders.slice(0, 5));
      }
      if ([1024, 768, 390, 360].includes(vp.width)) {
        await page.screenshot({
          path: path.join(OUT_DIR, `DEF018_Before_CitizenHome_${vp.width}px.png`),
          fullPage: false
        });
      }
    }
    await context.close();
    fs.writeFileSync(LOG_OUT, JSON.stringify({ capturedAt: new Date().toISOString(), measurements }, null, 2));
  } finally {
    await browser.close();
  }
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
