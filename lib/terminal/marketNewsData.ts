// ─── Institutional Market Newsroom Data Engine ────────────────────────────────
// Aggregates real-time financial market news across Indian Equities (NSE/BSE),
// Wall Street, Commodities, Forex, and Crypto with AI Sentiment Scoring and Ticker Detection.

export type NewsCategory = 'ALL' | 'EQUITIES' | 'COMMODITIES' | 'FOREX' | 'CRYPTO' | 'MACRO';
export type NewsSentiment = 'BULLISH' | 'BEARISH' | 'NEUTRAL';

export interface NewsItem {
  id: string;
  title: string;
  summary: string;
  url: string;
  source: string;
  publishedAt: string;
  timeAgo: string;
  category: NewsCategory;
  market: 'INDIA' | 'USA' | 'UAE' | 'GLOBAL';
  sentiment: NewsSentiment;
  tickers: string[];
  isBreaking?: boolean;
}

// Known tickers list for automated headline detection
const KNOWN_TICKERS = [
  'NIFTY', 'BANKNIFTY', 'FINNIFTY', 'SENSEX', 'RELIANCE', 'TCS', 'HDFCBANK', 'INFY',
  'ICICIBANK', 'KOTAKBANK', 'SBIN', 'BHARTIARTL', 'TATAMOTORS', 'ZOMATO', 'LTIM', 'LT',
  'TITAN', 'BAJFINANCE', 'DIXON', 'POLYCAB', 'SUZLON', 'PAYTM', 'SWIGGY', 'HAL', 'BEL',
  'NVDA', 'AAPL', 'MSFT', 'TSLA', 'AMZN', 'META', 'GOOGL', 'AMD', 'NFLX', 'INTC',
  'GOLD', 'SILVER', 'CRUDEOIL', 'BRENT', 'WTI', 'NATGAS', 'COPPER',
  'EURUSD', 'GBPUSD', 'USDJPY', 'USDINR', 'USDAED',
  'BTC', 'ETH', 'SOL', 'BNB', 'DOGE', 'XRP', 'ADA'
];

/** Extract recognized tickers from text */
export function extractTickers(text: string): string[] {
  const upper = text.toUpperCase();
  const matched = new Set<string>();

  for (const t of KNOWN_TICKERS) {
    const regex = new RegExp(`\\b${t}\\b|\\$${t}\\b`, 'i');
    if (regex.test(upper)) {
      matched.add(t);
    }
  }

  // Common aliases
  if (/NIFTY 50|NIFTY50/.test(upper)) matched.add('NIFTY');
  if (/BANK NIFTY/.test(upper)) matched.add('BANKNIFTY');
  if (/CRUDE OIL|BRENT/.test(upper)) matched.add('CRUDEOIL');
  if (/BITCOIN/.test(upper)) matched.add('BTC');
  if (/ETHEREUM/.test(upper)) matched.add('ETH');

  return Array.from(matched).slice(0, 4);
}

/** Classify financial sentiment from headline and summary */
export function analyzeSentiment(text: string): NewsSentiment {
  const t = text.toLowerCase();
  const positiveKeywords = [
    'surge', 'jump', 'rally', 'soar', 'beat', 'record high', 'profit rises',
    'growth', 'upgrade', 'bullish', 'breakout', 'gain', 'outperform', 'strong',
    'expansion', 'optimism', 'dividend', 'deal', 'buy rating'
  ];
  const negativeKeywords = [
    'plunge', 'drop', 'slump', 'tumble', 'miss', 'record low', 'loss', 'falls',
    'downgrade', 'bearish', 'selloff', 'crash', 'decline', 'probe', 'penalty',
    'sanction', 'inflation surges', 'war', 'tariff', 'weakness', 'risk'
  ];

  let posCount = 0;
  let negCount = 0;

  for (const w of positiveKeywords) {
    if (t.includes(w)) posCount++;
  }
  for (const w of negativeKeywords) {
    if (t.includes(w)) negCount++;
  }

  if (posCount > negCount) return 'BULLISH';
  if (negCount > posCount) return 'BEARISH';
  return 'NEUTRAL';
}

function getRelativeTimeAgo(minutesAgo: number): { publishedAt: string; timeAgo: string } {
  const d = new Date(Date.now() - minutesAgo * 60 * 1000);
  const timeAgo =
    minutesAgo < 1
      ? 'Just now'
      : minutesAgo < 60
      ? `${minutesAgo}m ago`
      : minutesAgo < 1440
      ? `${Math.floor(minutesAgo / 60)}h ago`
      : `${Math.floor(minutesAgo / 1440)}d ago`;
  return { publishedAt: d.toISOString(), timeAgo };
}

