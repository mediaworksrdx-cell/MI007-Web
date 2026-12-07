import type {
  ErrorDiagnosticMatch,
  ServiceHealthItem,
  TechnicalDiagnosticReport,
} from './types';

interface KnownErrorRule {
  code: string;
  patterns: RegExp[];
  title: string;
  severity: 'INFO' | 'WARNING' | 'ERROR';
  rootCause: string;
  recommendedSteps: string[];
  route?: string;
}

const KNOWN_MI007_ERRORS: KnownErrorRule[] = [
  {
    code: 'AUTH_REQUIRED_401',
    patterns: [/\b401\b/i, /\bauth_required\b/i, /\bsession\s+expired\b/i, /\blogged\s+out\b/i, /\bunauthorized\b/i],
    title: 'Session Expired or Unauthenticated (HTTP 401)',
    severity: 'WARNING',
    rootCause: 'Your MI007 HttpOnly session cookie is missing, expired, or was revoked via Log Out All Devices.',
    recommendedSteps: [
      'Sign back in via /account to issue a fresh signed session cookie.',
      'Ensure cookies are enabled for this domain and not cleared by private browsing extensions.',
    ],
    route: '/account',
  },
  {
    code: 'SUBSCRIPTION_REQUIRED_403',
    patterns: [/\b403\b/i, /\bsubscription_required\b/i, /\bupgrade\s+required\b/i, /\bfeature\s+locked\b/i],
    title: 'Feature Restricted by Subscription Tier (HTTP 403)',
    severity: 'INFO',
    rootCause: 'The requested MI007 capability requires a higher tier (e.g., PRO for WhatsApp/Email alerts or MASTER PRO for Options Algorithm & Unlimited Backtest).',
    recommendedSteps: [
      'Verify your active tier and entitlements in /account.',
      'Compare plan entitlements on /pricing.',
    ],
    route: '/pricing',
  },
  {
    code: 'RATE_LIMITED_429',
    patterns: [/\b429\b/i, /\brate\s*limit/i, /\btoo\s+many\s+requests\b/i, /\bquota\b/i],
    title: 'API Rate Limit Reached (HTTP 429)',
    severity: 'WARNING',
    rootCause: 'Too many requests were sent within the sliding window, or upstream market-data provider rate limits activated.',
    recommendedSteps: [
      'Wait for the retry window (typically 30–60 seconds) before retrying.',
      'Avoid opening excessive simultaneous chart tabs polling the same symbol.',
    ],
    route: '/chart',
  },
  {
    code: 'ZERO_VOLUME_FEED',
    patterns: [/\bvolume\s+profile\b.*\b(missing|empty|hidden|blank|not\s+showing)/i, /\bno\s+volume\b/i, /\bzero[- ]volume\b/i],
    title: 'Volume Profile Intentionally Withheld on Zero-Volume Feed',
    severity: 'INFO',
    rootCause: 'MI007 strictly prohibits fabricated/synthetic volume. Instruments without authentic exchange volume (such as spot forex or certain indices) intentionally withhold Volume Profile and Order Flow Bubbles.',
    recommendedSteps: [
      'Verify whether the selected symbol provides authentic exchange volume (e.g., NSE equities, US stocks, BTC/ETH crypto, or futures).',
      'Check the Vol Pro sub-toggle under MI-007 on the chart toolbar.',
    ],
    route: '/chart',
  },
  {
    code: 'FEED_STALE_OR_DISCONNECT',
    patterns: [/\bstale\b/i, /\bdelayed\b/i, /\bnot\s+updating\b/i, /\bwebsocket\b/i, /\bdisconnect/i, /\bblank\s+chart\b/i, /\bcandles?\s+not\s+loading\b/i],
    title: 'Stale Candles, Delayed Feed, or Stream Disconnect',
    severity: 'WARNING',
    rootCause: 'Market may be outside exchange trading hours, your plan may be on DELAYED_15M mode, or a browser extension/proxy is interrupting live polling/streaming.',
    recommendedSteps: [
      'Check whether the exchange is currently open and inspect the Live/Delayed feed badge in the chart header.',
      'Hard-refresh the tab (Ctrl+Shift+R) and temporarily disable VPNs or ad-blockers blocking /api/candles or /api/live-prices.',
      'If candles fail across multiple symbols, escalate to Human Support with the symbol and timeframe.',
    ],
    route: '/chart',
  },
  {
    code: 'SERVER_ERROR_5XX',
    patterns: [/\b500\b/i, /\b502\b/i, /\b503\b/i, /\b504\b/i, /\binternal\s+server\s+error\b/i, /\bcrash/i],
    title: 'Upstream Service or Backend Error (HTTP 5xx)',
    severity: 'ERROR',
    rootCause: 'An internal MI007 API route or the Kotlin trade-engine backend returned a server error or timed out.',
    recommendedSteps: [
      'Retry once after 15 seconds to rule out a transient upstream timeout.',
      'If the 5xx error persists, escalate to Human Support with the timestamp, route, and symbol.',
    ],
    route: '/contact',
  },
];

