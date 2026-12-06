// ─── PM2 Worker: FinEdge 1-Minute NSE Delayed Candle Collector ───────────────
// Polls MI-007 /api/finedge/collect every 60s during NSE delayed window
// (Mon-Fri 09:15-15:50 IST) to build SQLite 1m -> 3m/5m/15m/30m/1H/4H candles.

const fs = require('fs');
const path = require('path');

function readEnvSecret() {
  try {
    const envPath = path.join(__dirname, '..', '.env.local');
    const txt = fs.readFileSync(envPath, 'utf8');
    for (const key of ['CRON_SECRET', 'ADMIN_SECRET', 'TRADE_ENGINE_SECRET']) {
      const m = txt.match(new RegExp(`^${key}=(.+)$`, 'm'));
      if (m && m[1].trim()) return m[1].trim();
    }
  } catch {}
  return process.env.CRON_SECRET || process.env.ADMIN_SECRET || process.env.TRADE_ENGINE_SECRET || '';
}

function isNseWindow() {
  const ist = new Date(Date.now() + 5.5 * 3600 * 1000);
  const day = ist.getUTCDay();
  if (day === 0 || day === 6) return false;
  const mins = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  return mins >= 9 * 60 + 15 && mins <= 15 * 60 + 50;
}

const TARGET_URL = process.env.FINEDGE_COLLECT_URL || 'https://marketintelligence-007.com/api/finedge/collect';

async function tick() {
  if (!isNseWindow()) return;
  const secret = readEnvSecret();
  if (!secret) {
    console.warn('[FinEdgeCollector] No CRON_SECRET/ADMIN_SECRET found in .env.local');
    return;
  }
  try {
    const res = await fetch(TARGET_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-secret': secret,
      },
      body: '{}',
      signal: AbortSignal.timeout(45_000),
    });
    const json = await res.json().catch(() => ({}));
    console.log(`[FinEdgeCollector] ${new Date().toISOString()} status=${res.status} recorded=${json.recorded ?? 0} totalBars=${json.store?.totalBars ?? '?'}`);
  } catch (err) {
    console.error('[FinEdgeCollector] Error:', err?.message || err);
  }
}

console.log(`[FinEdgeCollector] Started (polling ${TARGET_URL} every 60s during Mon-Fri 09:15-15:50 IST)`);
tick();
setInterval(tick, 60_000);
