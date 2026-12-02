// ─── F&O Market Data & Analytics Service ────────────────────────────────────
// Real-time Option Chain, Term Structure, Buildup Scanner & Greeks Aggregator.

import {
  FnoInstrument,
  OptionChainData,
  OptionChainStrikeRow,
  OptionContract,
  FutureContract,
  FuturesTermStructure,
  BuildupRecord,
  BuildupType,
  MarketRegimeType,
  Greeks,
} from './fnoTypes';
import { calculateBSPrice, calculateBSGreeks } from './blackScholes';
import { getBsmPricingParams } from './fnoConfig';
import { calibrateFnoRegime } from './regimeCalibrator';
import { MarketType } from '@/lib/types';
import {
  searchZerodhaStocks,
  findZerodhaStockBySymbol,
  ZerodhaStockItem,
  KNOWN_ZERODHA_PRICES,
  VERIFIED_PRICES_MAP,
} from '@/lib/screener/zerodhaStocks';

export const SUPPORTED_FNO_INSTRUMENTS: FnoInstrument[] = [
  // ── Indian Indices ──
  {
    symbol: 'NIFTY 50',
    name: 'NIFTY 50 Index',
    exchange: 'NSE',
    market: 'INDIA',
    lotSize: 65,
    tickSize: 0.05,
    strikeStep: 50,
    spotPrice: 25387.40,
    change: 243.10,
    changePct: 0.97,
    sector: 'Broad Market Index',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'BANKNIFTY',
    name: 'NIFTY Bank Index',
    exchange: 'NSE',
    market: 'INDIA',
    lotSize: 30,
    tickSize: 0.05,
    strikeStep: 100,
    spotPrice: 62273.25,
    change: 1239.15,
    changePct: 2.03,
    sector: 'Banking Index',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'FINNIFTY',
    name: 'NIFTY Financial Services',
    exchange: 'NSE',
    market: 'INDIA',
    lotSize: 60,
    tickSize: 0.05,
    strikeStep: 50,
    spotPrice: 28195.00,
    change: 339.50,
    changePct: 1.22,
    sector: 'Financial Index',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'MIDCPNIFTY',
    name: 'NIFTY Midcap Select',
    exchange: 'NSE',
    market: 'INDIA',
    lotSize: 120,
    tickSize: 0.05,
    strikeStep: 25,
    spotPrice: 12958.45,
    change: 64.80,
    changePct: 0.50,
    sector: 'Midcap Index',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'SENSEX',
    name: 'BSE SENSEX Index',
    exchange: 'BSE',
    market: 'INDIA',
    lotSize: 20,
    tickSize: 0.05,
    strikeStep: 100,
    spotPrice: 82532.19,
    change: 939.69,
    changePct: 1.15,
    sector: 'Broad Market Index',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'BANKEX',
    name: 'BSE BANKEX Index',
    exchange: 'BSE',
    market: 'INDIA',
    lotSize: 30,
    tickSize: 0.05,
    strikeStep: 100,
    spotPrice: 61083.33,
    change: 0.0,
    changePct: 0.0,
    sector: 'Banking Index',
    expiries: [],
    currentExpiry: '',
  },

  // ── Indian Heavyweight F&O Equities ──
  {
    symbol: 'RELIANCE',
    name: 'Reliance Industries Ltd',
    exchange: 'NSE',
    market: 'INDIA',
    lotSize: 250,
    tickSize: 0.05,
    strikeStep: 20,
    spotPrice: 1367.00,
    change: 22.20,
    changePct: 1.65,
    sector: 'Oil & Gas / Energy',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'HDFCBANK',
    name: 'HDFC Bank Ltd',
    exchange: 'NSE',
    market: 'INDIA',
    lotSize: 550,
    tickSize: 0.05,
    strikeStep: 10,
    spotPrice: 814.95,
    change: -1.55,
    changePct: -0.19,
    sector: 'Banking - Private',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'TCS',
    name: 'Tata Consultancy Services',
    exchange: 'NSE',
    market: 'INDIA',
    lotSize: 175,
    tickSize: 0.05,
    strikeStep: 20,
    spotPrice: 2406.60,
    change: 1.60,
    changePct: 0.07,
    sector: 'Information Technology',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'INFY',
    name: 'Infosys Ltd',
    exchange: 'NSE',
    market: 'INDIA',
    lotSize: 400,
    tickSize: 0.05,
    strikeStep: 20,
    spotPrice: 1130.00,
    change: -15.10,
    changePct: -1.32,
    sector: 'Information Technology',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'ICICIBANK',
    name: 'ICICI Bank Ltd',
    exchange: 'NSE',
    market: 'INDIA',
    lotSize: 700,
    tickSize: 0.05,
    strikeStep: 10,
    spotPrice: 1598.70,
    change: 13.70,
    changePct: 0.86,
    sector: 'Banking - Private',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'SBIN',
    name: 'State Bank of India',
    exchange: 'NSE',
    market: 'INDIA',
    lotSize: 750,
    tickSize: 0.05,
    strikeStep: 5,
    spotPrice: 1108.60,
    change: 18.10,
    changePct: 1.66,
    sector: 'Banking - PSU',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'TATAMOTORS',
    name: 'Tata Motors Ltd',
    exchange: 'NSE',
    market: 'INDIA',
    lotSize: 1425,
    tickSize: 0.05,
    strikeStep: 5,
    spotPrice: 259.20,
    change: -3.20,
    changePct: -1.22,
    sector: 'Automobile',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'BHARTIARTL',
    name: 'Bharti Airtel Ltd',
    exchange: 'NSE',
    market: 'INDIA',
    lotSize: 475,
    tickSize: 0.05,
    strikeStep: 10,
    spotPrice: 2153.50,
    change: 0.0,
    changePct: 0.0,
    sector: 'Telecommunication',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'AXISBANK',
    name: 'Axis Bank Ltd',
    exchange: 'NSE',
    market: 'INDIA',
    lotSize: 625,
    tickSize: 0.05,
    strikeStep: 10,
    spotPrice: 1184.50,
    change: 14.20,
    changePct: 1.21,
    sector: 'Banking - Private',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'KOTAKBANK',
    name: 'Kotak Mahindra Bank',
    exchange: 'NSE',
    market: 'INDIA',
    lotSize: 400,
    tickSize: 0.05,
    strikeStep: 10,
    spotPrice: 1780.20,
    change: 8.40,
    changePct: 0.47,
    sector: 'Banking - Private',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'LT',
    name: 'Larsen & Toubro Ltd',
    exchange: 'NSE',
    market: 'INDIA',
    lotSize: 175,
    tickSize: 0.05,
    strikeStep: 20,
    spotPrice: 4140.00,
    change: 0.0,
    changePct: 0.0,
    sector: 'Infrastructure & Capital Goods',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'BAJFINANCE',
    name: 'Bajaj Finance Ltd',
    exchange: 'NSE',
    market: 'INDIA',
    lotSize: 125,
    tickSize: 0.05,
    strikeStep: 50,
    spotPrice: 7120.40,
    change: -32.20,
    changePct: -0.45,
    sector: 'Financial Services - NBFC',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'TITAN',
    name: 'Titan Company Ltd',
    exchange: 'NSE',
    market: 'INDIA',
    lotSize: 175,
    tickSize: 0.05,
    strikeStep: 20,
    spotPrice: 3480.00,
    change: 72.00,
    changePct: 2.10,
    sector: 'Consumer & Jewelry',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'ZOMATO',
    name: 'Zomato Ltd (Eternal)',
    exchange: 'NSE',
    market: 'INDIA',
    lotSize: 2200,
    tickSize: 0.05,
    strikeStep: 5,
    spotPrice: 268.40,
    change: 5.65,
    changePct: 2.15,
    sector: 'Consumer Internet / Quick Commerce',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'TATASTEEL',
    name: 'Tata Steel Ltd',
    exchange: 'NSE',
    market: 'INDIA',
    lotSize: 5500,
    tickSize: 0.05,
    strikeStep: 2.5,
    spotPrice: 154.20,
    change: 1.30,
    changePct: 0.85,
    sector: 'Metals & Mining',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'ADANIENT',
    name: 'Adani Enterprises Ltd',
    exchange: 'NSE',
    market: 'INDIA',
    lotSize: 300,
    tickSize: 0.05,
    strikeStep: 50,
    spotPrice: 2980.50,
    change: -19.50,
    changePct: -0.65,
    sector: 'Diversified Conglomerate',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'BEL',
    name: 'Bharat Electronics Ltd',
    exchange: 'NSE',
    market: 'INDIA',
    lotSize: 1900,
    tickSize: 0.05,
    strikeStep: 5,
    spotPrice: 295.40,
    change: 5.20,
    changePct: 1.80,
    sector: 'Aerospace & Defense',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'HAL',
    name: 'Hindustan Aeronautics Ltd',
    exchange: 'NSE',
    market: 'INDIA',
    lotSize: 150,
    tickSize: 0.05,
    strikeStep: 50,
    spotPrice: 4420.00,
    change: 41.50,
    changePct: 0.95,
    sector: 'Aerospace & Defense',
    expiries: [],
    currentExpiry: '',
  },

  // ── Global & US Derivatives ──
  {
    symbol: 'SPX',
    name: 'S&P 500 Index',
    exchange: 'CBOE',
    market: 'USA',
    lotSize: 100,
    tickSize: 0.1,
    strikeStep: 25,
    spotPrice: 7650.00,
    change: -103.80,
    changePct: -1.34,
    sector: 'US Broad Market',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'NDX',
    name: 'Nasdaq 100 Index',
    exchange: 'NASDAQ',
    market: 'USA',
    lotSize: 100,
    tickSize: 0.25,
    strikeStep: 50,
    spotPrice: 20520.40,
    change: 238.10,
    changePct: 1.17,
    sector: 'US Technology',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'SPY',
    name: 'SPDR S&P 500 ETF Trust',
    exchange: 'NYSE ARCA',
    market: 'USA',
    lotSize: 100,
    tickSize: 0.01,
    strikeStep: 5,
    spotPrice: 605.00,
    change: 3.40,
    changePct: 0.56,
    sector: 'US Broad Market ETF',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'QQQ',
    name: 'Invesco QQQ Trust (Nasdaq-100 ETF)',
    exchange: 'NASDAQ',
    market: 'USA',
    lotSize: 100,
    tickSize: 0.01,
    strikeStep: 5,
    spotPrice: 520.00,
    change: 4.10,
    changePct: 0.79,
    sector: 'US Technology ETF',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'DIA',
    name: 'SPDR Dow Jones Industrial Average ETF',
    exchange: 'NYSE ARCA',
    market: 'USA',
    lotSize: 100,
    tickSize: 0.01,
    strikeStep: 5,
    spotPrice: 445.00,
    change: 1.85,
    changePct: 0.42,
    sector: 'US Broad Market ETF',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'IWM',
    name: 'iShares Russell 2000 ETF',
    exchange: 'NYSE ARCA',
    market: 'USA',
    lotSize: 100,
    tickSize: 0.01,
    strikeStep: 2,
    spotPrice: 235.00,
    change: 1.20,
    changePct: 0.51,
    sector: 'US Small Cap ETF',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'NVDA',
    name: 'NVIDIA Corporation',
    exchange: 'NASDAQ',
    market: 'USA',
    lotSize: 100,
    tickSize: 0.01,
    strikeStep: 5,
    spotPrice: 142.50,
    change: 3.10,
    changePct: 2.22,
    sector: 'Semiconductors',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'AAPL',
    name: 'Apple Inc',
    exchange: 'NASDAQ',
    market: 'USA',
    lotSize: 100,
    tickSize: 0.01,
    strikeStep: 5,
    spotPrice: 232.80,
    change: -1.20,
    changePct: -0.51,
    sector: 'Consumer Electronics',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'MSFT',
    name: 'Microsoft Corporation',
    exchange: 'NASDAQ',
    market: 'USA',
    lotSize: 100,
    tickSize: 0.01,
    strikeStep: 5,
    spotPrice: 428.50,
    change: 4.85,
    changePct: 1.15,
    sector: 'Enterprise Software & Cloud',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'TSLA',
    name: 'Tesla Inc',
    exchange: 'NASDAQ',
    market: 'USA',
    lotSize: 100,
    tickSize: 0.01,
    strikeStep: 5,
    spotPrice: 260.40,
    change: 8.70,
    changePct: 3.45,
    sector: 'Automotive & AI',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'AMZN',
    name: 'Amazon.com Inc',
    exchange: 'NASDAQ',
    market: 'USA',
    lotSize: 100,
    tickSize: 0.01,
    strikeStep: 2.5,
    spotPrice: 188.60,
    change: 1.60,
    changePct: 0.85,
    sector: 'E-Commerce & Cloud Computing',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'GOOGL',
    name: 'Alphabet Inc',
    exchange: 'NASDAQ',
    market: 'USA',
    lotSize: 100,
    tickSize: 0.01,
    strikeStep: 2.5,
    spotPrice: 166.20,
    change: -2.10,
    changePct: -1.25,
    sector: 'Search & Digital Media',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'META',
    name: 'Meta Platforms Inc',
    exchange: 'NASDAQ',
    market: 'USA',
    lotSize: 100,
    tickSize: 0.01,
    strikeStep: 5,
    spotPrice: 595.00,
    change: 10.50,
    changePct: 1.80,
    sector: 'Social Media & AI',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'AMD',
    name: 'Advanced Micro Devices',
    exchange: 'NASDAQ',
    market: 'USA',
    lotSize: 100,
    tickSize: 0.01,
    strikeStep: 2.5,
    spotPrice: 156.30,
    change: -2.95,
    changePct: -1.85,
    sector: 'Semiconductors',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'NFLX',
    name: 'Netflix Inc',
    exchange: 'NASDAQ',
    market: 'USA',
    lotSize: 100,
    tickSize: 0.05,
    strikeStep: 10,
    spotPrice: 755.20,
    change: 4.90,
    changePct: 0.65,
    sector: 'Digital Entertainment',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'JPM',
    name: 'JPMorgan Chase & Co',
    exchange: 'NYSE',
    market: 'USA',
    lotSize: 100,
    tickSize: 0.01,
    strikeStep: 2.5,
    spotPrice: 222.40,
    change: -0.90,
    changePct: -0.40,
    sector: 'Investment Banking & Finance',
    expiries: [],
    currentExpiry: '',
  },

  // ── UAE & Middle East Derivatives ──
  {
    symbol: 'DFMGI',
    name: 'DFM General Index',
    exchange: 'DFM',
    market: 'UAE',
    lotSize: 50,
    tickSize: 0.1,
    strikeStep: 25,
    spotPrice: 4485.30,
    change: 18.90,
    changePct: 0.42,
    sector: 'UAE Broad Market',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'EMAAR',
    name: 'Emaar Properties PJSC',
    exchange: 'DFM',
    market: 'UAE',
    lotSize: 500,
    tickSize: 0.01,
    strikeStep: 0.1,
    spotPrice: 8.75,
    change: 0.12,
    changePct: 1.39,
    sector: 'Real Estate',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'FAB',
    name: 'First Abu Dhabi Bank PJSC',
    exchange: 'ADX',
    market: 'UAE',
    lotSize: 200,
    tickSize: 0.02,
    strikeStep: 0.2,
    spotPrice: 13.40,
    change: -0.10,
    changePct: -0.74,
    sector: 'Banking - UAE',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'DEWA',
    name: 'Dubai Electricity & Water Authority',
    exchange: 'DFM',
    market: 'UAE',
    lotSize: 1000,
    tickSize: 0.01,
    strikeStep: 0.05,
    spotPrice: 2.48,
    change: 0.01,
    changePct: 0.40,
    sector: 'Utilities & Infrastructure',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'ALDAR',
    name: 'Aldar Properties PJSC',
    exchange: 'ADX',
    market: 'UAE',
    lotSize: 500,
    tickSize: 0.01,
    strikeStep: 0.1,
    spotPrice: 6.85,
    change: 0.11,
    changePct: 1.63,
    sector: 'Real Estate & Development',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'AIRARABIA',
    name: 'Air Arabia PJSC',
    exchange: 'DFM',
    market: 'UAE',
    lotSize: 1000,
    tickSize: 0.01,
    strikeStep: 0.05,
    spotPrice: 2.92,
    change: -0.02,
    changePct: -0.68,
    sector: 'Aviation & Travel',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'ETISALAT',
    name: 'e& Emirates Telecommunications',
    exchange: 'ADX',
    market: 'UAE',
    lotSize: 200,
    tickSize: 0.02,
    strikeStep: 0.25,
    spotPrice: 18.20,
    change: 0.10,
    changePct: 0.55,
    sector: 'Telecommunications & Tech',
    expiries: [],
    currentExpiry: '',
  },
  {
    symbol: 'EMIRATESNBD',
    name: 'Emirates NBD Bank PJSC',
    exchange: 'DFM',
    market: 'UAE',
    lotSize: 200,
    tickSize: 0.02,
    strikeStep: 0.25,
    spotPrice: 19.50,
    change: -0.20,
    changePct: -1.02,
    sector: 'Banking & Financials',
    expiries: [],
    currentExpiry: '',
  },
];

