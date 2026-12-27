// ─── Market Intelligence MI- 007 — Core TypeScript Types ─────────────────────

export type MarketType = 'USA' | 'INDIA' | 'UAE';
export type Timeframe = '1m' | '5m' | '15m' | '30m' | '1H' | '4H' | '1D' | '1W' | '1M';

export interface Candle {
  openTime: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  time?: string;
  isClosed?: boolean;
  /** True when volume was synthesized/estimated rather than reported by the exchange. */
  volumeEstimated?: boolean;
}

export type ChartType = 'CANDLESTICK' | 'LINE' | 'AREA' | 'HEIKIN_ASHI' | 'HOLLOW_CANDLE';

export type IndicatorType =
  | 'SMA' | 'EMA' | 'BOLLINGER_BANDS' | 'VWAP' | 'SUPERTREND' | 'ICHIMOKU' | 'PARABOLIC_SAR'
  | 'EMA_RIBBON' | 'PIVOT_POINTS' | 'DONCHIAN' | 'HMA'
  | 'RSI' | 'MACD' | 'STOCHASTIC' | 'ATR' | 'CVD' | 'ADX' | 'OBV' | 'CCI' | 'WILLIAMS_R' | 'MFI' | 'CMF';

export const OVERLAY_TYPES: IndicatorType[] = [
  'SMA', 'EMA', 'BOLLINGER_BANDS', 'VWAP', 'SUPERTREND', 'ICHIMOKU', 'PARABOLIC_SAR',
  'EMA_RIBBON', 'DONCHIAN', 'HMA',
];

export const PANEL_TYPES: IndicatorType[] = [
  'RSI', 'MACD', 'STOCHASTIC', 'ATR', 'CVD', 'ADX', 'OBV', 'CCI', 'WILLIAMS_R', 'MFI', 'CMF',
];

export function isOverlay(t: IndicatorType): boolean {
  return OVERLAY_TYPES.includes(t);
}

export interface IndicatorConfig {
  id?: string;
  type: IndicatorType;
  period: number;
  secondaryPeriod: number;
  tertiaryPeriod: number;
  color: string;
  secondaryColor: string;
  tertiaryColor: string;
  enabled: boolean;
  multiplier: number;
  step?: number;
  maxAf?: number;
}

export interface MACDResult {
  macdLine: (number | null)[];
  signalLine: (number | null)[];
  histogram: (number | null)[];
}

export interface BollingerResult {
  upper: (number | null)[];
  middle: (number | null)[];
  lower: (number | null)[];
}

export interface SupertrendResult {
  values: (number | null)[];
  directions: (boolean | null)[];
}

export interface StochasticResult {
  kLine: (number | null)[];
  dLine: (number | null)[];
}

export interface IchimokuResult {
  tenkanSen: (number | null)[];
  kijunSen: (number | null)[];
  senkouSpanA: (number | null)[];
  senkouSpanB: (number | null)[];
  chikouSpan: (number | null)[];
}

export interface AdxResult {
  plusDI: (number | null)[];
  minusDI: (number | null)[];
  adx: (number | null)[];
}

export interface CvdResult {
  cvdLine: (number | null)[];
  deltaBars: (number | null)[];
}

export interface VolumeProfileBucket {
  priceLow: number;
  priceHigh: number;
  buyVolume: number;
  sellVolume: number;
  totalVolume: number;
}

export interface VolumeProfileData {
  buckets: VolumeProfileBucket[];
  pocPrice: number;
  vahPrice: number;
  valPrice: number;
  maxBucketVolume: number;
  volumeQuality?: 'ACTUAL' | 'ESTIMATED';
}

export type {
  SmcSwingType,
  SmcSwingPoint,
  SmcBreakType,
  SmcStructureBreak,
  SmcLiquidityLevel,
  SmcLiquiditySweep,
  SmcOrderBlock,
  SmcFvg,
  SmcDealingRange,
  SmcSessionLevels,
  SmcSetupType,
  SmcConfirmedSetup,
  SmcAnalysis,
  SmcConfig,
} from './smcEngine';