// ─── Real-Time Live RSS Wire Ingestion Engine ────────────────────────────────
let cachedLiveNews: NewsItem[] = [];
let lastNewsFetchTime = 0;
const NEWS_CACHE_TTL = 90 * 1000; // 90 seconds cache

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&amp;/gi, '&')
    .replace(/&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–')
    .replace(/&lsquo;/gi, '‘')
    .replace(/&rsquo;/gi, '’')
    .replace(/&ldquo;/gi, '“')
    .replace(/&rdquo;/gi, '”')
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatTimeAgo(publishedMs: number): { minutesAgo: number; timeAgo: string } {
  const minutesAgo = Math.max(0, Math.floor((Date.now() - publishedMs) / 60000));
  const timeAgo =
    minutesAgo < 1
      ? 'Just now'
      : minutesAgo < 60
      ? `${minutesAgo}m ago`
      : minutesAgo < 1440
      ? `${Math.floor(minutesAgo / 60)}h ago`
      : `${Math.floor(minutesAgo / 1440)}d ago`;
  return { minutesAgo, timeAgo };
}

/** Fetch live financial news from verified financial wires in parallel */
export async function fetchLiveMarketNews(forceRefresh = false): Promise<NewsItem[]> {
  const now = Date.now();
  if (!forceRefresh && cachedLiveNews.length > 0 && now - lastNewsFetchTime < NEWS_CACHE_TTL) {
    return cachedLiveNews.map(item => {
      const ms = new Date(item.publishedAt).getTime();
      if (!Number.isFinite(ms)) return item;
      const { timeAgo } = formatTimeAgo(ms);
      return { ...item, timeAgo };
    });
  }

  const feeds: Array<{
    source: string;
    url: string;
    defaultMarket: 'INDIA' | 'USA' | 'UAE' | 'GLOBAL';
    defaultCategory?: NewsCategory;
    maxItems: number;
  }> = [
    {
      source: 'Economic Times',
      url: 'https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms',
      defaultMarket: 'INDIA',
      maxItems: 20,
    },
    {
      source: 'LiveMint',
      url: 'https://www.livemint.com/rss/markets',
      defaultMarket: 'INDIA',
      maxItems: 20,
    },
    {
      source: 'CNBC Markets',
      url: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=20910258',
      defaultMarket: 'USA',
      maxItems: 18,
    },
    {
      source: 'CNBC',
      url: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=100003114',
      defaultMarket: 'USA',
      maxItems: 15,
    },
    {
      source: 'MarketWatch',
      url: 'https://feeds.content.dowjones.io/public/rss/mw_topstories',
      defaultMarket: 'USA',
      maxItems: 15,
    },
    {
      source: 'Investing.com',
      url: 'https://www.investing.com/rss/news.rss',
      defaultMarket: 'GLOBAL',
      maxItems: 15,
    },
    {
      source: 'CoinDesk',
      url: 'https://www.coindesk.com/arc/outboundfeeds/rss/',
      defaultMarket: 'GLOBAL',
      defaultCategory: 'CRYPTO',
      maxItems: 12,
    },
    {
      source: 'CoinTelegraph',
      url: 'https://cointelegraph.com/rss',
      defaultMarket: 'GLOBAL',
      defaultCategory: 'CRYPTO',
      maxItems: 12,
    },
    {
      source: 'UAE Markets',
      url: 'https://news.google.com/rss/search?q=DFM+OR+ADX+OR+UAE+stock+market+when:3d&hl=en-AE&gl=AE&ceid=AE:en',
      defaultMarket: 'UAE',
      maxItems: 10,
    },
  ];

  const feedResults = await Promise.allSettled(
    feeds.map(async (feed) => {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4500);
      try {
        const res = await fetch(feed.url, {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
            Accept: 'application/rss+xml, application/xml, text/xml, */*',
          },
          signal: controller.signal,
          cache: 'no-store',
        });
        clearTimeout(timeoutId);
        if (!res.ok) return [];
        const xml = await res.text();
        const itemMatches = Array.from(xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi));
        const items: Array<NewsItem & { _pubMs: number }> = [];

        for (let idx = 0; idx < itemMatches.length && idx < feed.maxItems; idx++) {
          const block = itemMatches[idx][1];
          const getTag = (tag: string): string => {
            const match = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
            if (!match) return '';
            let val = match[1];
            val = val.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, '$1').trim();
            val = val.replace(/<[^>]+>/g, ' ').trim();
            return decodeHtmlEntities(val);
          };

          const rawTitle = getTag('title');
          if (!rawTitle) continue;
          const title = rawTitle.replace(/\s+-\s+[^-]+$/, '').trim() || rawTitle;
          const rawDesc = getTag('description');
          const description = rawDesc && rawDesc.length > 12 ? rawDesc : title;
          const link = getTag('link') || '#';
          const pubDateStr = getTag('pubDate') || getTag('dc:date');

          let publishedDate = new Date();
          if (pubDateStr) {
            const parsed = new Date(pubDateStr);
            if (!isNaN(parsed.getTime())) {
              publishedDate = parsed;
            }
          }

          const pubMs = Math.min(publishedDate.getTime(), Date.now());
          const { minutesAgo, timeAgo } = formatTimeAgo(pubMs);

          const fullText = `${title} ${description}`;
          const tickers = extractTickers(fullText);
          const sentiment = analyzeSentiment(fullText);

          // Classify Category
          let category: NewsCategory = feed.defaultCategory || 'EQUITIES';
          const lower = fullText.toLowerCase();
          if (/\b(bitcoin|crypto|ethereum|btc|eth|solana|binance|blockchain|stablecoin|xrp|defi)\b/.test(lower)) {
            category = 'CRYPTO';
          } else if (/\b(crude|oil|brent|wti|gold|silver|copper|natgas|natural gas|commodity|commodities|opec|bullion)\b/.test(lower)) {
            category = 'COMMODITIES';
          } else if (/\b(forex|rupee|dollar|dxy|fx|eur\/usd|usd\/jpy|currency|yield|bond|treasury|yen|pound|euro)\b/.test(lower)) {
            category = 'FOREX';
          } else if (/\b(gdp|inflation|cpi|wpi|pce|payroll|nfp|deficit|budget|rbi|fed|fomc|ecb|boe|boj|interest rate|central bank|tariff|recession)\b/.test(lower)) {
            category = 'MACRO';
          }

          // Classify Market
          let market: 'INDIA' | 'USA' | 'UAE' | 'GLOBAL' = feed.defaultMarket;
          if (/\b(india|nifty|sensex|rbi|sebi|dalal street|mumbai|rupee|crore|lakh|nse|bse)\b/.test(lower)) {
            market = 'INDIA';
          } else if (/\b(fed|nasdaq|s&p|wall street|dow jones|us stocks|white house|fomc|treasury)\b/.test(lower)) {
            market = 'USA';
          } else if (/\b(uae|dubai|abu dhabi|dfm|adx|saudi|aramco|middle east|emaar)\b/.test(lower)) {
            market = 'UAE';
          }

          const defaultTicker =
            category === 'CRYPTO'
              ? ['BTC']
              : category === 'COMMODITIES'
              ? ['GOLD']
              : category === 'FOREX'
              ? ['EURUSD']
              : market === 'INDIA'
              ? ['NIFTY']
              : market === 'UAE'
              ? ['EMAAR']
              : ['S&P500'];

          items.push({
            id: `live-${feed.source.toLowerCase().replace(/[^a-z0-9]/g, '')}-${idx}-${pubMs.toString(36)}`,
            title,
            summary: description.length > 280 ? description.substring(0, 277) + '...' : description,
            url: link,
            source: feed.source,
            publishedAt: new Date(pubMs).toISOString(),
            timeAgo,
            category,
            market,
            sentiment,
            tickers: tickers.length > 0 ? tickers : defaultTicker,
            isBreaking: minutesAgo < 180,
            _pubMs: pubMs,
          });
        }
        return items;
      } catch (e) {
        clearTimeout(timeoutId);
        console.warn(`[MarketNews] Error fetching ${feed.source}:`, e);
        return [];
      }
    })
  );

  const merged: Array<NewsItem & { _pubMs: number }> = [];
  const seenTitles = new Set<string>();

  for (const res of feedResults) {
    if (res.status !== 'fulfilled') continue;
    for (const item of res.value) {
      const key = item.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      if (!key || seenTitles.has(key)) continue;
      seenTitles.add(key);
      merged.push(item);
    }
  }

  // Sort strictly newest-first so live breaking stories are always at the top
  merged.sort((a, b) => b._pubMs - a._pubMs);

  const parsedItems: NewsItem[] = merged.map((item, idx) => {
    const { _pubMs, ...rest } = item;
    return {
      ...rest,
      isBreaking: idx < 5 && Date.now() - _pubMs < 6 * 60 * 60 * 1000,
    };
  });

  if (parsedItems.length > 0) {
    cachedLiveNews = parsedItems;
    lastNewsFetchTime = now;
  }
  return cachedLiveNews;
}