/** Top Indian equity prices for realistic Zerodha Kite integration */
export { KNOWN_ZERODHA_PRICES } from '@/lib/screener/zerodhaStocks';

/** Calculates standard NSE strike intervals based on price tier */
export function calculateRealisticStrikeStep(spot: number): number {
  if (spot >= 25000) return 500;
  if (spot >= 10000) return 200;
  if (spot >= 5000) return 100;
  if (spot >= 2500) return 50;
  if (spot >= 1000) return 20;
  if (spot >= 500) return 10;
  if (spot >= 200) return 5;
  if (spot >= 100) return 2.5;
  if (spot >= 50) return 1;
  return 0.5;
}

/** Calculates standard NSE lot sizes aiming for ₹7.5 Lakhs contract value */
export function calculateRealisticLotSize(spot: number): number {
  const targetContractValue = 750000;
  if (spot <= 0) return 100;
  const rawLot = targetContractValue / spot;
  if (rawLot >= 5000) return Math.min(10000, Math.round(rawLot / 500) * 500);
  if (rawLot >= 2000) return Math.round(rawLot / 250) * 250;
  if (rawLot >= 1000) return Math.round(rawLot / 100) * 100;
  if (rawLot >= 500) return Math.round(rawLot / 50) * 50;
  if (rawLot >= 200) return Math.round(rawLot / 25) * 25;
  if (rawLot >= 100) return Math.round(rawLot / 25) * 25;
  if (rawLot >= 50) return Math.round(rawLot / 10) * 10;
  return Math.max(5, Math.round(rawLot / 5) * 5);
}

