# MI-007 Web — Locked Architecture, Feature & Engineering Specification

> **LOCKED GOVERNANCE NOTICE:**
> This document defines the **non-negotiable product features, mathematical invariants, UI contracts, and data-integrity rules** of `mediaworksrdx-cell/MI007-Web`.
> **No developer or automated agent may override, remove, dilute, or regress any specification below without explicit written approval from the repository owner.**
>
> *Last Updated: 2026-12-16*

---

## 1. Locked Technology Stack

| Layer | Locked Technology | Guardrail |
|---|---|---|
| **Framework** | Next.js `16.4.6` (App Router + Turbopack) | Do not downgrade or swap routing architecture. |
| **Language** | TypeScript `5.x` (strict, `ignoreBuildErrors` removed) | Zero TS errors (`npx tsc --noEmit`) required repo-wide. |
| **Styling** | Tailwind CSS `4.x` | Light & Dark theme compatibility required on all UI/canvas overlays; institutional **Market Intelligence \| 007** lockup. |
| **Charting Engine** | Custom High-DPI HTML5 Canvas 2D (`lib/chartRenderer.ts`, `lib/mi007/mi007Renderer.ts`, `components/chart/CandlestickCanvas.tsx`) | Do not replace with third-party iframe widgets that remove SMC/MI-007 canvas control. |
| **Market Data Backend** | Kotlin `trade-engine` (`trade-engine/`, `MarketFeedService.kt`) proxied via Next.js API routes | Keep Twelve Data, Binance, Yahoo, and UAE feed orchestration inside `trade-engine` (do not duplicate feed logic in web routes). |
| **Regression Runners** | `npx tsc --noEmit`, `npm run test:mi007` (11 tests), `npm run test:fno` (22 tests) | Must remain wired into `package.json` and `.github/workflows/ci.yml`. |
| **Alerts Delivery** | Browser Notifications, WhatsApp (Meta Cloud API approved templates / CallMeBot / Twilio), Email (Resend API + Gmail SMTP `nodemailer`) | Preserve all 5 lifecycle trigger stages. |

---

## 2. Locked Chart Toolbar & UI Contracts (DO NOT OVERRIDE)

### 2.1 Top Bar Controls
1. **Consolidated Monochrome `MI-007` Hub Dropdown (`components/chart/ChartToolbar.tsx`):**
   - Exact naming: **`MI-007`** (Quantum AI is **permanently removed** — do not re-introduce).
   - Houses 4 clean entries in a 2-column hover flyout:
     - **`SMC`** — 2-column institutional toggle grid with `Bull` / `Bear` direction filter pills, strict toggle isolation across BOS, CHoCH, Order Blocks, FVG, Swings, Sweeps, Breakers & IFVG, Premium/Discount, PDH/PDL, and Trade Brackets (auto-deduplicating brackets when `Golden Flow SMC` owns an active tradeable bracket). **`Mitigated OB` and `Mitigated FVG` toggles & chart rendering are permanently removed** (owner-approved 2026-12-16) so only active/unmitigated zones render.
     - **`Orderflow`** — Institutional footprint & order-flow flyout.
     - **`Golden Flow SMC`** — Master toggle + sub-toggles (`SMC`, `Vol Pro`, `Vol Bubbles`, `Fibo`, and optional `HUD Card` hidden by default). Enabling `Golden Flow SMC` + `SMC` automatically renders the SMC overlay layer even if standalone `SMC` is OFF.
     - **`Fibo Extn`** — Independent 3-point A-B-C Trend-Based Fibonacci Extension switch (Entry `0.618–0.786`, Target `1.272–1.414`).
2. **MT4-Style Chart Colors (`F8`) & MI-007 Overlay Color Schemas (`ChartColorsModal.tsx`, `SmcColorsModal.tsx`, `ChartToolbar.tsx`):**
   - Palette icon directly on the right side of the **`Candlestick`** row next to the `✓` tick (plus **`F8`** keyboard shortcut) opens the 2-column MT4-style **Chart Properties — Colors** modal (live preview + Color Schemes + Bull/Bear candle, Bar Up/Down wicks & borders, Line graph, Background, Grid, Foreground).
   - Palette icons on the right side of the **`SMC`** and **`Golden Flow SMC`** rows (and inside their flyout headers) open the 2-column **MI-007 Overlay Colors** modal with unified Color Schemes, dedicated Buy/Sell **Vol Bubbles** & **SMC** color pickers, and the **`Vol Bubble Size` slider (50%–250%)**.