// Institutional Seed Newsfeed (24/7 Resilience covering all asset classes)
export function getBaselineNews(): NewsItem[] {
  return [
    {
      id: 'news-1',
      title: 'Reliance Industries Q2 Net Profit Jumps 14% on Retail and Jio Strength',
      summary: 'Reliance Industries delivered strong operating results with EBITDA expansion across digital services and retail platforms, driven by accelerating 5G subscriber additions and robust ARPU.',
      url: 'https://www.moneycontrol.com',
      source: 'Moneycontrol',
      ...getRelativeTimeAgo(6),
      category: 'EQUITIES',
      market: 'INDIA',
      sentiment: 'BULLISH',
      tickers: ['RELIANCE', 'NIFTY'],
      isBreaking: true,
    },
    {
      id: 'news-2',
      title: 'NVIDIA Expands AI Infrastructure Partnerships with Sovereign Cloud Hubs',
      summary: 'NVIDIA announced multi-gigawatt enterprise AI cluster deployments across US and Asian datacenters, reinforcing long-term Blackwell GPU architecture demand projections.',
      url: 'https://www.reuters.com',
      source: 'Reuters',
      ...getRelativeTimeAgo(18),
      category: 'EQUITIES',
      market: 'USA',
      sentiment: 'BULLISH',
      tickers: ['NVDA', 'AAPL', 'MSFT'],
    },
    {
      id: 'news-3',
      title: 'RBI Signals Liquidity Neutrality as Core Inflation Anchors Below 4%',
      summary: 'The Reserve Bank of Indias monetary stance shift has prompted banking analysts to price in calibrated repo rate adjustments over the next two quarters.',
      url: 'https://economictimes.indiatimes.com',
      source: 'Economic Times',
      ...getRelativeTimeAgo(34),
      category: 'MACRO',
      market: 'INDIA',
      sentiment: 'BULLISH',
      tickers: ['BANKNIFTY', 'HDFCBANK', 'ICICIBANK'],
      isBreaking: true,
    },
    {
      id: 'news-4',
      title: 'Gold Spot Consolidates Near All-Time Highs Amid Central Bank Accumulation',
      summary: 'Physical gold bullion demand remains elevated above $2,730/oz as global central banks diversify reserves against geopolitical realignments and sovereign bond debt loads.',
      url: 'https://www.bloomberg.com',
      source: 'Bloomberg',
      ...getRelativeTimeAgo(45),
      category: 'COMMODITIES',
      market: 'GLOBAL',
      sentiment: 'BULLISH',
      tickers: ['GOLD', 'SILVER'],
    },
    {
      id: 'news-5',
      title: 'Brent Crude Pressured as Middle East Supply Disruption Premiums Unwind',
      summary: 'Crude futures pulled back below $74 per barrel with market attention returning to global demand balances and non-OPEC production increases heading into Q1 2026.',
      url: 'https://www.reuters.com',
      source: 'Reuters',
      ...getRelativeTimeAgo(58),
      category: 'COMMODITIES',
      market: 'GLOBAL',
      sentiment: 'BEARISH',
      tickers: ['CRUDEOIL', 'BRENT', 'WTI'],
    },
    {
      id: 'news-6',
      title: 'Tata Motors Passenger Vehicles Outpaces Industry Growth Driven by EV Lineup',
      summary: 'Tata Motors reported a 19% YoY surge in electric vehicle retail deliveries, solidifying its domestic market leadership across both passenger and fleet categories.',
      url: 'https://www.livemint.com',
      source: 'LiveMint',
      ...getRelativeTimeAgo(75),
      category: 'EQUITIES',
      market: 'INDIA',
      sentiment: 'BULLISH',
      tickers: ['TATAMOTORS', 'NIFTY'],
    },
    {
      id: 'news-7',
      title: 'US Dollar Index (DXY) Holds Strong Support Ahead of Key Fed Inflation Reading',
      summary: 'The greenback maintained upside momentum against major trading partners as investors adjusted interest rate trajectory expectations following resilient US retail activity data.',
      url: 'https://www.reuters.com',
      source: 'Reuters',
      ...getRelativeTimeAgo(95),
      category: 'FOREX',
      market: 'USA',
      sentiment: 'NEUTRAL',
      tickers: ['EURUSD', 'USDJPY', 'USDINR'],
    },
    {
      id: 'news-8',
      title: 'Bitcoin Surpasses $82,000 Milestone on Institutional ETF Inflow Acceleration',
      summary: 'Spot Bitcoin ETFs registered their fourth consecutive week of net inflows, exceeding $2.8 billion in institutional demand and triggering short liquidations across derivative books.',
      url: 'https://www.coindesk.com',
      source: 'CoinDesk',
      ...getRelativeTimeAgo(110),
      category: 'CRYPTO',
      market: 'GLOBAL',
      sentiment: 'BULLISH',
      tickers: ['BTC', 'ETH', 'SOL'],
      isBreaking: true,
    },
    {
      id: 'news-9',
      title: 'HDFC Bank & ICICI Bank Lead Financial Sector Rebound as Credit Demand Persists',
      summary: 'Private sector lenders witnessed broad-based institutional buying after asset quality metrics showed non-performing assets holding at multi-year lows.',
      url: 'https://www.moneycontrol.com',
      source: 'Moneycontrol',
      ...getRelativeTimeAgo(140),
      category: 'EQUITIES',
      market: 'INDIA',
      sentiment: 'BULLISH',
      tickers: ['HDFCBANK', 'ICICIBANK', 'BANKNIFTY'],
    },
    {
      id: 'news-10',
      title: 'Tesla Energy Storage Revenue Expands 125% as Megapack Deployments Scale',
      summary: 'Teslas utility-scale energy business continues to outpace automotive margin growth, providing diversified cash flow streams according to latest Wall Street institutional notes.',
      url: 'https://www.cnbc.com',
      source: 'CNBC',
      ...getRelativeTimeAgo(175),
      category: 'EQUITIES',
      market: 'USA',
      sentiment: 'BULLISH',
      tickers: ['TSLA', 'NVDA'],
    },
    {
      id: 'news-11',
      title: 'Zomato (Eternal) Quick Commerce Order Density Accelerates in Tier 1 Metros',
      summary: 'Blinkit store economics reached adjusted EBITDA breakeven across major urban corridors with average delivery times improving under 11 minutes.',
      url: 'https://economictimes.indiatimes.com',
      source: 'Economic Times',
      ...getRelativeTimeAgo(210),
      category: 'EQUITIES',
      market: 'INDIA',
      sentiment: 'BULLISH',
      tickers: ['ZOMATO', 'SWIGGY', 'NIFTY'],
    },
    {
      id: 'news-12',
      title: 'European Central Bank Delivers 25bps Rate Cut as Growth Risks Tilt Downward',
      summary: 'ECB policymakers reaffirmed their data-dependent meeting-by-meeting approach, noting that wage pressures are moderating across the Eurozone services sector.',
      url: 'https://www.ft.com',
      source: 'Financial Times',
      ...getRelativeTimeAgo(260),
      category: 'FOREX',
      market: 'GLOBAL',
      sentiment: 'NEUTRAL',
      tickers: ['EURUSD', 'GBPUSD'],
    },
  ];
}