function getVerifiedSpotPrice(item: ZerodhaStockItem): number {
  if (item.lastPrice && item.lastPrice > 0) return item.lastPrice;
  const sym = item.symbol.toUpperCase();
  if (KNOWN_ZERODHA_PRICES[sym] && KNOWN_ZERODHA_PRICES[sym] > 0) {
    return KNOWN_ZERODHA_PRICES[sym];
  }
  // F9: Never fabricate hash-generated stock prices when no real/reference quote exists
  return 0;
}

function getVerifiedDailyChange(): { change: number; changePct: number } {
  // F9: Never fabricate hash-generated daily % changes
  return { change: 0, changePct: 0 };
}

const MONTH_NAMES_SHORT = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'] as const;

// Major NSE/BSE trading holidays (YYYY-MM-DD, IST). If an expiry falls on a holiday, shift back 1 trading day.
const INDIA_MARKET_HOLIDAYS = new Set<string>([
  '2026-01-26', '2026-03-03', '2026-03-26', '2026-03-31', '2026-04-03', '2026-04-14',
  '2026-05-01', '2026-05-28', '2026-06-26', '2026-09-14', '2026-10-02', '2026-10-20',
  '2026-11-10', '2026-11-24', '2026-12-25',
  '2027-01-26', '2027-03-22', '2027-03-26', '2027-04-14', '2027-05-01', '2027-10-02', '2027-12-25',
]);

function getIstParts(refDate: Date): { year: number; month: number; day: number; dow: number; hour: number; minute: number } {
  const istMs = refDate.getTime() + 5.5 * 60 * 60 * 1000;
  const d = new Date(istMs);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth(),
    day: d.getUTCDate(),
    dow: d.getUTCDay(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
  };
}

function formatExpiryDateUtc(y: number, m: number, d: number): string {
  return `${String(d).padStart(2, '0')} ${MONTH_NAMES_SHORT[m]} ${y}`;
}

function adjustForIndiaHoliday(year: number, month: number, day: number): { year: number; month: number; day: number } {
  const dt = new Date(Date.UTC(year, month, day));
  for (let guard = 0; guard < 7; guard++) {
    const y = dt.getUTCFullYear();
    const m = dt.getUTCMonth();
    const d = dt.getUTCDate();
    const dow = dt.getUTCDay();
    const iso = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (dow !== 0 && dow !== 6 && !INDIA_MARKET_HOLIDAYS.has(iso)) {
      return { year: y, month: m, day: d };
    }
    dt.setUTCDate(dt.getUTCDate() - 1);
  }
  return { year: dt.getUTCFullYear(), month: dt.getUTCMonth(), day: dt.getUTCDate() };
}

/**
 * Calculates the monthly expiry date for a given year and month in IST.
 * NSE shifted default expiries to Tuesday (2); BSE SENSEX/BANKEX use Thursday (4).
 */
export function calculateNSEMonthlyExpiryDate(year: number, month: number, targetDayOfWeek: number = 2): string {
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  for (let d = lastDay; d >= 1; d--) {
    const dt = new Date(Date.UTC(year, month, d));
    if (dt.getUTCDay() === targetDayOfWeek) {
      const adj = adjustForIndiaHoliday(year, month, d);
      return formatExpiryDateUtc(adj.year, adj.month, adj.day);
    }
  }
  const fallback = adjustForIndiaHoliday(year, month, lastDay);
  return formatExpiryDateUtc(fallback.year, fallback.month, fallback.day);
}

/**
 * Calculates the next upcoming weekly expiry date in IST relative to refDate.
 * NSE NIFTY weekly defaults to Tuesday (2); BSE SENSEX weekly uses Thursday (4).
 */
export function calculateNSEWeeklyExpiryDate(refDate: Date = new Date(), targetDayOfWeek: number = 2): string | null {
  const ist = getIstParts(refDate);
  const baseUtc = Date.UTC(ist.year, ist.month, ist.day);
  for (let i = 0; i < 14; i++) {
    const cand = new Date(baseUtc + i * 86_400_000);
    if (cand.getUTCDay() === targetDayOfWeek) {
      const adj = adjustForIndiaHoliday(cand.getUTCFullYear(), cand.getUTCMonth(), cand.getUTCDate());
      const expStr = formatExpiryDateUtc(adj.year, adj.month, adj.day);
      const expMs = Date.parse(`${expStr} 15:30:00 GMT+0530`);
      if (!Number.isNaN(expMs) && refDate.getTime() <= expMs) {
        return expStr;
      }
    }
  }
  return null;
}

/**
 * Calculates the standard US monthly expiry date (3rd Friday of the month per OCC / CBOE rules).
 */
export function calculateUSMonthlyExpiryDate(year: number, month: number): string {
  let fridayCount = 0;
  for (let d = 1; d <= 31; d++) {
    const dt = new Date(Date.UTC(year, month, d));
    if (dt.getUTCMonth() !== month) break;
    if (dt.getUTCDay() === 5) {
      fridayCount++;
      if (fridayCount === 3) {
        return formatExpiryDateUtc(year, month, d);
      }
    }
  }
  return formatExpiryDateUtc(year, month, 19);
}

/**
 * Calculates the next upcoming weekly Friday expiry date for US index options (SPX / NDX).
 */
export function calculateUSWeeklyExpiryDate(refDate: Date = new Date()): string | null {
  const estMs = refDate.getTime() - 5 * 60 * 60 * 1000;
  const est = new Date(estMs);
  const baseUtc = Date.UTC(est.getUTCFullYear(), est.getUTCMonth(), est.getUTCDate());
  for (let i = 0; i < 14; i++) {
    const cand = new Date(baseUtc + i * 86_400_000);
    if (cand.getUTCDay() === 5) {
      const expStr = formatExpiryDateUtc(cand.getUTCFullYear(), cand.getUTCMonth(), cand.getUTCDate());
      const expMs = Date.parse(`${expStr} 16:00:00 GMT-0500`);
      if (!Number.isNaN(expMs) && refDate.getTime() <= expMs) {
        return expStr;
      }
    }
  }
  return null;
}

/**
 * Automatically derives the dynamic 3-month contract cycle (Near, Next, Far)
 * and active weekly contract (for NIFTY 50, SENSEX, and SPX/NDX) based on current calendar date.
 * Fully automatic: rolls forward the moment a contract passes 15:30 IST / 16:00 EST on expiry day!
 */
export function getAutoExpiriesForInstrument(
  symbol: string,
  market: MarketType = 'INDIA',
  refDate: Date = new Date()
): { expiries: string[]; currentExpiry: string } {
  const normSym = symbol.toUpperCase();

  if (market === 'USA') {
    const isUSIndex = normSym === 'SPX' || normSym === 'NDX' || normSym === 'DJI';
    const est = new Date(refDate.getTime() - 5 * 60 * 60 * 1000);
    const curMonth = est.getUTCMonth();
    const curYear = est.getUTCFullYear();

    const nearExpiryStr = calculateUSMonthlyExpiryDate(curYear, curMonth);
    const nearExpiryTime = Date.parse(`${nearExpiryStr} 16:00:00 GMT-0500`);
    const hasExpired = !Number.isNaN(nearExpiryTime) && refDate.getTime() > nearExpiryTime;
    const startOffset = hasExpired ? 1 : 0;

    const monthlyExpiries: string[] = [];
    for (let i = 0; i < 3; i++) {
      const totalMonth = curMonth + startOffset + i;
      const y = curYear + Math.floor(totalMonth / 12);
      const m = totalMonth % 12;
      monthlyExpiries.push(calculateUSMonthlyExpiryDate(y, m));
    }

    if (isUSIndex) {
      const weeklyExp = calculateUSWeeklyExpiryDate(refDate);
      if (weeklyExp && weeklyExp !== monthlyExpiries[0]) {
        return {
          expiries: [weeklyExp, ...monthlyExpiries],
          currentExpiry: weeklyExp,
        };
      }
    }

    return {
      expiries: monthlyExpiries,
      currentExpiry: monthlyExpiries[0],
    };
  }

  if (market !== 'INDIA') {
    // Dynamic 3-month cycle (3rd Thursday) for UAE / other exchanges
    const curMonth = refDate.getUTCMonth();
    const curYear = refDate.getUTCFullYear();
    const monthlyExpiries: string[] = [];
    for (let i = 0; i < 3; i++) {
      const totalMonth = curMonth + i;
      const y = curYear + Math.floor(totalMonth / 12);
      const m = totalMonth % 12;
      const candidate = calculateUSMonthlyExpiryDate(y, m);
      const expMs = Date.parse(`${candidate} 14:00:00 GMT+0400`);
      if (i === 0 && !Number.isNaN(expMs) && refDate.getTime() > expMs) {
        const nextTotal = curMonth + 3;
        monthlyExpiries.push(calculateUSMonthlyExpiryDate(curYear + Math.floor(nextTotal / 12), nextTotal % 12));
      } else {
        monthlyExpiries.push(candidate);
      }
    }
    return {
      expiries: monthlyExpiries,
      currentExpiry: monthlyExpiries[0],
    };
  }

  const isBseIndex = normSym === 'SENSEX' || normSym === 'BANKEX';
  const targetDow = isBseIndex ? 4 : 2; // BSE = Thursday (4), NSE = Tuesday (2)
  const hasWeekly = normSym.includes('NIFTY 50') || normSym === 'NIFTY' || normSym === 'SENSEX';

  const ist = getIstParts(refDate);
  const currentMonth = ist.month;
  const currentYear = ist.year;

  const nearExpiryStr = calculateNSEMonthlyExpiryDate(currentYear, currentMonth, targetDow);
  const nearExpiryTime = Date.parse(`${nearExpiryStr} 15:30:00 GMT+0530`);
  const hasExpired = !Number.isNaN(nearExpiryTime) && refDate.getTime() > nearExpiryTime;
  const startOffset = hasExpired ? 1 : 0;

  const monthlyExpiries: string[] = [];
  for (let i = 0; i < 3; i++) {
    const totalMonth = currentMonth + startOffset + i;
    const y = currentYear + Math.floor(totalMonth / 12);
    const m = totalMonth % 12;
    monthlyExpiries.push(calculateNSEMonthlyExpiryDate(y, m, targetDow));
  }

  if (hasWeekly) {
    const weeklyExpiry = calculateNSEWeeklyExpiryDate(refDate, targetDow);
    if (weeklyExpiry && weeklyExpiry !== monthlyExpiries[0]) {
      return {
        expiries: [weeklyExpiry, ...monthlyExpiries],
        currentExpiry: weeklyExpiry,
      };
    }
  }

  return {
    expiries: monthlyExpiries,
    currentExpiry: monthlyExpiries[0],
  };
}