3. **`📅 Go to` Date & Time Navigator (`components/chart/ChartToolbar.tsx`, `ChartContainer.tsx`, `CandlestickCanvas.tsx`):**
   - Must stay positioned **directly next to `Template`** in the top bar.
   - Must provide **Date From**, **Date Till**, **Time From**, **Time Till**, **Go to Range**, and **Reset** controls that zoom, scroll, and auto-fit the Y-axis to the requested range.
4. **Dashboard `🔔 ALERTS` Tab (`app/terminal/page.tsx`, `components/alerts/SmcAlertsTabView.tsx`):**
   - Selective SMC instrument alerts with all 5 lifecycle stages enabled by default and Browser / WhatsApp / Email delivery.

---

## 3. Locked SMC Engine Specification (`lib/smcEngine.ts`)

1. **Zero Repainting & Strict Causality:**
   - Dual timestamps (`formationTime` vs `confirmationTime`) on all swing points.
   - Closed-candle gating (`isCandleClosed`) on structure breaks, swings, and setups.
   - Point-in-time confluence scoring (`zoneActiveAt`, `prevDayLevelsAt`) — zero look-ahead bias.
   - Verified `0` break mutations across walk-forward partial vs. full runs.
2. **Flat / Circuit-Locked Bar Guard (`detectSwingPoints`):**
   - Strictly requires at least one lower neighbor on both left and right for a swing high (and strictly higher neighbor on both sides for a swing low). Flat bars (`high === low`) must produce **`0` phantom swings**.
3. **Sideways Chop Bias Filter (`computeStructureBias`):**
   - Low directional efficiency (`htfEfficiency < 0.18` near SMA) must classify `htfBias = 'RANGE'` rather than falsely forcing directional bias.
4. **Order Block, FVG & Breaker Precision:**
   - **5-Rule Perfect Order Block Checklist:** Opposite candle, mandatory BOS link (`obStructureLinkBars`), FVG confluence, Liquidity Sweep, Fresh 1st Retest, and Close-Beyond Invalidation, with 3–5 consecutive candle streak support, flexible OB impulse origin, and displacement/volume filters.
   - **Unified FVG & Breaker State:** Shared FVG gap floor, unified `evaluateFvgState`, and sweep/shift-gated breakers kept visually distinct from Order Blocks.
5. **Multi-Day `1H+` Swing Lifecycle:**
   - Single-day intraday expiry (`isIntradaySession`) applies **strictly to `< 1H`** (`1m`, `3m`, `5m`, `15m`, `30m`). Timeframes `1H` and above run as multi-day swing setups.
6. **Unbiased `setupHistory` (`SMC-A`):**
   - `SmcAnalysis` must always expose `setupHistory` containing **all validated setups** including stopped-out (`INVALIDATED`) and `EXPIRED` outcomes so no win-rate or backtest calculation suffers survivorship bias.
7. **Chart Rendering Rules (`lib/chartRenderer.ts`):**
   - **Full history across all timeframes** for `BOS`, `CHoCH`, `Swings (HH/HL/LH/LL)`, and active/unmitigated `FVGs` & `Order Blocks` (filtered/ranked by visible viewport `(pMin + pMax) / 2`, no 90-bar cutoff). Mitigated OBs and mitigated FVGs are permanently excluded from chart rendering and hover hit-testing (internal engine `isMitigated` tracking remains intact for setup validity).
   - **Single active Trade Setup bracket** only (no historical trade setup clutter), dynamically expanding to the latest live candle, at **100% solid opacity** for live setups/unmitigated zones, and automatically filtering out any SL-violated dead setups (`isSlViolatedByPrice`).

---

## 4. Locked Unified Volume Profile Specification (`lib/volumeProfile.ts`)

Both **Chart VPVR** (`calculateVolumeProfile` in `lib/chartRenderer.ts`) and **MI-007** (`buildRangeProfile` in `lib/mi007/mi007Engine.ts`) **MUST** share the single canonical `computeVolumeProfile()` implementation:

1. **Zero Fabricated Volume (`VP1`):**
   - Never invent synthetic `range × 1000` volume on zero-volume feeds.
   - When `totalVolume <= 0`, return `hasVolume: false`, `pocPrice: 0`, `buckets: []` (never collapse POC to bin 0).
