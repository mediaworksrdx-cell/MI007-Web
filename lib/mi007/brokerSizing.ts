// ─── Broker-Style Position Sizing & Buy/Sell Order Ticket Helper ──────────────
// Computes live, reactive broker-style Quantity (with NSE F&O lot-size info),
// Buy Price, Sell Price, Stop Loss, Order Value, Max Risk, and Projected Profit
// across all MI-007 modules (Golden Flow, SMC, Orderflow, Fibo Extn, & Screener).

export interface InstrumentBrokerSpec {
  currency: '₹' | '$' | 'AED ';
  market: 'INDIA' | 'USA' | 'UAE' | 'CRYPTO' | 'FOREX';
  lotSize: number;
  isDerivativeLot: boolean;
  defaultCapital: number;
  decimals: number;
}

const KNOWN_INDEX_LOTS: Record<string, number> = {
  NIFTY: 65,
  'NIFTY 50': 65,
  '^NSEI': 65,
  BANKNIFTY: 30,
  'NIFTY BANK': 30,
  '^NSEBANK': 30,
  FINNIFTY: 60,
  MIDCPNIFTY: 120,
  NIFTYNXT50: 25,
  SENSEX: 20,
  '^BSESN': 20,
  BANKEX: 30,
};

const US_OR_GLOBAL_SUFFIXES = ['USDT', 'USD', 'BTC', 'ETH', '=F', '=X'];
const KNOWN_UAE_SYMBOLS = new Set([
  'EMAAR', 'FAB', 'ADNOCDIST', 'ALDAR', 'ETISALAT', 'EAND', 'DEWA', 'DFM', 'DIB', 'ENBD', 'SALIK', 'TAQA', 'ADCB', 'MULTIPLY', 'BOROUGE',
]);
const KNOWN_US_SYMBOLS = new Set([
  'AAPL', 'MSFT', 'NVDA', 'GOOGL', 'GOOG', 'AMZN', 'META', 'TSLA', 'NFLX', 'AMD', 'INTC', 'SPY', 'QQQ', 'DIA', 'IWM', 'SPX', 'NDX', 'DJI', 'PLTR', 'COIN', 'JPM', 'V', 'MA', 'BRK.B', 'XAUUSD', 'XAGUSD', 'EURUSD', 'GBPUSD', 'USDJPY', 'DXY',
]);

export function getInstrumentBrokerSpec(symbol: string, marketHint?: string): InstrumentBrokerSpec {
  const sym = (symbol || '').trim().toUpperCase();
  const hint = (marketHint || '').trim().toUpperCase();

  const isCrypto = sym.endsWith('USDT') || sym.endsWith('BTC') || sym === 'BTCUSD' || sym === 'ETHUSD' || hint === 'CRYPTO';
  const isForex = /^(EUR|GBP|USD|AUD|NZD|CAD|CHF|JPY){2}$/.test(sym) || sym.endsWith('=X') || hint === 'FOREX';
  const isCommodity = sym.endsWith('=F') || sym === 'XAUUSD' || sym === 'XAGUSD' || sym === 'GOLD' || sym === 'SILVER' || sym === 'CRUDEOIL' || hint === 'COMMODITIES';
  const isUae = hint === 'UAE' || sym.endsWith('.AE') || sym.endsWith('.DU') || KNOWN_UAE_SYMBOLS.has(sym);
  const isUsa = hint === 'USA' || KNOWN_US_SYMBOLS.has(sym) || isCrypto || isForex || isCommodity;

  const lotSize = KNOWN_INDEX_LOTS[sym] ?? 1;
  const isDerivativeLot = lotSize > 1;

  if (isUae) {
    return { currency: 'AED ', market: 'UAE', lotSize: 1, isDerivativeLot: false, defaultCapital: 50_000, decimals: 2 };
  }
  if (isCrypto) {
    return { currency: '$', market: 'CRYPTO', lotSize: 1, isDerivativeLot: false, defaultCapital: 10_000, decimals: 2 };
  }
  if (isForex) {
    return { currency: '$', market: 'FOREX', lotSize: 1, isDerivativeLot: false, defaultCapital: 10_000, decimals: 4 };
  }
  if (isUsa || US_OR_GLOBAL_SUFFIXES.some((s) => sym.endsWith(s))) {
    return { currency: '$', market: 'USA', lotSize: 1, isDerivativeLot: false, defaultCapital: 10_000, decimals: 2 };
  }
  return { currency: '₹', market: 'INDIA', lotSize, isDerivativeLot, defaultCapital: 100_000, decimals: 2 };
}

export interface BrokerOrderInput {
  symbol: string;
  market?: string;
  direction: 'BUY' | 'SELL' | 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  entryPrice: number;
  stopLoss: number;
  target1: number;
  target2?: number;
  target3?: number;
  capital: number;
  riskPct: number;
  /** Optional manual override for Quantity (e.g. user types custom Qty or steps Lots) */
  customQuantity?: number | null;
}

export interface BrokerOrderTicket {
  side: 'BUY' | 'SELL';
  currency: '₹' | '$' | 'AED ';
  lotSize: number;
  lots: number;
  quantity: number;
  isCustomQty: boolean;
  underMinLot: boolean;
  minLotRiskAmount: number;
  /** For BUY: entryPrice; for SELL: target1 (cover/buy-back price) */
  buyPrice: number;
  /** For BUY: target1 (target sell price); for SELL: entryPrice (short sell price) */
  sellPrice: number;
  entryPrice: number;
  stopLoss: number;
  target1: number;
  target2: number;
  target3: number;
  riskPerUnit: number;
  riskBudget: number;
  orderValue: number;
  maxRiskAmount: number;
  estProfitTp1: number;
  estProfitTp2: number;
  estProfitTp3: number;
  decimals: number;
}

