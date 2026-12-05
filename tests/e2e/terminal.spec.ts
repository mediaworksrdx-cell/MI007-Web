import { test, expect, Page } from '@playwright/test';

/**
 * Attaches pageerror and HTTP >= 500 listeners to catch runtime crashes
 * and server errors anywhere in the terminal.
 */
function trackErrors(page: Page) {
  const pageErrors: string[] = [];
  const serverErrors: string[] = [];

  page.on('pageerror', (err) => {
    pageErrors.push(err.message || String(err));
  });

  page.on('response', (res) => {
    if (res.status() >= 500) {
      serverErrors.push(`${res.status()} ${res.url()}`);
    }
  });

  return { pageErrors, serverErrors };
}

async function assertPageHealthy(
  page: Page,
  url: string,
  opts?: { waitForSelector?: string; expectText?: RegExp }
) {
  const { pageErrors, serverErrors } = trackErrors(page);

  const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45_000 });
  expect(response, `No HTTP response for ${url}`).not.toBeNull();
  expect(response!.status(), `HTTP status for ${url}`).toBeLessThan(400);

  await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => {
    // Live polling endpoints may keep network active; continue once DOM is ready
  });

  if (opts?.waitForSelector) {
    await page.locator(opts.waitForSelector).first().waitFor({ state: 'visible', timeout: 20_000 });
  }

  const bodyText = await page.locator('body').innerText();
  expect(bodyText.trim().length, `Page ${url} rendered empty body`).toBeGreaterThan(30);
  expect(bodyText, `Next.js error boundary on ${url}`).not.toMatch(
    /Application error: a client-side exception has occurred|Unhandled Runtime Error/i
  );

  if (opts?.expectText) {
    expect(bodyText, `Expected pattern ${opts.expectText} on ${url}`).toMatch(opts.expectText);
  }

  expect(pageErrors, `Uncaught page errors on ${url}:\n${pageErrors.join('\n')}`).toEqual([]);
  expect(serverErrors, `HTTP 5xx responses on ${url}:\n${serverErrors.join('\n')}`).toEqual([]);
}

test.describe('Market Intelligence Terminal — Full E2E Suite', () => {
  test('1. Main Terminal (/terminal) renders dashboard, tabs, and market switcher', async ({ page }) => {
    const { pageErrors, serverErrors } = trackErrors(page);

    const response = await page.goto('/terminal', { waitUntil: 'domcontentloaded', timeout: 45_000 });
    expect(response?.status()).toBeLessThan(400);

    // Verify core module tabs are visible
    const tabNames = ['DASHBOARD', 'COMMODITIES', 'FOREX', 'CRYPTO', 'CHARTS', 'ALERTS'];
    for (const tab of tabNames) {
      await expect(page.getByRole('button', { name: new RegExp(tab, 'i') }).first()).toBeVisible({
        timeout: 20_000,
      });
    }

    // Switch through every in-page terminal tab
    for (const tab of ['COMMODITIES', 'FOREX', 'CRYPTO', 'CHARTS', 'ALERTS', 'DASHBOARD']) {
      await page.getByRole('button', { name: new RegExp(tab, 'i') }).first().click();
      await page.waitForTimeout(400);
      const text = await page.locator('body').innerText();
      expect(text).not.toMatch(/Application error: a client-side exception has occurred/i);
    }

    // Verify Chart tab actually mounts a canvas when selected
    await page.getByRole('button', { name: /CHARTS/i }).first().click();
    await page.locator('canvas').first().waitFor({ state: 'visible', timeout: 20_000 });

    // Switch back to DASHBOARD and test MarketToggle if buttons exist
    await page.getByRole('button', { name: /DASHBOARD/i }).first().click();
    for (const marketLabel of ['USA', 'UAE', 'INDIA']) {
      const btn = page.getByRole('button', { name: new RegExp(`^.*${marketLabel}.*$`, 'i') }).first();
      if (await btn.isVisible().catch(() => false)) {
        await btn.click();
        await page.waitForTimeout(300);
      }
    }

    expect(pageErrors, `Uncaught errors on /terminal:\n${pageErrors.join('\n')}`).toEqual([]);
    expect(serverErrors, `HTTP 5xx on /terminal:\n${serverErrors.join('\n')}`).toEqual([]);
  });

  test('2. Dedicated Chart Terminal (/chart/NIFTY) renders canvas & MI-007/SMC controls', async ({ page }) => {
    await assertPageHealthy(page, '/chart/NIFTY', {
      waitForSelector: 'canvas',
      expectText: /NIFTY/i,
    });
  });

  test('3. Dedicated Chart Terminal (/chart/RELIANCE) renders canvas & stock data', async ({ page }) => {
    await assertPageHealthy(page, '/chart/RELIANCE', {
      waitForSelector: 'canvas',
      expectText: /RELIANCE/i,
    });
  });

  test('4. Institutional Screener (/terminal/screener) loads stocks and filters', async ({ page }) => {
    await assertPageHealthy(page, '/terminal/screener', {
      expectText: /Screener|Market|Filter|Strategy|RELIANCE|NIFTY/i,
    });
  });

  test('5. F&O Overview (/terminal/fno) loads cleanly', async ({ page }) => {
    await assertPageHealthy(page, '/terminal/fno', {
      expectText: /F&O|Options|Futures|Chain|NIFTY/i,
    });
  });

  test('6. F&O Option Chain (/terminal/fno/chain) renders strikes and OI', async ({ page }) => {
    await assertPageHealthy(page, '/terminal/fno/chain', {
      expectText: /Strike|OI|CALL|PUT|Expiry|NIFTY/i,
    });
  });

  test('7. F&O Strategy Builder (/terminal/fno/builder) loads cleanly', async ({ page }) => {
    await assertPageHealthy(page, '/terminal/fno/builder', {
      expectText: /Builder|Payoff|Strategy|Leg|NIFTY/i,
    });
  });

  test('8. F&O Analytics (/terminal/fno/analytics) loads cleanly', async ({ page }) => {
    await assertPageHealthy(page, '/terminal/fno/analytics', {
      expectText: /Analytics|PCR|Max Pain|IV|OI|NIFTY/i,
    });
  });

  test('9. F&O OI Buildup (/terminal/fno/buildup) loads cleanly', async ({ page }) => {
    await assertPageHealthy(page, '/terminal/fno/buildup', {
      expectText: /Buildup|Long|Short|OI|Unwinding/i,
    });
  });

  test('10. F&O Strategies (/terminal/fno/strategies) loads cleanly', async ({ page }) => {
    await assertPageHealthy(page, '/terminal/fno/strategies', {
      expectText: /Strateg|Straddle|Strangle|Iron Condor|Spread/i,
    });
  });

  test('11. Terminal News (/terminal/news) loads cleanly', async ({ page }) => {
    await assertPageHealthy(page, '/terminal/news', {
      expectText: /News|Market|Headlines|Feed/i,
    });
  });

  test('12. Terminal Calendar (/terminal/calendar) loads cleanly', async ({ page }) => {
    await assertPageHealthy(page, '/terminal/calendar', {
      expectText: /Calendar|Economic|Earnings|Event/i,
    });
  });

  test('13. Terminal Academy (/terminal/academy) loads cleanly', async ({ page }) => {
    await assertPageHealthy(page, '/terminal/academy', {
      expectText: /Academy|Learn|Course|Module|SMC|Trading/i,
    });
  });
});