export type {
  FootprintViewMode,
  FootprintDataSource,
  PriceLevelFootprint,
  StackedImbalanceZone,
  AbsorptionEvent,
  CandleFootprint,
  OrderFlowSignalType,
  OrderFlowSignal,
  OrderFlowConfig,
  OrderFlowAnalysisResult,
} from './orderflow/types';
export { DEFAULT_ORDER_FLOW_CONFIG } from './orderflow/types';

export type {
  QuantumAiConfig,
  QuantumAiAnalysisResult,
  QuantumAiSubTab,
  QuantumTradeSetup,
  QuantumOrderBlock,
  QuantumStructureBreak,
  QuantumLiquidityPool,
  QuantumDealingRange,
  QuantumStrategyDashboard,
  QuantumBacktestMetrics,
} from './quantumai/types';
export { DEFAULT_QUANTUM_AI_CONFIG } from './quantumai/types';

export interface FnoOverlayLevels {
  callWall?: number;
  putWall?: number;
  gammaFlip?: number;
  maxPain?: number;
  callWallGex?: number;
  putWallGex?: number;
  totalNetGex?: number;
  enabled: boolean;
}

export interface StrategyPayoffOverlay {
  enabled: boolean;
  strategyName: string;
  breakevenPoints: number[];
  maxProfitZone?: { low: number; high: number };
  maxLossZone?: { low: number; high: number };
  maxProfit?: number;
  maxLoss?: number;
  targetPrice?: number;
}

export interface CandleColorConfig {
  bullBody: string;
  bearBody: string;
  bullWick: string;
  bearWick: string;
  lineColor?: string;
  background?: string;
  gridColor?: string;
  axisTextColor?: string;
}

export const DEFAULT_CANDLE_COLORS: CandleColorConfig = {
  bullBody: '#089981',
  bearBody: '#F23645',
  bullWick: '#089981',
  bearWick: '#F23645',
  lineColor: '#2563EB',
  background: '#FFFFFF',
  gridColor: '#E2E8F0',
  axisTextColor: '#334155',
};

export interface ChartOptions {
  chartType: ChartType;
  candleColors?: CandleColorConfig;
  showVolume: boolean;
  showVolumePanel: boolean;
  showSmcOverlay: boolean;
  smcConfig?: import('./smcEngine').SmcConfig;
  targetSetupId?: string;
  targetSmcSetup?: any;
  showOrderFlow?: boolean;
  orderFlowConfig?: import('./orderflow/types').OrderFlowConfig;
  orderFlowData?: import('./orderflow/types').OrderFlowAnalysisResult;
  showMi007?: boolean;
  mi007Config?: import('./mi007/types').Mi007Config;
  mi007Data?: import('./mi007/types').Mi007AnalysisResult | null;
  mi007HudCollapsed?: boolean;
  showTrendFibo?: boolean;
  trendFiboData?: import('./mi007/types').Mi007TrendFiboExtension | null;
  showVolumeProfile: boolean;
  showFnoOverlay?: boolean;
  fnoLevels?: FnoOverlayLevels;
  strategyOverlay?: StrategyPayoffOverlay;
  indicators: IndicatorConfig[];
  indicatorResults: Map<string, unknown>;
  currentPriceOverride?: number;
  timeframe: string;
  isMarketOpen?: boolean;
  symbol?: string;
  cursorMode?: string;
  drawings?: import('./drawingTypes').DrawingItem[];
  activeDrawing?: import('./drawingTypes').DrawingItem | null;
  selectedDrawingId?: string | null;
  scaleState?: ScaleState;
  magnetReticle?: MagnetReticle | null;
  skipCrosshair?: boolean;
  showMagnifier?: boolean;
  mainCanvas?: HTMLCanvasElement | null;
  smcData?: import('./smcEngine').SmcAnalysis | null;
}

export const CHART_RIGHT_MARGIN = 90;
export const CHART_BOTTOM_MARGIN = 34;