2. **Volume Quality & Estimated Bar Exclusion (`Critical 01`):**
   - Any individual candle flagged `volumeEstimated === true` is **100% excluded** from `detectVolumeQuality` counts and from actual-volume profiles.
   - **Owner-Approved Visual Index Exception (2026-12-27):** When an entire feed is classified `volumeQuality === 'ESTIMATED'` (such as spot indices `NIFTY`, `BANKNIFTY`, `SENSEX` that carry positive estimated candle volumes), visual **Vol Pro**, **VPVR**, and **Volume Bubbles** render clearly labeled `(EST)` (`EST. DELTA | VOL PRO (EST)`), while `volumeQuality` stays `'ESTIMATED'`, zero-volume feeds still return empty (`VP1`), and the MI-007 `isTradeable` execution gate still requires `ACTUAL` volume.
   - Zero-volume polled ticks and `1D` deduplication merges must **never** overwrite authentic exchange volume or flip a real-volume bar to `volumeEstimated = true`.
   - Preserve fractional precision (`Number(c.volume.toFixed(4))`) for Crypto feeds (e.g. `0.528 BTC`).
   - Require `≥ 35%` verified non-estimated positive bars with diverse non-constant volumes (accommodates COMEX Gold / futures overnight 0-volume rollover bars while strictly rejecting all-zero indices/forex and estimated feeds).
3. **Flat-Bar Volume Conservation (`VP3`):**
   - Bars with `high === low` deposit **100%** of their volume into their exact containing bucket (`100.00%` conservation).
4. **Axis-Padding Independence (`VP5`):**
   - Buckets (`40` default) are built strictly from actual candle highs and lows, never from padded viewport `[pMin, pMax]`.
5. **2-Row 70% Value Area & Transparent Metadata (`VP6`, `Critical 03`):**
   - Standard outward 2-row comparison adding both rows on the heavier side until `70%` of total volume is captured (`VAH` & `VAL`).
   - Always expose `distributionModel: 'OHLCV_UNIFORM_APPROXIMATION'` and `estimatedDelta: true`.

---

## 5. Locked MI-007 Strategy Engine & Renderer (`lib/mi007/*`)

1. **Visual Layers Under `MI-007`:**
   - **`Vol Pro` & `Vol Bubbles` Sub-Toggles:**
     - Left-docked **Split Volume Profile** (Blue 70% VA / Slate outside / Gold POC by default, customizable via Golden Flow SMC color schema) + **Estimated Delta Profile** (Green/Red, explicitly labeled `EST. DELTA | VOL PRO`) + Gold `POC`, Yellow `PD-POC` (exchange-session aligned via `getSmcTradingDayKey`), Blue `VAH`/`VAL` (with MI-007 HUD card offset cleanly to the right of the profile so neither overlaps).
     - **Full-History Order Flow Volume Bubbles** (`O(N)` trailing 20-bar SMA across 100% of loaded candles, `>= 1.15×` volume surge, `8–28px` base radius scaled by user **`Vol Bubble Size` slider 50%–250%**, `1.8×+` surge multiplier labels, bright Gold outer ring on passive absorption `>= 2.0×` + compact body/wick, independently toggleable via **`Vol Bubbles`**, strictly gated on non-estimated actual volume).
   - **`Fibo` Sub-Toggle:**
     - **Thick Black Lines Only** (`2.2px` solid key levels, `1.5px` dashed intermediate/extensions, black dashed diagonal anchor line, crisp black-on-white labels — **no colored shaded bands**).
     - **Strictly Immutable Confirmed-Swing Anchors:** Priority-1 BOS/MSS impulse leg only activates once a confirmed post-origin `majorSwing` exists (no unconfirmed raw-candle scanning); Priority-2 fallback anchors strictly to confirmed `majorSwings`.
     - **Standard Convention (`FB1`):** `0.00` at impulse termination, `1.00` at impulse origin (`61.8% = 138.2` on a `100 → 200` move). Manual chart Fibonacci tool (`FIBONACCI` in `lib/chartRenderer.ts`) uses the **exact same default orientation** (with `reverse`, `extendLeft`/`extendRight`, `0.618–0.786` enabled-only golden pocket, and `1.272` extension).
     - Negative Fibonacci extensions (`≤ 0`) are never emitted.
   - **`SMC` Sub-Toggle & Strict Execution Gate (`isTradeable` & `status`):**
     - **1:1 SMC Engine Alignment:** Entry, SL, TP1, and TP2 lock directly to our main SMC Engine's active setup (`smc.confirmedSetups`) when present.
     - **Directional Volume Profile Confluence:** Bullish support must be at/below entry (`≤ entry + 0.35 ATR`); bearish resistance must be at/above entry (`≥ entry - 0.35 ATR`).
     - **100-Point Scoring Integrity:** `score` is computed strictly as `checklist.reduce((s, i) => s + i.awarded, 0)`. Order Flow is transparently labeled `Order Flow (OHLCV Delta Proxy)`.
     - **Execution Gate:** Requires `score ≥ 60`, `R:R ≥ 1:2.0`, strictly positive ordered targets with `≥ 0.8R` TP1/TP2 separation, non-stale entry (not past TP1, not SL-violated, within `4.5 ATR` & `12%`), **directional closed-candle confirmation** (`close > open` for bullish, `close < open` for bearish), AND **non-bypassable actual Volume Profile confluence** (`hasActualVp && vpEntryAligned`).
     - `status === 'ACTIVE'` **iff** `isTradeable === true`.
     - When `!isTradeable`, HUD explicitly labels levels **`INDICATIVE ONLY (NO TRADE)`** (`REF ENTRY / REF SL / REF TP1 / REF TP2`).