export function lookupMi007Errors(text: string): ErrorDiagnosticMatch[] {
  const matches: ErrorDiagnosticMatch[] = [];
  for (const rule of KNOWN_MI007_ERRORS) {
    if (rule.patterns.some((rx) => rx.test(text))) {
      matches.push({
        code: rule.code,
        title: rule.title,
        severity: rule.severity,
        rootCause: rule.rootCause,
        recommendedSteps: rule.recommendedSteps,
        route: rule.route,
      });
    }
  }
  return matches;
}

/**
 * Non-blocking read-only health check of MI007 core dependencies.
 */
export async function checkMi007ServiceHealth(): Promise<ServiceHealthItem[]> {
  const items: ServiceHealthItem[] = [];

  // 1. Trade Engine health probe (matches app/api/trade-engine/[...path]/route.ts)
  const tradeEngineUrl = (process.env.TRADE_ENGINE_URL || 'https://synthetixanalytics.com').replace(/\/+$/, '');
  if (process.env.MI007_SUPPORT_DISABLE_UPSTREAM === '1') {
    items.push({
      service: 'trade-engine',
      status: 'LOCAL_FALLBACK',
      detail: 'Upstream probe skipped in offline/test mode.',
    });
  } else {
    const t0 = Date.now();
    try {
      const res = await fetch(`${tradeEngineUrl}/api/fno/status`, {
        method: 'GET',
        signal: AbortSignal.timeout(2000),
      });
      items.push({
        service: 'trade-engine',
        status: res.ok ? 'OPERATIONAL' : 'DEGRADED',
        detail: res.ok
          ? 'Market feed trade-engine status endpoint operational.'
          : `Trade-engine status returned HTTP ${res.status}.`,
        latencyMs: Date.now() - t0,
      });
    } catch {
      items.push({
        service: 'trade-engine',
        status: 'UNREACHABLE',
        detail: 'Trade-engine status endpoint did not respond within 2.0s.',
        latencyMs: Date.now() - t0,
      });
    }
  }

  // 2. AARKA AI config check
  const aarkaUrl = process.env.AARKAAI_BASE_URL || process.env.NEXT_PUBLIC_AARKAAI_BASE_URL || 'https://synthetixanalytics.com';
  items.push({
    service: 'aarka-ai',
    status: aarkaUrl ? 'OPERATIONAL' : 'DEGRADED',
    detail: `Configured endpoint host: ${new URL(aarkaUrl).host}`,
  });

  // 3. Redis session store status
  const hasRedis = Boolean(process.env.REDIS_REST_URL?.trim() && process.env.REDIS_REST_TOKEN?.trim());
  items.push({
    service: 'session-store',
    status: hasRedis ? 'OPERATIONAL' : 'LOCAL_FALLBACK',
    detail: hasRedis ? 'Redis REST session store active.' : 'Using local in-memory TTL session store.',
  });

  // 4. Langfuse observability status
  const hasLangfuse = Boolean(process.env.LANGFUSE_PUBLIC_KEY?.trim() && process.env.LANGFUSE_SECRET_KEY?.trim());
  items.push({
    service: 'observability',
    status: hasLangfuse ? 'OPERATIONAL' : 'LOCAL_FALLBACK',
    detail: hasLangfuse ? 'Langfuse trace ingestion enabled.' : 'Langfuse keys unset (no-op telemetry).',
  });

  return items;
}

export async function runTechnicalDiagnostics(params: {
  query: string;
  symbol?: string;
  timeframe?: string;
  errorCode?: string;
  page?: string;
}): Promise<TechnicalDiagnosticReport> {
  const combinedText = [params.query, params.errorCode || ''].join(' ').trim();
  const matchedErrors = lookupMi007Errors(combinedText);
  const serviceHealth = await checkMi007ServiceHealth();

  const hasCriticalError =
    matchedErrors.some((e) => e.severity === 'ERROR') ||
    serviceHealth.some((s) => s.service === 'trade-engine' && s.status === 'UNREACHABLE');

  return {
    checkedAt: new Date().toISOString(),
    matchedErrors,
    serviceHealth,
    clientContext:
      params.symbol || params.timeframe || params.errorCode || params.page
        ? {
            symbol: params.symbol?.slice(0, 32),
            timeframe: params.timeframe?.slice(0, 16),
            errorCode: params.errorCode?.slice(0, 48),
            page: params.page?.slice(0, 64),
          }
        : undefined,
    escalationRecommended: hasCriticalError,
  };
}

export function formatDiagnosticsSummary(report: TechnicalDiagnosticReport): string {
  const lines: string[] = ['**MI007 Technical Diagnostics Report**'];

  if (report.matchedErrors.length > 0) {
    for (const err of report.matchedErrors) {
      lines.push(`\n- **${err.title}** (\`${err.code}\`)`);
      lines.push(`  - *Likely Cause:* ${err.rootCause}`);
      lines.push(`  - *Recommended Steps:* ${err.recommendedSteps.join(' ')}`);
    }
  } else {
    lines.push('- No known MI007 error signature matched automatically.');
  }

  const tradeEngine = report.serviceHealth.find((s) => s.service === 'trade-engine');
  if (tradeEngine) {
    lines.push(`\n- **Market Data Trade-Engine:** \`${tradeEngine.status}\` — ${tradeEngine.detail}`);
  }

  if (report.escalationRecommended) {
    lines.push(
      '\n*Escalation recommended: A backend or feed outage signature was detected. Please escalate to Human Support via `/contact` if the issue persists.*'
    );
  }

  return lines.join('\n');
}