/**
 * Dynamically scales indicator sub-panel height (RSI, MACD, Volume)
 * based on available canvas height, guaranteeing the primary candlestick
 * chart retains >= 70-78% of viewport real-estate on 14" laptops & tablets.
 */
export function calculateDynamicPanelHeight(height: number, totalPanels: number, dpr = 1): number {
  if (totalPanels === 0) return 0;
  const logicalH = height / dpr;
  const maxRatio = logicalH < 500 ? 0.22 : logicalH < 700 ? 0.30 : 0.38;
  const perPanel = (logicalH < 500 ? 62 : logicalH < 700 ? 78 : 95) * dpr;
  return Math.min(height * maxRatio, totalPanels * perPanel);
}


export interface ScaleState {
  priceScaleRatio: number;
  priceOffset: number;
}

export interface MagnetReticle {
  x: number;
  y: number;
  price: number;
  type: 'OPEN' | 'HIGH' | 'LOW' | 'CLOSE';
}

export interface ViewState {
  startIdx: number;
  endIdx: number;
}

export interface Crosshair {
  x: number;
  y: number;
}

export const INDICATOR_DEFAULTS: Record<
  IndicatorType,
  {
    period: number;
    secondaryPeriod: number;
    tertiaryPeriod: number;
    color: string;
    secondaryColor: string;
    tertiaryColor: string;
    multiplier: number;
    step?: number;
    maxAf?: number;
    label: string;
  }