2. **Extended MI-007 Modules (`lib/mi007/mtfSmc.ts`, `mi007Backtest.ts`, `mi007Intelligence.ts`):**
   - Multi-timeframe SMC alignment, deterministic backtesting engine (`/api/mi007/backtest`), and AI Intelligence modal (`/api/mi007/intelligence`).

---

## 6. Locked Market Data & Dashboard Integrity

1. **Kotlin `trade-engine` Single Feed Source (`MarketFeedService.kt`):**
   - Web routes (`/api/live-prices`, `/api/crypto-prices`, `/api/macro-data`, `/api/quote`) proxy to `trade-engine`.
   - Twelve Data US budget dynamically scales at **≤ 750 credits/day per API key** (`2,250/day` across 3 keys, `1,500/day` across 2 keys, `750/day` for 1 key) with round-robin key rotation, per-key `65s` minute-window spacing (`≤ 7/8 credits/min` per key), `2.5 min` live refresh with 3 keys (`3.5 min` with 2 keys, `7 min` with 1 key), and 429 UTC circuit-breaker.
2. **Honest Feed Provenance & Live Badges:**
   - `/api/live-prices` emits `X-MI007-Feed-Source: live | cache | stale | seed` (with 60s stale cutoff) and flags gap-filled fallback entries with `isSeeded: true`.
   - Dashboard tiles only display green `● LIVE` / `LIVE` / `24/7` when `isOpen && engineStatus === 'connected' && hasLiveStream && !live.isSeeded`; otherwise show amber `SYNC` (when open) or `CLOSED`.
   - Never assign `Math.random()` percentage changes to newly added symbols; respect user `localStorage` deletions across reloads; scope `Reset Defaults` per section.

---

## 7. Locked F&O Quantitative Engine (`lib/fno/*`, `components/fno/*`)

1. **Pricing & Greeks Accuracy:**
   - Zero hash/synthetic spot prices (unknown tickers return `spotPrice = 0` & `feedUnavailable = true`).
   - Centralized BSM config (dividend yields, updated INDIA/USA/UAE rates, fractional TTE/DTE, high-precision CDF, dividend-aware IV solver) + incremental **American CRR binomial tree pricer** with smooth tree-node delta/gamma/theta for US equities & ETFs (`SPY`, `QQQ`, `DIA`, `IWM`).
   - Exact BSM revaluation for daily option `CHNG`, per-instrument baseline IV, and `1/sqrt(T)` OTM skew.
2. **VIX & Regime Calibration:**
   - Live India VIX / CBOE VIX IV anchor with `< 21 DTE` 30d VIX term-structure scaling and universal INDIA / USA / UAE market-regime & basis calibrator.
3. **Dynamic Expiries, Lots & UI:**
   - Dynamic IST expiries (zero hardcoded stale expiry dates), accurate NSE lot sizes (`NIFTY 65`, `FINNIFTY 60`, `KNOWN_NSE_LOT_SIZES`), per-strike interactive CE/PE candlestick charts, live BSM/CRR MTM P&L on Saved Strategies, and neutralized compliance wording.

---

## 8. Locked Fundamentals & Screener Data Integrity

1. **Zero Fabricated Metrics (`scripts/enrich-all-universe-fundamentals.ts`, `scripts/scrub-fundamentals-cache.mjs`):**
   - Never synthesize `0.32×CFO` / `0.08×CFO` CapEx or FCF.
   - Never synthesize `currentRatio` / `quickRatio` from hardcoded D/E buckets.
   - Return `null` (rendered as `—` in UI) when no real value exists; sort `null`/`NaN` values strictly to the bottom in both `asc` and `desc` sorts.
2. **Currency Mismatch Sanity Check (`scripts/sync-real-filings.mjs`):**
   - Reject statements where `marketCap / latestNetProfit` diverges from reported `pe` by `> 10×`.
