/**
 * server/scripts/playwrightHelper.js
 * M11.2 Isolated Chromium Browser Automation Helper.
 * Never depends on personal Chrome profiles or Chrome DevToolsActivePort.
 * Launches an independent Playwright Chromium process with temporary isolated contexts.
 */

'use strict';

const { chromium } = require('playwright');

const CLIENT_URL = process.env.CIVIC_CLIENT_URL || 'http://localhost:3000';
const API_URL = process.env.CIVIC_API_URL || 'http://127.0.0.1:5000';

async function launchIsolatedBrowser(options = {}) {
  const headless = options.headless !== undefined ? Boolean(options.headless) : (process.env.PW_HEADLESS !== 'false');
  const browser = await chromium.launch({
    headless,
    args: [
      '--disable-extensions',
      '--no-sandbox',
      '--disable-dev-shm-usage'
    ]
  });
  return browser;
}

async function createIsolatedContext(browser, viewport = { width: 1920, height: 1080 }, storageState = undefined) {
  const context = await browser.newContext({
    viewport,
    ignoreHTTPSErrors: true,
    acceptDownloads: true,
    ...(storageState ? { storageState } : {})
  });
  const page = await context.newPage();

  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];
  const server5xxResponses = [];
  const unexpected4xxResponses = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });
  page.on('requestfailed', (req) => {
    failedRequests.push({ url: req.url(), method: req.method(), reason: req.failure()?.errorText || 'FAILED' });
  });
  page.on('response', (res) => {
    const status = res.status();
    const url = res.url();
    if (status >= 500) {
      server5xxResponses.push({ url, status });
    } else if (status >= 400 && status !== 401 && status !== 403 && status !== 404) {
      unexpected4xxResponses.push({ url, status });
    }
  });

  return {
    context,
    page,
    telemetry: { consoleErrors, pageErrors, failedRequests, server5xxResponses, unexpected4xxResponses }
  };
}

async function loginRole(page, email, password) {
  await page.goto(`${CLIENT_URL}/login`, { waitUntil: 'networkidle', timeout: 30000 });
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', password);
  await Promise.all([
    page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 15000 }).catch(() => {}),
    page.click('button[type="submit"]')
  ]);
  await page.waitForTimeout(800);
}

async function measureOverflow(page) {
  return page.evaluate(() => {
    const docEl = document.documentElement;
    const vw = window.innerWidth;
    const sw = docEl.scrollWidth;
    const offenders = [];
    if (sw > vw) {
      const all = document.querySelectorAll('*');
      for (const el of all) {
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.right > vw + 1) {
          offenders.push({
            tag: el.tagName.toLowerCase(),
            className: typeof el.className === 'string' ? el.className.slice(0, 80) : '',
            id: el.id || '',
            right: Math.round(rect.right),
            width: Math.round(rect.width)
          });
          if (offenders.length >= 12) break;
        }
      }
    }
    return { innerWidth: vw, scrollWidth: sw, overflowPx: Math.max(0, sw - vw), offenders };
  });
}

module.exports = {
  CLIENT_URL,
  API_URL,
  launchIsolatedBrowser,
  createIsolatedContext,
  loginRole,
  measureOverflow
};
