import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

export type BlogCategory = 'SMC Analysis' | 'Macro & Forex' | 'Commodities' | 'Crypto' | 'Order Flow & Institutional';

export interface BlogAuthor {
  name: string;
  role: string;
  avatar?: string;
  bio?: string;
  twitter?: string;
  linkedin?: string;
}

export interface BlogPost {
  id: string;
  slug: string;
  title: string;
  summary: string;
  content: string;
  coverImage?: string;
  category: BlogCategory;
  tags: string[];
  author: BlogAuthor;
  authorKeyId: string; // 'admin' or author account id
  status: 'published' | 'draft' | 'pending_review' | 'rejected';
  featured?: boolean;
  publishedAt: string;
  updatedAt: string;
  readTimeMinutes: number;
  views?: number;
}

export type BlogAuthRole = 'admin' | 'author' | 'none';

// Secure Passkey Authentication — loaded strictly from environment variables (no hardcoded fallbacks)
function getAdminPasskey(): string {
  return (process.env.BLOG_ADMIN_PASSWORD || '').trim();
}

function getAuthorPasskeys(): string[] {
  const rawList = [
    process.env.BLOG_AUTHOR_PASSWORD || '',
    ...(process.env.BLOG_AUTHOR_PASSWORDS || '').split(','),
  ]
    .map((k) => k.trim())
    .filter(Boolean);
  return Array.from(new Set(rawList));
}

