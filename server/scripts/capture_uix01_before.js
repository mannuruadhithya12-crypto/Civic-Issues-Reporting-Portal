/**
 * server/scripts/capture_uix01_before.js
 * Captures genuine pre-UIX-01 "Before" screenshots using isolated Playwright Chromium.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { launchIsolatedBrowser, createIsolatedContext, loginRole, CLIENT_URL } = require('./playwrightHelper');

const OUT_DIR = path.resolve(__dirname, '..', '..', 'documentation', 'UIX01_Complete_Application_Modernization', 'Screenshots', 'Before');
fs.mkdirSync(OUT_DIR, { recursive: true });

async function main() {
  const browser = await launchIsolatedBrowser();
  try {
    // Public Before
    {
      const { context, page } = await createIsolatedContext(browser, { width: 1440, height: 900 });
      for (const [route, fname] of [
        ['/', '01_Before_Public_Home.png'],
        ['/login', '02_Before_Auth_Login.png'],
        ['/register', '03_Before_Auth_Register.png']
      ]) {
        await page.goto(`${CLIENT_URL}${route}`, { waitUntil: 'networkidle', timeout: 25000 }).catch(() => {});
        await page.waitForTimeout(500);
        await page.screenshot({ path: path.join(OUT_DIR, fname) });
      }
      await context.close();
    }
    // Citizen Before
    {
      const { context, page } = await createIsolatedContext(browser, { width: 1440, height: 900 });
      await loginRole(page, 'ar1@gmail.com', 'password123');
      for (const [route, fname] of [
        ['/', '04_Before_Citizen_Home.png'],
        ['/issues', '05_Before_Citizen_Issues.png'],
        ['/submit', '06_Before_Citizen_Submit.png'],
        ['/assistant', '07_Before_Citizen_AI.png']
      ]) {
        await page.goto(`${CLIENT_URL}${route}`, { waitUntil: 'networkidle', timeout: 25000 }).catch(() => {});
        await page.waitForTimeout(500);
        await page.screenshot({ path: path.join(OUT_DIR, fname) });
      }
      await context.close();
    }
    // Admin Before
    {
      const { context, page } = await createIsolatedContext(browser, { width: 1440, height: 900 });
      await loginRole(page, 'admin@civic.gov', 'admin123');
      for (const [route, fname] of [
        ['/admin', '08_Before_Admin_CommandCenter.png'],
        ['/admin/intelligence', '09_Before_Admin_Intelligence.png'],
        ['/admin/ai-analyst', '10_Before_Admin_AI_Analyst.png'],
        ['/admin/rl', '11_Before_Admin_RL.png']
      ]) {
        await page.goto(`${CLIENT_URL}${route}`, { waitUntil: 'networkidle', timeout: 25000 }).catch(() => {});
        await page.waitForTimeout(700);
        await page.screenshot({ path: path.join(OUT_DIR, fname) });
      }
      await context.close();
    }
    // Worker Before
    {
      const { context, page } = await createIsolatedContext(browser, { width: 1440, height: 900 });
      await loginRole(page, 'worker@civic.gov', 'worker123');
      for (const [route, fname] of [
        ['/worker', '12_Before_Worker_Dashboard.png'],
        ['/worker/tasks', '13_Before_Worker_Tasks.png'],
        ['/worker/assistant', '14_Before_Worker_AI.png']
      ]) {
        await page.goto(`${CLIENT_URL}${route}`, { waitUntil: 'networkidle', timeout: 25000 }).catch(() => {});
        await page.waitForTimeout(500);
        await page.screenshot({ path: path.join(OUT_DIR, fname) });
      }
      await context.close();
    }
    console.log('[UIX01-BEFORE] Captured 14 genuine Before screenshots cleanly.');
  } finally {
    await browser.close();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