// Hydrate every curated instrument in SUPPORTED_FNO_INSTRUMENTS with live dynamic expiries
for (const inst of SUPPORTED_FNO_INSTRUMENTS) {
  const autoExp = getAutoExpiriesForInstrument(inst.symbol, inst.market);
  inst.expiries = autoExp.expiries;
  inst.currentExpiry = autoExp.currentExpiry;
}

/**
 * Official NSE/BSE F&O lot sizes for active index and heavyweight equity derivatives.
 * Used before falling back to heuristic estimation (which marks `lotSizeEstimated: true`).
 */
export const KNOWN_NSE_LOT_SIZES: Record<string, number> = {
  'NIFTY 50': 65,
  NIFTY: 65,
  BANKNIFTY: 30,
  FINNIFTY: 60,
  MIDCPNIFTY: 120,
  SENSEX: 20,
  BANKEX: 30,
  RELIANCE: 250,
  HDFCBANK: 550,
  TCS: 175,
  INFY: 400,
  ICICIBANK: 700,
  SBIN: 750,
  BHARTIARTL: 475,
  ITC: 1600,
  LT: 175,
  AXISBANK: 625,
  KOTAKBANK: 400,
  BAJFINANCE: 125,
  TATAMOTORS: 550,
  TATASTEEL: 5500,
  SUNPHARMA: 350,
  MARUTI: 50,
  HCLTECH: 350,
  'M&M': 350,
  NTPC: 1500,
  POWERGRID: 1800,
  ADANIENT: 300,
  BEL: 1900,
  HAL: 150,
  TITAN: 175,
  WIPRO: 3000,
  ONGC: 2250,
  COALINDIA: 1350,
  INDUSINDBK: 500,
  HINDALCO: 1400,
  JSWSTEEL: 675,
  BAJAJFINSV: 500,
  ASIANPAINT: 250,
  ULTRACEMCO: 50,
  TECHM: 600,
  DRREDDY: 625,
  CIPLA: 375,
  GRASIM: 250,
  BPCL: 1800,
  HEROMOTOCO: 150,
  EICHERMOT: 175,
  NESTLEIND: 250,
  BRITANNIA: 100,
  DIVISLAB: 100,
  APOLLOHOSP: 125,
  TRENT: 100,
  ZOMATO: 2000,
  SUZLON: 8000,
};

/** Returns all curated instruments with freshly computed IST/EST expiries (safe on long-running servers) */
export function getSupportedFnoInstruments(refDate: Date = new Date()): FnoInstrument[] {
  return SUPPORTED_FNO_INSTRUMENTS.map((inst) => {
    const autoExp = getAutoExpiriesForInstrument(inst.symbol, inst.market, refDate);
    return {
      ...inst,
      expiries: autoExp.expiries,
      currentExpiry: autoExp.currentExpiry,
    };
  });
}

/** Convert a Zerodha catalog stock into an FnoInstrument (F2/F9: known NSE lot lookup, no hash-fabricated spot prices) */
export function convertZerodhaToFnoInstrument(
  item: ZerodhaStockItem,
  livePrice?: number
): FnoInstrument {
  const sym = item.symbol.toUpperCase();
  const spot = livePrice && livePrice > 0 ? livePrice : getVerifiedSpotPrice(item);
  const feedUnavailable = spot <= 0;
  const strikeStep = spot > 0 ? calculateRealisticStrikeStep(spot) : 10;
  const knownLot = KNOWN_NSE_LOT_SIZES[sym];
  const lotSize = knownLot ?? (spot > 0 ? calculateRealisticLotSize(spot) : 100);
  const lotSizeEstimated = knownLot === undefined;
  const { change, changePct } = getVerifiedDailyChange();
  const autoExp = getAutoExpiriesForInstrument(sym, 'INDIA');

  return {
    symbol: sym,
    name: item.name || item.symbol,
    exchange: item.exchange || 'NSE',
    market: 'INDIA',
    lotSize,
    lotSizeEstimated,
    tickSize: 0.05,
    strikeStep,
    spotPrice: spot,
    change,
    changePct,
    sector: item.sector || 'Indian Equity',
    expiries: autoExp.expiries,
    currentExpiry: autoExp.currentExpiry,
    isZerodha: true,
    token: item.token,
    feedUnavailable,
  };
}

/** Lookup an instrument by symbol across curated list and 3,800+ Zerodha Kite catalog */
export function findFnoInstrument(symbol: string, marketHint?: MarketType): FnoInstrument {
  const withDynamicExpiries = (inst: FnoInstrument): FnoInstrument => {
    const autoExp = getAutoExpiriesForInstrument(inst.symbol, inst.market);
    return {
      ...inst,
      expiries: autoExp.expiries,
      currentExpiry: autoExp.currentExpiry,
    };
  };

  if (!symbol) return withDynamicExpiries(SUPPORTED_FNO_INSTRUMENTS[0]);
  const norm = symbol.trim().toUpperCase();

  // 1. Direct match in curated instruments
  const exact = SUPPORTED_FNO_INSTRUMENTS.find((i) => i.symbol.toUpperCase() === norm);
  if (exact) {
    return withDynamicExpiries(exact);
  }

  // 2. Dynamic USA equity/ETF construction when explicitly scoped to USA market
  if (marketHint === 'USA') {
    return withDynamicExpiries({
      symbol: norm,
      name: norm,
      exchange: 'NASDAQ',
      market: 'USA',
      lotSize: 100,
      tickSize: 0.01,
      strikeStep: 5,
      spotPrice: 0,
      feedUnavailable: true,
      change: 0,
      changePct: 0,
      sector: 'US Equity / ETF',
      expiries: [],
      currentExpiry: '',
    });
  }

  // 3. Direct Zerodha catalog lookup (prevents partial match collision where LTIM/LTTS matched LT)
  const zItem = findZerodhaStockBySymbol(norm);
  if (zItem) {
    return convertZerodhaToFnoInstrument(zItem);
  }

  // 3. Partial match in curated instruments
  const partial = SUPPORTED_FNO_INSTRUMENTS.find(
    (i) =>
      i.name.toUpperCase().includes(norm) ||
      (i.symbol.length >= 4 && norm.includes(i.symbol.toUpperCase()))
  );
  if (partial) {
    return withDynamicExpiries(partial);
  }

  return withDynamicExpiries(SUPPORTED_FNO_INSTRUMENTS[0]); // fallback to NIFTY 50
}

/**
 * Searches instruments scoped to active market.
 * For INDIA, seamlessly aggregates curated derivatives with 3,800+ Zerodha Kite NSE stocks.
 */
export function searchFnoInstruments(
  query: string,
  market: MarketType,
  limit: number = 50
): FnoInstrument[] {
  const q = (query || '').trim().toUpperCase();

  // Non-Indian markets: strictly return assets from that market with fresh expiries
  if (market !== 'INDIA') {
    const marketList = getSupportedFnoInstruments().filter((i) => i.market === market);
    if (!q) return marketList;
    return marketList.filter(
      (i) =>
        i.symbol.toUpperCase().includes(q) ||
        i.name.toUpperCase().includes(q) ||
        i.sector.toUpperCase().includes(q)
    );
  }

  // INDIA Market:
  const curatedIndia = getSupportedFnoInstruments().filter((i) => i.market === 'INDIA');
  const seenSymbols = new Set<string>();
  const results: FnoInstrument[] = [];

  // Match against curated list first
  const curatedMatches = q
    ? curatedIndia.filter(
        (i) =>
          i.symbol.toUpperCase().includes(q) ||
          i.name.toUpperCase().includes(q) ||
          i.sector.toUpperCase().includes(q)
      )
    : curatedIndia;

  for (const inst of curatedMatches) {
    seenSymbols.add(inst.symbol.toUpperCase());
    results.push(inst);
    if (results.length >= limit) return results;
  }

  // Aggregate with 3,800+ Zerodha Kite stocks
  const zerodhaMatches = searchZerodhaStocks(query, limit);
  for (const zItem of zerodhaMatches) {
    const sym = zItem.symbol.toUpperCase();
    if (!seenSymbols.has(sym)) {
      seenSymbols.add(sym);
      results.push(convertZerodhaToFnoInstrument(zItem));
      if (results.length >= limit) break;
    }
  }

  return results;
}