> = {
  SMA:             { period: 20, secondaryPeriod: 0,  tertiaryPeriod: 0,  color: '#FF9800', secondaryColor: '#42A5F5', tertiaryColor: '#EF5350', multiplier: 1, label: 'SMA' },
  EMA:             { period: 21, secondaryPeriod: 0,  tertiaryPeriod: 0,  color: '#2196F3', secondaryColor: '#42A5F5', tertiaryColor: '#EF5350', multiplier: 1, label: 'EMA' },
  BOLLINGER_BANDS: { period: 20, secondaryPeriod: 0,  tertiaryPeriod: 0,  color: '#9C27B0', secondaryColor: '#42A5F5', tertiaryColor: '#EF5350', multiplier: 2, label: 'Bollinger' },
  VWAP:            { period: 1,  secondaryPeriod: 0,  tertiaryPeriod: 0,  color: '#FFEB3B', secondaryColor: '#42A5F5', tertiaryColor: '#EF5350', multiplier: 1, label: 'VWAP' },
  SUPERTREND:      { period: 10, secondaryPeriod: 0,  tertiaryPeriod: 0,  color: '#00E676', secondaryColor: '#42A5F5', tertiaryColor: '#EF5350', multiplier: 3, label: 'Supertrend' },
  ICHIMOKU:        { period: 9,  secondaryPeriod: 26, tertiaryPeriod: 52, color: '#26A69A', secondaryColor: '#42A5F5', tertiaryColor: '#EF5350', multiplier: 1, label: 'Ichimoku' },
  PARABOLIC_SAR:   { period: 0,  secondaryPeriod: 0,  tertiaryPeriod: 0,  color: '#D32F2F', secondaryColor: '#42A5F5', tertiaryColor: '#EF5350', multiplier: 1, step: 0.02, maxAf: 0.20, label: 'SAR' },
  RSI:             { period: 14, secondaryPeriod: 0,  tertiaryPeriod: 0,  color: '#AB47BC', secondaryColor: '#42A5F5', tertiaryColor: '#EF5350', multiplier: 1, label: 'RSI' },
  MACD:            { period: 12, secondaryPeriod: 26, tertiaryPeriod: 9,  color: '#29B6F6', secondaryColor: '#42A5F5', tertiaryColor: '#EF5350', multiplier: 1, label: 'MACD' },
  STOCHASTIC:      { period: 14, secondaryPeriod: 3,  tertiaryPeriod: 0,  color: '#FF7043', secondaryColor: '#42A5F5', tertiaryColor: '#EF5350', multiplier: 1, label: 'Stochastic' },
  ATR:             { period: 14, secondaryPeriod: 0,  tertiaryPeriod: 0,  color: '#78909C', secondaryColor: '#42A5F5', tertiaryColor: '#EF5350', multiplier: 1, label: 'ATR' },
  CVD:             { period: 14, secondaryPeriod: 0,  tertiaryPeriod: 0,  color: '#00E5FF', secondaryColor: '#42A5F5', tertiaryColor: '#EF5350', multiplier: 1, label: 'CVD' },
  ADX:             { period: 14, secondaryPeriod: 0,  tertiaryPeriod: 0,  color: '#8E24AA', secondaryColor: '#42A5F5', tertiaryColor: '#EF5350', multiplier: 1, label: 'ADX' },
  OBV:             { period: 0,  secondaryPeriod: 0,  tertiaryPeriod: 0,  color: '#43A047', secondaryColor: '#42A5F5', tertiaryColor: '#EF5350', multiplier: 1, label: 'OBV' },
  CCI:             { period: 20, secondaryPeriod: 0,  tertiaryPeriod: 0,  color: '#00ACC1', secondaryColor: '#42A5F5', tertiaryColor: '#EF5350', multiplier: 1, label: 'CCI' },
  WILLIAMS_R:      { period: 14, secondaryPeriod: 0,  tertiaryPeriod: 0,  color: '#FDD835', secondaryColor: '#42A5F5', tertiaryColor: '#EF5350', multiplier: 1, label: 'Williams %R' },
  MFI:             { period: 14, secondaryPeriod: 0,  tertiaryPeriod: 0,  color: '#3949AB', secondaryColor: '#42A5F5', tertiaryColor: '#EF5350', multiplier: 1, label: 'MFI' },
  EMA_RIBBON:      { period: 20, secondaryPeriod: 50,  tertiaryPeriod: 200, color: '#3B82F6', secondaryColor: '#10B981', tertiaryColor: '#F59E0B', multiplier: 100, label: 'EMA Ribbon' },
  PIVOT_POINTS:    { period: 15, secondaryPeriod: 0,   tertiaryPeriod: 0,   color: '#EAB308', secondaryColor: '#EF4444', tertiaryColor: '#10B981', multiplier: 1, label: 'Pivot Points' },
  DONCHIAN:        { period: 20, secondaryPeriod: 0,   tertiaryPeriod: 0,   color: '#06B6D4', secondaryColor: '#0EA5E9', tertiaryColor: '#38BDF8', multiplier: 1, label: 'Donchian' },
  HMA:             { period: 9,  secondaryPeriod: 0,   tertiaryPeriod: 0,   color: '#A855F7', secondaryColor: '#C084FC', tertiaryColor: '#E9D5FF', multiplier: 1, label: 'Hull MA' },
  CMF:             { period: 20, secondaryPeriod: 0,   tertiaryPeriod: 0,   color: '#10B981', secondaryColor: '#EF4444', tertiaryColor: '#64748B', multiplier: 1, label: 'CMF' },
};