function safeKeyEqual(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function isSafeHttpUrl(url: unknown): string | undefined {
  if (typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {}
  return undefined;
}

function sanitizeAuthor(author: BlogAuthor): BlogAuthor {
  return {
    name: String(author?.name || 'Analyst').trim().slice(0, 100),
    role: String(author?.role || 'Market Analyst').trim().slice(0, 100),
    avatar: isSafeHttpUrl(author?.avatar),
    bio: author?.bio ? String(author.bio).trim().slice(0, 500) : undefined,
    twitter: isSafeHttpUrl(author?.twitter),
    linkedin: isSafeHttpUrl(author?.linkedin),
  };
}

export function verifyBlogPasskey(passkey: string): { role: BlogAuthRole; authorKeyId: string } {
  const cleanKey = (passkey || '').trim();
  if (!cleanKey) return { role: 'none', authorKeyId: '' };

  const adminKey = getAdminPasskey();
  if (adminKey && safeKeyEqual(cleanKey, adminKey)) {
    return { role: 'admin', authorKeyId: 'admin' };
  }

  const authorKeys = getAuthorPasskeys();
  for (let i = 0; i < authorKeys.length; i++) {
    if (safeKeyEqual(cleanKey, authorKeys[i])) {
      return { role: 'author', authorKeyId: `author_${i + 1}` };
    }
  }

  return { role: 'none', authorKeyId: '' };
}

const AARKA_AUTHOR: BlogAuthor = {
  name: 'AarkaAI',
  role: 'Institutional AI Research Desk',
  bio: 'Quantitative market intelligence engine covering Smart Money Concepts, macro-forex policy, commodities, digital assets, and institutional order flow across India, USA & UAE markets.',
};

// ── Verified Institutional Research Articles (2 per category, authored by AarkaAI) ──
export const INITIAL_BLOG_POSTS: BlogPost[] = [
  // ── 1. SMC Analysis (2) ───────────────────────────────────────────────────────
  {
    id: 'post-smc-nifty-dec-2026',
    slug: 'nifty-50-25450-26000-range-smc-structure-dec-2026',
    title: 'NIFTY 50 Structural Map: 25,450–26,000 Consolidation & Liquidity Zones Ahead of FOMC',
    summary: 'NIFTY 50 trades near 25,750–25,780 while Sensex holds around 84,000 as traders map buy-side and sell-side liquidity ahead of the December 9 US Federal Reserve decision.',
    category: 'SMC Analysis',
    tags: ['NIFTY 50', 'SMC', 'Liquidity', 'Market Structure', 'FOMC'],
    author: AARKA_AUTHOR,
    authorKeyId: 'admin',
    status: 'published',
    featured: true,
    publishedAt: '2026-12-07T08:00:00.000Z',
    updatedAt: '2026-12-07T08:00:00.000Z',
    readTimeMinutes: 5,
    views: 0,
    coverImage: 'https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?auto=format&fit=crop&w=1200&q=80',
    content: `## Market Context (December 7, 2026)

Indian equity benchmarks opened the second week of December on a constructive footing, with **NIFTY 50** trading in the **25,750–25,780** band and the **BSE Sensex** hovering near **84,000–84,100**. Despite last week's surprise 50 bps RBI repo rate hike to 6.00%, domestic equities absorbed the shock quickly, led by a 3%–4% rebound in Nifty IT alongside selective accumulation in Pharma and FMCG.

---

### Smart Money Structure & Key Liquidity Levels

1. **Defined Dealing Range (25,450 – 26,000):** After a multi-week impulse rally, NIFTY 50 is compressing inside a well-defined 550-point balance zone. Equal highs near **26,000** represent the primary Buy-Side Liquidity (BSL) pool.
2. **Discount Demand & Sell-Side Liquidity (SSL):** Protected swing lows around **25,450–25,550** anchor the discount half of the range, where domestic institutions have repeatedly stepped in on intraday dips.
3. **Event Catalyst — December 9 FOMC:** With global markets pricing in a 25 bps US Federal Reserve rate hike and DXY hovering near 105, expect engineered liquidity sweeps on either boundary of the 25,450–26,000 box before true directional expansion.

> **AarkaAI Desk Note:** Wait for a confirmed closed-candle Break of Structure (BOS) or post-sweep Change of Character (CHoCH) on the 1H/4H timeframe rather than anticipating breakouts ahead of the FOMC statement.`,
  },
  {
    id: 'post-smc-banknifty-dec-2026',
    slug: 'bank-nifty-64200-breakout-private-banks-smc-dec-2026',
    title: 'Bank Nifty Holds Above 64,200 After RBI 50 bps Hike: Order Block & FVG Structure',
    summary: 'Private banking heavyweights drive Bank Nifty past 64,200 despite RBI calibrated tightening — mapping institutional demand order blocks and unmitigated fair value gaps.',
    category: 'SMC Analysis',
    tags: ['BANKNIFTY', 'SMC', 'Order Blocks', 'FVG', 'RBI'],
    author: AARKA_AUTHOR,
    authorKeyId: 'admin',
    status: 'published',
    featured: false,
    publishedAt: '2026-12-07T07:30:00.000Z',
    updatedAt: '2026-12-07T07:30:00.000Z',
    readTimeMinutes: 5,
    views: 0,
    coverImage: 'https://images.unsplash.com/photo-1590283603385-17ffb3a7f29f?auto=format&fit=crop&w=1200&q=80',
    content: `## Banking Sector Relative Strength

While rate hikes traditionally pressure rate-sensitive indices, **Bank Nifty** defied consensus by rallying above **64,200** following a **1.7%+** weekly advance. Institutional accumulation in private lenders — notably Kotak Mahindra Bank and Axis Bank — signaled confidence in net interest margin resilience and India's 7.5% FY2026–27 GDP growth trajectory.

---

### Institutional SMC Breakdown

- **Bullish Displacement & FVG Creation:** The post-policy rebound left clean bullish Fair Value Gaps (FVGs) on the 1H and 4H charts, confirming aggressive institutional repricing rather than short-covering alone.
- **Order Block Mitigation:** Previous resistance pivots flipped into bullish Breaker / Demand Order Blocks beneath 63,500–63,800, offering structured invalidation zones for swing traders.
- **Volume Profile Alignment:** Point of Control (POC) migration higher into the 63,900–64,200 shelf validates acceptance above prior value.

> **AarkaAI Desk Note:** Track 1H FVG Consequent Encroachment (50% CE) retests on Bank Nifty during the morning session to separate genuine continuation from FOMC-week stop hunts.`,
  },

  // ── 2. Macro & Forex (2) ──────────────────────────────────────────────────────
  {
    id: 'post-macro-rbi-usdinr-dec-2026',
    slug: 'rbi-surprise-50bps-repo-hike-6-percent-usd-inr-dec-2026',
    title: 'RBI Surprise 50 bps Repo Hike to 6.00%: Calibrated Tightening & USD/INR 92.80–93.40 Defense',
    summary: 'The RBI MPC voted 5–1 to lift the policy repo rate by 50 bps to 6.00% after October CPI hit 6.1%, anchoring USD/INR inside the 92.80–93.40 interbank corridor.',
    category: 'Macro & Forex',
    tags: ['RBI', 'USD/INR', 'Forex', 'Inflation', 'Macro'],
    author: AARKA_AUTHOR,
    authorKeyId: 'admin',
    status: 'published',
    featured: true,
    publishedAt: '2026-12-07T07:00:00.000Z',
    updatedAt: '2026-12-07T07:00:00.000Z',
    readTimeMinutes: 5,
    views: 0,
    coverImage: 'https://images.unsplash.com/photo-1526304640581-d334cdbbf45e?auto=format&fit=crop&w=1200&q=80',
    content: `## Front-Loaded Tightening by the RBI

At its December 2–4 Monetary Policy Committee meeting, the **Reserve Bank of India (RBI)** surprised consensus with a 5–1 vote to raise the benchmark repo rate by **50 basis points to 6.00%** (adjusting the Standing Deposit Facility to 5.75% and the MSF/Bank Rate to 6.25%) while maintaining a **"calibrated tightening"** stance.

The decisive move followed India's October CPI inflation breaching the upper 6% tolerance band at **6.1%**, even as the RBI reaffirmed a robust **7.5% real GDP growth** projection for FY2026–27.

---

### USD/INR Interbank Dynamics

1. **Immediate Range (92.80 – 93.40):** The front-loaded hike offered immediate carry support for the rupee, though importer dollar demand and elevated US yields capped deeper appreciation.
2. **Macro Guardrails (92.00 – 94.00):** Major FX desks expect USD/INR to consolidate inside a broader **92.00–94.00** band while markets digest the interest-rate differential between the RBI and the US Federal Reserve.
3. **Structural Supports:** Healthy services exports and ₹12,733 crore in early-December FPI equity inflows continue to buffer external balances.

> **AarkaAI Desk Note:** Watch 93.40–93.60 for central-bank supply absorption and 92.60–92.80 for importer hedging bids on USD/INR.`,
  },
  {
    id: 'post-macro-fomc-dxy-dec-2026',
    slug: 'fomc-december-2026-25bps-hike-dxy-105-yields',
    title: 'FOMC December 9 Preview: Sticky 3.7% Inflation, 25 bps Hike Odds & DXY Testing 105',
    summary: 'With US inflation sticky near 3.7% and 10-year Treasury yields around 5%, markets brace for a widely expected 25 bps Federal Reserve hike and key DXY 105 resistance.',
    category: 'Macro & Forex',
    tags: ['FOMC', 'Federal Reserve', 'DXY', 'Treasury Yields', 'Forex'],
    author: AARKA_AUTHOR,
    authorKeyId: 'admin',
    status: 'published',
    featured: false,
    publishedAt: '2026-12-07T06:30:00.000Z',
    updatedAt: '2026-12-07T06:30:00.000Z',
    readTimeMinutes: 5,
    views: 0,
    coverImage: 'https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?auto=format&fit=crop&w=1200&q=80',
    content: `## All Eyes on the December 8–9 FOMC Meeting

Global macro desks enter the second week of December focused squarely on the **US Federal Reserve's final FOMC meeting of 2026**. Despite softer November employment data and intensifying political calls for rate cuts, sticky US inflation near **3.7%** has kept markets pricing in a **25 bps rate hike** (lifting the federal funds target range to **4.00%–4.25%**).

---

### Cross-Asset FX & Rates Implications

- **US Dollar Index (DXY) Near 105:** Resilient rate-differential expectations have kept DXY pressing against major structural resistance around **105**, pressuring EUR/USD and emerging-market currencies.
- **US 10-Year Treasury Yield (~5%):** Elevated long-end yields raise the hurdle rate for duration-heavy equities, non-yielding bullion, and high-beta digital assets.
- **Dot Plot & Forward Guidance:** Beyond the 25 bps decision itself, the 2027 median rate projection will determine whether DXY breaks cleanly above 105 or reverses into a year-end liquidity sweep.

> **AarkaAI Desk Note:** Expect compressed ranges across EUR/USD, USD/JPY, and GBP/USD into Wednesday's FOMC release, followed by elevated volatility during the press conference.`,
  },

  // ── 3. Commodities (2) ────────────────────────────────────────────────────────
  {
    id: 'post-comm-gold-silver-dec-2026',
    slug: 'gold-3780-silver-46-mcx-bullion-fomc-dec-2026',
    title: 'Gold Near $3,780 & Silver at $46: Bullion Consolidates Ahead of December FOMC',
    summary: 'Spot Gold hovers in the $3,760–$3,780/oz zone after briefly topping $3,800 while Silver holds $46/oz as traders balance softer US jobs data against firm yields.',
    category: 'Commodities',
    tags: ['Gold', 'Silver', 'XAU/USD', 'MCX', 'Commodities'],
    author: AARKA_AUTHOR,
    authorKeyId: 'admin',
    status: 'published',
    featured: true,
    publishedAt: '2026-12-07T06:00:00.000Z',
    updatedAt: '2026-12-07T06:00:00.000Z',
    readTimeMinutes: 5,
    views: 0,
    coverImage: 'https://images.unsplash.com/photo-1610375461246-83df859d849d?auto=format&fit=crop&w=1200&q=80',
    content: `## Bullion Tug-of-War: Yields vs. Safe-Haven Demand

Precious metals have seen sharp two-way volatility in early December 2026. **Spot Gold (XAU/USD)** briefly scaled past **$3,800/oz** after a softer November US employment print before settling into a **$3,760–$3,780/oz** consolidation band. **Spot Silver (XAG/USD)** has shown steady footing near **$46/oz**.

On India's **MCX**, domestic gold futures cooled modestly below the ₹1,30,000 per 10g mark amid profit-booking, while MCX silver consolidated in the ₹1.51–₹1.61 lakh per kg region.

---

### Structural Levels to Track

1. **Gold Resistance ($3,800 – $3,850):** Overhead buy-side liquidity rests just above the $3,800 psychological barrier; a dovish FOMC surprise could trigger rapid repricing through highs.
2. **Gold Support ($3,720 – $3,750):** Institutional buyers have defended dips below $3,760 despite US 10-year yields hovering near 5%.
3. **Silver ($45.00 – $47.50):** Silver's tight compression around $46 reflects dual sensitivity to bullion flows and industrial metal sentiment.

> **AarkaAI Desk Note:** Avoid chasing breakouts ahead of the December 9 FOMC decision; monitor post-event 1H candle closes and Volume Profile POC shifts on XAU/USD and XAG/USD.`,
  },
  {
    id: 'post-comm-oil-metals-dec-2026',
    slug: 'brent-93-wti-84-uae-shipping-risk-copper-zinc-dec-2026',
    title: 'Brent Above $93 & WTI Near $84 on Gulf Tanker Risks While Copper & Zinc Face Macro Drag',
    summary: 'Energy benchmarks surge after tanker security incidents near UAE shipping hubs (Fujairah & Khor Fakkan), contrasting with softer Copper (~$5.55/lb) and range-bound Zinc.',
    category: 'Commodities',
    tags: ['WTI', 'Brent', 'Copper', 'Zinc', 'Energy', 'Commodities'],
    author: AARKA_AUTHOR,
    authorKeyId: 'admin',
    status: 'published',
    featured: false,
    publishedAt: '2026-12-07T05:30:00.000Z',
    updatedAt: '2026-12-07T05:30:00.000Z',
    readTimeMinutes: 5,
    views: 0,
    coverImage: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&w=1200&q=80',
    content: `## Divergence Across Energy & Industrial Metals

Global commodities are splitting sharply along geopolitical versus macroeconomic lines in early December 2026:

- **Crude Oil (Brent ~$93/bbl, WTI ~$84/bbl):** Energy benchmarks extended higher following reported tanker attacks near key UAE shipping corridors (**Khor Fakkan and Fujairah**). Immediate supply-route risk premiums have temporarily outweighed forecasts of a broader global oil surplus in 2027.
- **Copper (~$5.54–$5.59/lb):** COMEX copper and MCX copper (₹1,166–₹1,176/kg) drifted lower on softer near-term physical spot demand and cautious reassessment of AI data-center capex timelines.
- **Zinc & Aluminium:** International **Zinc** remains range-bound near **$3,538–$4,050/mt** (futures term structure reflecting localized supply tightness against muted spot demand), while **Aluminium** consolidates around **$2,806/mt**.

---

### Trading Implications

1. **WTI / Brent Spread:** Elevated Middle East maritime risk widens Brent's premium (~$9/bbl over WTI), making spread tracking critical for energy desks.
2. **Base Metals Sensitivity:** Any post-FOMC pullback in DXY below 104 would offer immediate relief for Copper, Aluminium, and Zinc.

> **AarkaAI Desk Note:** Track WTI ($84) and Brent ($93) intraday VWAP alongside geopolitical headlines; keep tight risk parameters on headline-driven energy moves.`,
  },

  // ── 4. Crypto (2) ─────────────────────────────────────────────────────────────
  {
    id: 'post-crypto-etf-flows-dec-2026',
    slug: 'spot-bitcoin-etf-outflows-basis-trade-unwind-dec-2026',
    title: 'U.S. Spot Bitcoin ETF Outflows & Basis Trade Unwinds: Reading Institutional Crypto Flows',
    summary: 'After $6.2B in November redemptions, early December U.S. spot BTC & ETH ETF outflows reflect hedge-fund basis trade unwinds and 5% Treasury yield pressure.',
    category: 'Crypto',
    tags: ['Bitcoin', 'BTC', 'Crypto ETF', 'Institutional', 'Macro'],
    author: AARKA_AUTHOR,
    authorKeyId: 'admin',
    status: 'published',
    featured: false,
    publishedAt: '2026-12-07T05:00:00.000Z',
    updatedAt: '2026-12-07T05:00:00.000Z',
    readTimeMinutes: 5,
    views: 0,
    coverImage: 'https://images.unsplash.com/photo-1518546305927-5a555bb7020d?auto=format&fit=crop&w=1200&q=80',
    content: `## Decoding Institutional ETF Redemptions

Digital assets entered December 2026 under heavy institutional supply pressure. Following roughly **$6.2 billion** in U.S. spot Bitcoin ETF outflows during November, early December saw continued daily redemptions across flagship products including BlackRock's IBIT and U.S. spot Ethereum ETFs.

---

### Why Funds Are Unwinding

1. **CME Basis Trade Compression:** A substantial share of ETF outflows reflects market-neutral hedge funds closing cash-and-carry ("basis") trades as futures premiums narrowed, rather than purely directional bearish bets.
2. **5% Risk-Free Hurdle:** With US 10-year Treasury yields hovering near 5% ahead of the December 8–9 FOMC meeting, leveraged institutional capital faces higher funding costs.
3. **Global Institutional Expansion Continues:** Even amid U.S. redemptions, regulated global access keeps broadening — including Malaysia's rollout of its first Shariah-compliant spot Bitcoin ETF.

> **AarkaAI Desk Note:** Watch daily U.S. spot ETF net flow prints alongside CME Bitcoin futures annualized basis; stabilization in basis spreads typically precedes spot accumulation.`,
  },
  {
    id: 'post-crypto-quantum-rebound-dec-2026',
    slug: 'crypto-quantum-scare-recovery-openai-anthropic-dec-2026',
    title: 'Inside Crypto Quantum-Scare Drawdown & Relief Bounce Across BTC, ETH, and SOL',
    summary: 'How a mid-week post-quantum encryption warning pushed total crypto market cap briefly below $2T before a joint OpenAI & Anthropic clarification sparked a sharp relief rally.',
    category: 'Crypto',
    tags: ['Bitcoin', 'Ethereum', 'Solana', 'Crypto', 'Volatility'],
    author: AARKA_AUTHOR,
    authorKeyId: 'admin',
    status: 'published',
    featured: false,
    publishedAt: '2026-12-07T04:30:00.000Z',
    updatedAt: '2026-12-07T04:30:00.000Z',
    readTimeMinutes: 5,
    views: 0,
    coverImage: 'https://images.unsplash.com/photo-1639762681485-074b7f938ba0?auto=format&fit=crop&w=1200&q=80',
    content: `## Anatomy of a Liquidity-Driven Panic & Rebound

Early December 2026 delivered a textbook crypto liquidity cascade. After sliding below the $60,000 threshold at the start of the month, **Bitcoin (BTC)** dropped sharply mid-week as total crypto market capitalization briefly slipped under **$2 trillion**, triggered by a joint U.S. cybersecurity advisory (NSA/CISA) urging faster migration toward quantum-resistant encryption standards.

---

### The Relief Catalyst

Sentiment reversed abruptly over the weekend after **OpenAI and Anthropic** issued a joint technical clarification confirming that recent mathematical research poses **no immediate threat** to existing blockchain private keys or NIST post-quantum standards. **BTC, ETH, and SOL** staged crisp single-day relief rallies as crowded short positions unwound.

### Key SMC & Volatility Takeaways

- **Stop-Run Anatomy:** News-driven cascades sweep leveraged long liquidation clusters beneath major swing lows before snapping back into high-volume nodes.
- **Macro Still Governs Trend:** Until the December 9 FOMC decision clears, treat sharp intraday bounces as mean-reversion rallies into overhead 4H bearish order blocks unless confirmed by sustained spot volume.

> **AarkaAI Desk Note:** Always size crypto positions for 2× normal ATR during FOMC weeks and verify volume confirmation before committing to breakout entries.`,
  },

  // ── 5. Order Flow & Institutional (2) ─────────────────────────────────────────
  {
    id: 'post-of-sebi-cas-vwap-dec-2026',
    slug: 'sebi-dec-7-2026-closing-auction-vwap-fno-rules',
    title: 'SEBI December 7, 2026 Market Structure Overhaul: 10-Minute Closing Auction & VWAP Expiry Settlement',
    summary: 'Effective December 7, 2026, SEBI shortens the Closing Auction Session to 10 minutes (3:30–3:40 PM), extends non-expiring F&O trading to 3:45 PM, and restores 3:00–3:30 PM VWAP settlement.',
    category: 'Order Flow & Institutional',
    tags: ['SEBI', 'Closing Auction', 'VWAP', 'F&O', 'Order Flow'],
    author: AARKA_AUTHOR,
    authorKeyId: 'admin',
    status: 'published',
    featured: true,
    publishedAt: '2026-12-07T04:00:00.000Z',
    updatedAt: '2026-12-07T04:00:00.000Z',
    readTimeMinutes: 5,
    views: 0,
    coverImage: 'https://images.unsplash.com/photo-1642790106117-e829e14a795f?auto=format&fit=crop&w=1200&q=80',
    content: `## Major Indian Market Microstructure Shift Goes Live Today

Effective **Monday, December 7, 2026**, SEBI's revised closing auction and derivatives timing framework is officially live across Indian exchanges — directly reshaping end-of-day institutional order flow, block execution, and expiry-day hedging.

---

### Three Rules Every Active Trader Must Know

1. **10-Minute Closing Auction Session (CAS):** The CAS window is shortened from 20 minutes to **10 minutes (3:30 PM – 3:40 PM IST)**, allowing continuous cash-market trading to run uninterrupted until **3:30 PM**.
2. **Extended F&O Window (Until 3:45 PM):** Non-expiring index and stock futures/options now trade until **3:45 PM IST**, giving institutional desks a 5-minute post-CAS window to hedge closing-auction fills. Expiring index contracts still cut off at **3:30 PM**.
3. **3:00–3:30 PM VWAP Expiry Settlement:** Expiring derivative contracts revert to settling on the **3:00 PM – 3:30 PM Volume-Weighted Average Price (VWAP)** rather than the single closing auction print — curbing late-session pin-risk manipulation.

> **AarkaAI Desk Note:** Expect institutional rebalancing volume to concentrate sharply between 3:00–3:30 PM on expiry days and watch the 3:30–3:45 PM F&O basis for next-day directional clues.`,
  },
  {
    id: 'post-of-fii-dii-oi-dec-2026',
    slug: 'fii-dii-flows-nifty-options-oi-25700-27000-dec-2026',
    title: 'FII vs. DII December Flows & Nifty Options Open Interest: 25,700 Put Floor vs. 27,000 Call Wall',
    summary: 'Early-December FPI inflows of ₹12,733 crore and steady DII absorption meet balanced Nifty options positioning (PCR ~0.99) with heavy Put OI at 25,700 and Call OI at 27,000.',
    category: 'Order Flow & Institutional',
    tags: ['FII DII', 'Options OI', 'PCR', 'NIFTY', 'Order Flow'],
    author: AARKA_AUTHOR,
    authorKeyId: 'admin',
    status: 'published',
    featured: false,
    publishedAt: '2026-12-07T03:30:00.000Z',
    updatedAt: '2026-12-07T03:30:00.000Z',
    readTimeMinutes: 5,
    views: 0,
    coverImage: 'https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=1200&q=80',
    content: `## Reading Early-December Institutional Capital Flows

Institutional positioning in Indian equities reflects a constructive tug-of-war in early December 2026. Across the first four trading sessions of the month, Foreign Portfolio Investors (FPIs) injected a net **₹12,733 crore** into Indian equities, even as daily cash sessions alternated between selective profit-taking and fresh buying:

- **Dec 4:** FIIs net sold ₹456.31 cr | DIIs net bought ₹743.19 cr
- **Dec 3:** FIIs net sold ₹1,096.08 cr | DIIs net bought ₹18.03 cr
- **Dec 2:** FIIs net bought ₹1,288.40 cr | DIIs net bought ₹2,268.03 cr
- **Dec 1:** FIIs net bought ₹604.06 cr | DIIs net sold ₹119.36 cr

---

### Nifty Derivatives & Open Interest Structure

1. **Futures Basis:** Nifty December futures have held a healthy ~130-point premium over spot, pointing to steady long rollovers rather than aggressive short hedging.
2. **Key Options Walls:** Maximum **Put Open Interest (OI)** is stacked across the **25,000–25,700** strikes (providing immediate dealer-hedging support), while peak **Call OI** sits at **27,000**.
3. **Balanced Sentiment (PCR ~0.99):** An OI Put-Call Ratio near 0.99 signals neutral, range-bound positioning ahead of the December 9 FOMC announcement.

> **AarkaAI Desk Note:** Combine Nifty 25,700 Put OI shifts with intraday Cumulative Volume Delta (CVD) to spot whether dips into 25,500–25,700 are being passively absorbed by DIIs.`,
  },
];

// In-Memory & File-based Persistence Cache (mtime-checked so all PM2 cluster workers stay in sync)
const DATA_FILE_PATH = path.join(process.cwd(), 'data', 'blog-posts.json');
let inMemoryPosts: BlogPost[] | null = null;
let lastLoadedMtimeMs = -1;

function loadStoredPosts(): BlogPost[] {
  try {
    if (fs.existsSync(DATA_FILE_PATH)) {
      const stat = fs.statSync(DATA_FILE_PATH);
      if (inMemoryPosts !== null && stat.mtimeMs === lastLoadedMtimeMs) {
        return inMemoryPosts;
      }
      const raw = fs.readFileSync(DATA_FILE_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        inMemoryPosts = parsed;
        lastLoadedMtimeMs = stat.mtimeMs;
        return inMemoryPosts;
      }
    }
  } catch (err) {
    console.warn('[BlogService] Could not read blog-posts.json, using defaults:', err);
  }

  if (inMemoryPosts !== null && lastLoadedMtimeMs === -1) return inMemoryPosts;
  inMemoryPosts = [...INITIAL_BLOG_POSTS];
  lastLoadedMtimeMs = -1;
  return inMemoryPosts;
}

function persistPosts(posts: BlogPost[]): void {
  inMemoryPosts = posts;
  try {
    const dir = path.dirname(DATA_FILE_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(DATA_FILE_PATH, JSON.stringify(posts, null, 2), 'utf8');
    lastLoadedMtimeMs = fs.statSync(DATA_FILE_PATH).mtimeMs;
  } catch (err) {
    console.warn('[BlogService] Could not write to blog-posts.json (read-only environment):', err);
  }
}

export type BlogActor = { role: 'admin' | 'author'; authorKeyId: string };

function resolveActor(auth: string | BlogActor): { role: BlogAuthRole; authorKeyId: string } {
  if (typeof auth === 'string') return verifyBlogPasskey(auth);
  return { role: auth.role, authorKeyId: auth.authorKeyId };
}

// ── CRUD Methods ─────────────────────────────────────────────────────────────

export async function getAllBlogPosts(options?: {
  status?: 'published' | 'draft' | 'pending_review' | 'rejected' | 'all';
  category?: string;
  tag?: string;
  authorKeyId?: string;
  isAdmin?: boolean;
}): Promise<BlogPost[]> {
  const posts = loadStoredPosts();
  const statusFilter = options?.status || 'published';

  return posts.filter((p) => {
    // Status filter: admins see all; authors see published + their own drafts/pending/rejected; public sees only published
    if (statusFilter === 'all') {
      if (options?.isAdmin) {
        // super admin: all posts visible
      } else if (options?.authorKeyId) {
        if (p.status !== 'published' && p.authorKeyId !== options.authorKeyId) return false;
      } else {
        if (p.status !== 'published') return false;
      }
    } else if (p.status !== statusFilter) {
      return false;
    }

    // Category filter
    if (options?.category && options.category !== 'All' && p.category !== options.category) {
      return false;
    }

    // Tag filter
    if (options?.tag && !p.tags.some((t) => t.toLowerCase() === options.tag?.toLowerCase())) {
      return false;
    }

    return true;
  }).sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());
}

export async function getBlogPostBySlug(slug: string, options?: { allowDraft?: boolean }): Promise<BlogPost | null> {
  const posts = loadStoredPosts();
  const cleanSlug = slug.toLowerCase().trim();
  const found = posts.find((p) => p.slug.toLowerCase() === cleanSlug);

  if (!found) return null;
  if (found.status !== 'published' && !options?.allowDraft) return null;

  return found;
}

export async function createBlogPost(
  data: Omit<BlogPost, 'id' | 'publishedAt' | 'updatedAt' | 'views'>,
  auth: string | BlogActor
): Promise<{ ok: boolean; post?: BlogPost; error?: string }> {
  const { role, authorKeyId } = resolveActor(auth);
  if (role === 'none') {
    return { ok: false, error: 'Unauthorized: Please sign in to the Blog Portal.' };
  }

  if (!data.title?.trim() || !data.content?.trim()) {
    return { ok: false, error: 'Title and content are required.' };
  }

  const posts = loadStoredPosts();
  const slug = (data.slug || data.title)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)+/g, '');

  if (posts.some((p) => p.slug === slug)) {
    return { ok: false, error: 'An article with this URL slug already exists. Please choose a unique title or slug.' };
  }

  const wordCount = data.content.split(/\s+/).length;
  const readTimeMinutes = Math.max(1, Math.round(wordCount / 200));

  // Authors can NEVER publish directly — submissions always enter Admin review queue ('pending_review')
  const resolvedStatus: BlogPost['status'] =
    role === 'admin'
      ? (data.status === 'draft' || data.status === 'pending_review' || data.status === 'rejected'
          ? data.status
          : 'published')
      : (data.status === 'draft' ? 'draft' : 'pending_review');

  const newPost: BlogPost = {
    id: `post-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
    slug,
    title: String(data.title).trim().slice(0, 200),
    summary: String(data.summary || '').trim().slice(0, 500),
    content: String(data.content),
    coverImage: isSafeHttpUrl(data.coverImage),
    category: data.category,
    tags: Array.isArray(data.tags) ? data.tags.map((t) => String(t).trim().slice(0, 40)).filter(Boolean).slice(0, 12) : [],
    author: sanitizeAuthor(data.author),
    authorKeyId: role === 'admin' ? 'admin' : authorKeyId,
    status: resolvedStatus,
    featured: role === 'admin' ? Boolean(data.featured) : false,
    publishedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    readTimeMinutes,
    views: 0,
  };

  posts.unshift(newPost);
  persistPosts(posts);

  return { ok: true, post: newPost };
}

export async function updateBlogPost(
  id: string,
  updates: Partial<Omit<BlogPost, 'id' | 'authorKeyId'>>,
  auth: string | BlogActor
): Promise<{ ok: boolean; post?: BlogPost; error?: string }> {
  const { role, authorKeyId } = resolveActor(auth);
  if (role === 'none') {
    return { ok: false, error: 'Unauthorized: Please sign in to the Blog Portal.' };
  }

  const posts = loadStoredPosts();
  const idx = posts.findIndex((p) => p.id === id || p.slug === id);
  if (idx === -1) {
    return { ok: false, error: 'Article not found.' };
  }

  const existing = posts[idx];

  // Authors can only edit their own articles. Admin can edit any article.
  if (role !== 'admin' && existing.authorKeyId !== authorKeyId) {
    return { ok: false, error: 'Forbidden: Authors can only edit their own articles.' };
  }

  let readTimeMinutes = existing.readTimeMinutes;
  if (updates.content) {
    const wordCount = updates.content.split(/\s+/).length;
    readTimeMinutes = Math.max(1, Math.round(wordCount / 200));
  }

  // Enforce moderation: only Admin can approve ('published') or reject; authors editing re-submit as 'pending_review' or 'draft'
  let nextStatus: BlogPost['status'] = existing.status;
  if (role === 'admin') {
    if (
      updates.status === 'published' ||
      updates.status === 'draft' ||
      updates.status === 'pending_review' ||
      updates.status === 'rejected'
    ) {
      nextStatus = updates.status;
    }
  } else {
    if (updates.status === 'draft') {
      nextStatus = 'draft';
    } else if (updates.status !== undefined || updates.title !== undefined || updates.content !== undefined) {
      nextStatus = 'pending_review';
    }
  }

  const updated: BlogPost = {
    ...existing,
    ...(updates.title !== undefined ? { title: String(updates.title).trim().slice(0, 200) } : {}),
    ...(updates.summary !== undefined ? { summary: String(updates.summary).trim().slice(0, 500) } : {}),
    ...(updates.content !== undefined ? { content: String(updates.content) } : {}),
    ...(updates.coverImage !== undefined ? { coverImage: isSafeHttpUrl(updates.coverImage) } : {}),
    ...(updates.category !== undefined ? { category: updates.category } : {}),
    ...(Array.isArray(updates.tags)
      ? { tags: updates.tags.map((t) => String(t).trim().slice(0, 40)).filter(Boolean).slice(0, 12) }
      : {}),
    ...(updates.author !== undefined ? { author: sanitizeAuthor(updates.author) } : {}),
    status: nextStatus,
    ...(role === 'admin' && updates.featured !== undefined ? { featured: Boolean(updates.featured) } : {}),
    readTimeMinutes,
    updatedAt: new Date().toISOString(),
  };

  posts[idx] = updated;
  persistPosts(posts);

  return { ok: true, post: updated };
}

export async function deleteBlogPost(
  id: string,
  auth: string | BlogActor
): Promise<{ ok: boolean; error?: string }> {
  const { role, authorKeyId } = resolveActor(auth);
  if (role === 'none') {
    return { ok: false, error: 'Unauthorized: Please sign in to the Blog Portal.' };
  }

  const posts = loadStoredPosts();
  const target = posts.find((p) => p.id === id);
  if (!target) {
    return { ok: false, error: 'Article not found.' };
  }

  // Authors can only delete their own articles. Super Admin can delete any article.
  if (role !== 'admin' && target.authorKeyId !== authorKeyId) {
    return { ok: false, error: 'Forbidden: Authors can only delete their own articles.' };
  }

  const filtered = posts.filter((p) => p.id !== id);
  persistPosts(filtered);

  return { ok: true };
}