/**
 * Resolves the primary weekly and monthly expiries for an instrument
 */
export function getWeeklyAndMonthlyExpiries(expiries: string[]): { weeklyExpiry: string; monthlyExpiry: string } {
  if (!expiries || expiries.length === 0) {
    return { weeklyExpiry: '', monthlyExpiry: '' };
  }
  const weeklyExpiry = expiries[0];
  // When a weekly contract is prepended before the 3 monthly contracts, expiries has 4 entries and index 1 is the near monthly.
  const monthlyExpiry = expiries.length >= 4 ? expiries[1] : expiries[0];
  return { weeklyExpiry, monthlyExpiry };
}

/**
 * Determines whether a given calendar date (YYYY-MM-DD) falls inside US Daylight Saving Time
 * (2nd Sunday of March through 1st Sunday of November) for accurate 16:00 ET expiry timestamps.
 */
function isUsDstDate(year: number, monthIndex: number, day: number): boolean {
  if (monthIndex < 2 || monthIndex > 10) return false;
  if (monthIndex > 2 && monthIndex < 10) return true;
  if (monthIndex === 2) {
    // 2nd Sunday of March
    const firstDow = new Date(Date.UTC(year, 2, 1)).getUTCDay();
    const secondSunday = 1 + ((7 - firstDow) % 7) + 7;
    return day >= secondSunday;
  }
  // 1st Sunday of November
  const firstDow = new Date(Date.UTC(year, 10, 1)).getUTCDay();
  const firstSunday = 1 + ((7 - firstDow) % 7);
  return day < firstSunday;
}

/**
 * Deterministic helper to resolve exact fractional calendar days to expiry from an expiry date string
 * (e.g. '29 DEC 2026', '26 JAN 2027') using each market's true exchange close time:
 * - INDIA: 15:30 IST (UTC+05:30)
 * - USA:   16:00 ET  (UTC-04:00 EDT / UTC-05:00 EST)
 * - UAE:   15:00 GST (UTC+04:00)
 * Returns 0 for expired or unparseable strings (no silent hardcoded fallbacks).
 */