export function formatIndicatorBadgeLabel(cfg: IndicatorConfig): string {
  switch (cfg.type) {
    case 'SMA':
      return `SMA (${cfg.period})`;
    case 'EMA':
      return `EMA (${cfg.period})`;
    case 'BOLLINGER_BANDS':
      return `BB (${cfg.period}, ${cfg.multiplier ?? 2})`;
    case 'VWAP':
      return 'VWAP';
    case 'SUPERTREND':
      return `Supertrend (${cfg.period}, ${cfg.multiplier ?? 3})`;
    case 'ICHIMOKU':
      return `Ichimoku (${cfg.period}, ${cfg.secondaryPeriod}, ${cfg.tertiaryPeriod})`;
    case 'PARABOLIC_SAR':
      return `SAR (${cfg.step ?? 0.02}, ${cfg.maxAf ?? 0.2})`;
    case 'EMA_RIBBON':
      return `Ribbon (${cfg.period || 20}, ${cfg.secondaryPeriod || 50}, ${cfg.multiplier || 100}, ${cfg.tertiaryPeriod || 200})`;
    case 'PIVOT_POINTS':
      return `Pivots (${cfg.period || 15})`;
    case 'DONCHIAN':
      return `Donchian (${cfg.period || 20})`;
    case 'HMA':
      return `HMA (${cfg.period || 9})`;
    case 'RSI':
      return `RSI (${cfg.period})`;
    case 'MACD':
      return `MACD (${cfg.period}, ${cfg.secondaryPeriod}, ${cfg.tertiaryPeriod})`;
    case 'STOCHASTIC':
      return `Stoch (${cfg.period}, ${cfg.secondaryPeriod})`;
    case 'ATR':
      return `ATR (${cfg.period})`;
    case 'CVD':
      return 'CVD';
    case 'ADX':
      return `ADX (${cfg.period})`;
    case 'OBV':
      return 'OBV';
    case 'CCI':
      return `CCI (${cfg.period})`;
    case 'WILLIAMS_R':
      return `%R (${cfg.period})`;
    case 'MFI':
      return `MFI (${cfg.period})`;
    case 'CMF':
      return `CMF (${cfg.period})`;
    default: {
      const fallbackCfg = cfg as IndicatorConfig;
      return `${INDICATOR_DEFAULTS[fallbackCfg.type]?.label || fallbackCfg.type}${fallbackCfg.period > 0 ? ` (${fallbackCfg.period})` : ''}`;
    }
  }
}

export interface Instrument {
  symbol: string;
  name: string;
  exchange: string;
  currency: string;
  market: MarketType;
}

export interface Quote {
  symbol: string;
  price: number;
  change: number;
  changePct: number;
  high: number;
  low: number;
  volume: number;
  open: number;
}

export interface MarketIndex {
  name: string;
  value: number;
  change: number;
  changePct: number;
}

export const MARKETS: Record<MarketType, { label: string; flag: string; currency: string; indices: string[] }> = {
  USA: {
    label: 'USA',
    flag: '🇺🇸',
    currency: '$',
    indices: ['S&P 500', 'NASDAQ 100', 'DOW JONES', 'VIX'],
  },
  INDIA: {
    label: 'INDIA',
    flag: '🇮🇳',
    currency: '₹',
    indices: ['NIFTY 50', 'BANKNIFTY', 'SENSEX'],
  },
  UAE: {
    label: 'UAE',
    flag: '🇦🇪',
    currency: 'AED',
    indices: ['DFM GENERAL', 'ADX GENERAL', 'FTSE ADX 15'],
  },
};