export function computeBrokerOrderTicket(input: BrokerOrderInput): BrokerOrderTicket {
  const spec = getInstrumentBrokerSpec(input.symbol, input.market);
  const side: 'BUY' | 'SELL' =
    input.direction === 'SELL' || input.direction === 'BEARISH' ? 'SELL' : 'BUY';

  const entry = Number.isFinite(input.entryPrice) && input.entryPrice > 0 ? input.entryPrice : 0;
  const sl = Number.isFinite(input.stopLoss) && input.stopLoss > 0 ? input.stopLoss : entry;
  const tp1 = Number.isFinite(input.target1) && input.target1 > 0 ? input.target1 : entry;
  const tp2 = Number.isFinite(input.target2 ?? 0) && (input.target2 ?? 0) > 0 ? (input.target2 as number) : tp1;
  const tp3 = Number.isFinite(input.target3 ?? 0) && (input.target3 ?? 0) > 0 ? (input.target3 as number) : tp2;

  const safeCapital = Math.max(1, Number.isFinite(input.capital) ? input.capital : spec.defaultCapital);
  const safeRiskPct = Math.max(0.05, Math.min(100, Number.isFinite(input.riskPct) ? input.riskPct : 1));

  const riskBudget = safeCapital * (safeRiskPct / 100);
  const riskPerUnit = Math.abs(entry - sl);
  const minLotRiskAmount = Number((spec.lotSize * riskPerUnit).toFixed(2));

  let lots = 0;
  let quantity = 0;
  let underMinLot = false;
  const isCustomQty =
    typeof input.customQuantity === 'number' &&
    Number.isFinite(input.customQuantity) &&
    input.customQuantity > 0;

  if (isCustomQty) {
    quantity = Number(input.customQuantity!.toFixed(spec.market === 'CRYPTO' ? 4 : 2));
    lots = spec.isDerivativeLot ? Number((quantity / spec.lotSize).toFixed(2)) : quantity;
  } else if (entry > 0 && riskPerUnit > 1e-9) {
    if (spec.isDerivativeLot) {
      const affordableLots = Math.floor(riskBudget / (spec.lotSize * riskPerUnit));
      if (affordableLots >= 1) {
        lots = affordableLots;
        quantity = lots * spec.lotSize;
      } else {
        // Capital risk budget is below 1 full F&O lot: compute exact risk-sized units so UI ALWAYS reacts to Capital/Risk changes
        underMinLot = true;
        const exactUnits = riskBudget / riskPerUnit;
        quantity = exactUnits >= 1 ? Math.floor(exactUnits) : Number(Math.max(0.01, exactUnits).toFixed(2));
        lots = Number((quantity / spec.lotSize).toFixed(3));
      }
    } else {
      const byRisk = riskBudget / riskPerUnit;
      const byCap = safeCapital / entry;
      const raw = Math.min(byRisk, byCap);
      if (raw >= 1) {
        quantity = Math.floor(raw);
      } else {
        quantity = Number(Math.max(0.001, raw).toFixed(spec.market === 'CRYPTO' ? 4 : 2));
      }
      lots = quantity;
    }
  } else if (entry > 0) {
    const byCap = safeCapital / entry;
    quantity = byCap >= 1 ? Math.floor(byCap) : Number(Math.max(0.01, byCap).toFixed(2));
    lots = spec.isDerivativeLot ? Number((quantity / spec.lotSize).toFixed(2)) : quantity;
  }

  const buyPrice = side === 'BUY' ? entry : tp1;
  const sellPrice = side === 'BUY' ? tp1 : entry;
  const orderValue = Number((quantity * entry).toFixed(2));
  const maxRiskAmount = Number((quantity * riskPerUnit).toFixed(2));
  const estProfitTp1 = Number((quantity * Math.abs(tp1 - entry)).toFixed(2));
  const estProfitTp2 = Number((quantity * Math.abs(tp2 - entry)).toFixed(2));
  const estProfitTp3 = Number((quantity * Math.abs(tp3 - entry)).toFixed(2));

  return {
    side,
    currency: spec.currency,
    lotSize: spec.lotSize,
    lots,
    quantity,
    isCustomQty,
    underMinLot,
    minLotRiskAmount,
    buyPrice,
    sellPrice,
    entryPrice: entry,
    stopLoss: sl,
    target1: tp1,
    target2: tp2,
    target3: tp3,
    riskPerUnit,
    riskBudget,
    orderValue,
    maxRiskAmount,
    estProfitTp1,
    estProfitTp2,
    estProfitTp3,
    decimals: spec.decimals,
  };
}

export function formatBrokerPrice(val: number, currency: '₹' | '$' | 'AED ', decimals = 2): string {
  if (!Number.isFinite(val)) return `${currency}0.00`;
  const locale = currency === '₹' ? 'en-IN' : 'en-US';
  return `${currency}${val.toLocaleString(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function formatBrokerMoney(val: number, currency: '₹' | '$' | 'AED '): string {
  if (!Number.isFinite(val)) return `${currency}0`;
  const sign = val < 0 ? '-' : '';
  const abs = Math.abs(val);
  const locale = currency === '₹' ? 'en-IN' : 'en-US';
  return `${sign}${currency}${abs.toLocaleString(locale, {
    minimumFractionDigits: abs < 100 ? 2 : 0,
    maximumFractionDigits: abs < 100 ? 2 : 0,
  })}`;
}