export function parseExpiryDaysToExpiry(
  expiry: string,
  referenceDate?: Date | number,
  market: 'INDIA' | 'USA' | 'UAE' | string = 'INDIA'
): number {
  if (!expiry) return 0;
  const clean = expiry.trim();
  const mkt = (market || 'INDIA').trim().toUpperCase();

  let parsedExpiry: number;
  if (clean.includes(':')) {
    parsedExpiry = Date.parse(clean);
  } else if (mkt === 'USA') {
    const base = Date.parse(`${clean} 12:00:00 UTC`);
    if (Number.isNaN(base)) return 0;
    const d = new Date(base);
    const offset = isUsDstDate(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
      ? 'GMT-0400'
      : 'GMT-0500';
    parsedExpiry = Date.parse(`${clean} 16:00:00 ${offset}`);
  } else if (mkt === 'UAE') {
    parsedExpiry = Date.parse(`${clean} 15:00:00 GMT+0400`);
  } else {
    parsedExpiry = Date.parse(`${clean} 15:30:00 GMT+0530`);
  }

  const refNow = referenceDate
    ? (typeof referenceDate === 'number' ? referenceDate : referenceDate.getTime())
    : Date.now();

  if (Number.isNaN(parsedExpiry)) {
    return 0;
  }
  const diffDays = (parsedExpiry - refNow) / (1000 * 60 * 60 * 24);
  if (diffDays <= 0) return 0;
  return Math.round(diffDays * 1_000_000) / 1_000_000;
}

/**
 * Generates an institutional-grade option chain around spot price.
 */
export function generateOptionChain(
  symbol: string,
  selectedExpiry?: string,
  liveSpot?: number,
  baseIvOverride?: number,
  liveChange?: number,
  marketHint?: MarketType
): OptionChainData {
  const inst = findFnoInstrument(symbol, marketHint);
  const hasLiveSpot = Boolean(liveSpot && liveSpot > 0);
  const spot = hasLiveSpot ? (liveSpot as number) : inst.spotPrice;
  const spotDailyChange =
    typeof liveChange === 'number' && Number.isFinite(liveChange) ? liveChange : inst.change;
  const expiry = selectedExpiry || inst.currentExpiry;
  const step =
    inst.feedUnavailable && hasLiveSpot
      ? spot < 20
        ? 0.5
        : spot < 50
          ? 1
          : spot < 150
            ? 2.5
            : spot < 500
              ? 5
              : 10
      : inst.strikeStep;
  const atmStrike = Math.round(spot / step) * step;

  const bsmParams = getBsmPricingParams(inst.symbol, inst.market);
  const hasLiveVixAnchor =
    typeof baseIvOverride === 'number' && Number.isFinite(baseIvOverride) && baseIvOverride > 0.05 && baseIvOverride < 1.5;
  const anchoredBaseIv = hasLiveVixAnchor
    ? Math.max(0.08, Math.min(0.8, baseIvOverride as number))
    : bsmParams.defaultBaseIv;
  const ivSurfaceSource = hasLiveVixAnchor ? 'LIVE_VIX_ANCHORED_SKEW' : 'PARAMETRIC_SKEW_MODEL';
  const daysToExpiry = parseExpiryDaysToExpiry(expiry, undefined, inst.market);
  const isExpired = daysToExpiry <= 0;
  const timestamp = new Date().toISOString();

  // F3 & F9: Do not synthesize an option chain for expired contracts or unavailable spot feeds
  if (isExpired || spot <= 0) {
    return {
      underlyingSymbol: inst.symbol,
      spotPrice: spot,
      expiry,
      expiries: inst.expiries,
      lotSize: inst.lotSize,
      strikes: [],
      totalCallOI: 0,
      totalPutOI: 0,
      totalCallVolume: 0,
      totalPutVolume: 0,
      pcr: null,
      maxPain: null,
      highestCallOIStrike: null,
      highestPutOIStrike: null,
      isExpired,
      timestamp,
      daysToExpiry: isExpired ? 0 : daysToExpiry,
      provenance: {
        spotSource: hasLiveSpot ? 'LIVE_OBSERVED' : 'CACHED_REFERENCE',
        chainSource: 'MODEL_SYNTHESIZED_BSM',
        ivSurfaceSource: 'PARAMETRIC_SKEW_MODEL',
        oiSource: 'PARAMETRIC_PROFILE',
        pricingModel: 'BLACK_SCHOLES_MERTON_EUROPEAN',
        riskFreeRate: bsmParams.riskFreeRate,
        dividendYield: bsmParams.dividendYield,
        calculationTimestamp: timestamp,
        disclaimer:
          spot <= 0
            ? 'Underlying spot feed unavailable; modelled chain not generated.'
            : 'Contract has expired; active option chain is unavailable.',
      },
    };
  }

  const timeYears = Math.max(1e-6, daysToExpiry / 365.0);

  // Universal Market-Regime & Basis Calibration (INDIA, USA, UAE — all indices, ETFs & stocks)
  const regimeCal = calibrateFnoRegime({
    symbol: inst.symbol,
    market: inst.market,
    spot,
    spotDailyChange,
    daysToExpiry,
    baseRiskFreeRate: bsmParams.riskFreeRate,
    baseDividendYield: bsmParams.dividendYield,
    baseIv: anchoredBaseIv,
    isIndex: bsmParams.isIndex,
    hasLiveVixAnchor,
  });

  // Generate 51 strikes around ATM (-25 to +25 steps) for deep market visibility across custom ranges
  const strikeCount = 25;
  const strikes: OptionChainStrikeRow[] = [];

  let totalCallOI = 0;
  let totalPutOI = 0;
  let totalCallVolume = 0;
  let totalPutVolume = 0;

  for (let i = -strikeCount; i <= strikeCount; i++) {
    const strike = Math.round((atmStrike + i * step) * 100) / 100;
    const isATM = strike === atmStrike;
    const moneyness = (strike - spot) / spot; // negative = strike below spot

    let callLtp: number;
    let putLtp: number;
    let callIV: number;
    let putIV: number;
    let callGreeks: Greeks;
    let putGreeks: Greeks;
    let callOI = 0;
    let putOI = 0;
    let callChgOI = 0;
    let putChgOI = 0;
    let callVol = 0;
    let putVol = 0;
    let callSpread = 0.05;
    let putSpread = 0.05;

    if (isExpired) {
      // Historical/expired contract settled at intrinsic value; liquidity is restricted
      callLtp = Math.max(0, Math.round((spot - strike) * 20) / 20);
      putLtp = Math.max(0, Math.round((strike - spot) * 20) / 20);
      callIV = 0;
      putIV = 0;
      callGreeks = {
        delta: strike < spot ? 1 : 0,
        gamma: 0,
        theta: 0,
        vega: 0,
        rho: 0,
        vanna: 0,
        charm: 0,
        vomma: 0,
        speed: 0,
        zomma: 0,
        color: 0,
      };
      putGreeks = {
        delta: strike > spot ? -1 : 0,
        gamma: 0,
        theta: 0,
        vega: 0,
        rho: 0,
        vanna: 0,
        charm: 0,
        vomma: 0,
        speed: 0,
        zomma: 0,
        color: 0,
      };
      callSpread = 0;
      putSpread = 0;
    } else {
      // Modelled volatility smile / skew anchored to regime-calibrated IV (VIX term-structure +
      // intraday move regime) with 1/sqrt(T) OTM skew steepening and asymmetric regime smirk.
      const baseIV = regimeCal.calibratedBaseIv;
      const termScale = Math.min(2.2, Math.max(0.75, 1 / Math.sqrt(Math.max(0.02, timeYears * 12))));
      const skew = -moneyness * 0.12 * termScale; // positive for lower strikes (OTM puts)
      const smile = moneyness * moneyness * 0.45 * termScale;
      callIV = Math.max(0.08, baseIV + skew * 0.5 * regimeCal.callSkewMultiplier + smile);
      putIV = Math.max(0.08, baseIV + skew * 1.2 * regimeCal.putSkewMultiplier + smile);

      // Theoretical prices under Generalized BSM (European) or CRR (American US equities/ETFs)
      const callLtpRaw = calculateBSPrice('CE', {
        spot,
        strike,
        timeYears,
        rate: regimeCal.effectiveRate,
        dividendYield: regimeCal.effectiveDividendYield,
        volatility: callIV,
        exerciseStyle: bsmParams.exerciseStyle,
      });
      const putLtpRaw = calculateBSPrice('PE', {
        spot,
        strike,
        timeYears,
        rate: regimeCal.effectiveRate,
        dividendYield: regimeCal.effectiveDividendYield,
        volatility: putIV,
        exerciseStyle: bsmParams.exerciseStyle,
      });

      callLtp = Math.max(0.05, Math.round(callLtpRaw * 20) / 20);
      putLtp = Math.max(0.05, Math.round(putLtpRaw * 20) / 20);

      // Greeks under Generalized BSM (European) or CRR finite-diff (American)
      callGreeks = calculateBSGreeks('CE', {
        spot,
        strike,
        timeYears,
        rate: regimeCal.effectiveRate,
        dividendYield: regimeCal.effectiveDividendYield,
        volatility: callIV,
        exerciseStyle: bsmParams.exerciseStyle,
      });
      putGreeks = calculateBSGreeks('PE', {
        spot,
        strike,
        timeYears,
        rate: regimeCal.effectiveRate,
        dividendYield: regimeCal.effectiveDividendYield,
        volatility: putIV,
        exerciseStyle: bsmParams.exerciseStyle,
      });

      // Realistic OI distribution: Higher concentration near round ATM/OTM strikes
      const strikeRoundFactor = strike % (step * 2) === 0 ? 1.4 : 1.0;
      const distFromAtm = Math.abs(i);
      const decayFactor = Math.exp(-0.15 * distFromAtm);

      // Differentiate Weekly vs Monthly OI volume & structure
      const isMonthly = daysToExpiry > 14;
      const oiScale = isMonthly ? 2.6 : 1.0;

      // Call OI peaks at resistance (OTM Calls: strike > spot)
      const callOIWeight = isMonthly ? (i >= 1 ? 1.35 : 0.65) : (i >= 1 ? 1.25 : 0.65);
      callOI = Math.round((120000 * oiScale * decayFactor * strikeRoundFactor * callOIWeight) / 100) * 100;
      callChgOI = Math.round((callOI * 0.08 * (i >= 0 ? 1 : -0.5)) / 50) * 50;
      callVol = Math.round(callOI * (isMonthly ? 0.35 : 0.45));

      // Put OI peaks at support (OTM Puts: strike < spot)
      const putOIWeight = isMonthly ? (i <= -1 ? 1.4 : 0.55) : (i <= -1 ? 1.3 : 0.55);
      putOI = Math.round((140000 * oiScale * decayFactor * strikeRoundFactor * putOIWeight) / 100) * 100;
      putChgOI = Math.round((putOI * 0.07 * (i <= 0 ? 1 : -0.4)) / 50) * 50;
      putVol = Math.round(putOI * (isMonthly ? 0.32 : 0.42));

      callSpread = Math.max(0.05, Math.round(callLtp * 0.005 * 20) / 20);
      putSpread = Math.max(0.05, Math.round(putLtp * 0.005 * 20) / 20);
    }

    // Compute accurate 1-day option price change via full BSM/CRR revaluation from previous close
    // (captures Delta, Gamma convexity, and 1-day Theta decay accurately on large spot moves)
    const prevSpot = spot - spotDailyChange;
    let callDayChange = Math.round(spotDailyChange * callGreeks.delta * 100) / 100;
    let putDayChange = Math.round(spotDailyChange * putGreeks.delta * 100) / 100;
    if (prevSpot > 0 && timeYears > 1e-9) {
      const prevTimeYears = timeYears + 1 / 365.0;
      const prevCall = calculateBSPrice('CE', {
        spot: prevSpot,
        strike,
        timeYears: prevTimeYears,
        rate: bsmParams.riskFreeRate,
        dividendYield: bsmParams.dividendYield,
        volatility: callIV,
        exerciseStyle: bsmParams.exerciseStyle,
      });
      const prevPut = calculateBSPrice('PE', {
        spot: prevSpot,
        strike,
        timeYears: prevTimeYears,
        rate: bsmParams.riskFreeRate,
        dividendYield: bsmParams.dividendYield,
        volatility: putIV,
        exerciseStyle: bsmParams.exerciseStyle,
      });
      callDayChange = Math.round((callLtp - Math.max(0.05, prevCall)) * 100) / 100;
      putDayChange = Math.round((putLtp - Math.max(0.05, prevPut)) * 100) / 100;
    }

    const callContract: OptionContract = {
      strike,
      type: 'CE',
      symbol: `${inst.symbol} ${expiry} ${strike} CE`,
      ltp: callLtp,
      change: callDayChange,
      changePct: Math.round((callDayChange / Math.max(1, callLtp - callDayChange)) * 10000) / 100,
      bid: Math.max(0.05, Math.round((callLtp - callSpread) * 20) / 20),
      ask: Math.round((callLtp + callSpread) * 20) / 20,
      bidQty: Math.round(callVol * 0.02) * inst.lotSize,
      askQty: Math.round(callVol * 0.02) * inst.lotSize,
      volume: callVol,
      openInterest: callOI,
      changeInOI: callChgOI,
      impliedVolatility: Math.round(callIV * 1000) / 10,
      greeks: callGreeks,
      isITM: strike < spot,
      isATM,
      isOTM: strike > spot,
    };

    const putContract: OptionContract = {
      strike,
      type: 'PE',
      symbol: `${inst.symbol} ${expiry} ${strike} PE`,
      ltp: putLtp,
      change: putDayChange,
      changePct: Math.round((putDayChange / Math.max(1, putLtp - putDayChange)) * 10000) / 100,
      bid: Math.max(0.05, Math.round((putLtp - putSpread) * 20) / 20),
      ask: Math.round((putLtp + putSpread) * 20) / 20,
      bidQty: Math.round(putVol * 0.02) * inst.lotSize,
      askQty: Math.round(putVol * 0.02) * inst.lotSize,
      volume: putVol,
      openInterest: putOI,
      changeInOI: putChgOI,
      impliedVolatility: Math.round(putIV * 1000) / 10,
      greeks: putGreeks,
      isITM: strike > spot,
      isATM,
      isOTM: strike < spot,
    };

    // F4: Accumulate total Call/Put OI and Volume across all strikes
    totalCallOI += callOI;
    totalPutOI += putOI;
    totalCallVolume += callVol;
    totalPutVolume += putVol;

    strikes.push({
      strike,
      call: callContract,
      put: putContract,
      isATM,
    });
  }

  // F3 & F4: Null-safe Put-Call Ratio, Max Pain, and OI walls when OI is zero
  const hasOI = totalCallOI + totalPutOI > 0;
  const pcr: number | null = totalCallOI > 0 ? Math.round((totalPutOI / totalCallOI) * 100) / 100 : null;

  // Max Pain Calculation: Strike where total payout to buyers is minimized
  let maxPainStrike: number | null = null;
  if (hasOI) {
    let minTotalLoss = Infinity;
    maxPainStrike = atmStrike;
    for (const candidate of strikes) {
      const k = candidate.strike;
      let totalLoss = 0;
      for (const s of strikes) {
        if (k > s.strike) {
          totalLoss += (k - s.strike) * s.call.openInterest;
        }
        if (k < s.strike) {
          totalLoss += (s.strike - k) * s.put.openInterest;
        }
      }
      if (totalLoss < minTotalLoss) {
        minTotalLoss = totalLoss;
        maxPainStrike = k;
      }
    }
  }

  // Support & Resistance (OI Magnets)
  let highestCallOI = 0;
  let highestCallStrike: number | null = null;
  let highestPutOI = 0;
  let highestPutStrike: number | null = null;

  for (const s of strikes) {
    if (s.call.openInterest > highestCallOI) {
      highestCallOI = s.call.openInterest;
      highestCallStrike = s.strike;
    }
    if (s.put.openInterest > highestPutOI) {
      highestPutOI = s.put.openInterest;
      highestPutStrike = s.strike;
    }
  }

  return {
    underlyingSymbol: inst.symbol,
    spotPrice: spot,
    expiry,
    expiries: inst.expiries,
    lotSize: inst.lotSize,
    strikes,
    totalCallOI,
    totalPutOI,
    totalCallVolume,
    totalPutVolume,
    pcr,
    maxPain: maxPainStrike,
    highestCallOIStrike: highestCallStrike,
    highestPutOIStrike: highestPutStrike,
    timestamp,
    daysToExpiry,
    provenance: {
      spotSource: hasLiveSpot ? 'LIVE_OBSERVED' : 'CACHED_REFERENCE',
      chainSource: 'MODEL_SYNTHESIZED_BSM',
      ivSurfaceSource,
      oiSource: 'PARAMETRIC_PROFILE',
      pricingModel: 'BLACK_SCHOLES_MERTON_EUROPEAN',
      riskFreeRate: bsmParams.riskFreeRate,
      dividendYield: bsmParams.dividendYield,
      calculationTimestamp: timestamp,
      disclaimer:
        'Modelled analytics only: option strikes, IV skew, and OI profiles are synthesized around the reference spot via Generalized Black-Scholes-Merton. Not exchange-verified market depth or investment advice.',
    },
  };
}

/**
 * Futures Term Structure for an instrument (Theoretical Cost-of-Carry Model: F = S * e^((r - q) * T))
 */
export function getFuturesTermStructure(
  symbol: string,
  liveSpot?: number,
  liveChange?: number,
  liveChangePct?: number,
  marketHint?: MarketType
): FuturesTermStructure {
  const inst = findFnoInstrument(symbol, marketHint);
  const spot = liveSpot && liveSpot > 0 ? liveSpot : inst.spotPrice;
  const change = liveChange !== undefined ? liveChange : inst.change;
  const changePct = liveChangePct !== undefined ? liveChangePct : inst.changePct;
  const spotRatio = inst.spotPrice > 0 ? spot / inst.spotPrice : 1;
  const oiMultiplier = 1 + (changePct / 100) * 1.5;

  // Use the 3 active monthly expiries (skip weekly if 4 expiries are returned)
  const monthlyExpiries = inst.expiries.length >= 4 ? inst.expiries.slice(1, 4) : inst.expiries.slice(0, 3);
  const { riskFreeRate, dividendYield } = getBsmPricingParams(inst.symbol, inst.market);

  const baseOi = [11450000, 3280000, 1420000];
  const baseChgOi = [345000, 182000, 45000];
  const baseVol = [4890000, 1240000, 410000];

  const contracts: FutureContract[] = monthlyExpiries.map((exp, idx) => {
    const daysToExpiry = Math.max(1 / 24, parseExpiryDaysToExpiry(exp, undefined, inst.market));
    const T = daysToExpiry / 365.0;
    const theoreticalF = spot * Math.exp((riskFreeRate - dividendYield) * T);
    const ltp = Math.round(theoreticalF * 20) / 20;
    const basis = Math.round((ltp - spot) * 100) / 100;
    const annualizedCarryPct =
      spot > 0 ? Math.round(((ltp - spot) / spot) * (365 / daysToExpiry) * 100 * 100) / 100 : 0;

    return {
      expiry: exp,
      ltp,
      change: Math.round(change * (1 + idx * 0.02) * 100) / 100,
      changePct: Math.round((changePct + idx * 0.04) * 100) / 100,
      openInterest: Math.round((baseOi[idx] ?? 1000000) * (idx === 0 ? oiMultiplier : 1)),
      changeInOI: Math.round((baseChgOi[idx] ?? 40000) * (idx === 0 ? oiMultiplier * spotRatio : 1)),
      volume: Math.round((baseVol[idx] ?? 300000) * (idx === 0 ? 1 + Math.abs(changePct) * 0.08 : 1)),
      basis,
      vwap: Math.round((spot + basis * 0.85) * 20) / 20,
      daysToExpiry,
      annualizedCarryPct,
      isTheoretical: true,
    };
  });

  return {
    underlyingSymbol: inst.symbol,
    spotPrice: spot,
    contracts,
    isTheoretical: true,
  };
}

/**
 * 4-Quadrant Institutional Buildup Universe Scanner Data.
 */
const INDIA_BUILDUP: BuildupRecord[] = [
  {
    symbol: 'INFY',
    name: 'Infosys Ltd',
    spotPrice: 1161.20,
    priceChangePct: 2.14,
    openInterest: 24500000,
    oiChangePct: 8.45,
    volume: 18200000,
    buildupType: 'LONG_BUILDUP',
    sentiment: 'Strong Bullish',
    sector: 'IT',
    lotSize: 400,
  },
  {
    symbol: 'TCS',
    name: 'Tata Consultancy Services',
    spotPrice: 2465.00,
    priceChangePct: 1.59,
    openInterest: 14200000,
    oiChangePct: 6.20,
    volume: 9400000,
    buildupType: 'LONG_BUILDUP',
    sentiment: 'Strong Bullish',
    sector: 'IT',
    lotSize: 175,
  },
  {
    symbol: 'LT',
    name: 'Larsen & Toubro Ltd',
    spotPrice: 3620.00,
    priceChangePct: 1.17,
    openInterest: 8400000,
    oiChangePct: 5.80,
    volume: 4500000,
    buildupType: 'LONG_BUILDUP',
    sentiment: 'Strong Bullish',
    sector: 'Capital Goods',
    lotSize: 175,
  },
  {
    symbol: 'BHARTIARTL',
    name: 'Bharti Airtel Ltd',
    spotPrice: 1690.50,
    priceChangePct: 1.09,
    openInterest: 18900000,
    oiChangePct: 4.70,
    volume: 8200000,
    buildupType: 'LONG_BUILDUP',
    sentiment: 'Strong Bullish',
    sector: 'Telecom',
    lotSize: 475,
  },
  {
    symbol: 'TITAN',
    name: 'Titan Company Ltd',
    spotPrice: 3480.00,
    priceChangePct: 2.10,
    openInterest: 6400000,
    oiChangePct: 5.12,
    volume: 3800000,
    buildupType: 'LONG_BUILDUP',
    sentiment: 'Strong Bullish',
    sector: 'Consumer',
    lotSize: 175,
  },
  {
    symbol: 'TATAMOTORS',
    name: 'Tata Motors Ltd',
    spotPrice: 283.70,
    priceChangePct: -1.17,
    openInterest: 42100000,
    oiChangePct: 9.30,
    volume: 24500000,
    buildupType: 'SHORT_BUILDUP',
    sentiment: 'Strong Bearish',
    sector: 'Automobile',
    lotSize: 1425,
  },
  {
    symbol: 'RELIANCE',
    name: 'Reliance Industries Ltd',
    spotPrice: 1211.20,
    priceChangePct: -1.01,
    openInterest: 38500000,
    oiChangePct: 6.80,
    volume: 16800000,
    buildupType: 'SHORT_BUILDUP',
    sentiment: 'Strong Bearish',
    sector: 'Energy',
    lotSize: 250,
  },
  {
    symbol: 'SBIN',
    name: 'State Bank of India',
    spotPrice: 865.40,
    priceChangePct: -0.53,
    openInterest: 29800000,
    oiChangePct: 4.25,
    volume: 14200000,
    buildupType: 'SHORT_BUILDUP',
    sentiment: 'Strong Bearish',
    sector: 'Banking',
    lotSize: 750,
  },
  {
    symbol: 'HDFCBANK',
    name: 'HDFC Bank Ltd',
    spotPrice: 728.85,
    priceChangePct: 0.58,
    openInterest: 48900000,
    oiChangePct: -3.85,
    volume: 22400000,
    buildupType: 'SHORT_COVERING',
    sentiment: 'Moderate Bullish',
    sector: 'Banking',
    lotSize: 550,
  },
  {
    symbol: 'KOTAKBANK',
    name: 'Kotak Mahindra Bank',
    spotPrice: 1780.20,
    priceChangePct: 0.47,
    openInterest: 16200000,
    oiChangePct: -4.10,
    volume: 6800000,
    buildupType: 'SHORT_COVERING',
    sentiment: 'Moderate Bullish',
    sector: 'Banking',
    lotSize: 400,
  },
  {
    symbol: 'ICICIBANK',
    name: 'ICICI Bank Ltd',
    spotPrice: 1383.00,
    priceChangePct: -0.46,
    openInterest: 31200000,
    oiChangePct: -5.20,
    volume: 11200000,
    buildupType: 'LONG_UNWINDING',
    sentiment: 'Weakening',
    sector: 'Banking',
    lotSize: 700,
  },
  {
    symbol: 'BAJFINANCE',
    name: 'Bajaj Finance Ltd',
    spotPrice: 7120.40,
    priceChangePct: -0.45,
    openInterest: 7900000,
    oiChangePct: -3.40,
    volume: 3200000,
    buildupType: 'LONG_UNWINDING',
    sentiment: 'Weakening',
    sector: 'Financial Services',
    lotSize: 125,
  },
];

const USA_BUILDUP: BuildupRecord[] = [
  {
    symbol: 'NVDA',
    name: 'NVIDIA Corporation',
    spotPrice: 142.50,
    priceChangePct: 2.22,
    openInterest: 4850000,
    oiChangePct: 7.80,
    volume: 8200000,
    buildupType: 'LONG_BUILDUP',
    sentiment: 'Strong Bullish',
    sector: 'Semiconductors',
    lotSize: 100,
  },
  {
    symbol: 'TSLA',
    name: 'Tesla Inc',
    spotPrice: 260.40,
    priceChangePct: 3.45,
    openInterest: 5400000,
    oiChangePct: 9.10,
    volume: 9800000,
    buildupType: 'LONG_BUILDUP',
    sentiment: 'Strong Bullish',
    sector: 'Automotive & AI',
    lotSize: 100,
  },
  {
    symbol: 'MSFT',
    name: 'Microsoft Corporation',
    spotPrice: 428.50,
    priceChangePct: 1.15,
    openInterest: 2900000,
    oiChangePct: 5.40,
    volume: 3800000,
    buildupType: 'LONG_BUILDUP',
    sentiment: 'Strong Bullish',
    sector: 'Enterprise Cloud',
    lotSize: 100,
  },
  {
    symbol: 'SPX',
    name: 'S&P 500 Index',
    spotPrice: 7650.00,
    priceChangePct: -1.34,
    openInterest: 11450000,
    oiChangePct: 3.10,
    volume: 4890000,
    buildupType: 'SHORT_BUILDUP',
    sentiment: 'Strong Bearish',
    sector: 'US Broad Market',
    lotSize: 100,
  },
  {
    symbol: 'AAPL',
    name: 'Apple Inc',
    spotPrice: 232.80,
    priceChangePct: -0.51,
    openInterest: 3200000,
    oiChangePct: 4.20,
    volume: 4100000,
    buildupType: 'SHORT_BUILDUP',
    sentiment: 'Strong Bearish',
    sector: 'Consumer Electronics',
    lotSize: 100,
  },
  {
    symbol: 'GOOGL',
    name: 'Alphabet Inc',
    spotPrice: 166.20,
    priceChangePct: -1.25,
    openInterest: 2100000,
    oiChangePct: 3.80,
    volume: 2900000,
    buildupType: 'SHORT_BUILDUP',
    sentiment: 'Strong Bearish',
    sector: 'Internet & Search',
    lotSize: 100,
  },
  {
    symbol: 'AMZN',
    name: 'Amazon.com Inc',
    spotPrice: 188.60,
    priceChangePct: 0.85,
    openInterest: 2600000,
    oiChangePct: -3.20,
    volume: 3200000,
    buildupType: 'SHORT_COVERING',
    sentiment: 'Moderate Bullish',
    sector: 'E-Commerce / Cloud',
    lotSize: 100,
  },
  {
    symbol: 'META',
    name: 'Meta Platforms Inc',
    spotPrice: 595.00,
    priceChangePct: 1.80,
    openInterest: 1950000,
    oiChangePct: -4.50,
    volume: 2700000,
    buildupType: 'SHORT_COVERING',
    sentiment: 'Moderate Bullish',
    sector: 'Social Media / AI',
    lotSize: 100,
  },
  {
    symbol: 'AMD',
    name: 'Advanced Micro Devices',
    spotPrice: 156.30,
    priceChangePct: -1.85,
    openInterest: 3100000,
    oiChangePct: -5.80,
    volume: 4200000,
    buildupType: 'LONG_UNWINDING',
    sentiment: 'Weakening',
    sector: 'Semiconductors',
    lotSize: 100,
  },
  {
    symbol: 'JPM',
    name: 'JPMorgan Chase & Co',
    spotPrice: 222.40,
    priceChangePct: -0.40,
    openInterest: 1800000,
    oiChangePct: -2.80,
    volume: 2100000,
    buildupType: 'LONG_UNWINDING',
    sentiment: 'Weakening',
    sector: 'Investment Banking',
    lotSize: 100,
  },
];

const UAE_BUILDUP: BuildupRecord[] = [
  {
    symbol: 'DFMGI',
    name: 'DFM General Index',
    spotPrice: 4485.30,
    priceChangePct: 0.42,
    openInterest: 480000,
    oiChangePct: 3.40,
    volume: 620000,
    buildupType: 'LONG_BUILDUP',
    sentiment: 'Strong Bullish',
    sector: 'Broad Market Index',
    lotSize: 50,
  },
  {
    symbol: 'EMAAR',
    name: 'Emaar Properties PJSC',
    spotPrice: 8.75,
    priceChangePct: 1.39,
    openInterest: 12500000,
    oiChangePct: 6.20,
    volume: 8400000,
    buildupType: 'LONG_BUILDUP',
    sentiment: 'Strong Bullish',
    sector: 'Real Estate',
    lotSize: 500,
  },
  {
    symbol: 'ALDAR',
    name: 'Aldar Properties PJSC',
    spotPrice: 6.85,
    priceChangePct: 1.63,
    openInterest: 9400000,
    oiChangePct: 4.80,
    volume: 5100000,
    buildupType: 'LONG_BUILDUP',
    sentiment: 'Strong Bullish',
    sector: 'Real Estate',
    lotSize: 500,
  },
  {
    symbol: 'FAB',
    name: 'First Abu Dhabi Bank PJSC',
    spotPrice: 13.40,
    priceChangePct: -0.74,
    openInterest: 6800000,
    oiChangePct: 4.10,
    volume: 3900000,
    buildupType: 'SHORT_BUILDUP',
    sentiment: 'Strong Bearish',
    sector: 'Banking',
    lotSize: 200,
  },
  {
    symbol: 'EMIRATESNBD',
    name: 'Emirates NBD Bank PJSC',
    spotPrice: 19.50,
    priceChangePct: -1.02,
    openInterest: 3800000,
    oiChangePct: 5.60,
    volume: 2800000,
    buildupType: 'SHORT_BUILDUP',
    sentiment: 'Strong Bearish',
    sector: 'Banking',
    lotSize: 200,
  },
  {
    symbol: 'DEWA',
    name: 'Dubai Electricity & Water Authority',
    spotPrice: 2.48,
    priceChangePct: 0.40,
    openInterest: 14200000,
    oiChangePct: -2.80,
    volume: 7200000,
    buildupType: 'SHORT_COVERING',
    sentiment: 'Moderate Bullish',
    sector: 'Utilities',
    lotSize: 1000,
  },
  {
    symbol: 'ETISALAT',
    name: 'e& Emirates Telecommunications',
    spotPrice: 18.20,
    priceChangePct: 0.55,
    openInterest: 4200000,
    oiChangePct: -3.10,
    volume: 2200000,
    buildupType: 'SHORT_COVERING',
    sentiment: 'Moderate Bullish',
    sector: 'Telecom',
    lotSize: 200,
  },
  {
    symbol: 'AIRARABIA',
    name: 'Air Arabia PJSC',
    spotPrice: 2.92,
    priceChangePct: -0.68,
    openInterest: 5800000,
    oiChangePct: -4.20,
    volume: 3100000,
    buildupType: 'LONG_UNWINDING',
    sentiment: 'Weakening',
    sector: 'Aviation',
    lotSize: 1000,
  },
];

export function getBuildupScannerData(market: MarketType = 'INDIA'): BuildupRecord[] {
  if (market === 'USA') return USA_BUILDUP;
  if (market === 'UAE') return UAE_BUILDUP;
  return INDIA_BUILDUP.map((r) => {
    const vq = VERIFIED_PRICES_MAP?.[r.symbol];
    if (!vq || !(vq.price > 0)) return r;
    const prev = vq.prev > 0 ? vq.prev : vq.price;
    const pct = prev > 0 && vq.price !== prev ? +(((vq.price - prev) / prev) * 100).toFixed(2) : r.priceChangePct;
    return {
      ...r,
      spotPrice: vq.price,
      priceChangePct: pct,
    };
  });
}

/**
 * Classifies market regime based on PCR and Option Chain volatility
 */
export function classifyMarketRegime(
  pcr: number,
  iv: number,
  chain: OptionChainData
): {
  regime: MarketRegimeType;
  title: string;
  bias: string;
  rationale: string;
} {
  const inst = findFnoInstrument(chain.underlyingSymbol);
  const curr = inst.market === 'USA' ? '$' : inst.market === 'UAE' ? 'AED ' : '₹';

  if (iv > 24.0) {
    return {
      regime: 'VOLATILITY_EXPANSION',
      title: 'High Volatility Expansion',
      bias: 'Non-Directional / Long Vol',
      rationale:
        'Elevated implied volatility suggests strong pricing for option writing risk. Straddles and Strangles reflect event-driven expansion.',
    };
  }

  if (pcr == null) {
    return {
      regime: 'RANGE_BOUND',
      title: 'OI Unavailable',
      bias: 'Neutral (Insufficient OI)',
      rationale: 'Open interest data is unavailable or the selected contract has expired.',
    };
  }

  if (pcr > 1.25) {
    return {
      regime: 'TRENDING_UP',
      title: 'Modelled Put-Heavy Skew',
      bias: 'Put-Weighted (Modelled)',
      rationale:
        `Modelled PCR is ${pcr.toFixed(2)} with highest modelled put OI concentration at ${chain.highestPutOIStrike != null ? `${curr}${chain.highestPutOIStrike}` : '—'} (analytical observation only, not a trade recommendation).`,
    };
  }

  if (pcr < 0.75) {
    return {
      regime: 'TRENDING_DOWN',
      title: 'Modelled Call-Heavy Skew',
      bias: 'Call-Weighted (Modelled)',
      rationale:
        `Modelled PCR is ${pcr.toFixed(2)} with highest modelled call OI concentration at ${chain.highestCallOIStrike != null ? `${curr}${chain.highestCallOIStrike}` : '—'} (analytical observation only, not a trade recommendation).`,
    };
  }

  return {
    regime: 'RANGE_BOUND',
    title: 'Modelled Balanced Distribution',
    bias: 'Neutral / Balanced (Modelled)',
    rationale:
      `Modelled PCR is ${pcr.toFixed(2)} with modelled Max Pain near ${chain.maxPain != null ? `${curr}${chain.maxPain}` : '—'} (analytical observation only, not a trade recommendation).`,
  };
}
