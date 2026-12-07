import type { RagDocument } from './types';

/**
 * Verified MI007 Customer Support Knowledge Base (Phase 1).
 * STRICT ISOLATION: Contains zero AARKA Academy curriculum or academy routes.
 */
export const MI007_SUPPORT_KNOWLEDGE_BASE: RagDocument[] = [
  {
    id: 'mi007-overview-01',
    title: 'MI007 Platform Overview & Navigation',
    category: 'PLATFORM',
    section: 'Getting Started',
    url: '/dashboard',
    tags: ['mi007', 'dashboard', 'terminal', 'navigation', 'markets', 'overview'],
    content:
      'MI007 (Market Intelligence | 007) provides institutional-grade charting, Smart Money Concepts (SMC), Unified Volume Profile, Screener, F&O Analytics, and multi-channel Alerts across India (NSE/BSE), US, Crypto, and Global Macro markets. Use the top navigation bar to switch between Dashboard, Terminal, Chart, Screener, Calendar, and Account.',
    verifiedAt: '2026-12-07',
  },
  {
    id: 'mi007-chart-controls-02',
    title: 'MI-007 Strategy Toggle & SMC Analysis Controls',
    category: 'CHARTS_MI007',
    section: 'Chart Toolbar',
    url: '/chart',
    tags: ['mi-007', 'smc', 'vol pro', 'fibo', 'trend fib', 'hud card', 'chart', 'toggle'],
    content:
      'On the MI007 Chart toolbar, the MI-007 strategy control includes 1 main toggle (MI-007), 3 core sub-toggles (SMC, Vol Pro, Fibo), and an optional HUD Card sub-toggle (hidden by default). Enabling MI-007 with the SMC sub-toggle automatically renders BOS, CHoCH, Swings, Order Blocks, and FVGs even when the standalone SMC Analysis dropdown is turned off. A standalone Trend Fib button sits directly next to MI-007 for 3-point A-B-C Trend-Based Fibonacci Extensions.',
    verifiedAt: '2026-12-07',
  },
  {
    id: 'mi007-goto-range-03',
    title: 'Using the Go To Date & Time Range Navigator',
    category: 'CHARTS_MI007',
    section: 'Chart Navigation',
    url: '/chart',
    tags: ['go to', 'date', 'time', 'range', 'zoom', 'reset', 'template', 'chart'],
    content:
      'The Go To date and time navigator is located directly next to the Template button in the chart top bar. Enter Date From, Date Till, Time From, and Time Till, then click Go to Range to zoom, scroll, and auto-fit the Y-axis to that exact window. Click Reset to return to the live viewport.',
    verifiedAt: '2026-12-07',
  },
  {
    id: 'mi007-volume-profile-04',
    title: 'Volume Profile & Zero-Volume Feed Behavior',
    category: 'CHARTS_MI007',
    section: 'Volume Profile',
    url: '/chart',
    tags: ['volume profile', 'vpvr', 'poc', 'vah', 'val', 'delta', 'bubbles', 'zero volume', 'forex', 'indices'],
    content:
      'MI007 uses a unified Volume Profile engine showing a 70% Value Area (VAH/VAL), Gold POC, Yellow Previous-Day POC (PD-POC), and Estimated Delta Profile. MI007 never fabricates synthetic volume on zero-volume indices or forex feeds: if an instrument lacks verified exchange volume, Volume Profile and Order Flow Volume Bubbles are intentionally withheld rather than simulated.',
    verifiedAt: '2026-12-07',
  },
  {
    id: 'mi007-alerts-05',
    title: 'Configuring SMC Alerts (Browser, WhatsApp, Email)',
    category: 'ALERTS',
    section: 'Alerts Delivery',
    url: '/terminal',
    tags: ['alerts', 'whatsapp', 'email', 'browser', 'notification', 'smc alerts', 'lifecycle'],
    content:
      'Open the ALERTS tab inside the Terminal (/terminal) to configure selective SMC instrument alerts. All 5 setup lifecycle stages are enabled by default. Alerts can be delivered via Browser Notifications, WhatsApp, and Email. Ensure browser notification permissions are allowed and your email or phone number is verified in Account settings.',
    verifiedAt: '2026-12-07',
  },
  {
    id: 'mi007-screener-fno-06',
    title: 'Screener & F&O Analytics Access',
    category: 'SCREENER_FNO',
    section: 'Screener & Derivatives',
    url: '/screener',
    tags: ['screener', 'fno', 'options', 'fundamentals', 'metrics', 'strategies'],
    content:
      'The MI007 Screener evaluates NSE and US equities across 54+ fundamental metrics and institutional SMC strategies. F&O analytics provide live option chain, OI buildup, PCR, and volatility insights for supported Indian derivatives.',
    verifiedAt: '2026-12-07',
  },
  {
    id: 'mi007-subscription-billing-07',
    title: 'Subscriptions, Plans, Pricing, Refunds & Billing Policy',
    category: 'ACCOUNT_BILLING',
    section: 'Plans & Billing',
    url: '/pricing',
    tags: [
      'pricing',
      'price',
      'cost',
      'plan',
      'plans',
      'subscription',
      'trial',
      'pulse',
      'market pulse',
      'pro',
      'market pro',
      'master pro',
      'market master pro',
      'refund',
      'billing',
      'cancel',
      'invoice',
    ],
    content:
      'MI007 offers a 15-Day Free Look-In Trial plus three paid tiers (Monthly or Annual billing, plus 18% GST): (1) MI-007 Market Pulse (₹599/month, live feed, up to 4 portfolio trades); (2) MI-007 Market Pro (₹999/month, up to 8 portfolio trades, Full Strategy Builder, WhatsApp & Email Alerts); and (3) MI-007 Market Master Pro (₹1,299/month, unlimited portfolio trades, Unlimited Backtest, Options Algorithm, Live Historical TOI, and WhatsApp & Email Alerts). View plans at /pricing and check your active tier in /account. For security, AI Support cannot directly process refunds, cancel billing, or override tiers—those requests are routed to Human Support.',
    verifiedAt: '2026-12-07',
  },
  {
    id: 'mi007-account-security-08',
    title: 'Account Login, Password Reset, Session Security & Log Out All Devices',
    category: 'SECURITY',
    section: 'Account Security',
    url: '/account',
    tags: ['login', 'password', 'reset password', 'forgot password', 'session', 'logout', 'devices', 'otp', '2fa', 'email', 'security'],
    content:
      'MI007 uses HttpOnly signed session cookies with per-device session tracking. If you suspect unauthorized access, open Account (/account) and use Log Out All Devices to immediately revoke all active sessions. For password resets, email changes, or account deletion requests, please use the Account security flow or escalate to Human Support—AI Support never alters credentials directly.',
    verifiedAt: '2026-12-07',
  },
  {
    id: 'mi007-troubleshooting-feeds-09',
    title: 'Troubleshooting Delayed Charts, Live Feeds & WebSocket Disconnects',
    category: 'TECHNICAL',
    section: 'Diagnostics & Feeds',
    url: '/chart',
    tags: ['error', 'loading', 'feed', 'delayed', 'stale', 'disconnect', 'websocket', 'candles', 'blank chart', '429'],
    content:
      'If a chart appears stale or candles do not update: (1) check whether the selected exchange is currently within market hours; (2) verify the live/delayed feed badge in the chart header; (3) hard-refresh the browser tab to re-establish the session; and (4) disable aggressive ad-blockers or VPN proxies that block streaming endpoints. If the issue persists across symbols, create a support ticket with the symbol, timeframe, and browser console error.',
    verifiedAt: '2026-12-07',
  },
  {
    id: 'mi007-human-support-10',
    title: 'Contacting MI007 Human Support & Escalation SLA',
    category: 'PLATFORM',
    section: 'Human Support',
    url: '/contact',
    tags: ['human', 'agent', 'support', 'contact', 'ticket', 'escalation', 'sla', 'help'],
    content:
      'You can request a human support specialist at any time by typing "talk to a human" in MI007 Support Chat or submitting a request via the Contact page (/contact). Complex technical bugs, billing/refund approvals, and account security requests are automatically escalated to Human Support with a full diagnostic summary.',
    verifiedAt: '2026-12-07',
  },
];