export const INSTRUMENTS: Record<MarketType, Instrument[]> = {
  USA: [
    { symbol: 'SPX', name: 'S&P 500', exchange: 'NYSE', currency: '$', market: 'USA' },
    { symbol: 'NDX', name: 'NASDAQ 100', exchange: 'NASDAQ', currency: '$', market: 'USA' },
    { symbol: 'NASDAQ', name: 'NASDAQ Composite', exchange: 'NASDAQ', currency: '$', market: 'USA' },
    { symbol: 'DJI', name: 'Dow Jones Industrial', exchange: 'NYSE', currency: '$', market: 'USA' },
    { symbol: 'VIX', name: 'Volatility Index', exchange: 'CBOE', currency: '$', market: 'USA' },
    { symbol: 'NVDA', name: 'NVIDIA Corp.', exchange: 'NASDAQ', currency: '$', market: 'USA' },
    { symbol: 'AAPL', name: 'Apple Inc.', exchange: 'NASDAQ', currency: '$', market: 'USA' },
    { symbol: 'MSFT', name: 'Microsoft Corporation', exchange: 'NASDAQ', currency: '$', market: 'USA' },
    { symbol: 'TSLA', name: 'Tesla Inc.', exchange: 'NASDAQ', currency: '$', market: 'USA' },
    { symbol: 'AMZN', name: 'Amazon.com Inc.', exchange: 'NASDAQ', currency: '$', market: 'USA' },
    { symbol: 'META', name: 'Meta Platforms Inc.', exchange: 'NASDAQ', currency: '$', market: 'USA' },
    { symbol: 'GOOGL', name: 'Alphabet Inc. (Google)', exchange: 'NASDAQ', currency: '$', market: 'USA' },
  ],
  INDIA: [
    { symbol: 'NIFTY', name: 'NIFTY 50', exchange: 'NSE', currency: '₹', market: 'INDIA' },
    { symbol: 'BANKNIFTY', name: 'BANK NIFTY', exchange: 'NSE', currency: '₹', market: 'INDIA' },
    { symbol: 'RELIANCE', name: 'Reliance Industries', exchange: 'NSE', currency: '₹', market: 'INDIA' },
    { symbol: 'TCS', name: 'Tata Consultancy', exchange: 'NSE', currency: '₹', market: 'INDIA' },
    { symbol: 'HDFCBANK', name: 'HDFC Bank', exchange: 'NSE', currency: '₹', market: 'INDIA' },
  ],
  UAE: [
    { symbol: 'DFMGI', name: 'DFM General Index', exchange: 'DFM', currency: 'AED', market: 'UAE' },
    { symbol: 'ADXGI', name: 'ADX General Index', exchange: 'ADX', currency: 'AED', market: 'UAE' },
    { symbol: 'EMAAR', name: 'Emaar Properties', exchange: 'DFM', currency: 'AED', market: 'UAE' },
    { symbol: 'FAB', name: 'First Abu Dhabi Bank', exchange: 'ADX', currency: 'AED', market: 'UAE' },
    { symbol: 'DEWA', name: 'Dubai Electricity & Water', exchange: 'DFM', currency: 'AED', market: 'UAE' },
  ],
};

/**
 * Universal decimal precision calculator across Forex, Crypto, Commodities, Stocks, and Indices
 */
export function getInstrumentDecimals(symbol?: string, samplePrice?: number): number {
  if (symbol) {
    const s = symbol.toUpperCase().replace(/[\s\/-=_.]+/g, '').replace(/=X$/, '');
    if (['EURUSD', 'GBPUSD', 'AUDUSD', 'USDCAD', 'USDCHF', 'NZDUSD', 'EURGBP', 'EURCHF', 'AUDNZD', 'GBPAUD', 'EURAUD'].some(p => s.includes(p)) || (s.endsWith('USD') && s.length === 6)) {
      return 4;
    }
    if (['USDJPY', 'EURJPY', 'GBPJPY', 'AUDJPY', 'CADJPY', 'CHFJPY', 'NZDJPY'].some(p => s.includes(p))) {
      return 2;
    }
    if (s.includes('INR') && (s.includes('USD') || s.includes('EUR') || s.includes('GBP'))) {
      return 4;
    }
    if (['SHIB', 'PEPE'].includes(s)) return 8;
    if (['DOGE', 'ADA', 'XRP', 'MATIC', 'DOT', 'TRX'].includes(s)) return 4;
  }
  if (samplePrice !== undefined && Number.isFinite(samplePrice)) {
    if (samplePrice === 0) return 2;
    if (samplePrice < 0.0001) return 8;
    if (samplePrice < 0.01) return 6;
    if (samplePrice < 2.5) return 4;
    if (samplePrice < 10) return 3;
  }
  return 2;
}

/**
 * Institutional price formatter respecting exact asset class precision
 */
export function formatPriceValue(price: number, symbol?: string, forceDecimals?: number): string {
  if (isNaN(price) || !Number.isFinite(price)) return '0.00';
  const dec = forceDecimals !== undefined ? forceDecimals : getInstrumentDecimals(symbol, price);
  return price.toLocaleString(undefined, { minimumFractionDigits: dec, maximumFractionDigits: dec });
}