3. **Statement Reconciliation & Provenance:**
   - Balance Sheet `otherLiabilities` includes minority interest so `Liabilities === Assets` (100% reconciliation).
   - Never zero-fill missing `otherIncome`, `cwip`, `investments`, `dividendPayoutPct`, or `interest` (when debt > 0).
   - Label Yahoo Finance data accurately as **`Yahoo Finance Reported Financials`** (never `"Audited SEC Filings"`).

---

## 9. Locked Auth, Billing, Security & Compliance

1. **Auth & Subscriptions:** Google Identity Services (GSI) popup + server `tokeninfo` verification, hardened Razorpay orders/verify/webhooks (`lib/auth/serverSubscriptionStore.ts`), auto 15-day trial, `/pricing`, `/account/billing`, and server-side API tier gating (`enforceApiSubscription`) on paid endpoints (`aarkaai`, `alerts`, `fno`, `mi007`, `screener`).
2. **Security & Compliance:** No hardcoded API keys or client secrets, `Content-Security-Policy` header (allowing `accounts.google.com` for GSI), HSTS & Nginx loopback protection, and public `/privacy` & `/terms` pages.

---

## 10. Mandatory Verification & CI Gate

Before **any** commit to `main`, all three CI gates in `.github/workflows/ci.yml` must pass:

```bash
npx tsc --noEmit
npm run test:mi007
npm run test:fno
```

### Unconditional MI-007 & SMC Regression Tests (`scripts/test-audit-round2-regressions.cjs` — 11/11)
1. Zero-volume guard (`VP1 + VP2`)
2. 100% volume conservation with 20% flat bars (`VP3`)
3. Unified Chart VPVR === MI-007 profile parity (`VP4`)
4. Axis-padding independence (`VP5`)
5. Manual & MI-007 Fibonacci orientation parity (`FB1`)
6. Crash test positive targets & stale-setup guard (`FB2`)
7. Unbiased SMC `setupHistory` preserving stopped-out/expired setups (`SMC-A`)
8. Estimated-volume feed guard & non-bypassable VP gate (`Critical 01 + Important 06`)
9. Unconditional `status`/`isTradeable` parity, checklist sum parity & directional close confirmation (`Important 3 + 5`)
10. Numerical Order Flow `barDelta` / `cvdTrend` accuracy & OHLCV proxy metadata (`Critical 02 + 03`)
11. Individual `volumeEstimated` bar exclusion & confirmed-swing Fibonacci anchor stability (`Critical 1 + 2`)

### Unconditional F&O Regression Tests (`scripts/test-fno-regressions.cjs` — 22/22)
Covers dynamic IST expiries (`F1`), NSE lot sizes (`F2`), expired chains (`F3`), OI/PCR/walls (`F4`), futures cost-of-carry (`F5–F6`), unknown ticker zero-spot guard (`F9`), BSM/CRR Greeks & parity (`F10–F13`), live VIX anchor & `<21 DTE` scaling, US ETFs & dynamic US lookup, BSM daily `CHNG`, and universal INDIA/USA/UAE regime calibration.

---

## 11. Locked MI007 Agentic Customer Support & UI Layout

1. **AARKA AI Exclusivity & AARKA Academy Isolation (`lib/support/*`, `app/api/support/*`):**
   - Customer Support is powered exclusively by **AARKA AI** (`AARKAAI_BASE_URL/prompt`) and must remain **100% isolated** from **AARKA Academy** (`app/academy`, `lib/academy`).
   - Supports Hybrid Search RAG (with live auto-synced feature docs + SQLite `support_learned_qa`), Read-Only Account Agent, Technical Diagnostics Agent, Ticket Agent + Human Approval Queue, 3-Tier External Memory, Tier-1/Tier-2 safe self-healing, SSE streaming (`/api/support/chat/stream`), page/chart-aware context, 1-click quick actions, screenshot upload/paste, voice I/O, multilingual auto-match, and Langfuse telemetry.
   - Regression gates: `npm run test:support` (15/15) and `npm run eval:support` (26/26, `0.00%` policy violations).
2. **Docked Support & WhatsApp Placement (`components/support/FloatingSupportBubble.tsx`):**
   - Support 3D Pop-Out Circle avatar (`public/mi007-support-avatar-3d.png`) and WhatsApp channel button sit **statically docked above `<footer>`** (never `position: fixed` floating over page content).
3. **Standardized Branding, Flags & Mobile Compactness:**
   - All blog cards & article pages display the **AarkaAI** logo (`public/aarkaai-logo.png`) and name.
   - Economic Calendar uses crisp inline SVG country flags (`components/ui/CountryFlag.tsx`), never broken Windows text-emoji letters.
   - Mobile Navbar (`< 640px`) uses compact **`MI - 007`** + single-line **`TERMINAL`/`EXIT`** button to prevent overlap.