/** Filter and search news feed */
export function filterMarketNews(
  newsList: NewsItem[],
  options: {
    category?: NewsCategory;
    market?: 'ALL' | 'INDIA' | 'USA' | 'UAE' | 'GLOBAL';
    search?: string;
    ticker?: string;
    limit?: number;
  }
): NewsItem[] {
  const { category = 'ALL', market = 'ALL', search = '', ticker = '', limit = 60 } = options;

  let filtered = newsList;

  // Category filter
  if (category !== 'ALL') {
    filtered = filtered.filter(n => n.category === category);
  }

  // Market filter
  if (market !== 'ALL') {
    filtered = filtered.filter(n => n.market === market || n.market === 'GLOBAL');
  }

  // Ticker filter
  if (ticker.trim()) {
    const t = ticker.trim().toUpperCase();
    filtered = filtered.filter(n => n.tickers.some(s => s.toUpperCase() === t));
  }

  // Keyword search
  if (search.trim()) {
    const q = search.trim().toLowerCase();
    filtered = filtered.filter(
      n =>
        n.title.toLowerCase().includes(q) ||
        n.summary.toLowerCase().includes(q) ||
        n.source.toLowerCase().includes(q) ||
        n.tickers.some(t => t.toLowerCase().includes(q))
    );
  }

  // Strictly sort newest-first by publishedAt so recent articles always appear at the top
  const sorted = [...filtered].sort((a, b) => {
    const ta = Date.parse(a.publishedAt || '');
    const tb = Date.parse(b.publishedAt || '');
    const va = Number.isFinite(ta) ? ta : 0;
    const vb = Number.isFinite(tb) ? tb : 0;
    return vb - va;
  });

  return sorted.slice(0, limit);
}
