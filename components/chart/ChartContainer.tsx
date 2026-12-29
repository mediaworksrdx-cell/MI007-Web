'use client';

import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Timeframe, MarketType, INSTRUMENTS } from '@/lib/types';
import type { Candle, ChartType, CandleColorConfig, IndicatorType, IndicatorConfig } from '@/lib/types';
import { DEFAULT_CANDLE_COLORS } from '@/lib/types';
import { getInstrumentDecimals, formatPriceValue } from '@/lib/types';
import type { DrawingItem, DrawingToolType } from '@/lib/drawingTypes';
import {
  INDICATOR_DEFAULTS,
  formatIndicatorBadgeLabel,
  calculateSMA, calculateEMA, calculateRSI, calculateMACD,
  calculateBollingerBands, calculateVWAP, calculateSupertrend,
  calculateATR, calculateStochastic, calculateIchimoku,
  calculateCVD, calculateParabolicSAR, calculateADX,
  calculateOBV, calculateCCI, calculateWilliamsR, calculateMFI,
  calculateEmaRibbon, calculatePivotPoints, calculateDonchian, calculateHMA, calculateCMF,
} from '@/lib/chartRenderer';
import { getMockCandles, getMockQuote } from '@/lib/mockData';
import { findZerodhaStockBySymbol, KNOWN_ZERODHA_PRICES, getZerodhaStockPrice } from '@/lib/screener/zerodhaStocks';
import { fetchCandles, areSymbolsEqual } from '@/lib/tradeEngineClient';
import { useTradeEngine, useLiveSymbol } from '@/lib/tradeEngineContext';
import { loadStoredCandles, saveStoredCandles, mergeCandleArrays, purgeStoredCandles, isArtificialLinearStaircase } from '@/lib/candleStorage';
import {
  ChartTemplate,
  getStoredTemplates,
  saveTemplate,
  renameTemplate,
  removeTemplate,
  getActiveTemplateId,
  setActiveTemplateId,
} from '@/lib/chartTemplates';
import { SmcConfig, DEFAULT_SMC_CONFIG, getStoredSmcConfig, saveStoredSmcConfig } from '@/lib/smcEngine';
import { OrderFlowConfig, DEFAULT_ORDER_FLOW_CONFIG, ExchangeTradeTick } from '@/lib/orderflow/types';
import { analyzeOrderFlow } from '@/lib/orderflow/orderFlowEngine';
import { OrderFlowSignalsModal } from './OrderFlowSignalsModal';
import { Mi007IntelligenceModal } from './Mi007IntelligenceModal';
import { analyzeMi007Strategy } from '@/lib/mi007/mi007Engine';
import { Mi007Config, DEFAULT_MI007_CONFIG } from '@/lib/mi007/types';
import { ChartToolbar } from './ChartToolbar';
import { CandlestickCanvas } from './CandlestickCanvas';
import { OHLCVHeader } from './OHLCVHeader';
import { IndicatorSettingsModal } from './IndicatorSettingsModal';
import { DrawingToolbar, type CursorMode } from './DrawingToolbar';
import { DrawingsManagerModal } from './DrawingsManagerModal';
import { ChartHotkeysModal } from './ChartHotkeysModal';
import { ChartColorsModal } from './ChartColorsModal';
import { SmcColorsModal, type SmcColorModalTab } from './SmcColorsModal';
import { ChartSymbolSearch, type ChartInstrumentItem } from './ChartSymbolSearch';
import { getStrategyIndicatorSetup } from '@/lib/screener/strategyIndicatorMap';
import { isSymbolMarketOpen, getSymbolMarket } from '@/lib/marketHours';

function rescaleCandleArray(candles: Candle[], ratio: number, targetPrice: number, symbol?: string): Candle[] {
  const decimals = getInstrumentDecimals(symbol, targetPrice);
  return candles.map(c => ({
    ...c,
    open: +(c.open * ratio).toFixed(decimals),
    high: +(c.high * ratio).toFixed(decimals),
    low: +(c.low * ratio).toFixed(decimals),
    close: +(c.close * ratio).toFixed(decimals),
  }));
}

interface ChartContainerProps {
  market: MarketType;
  defaultSymbol?: string;
  backHref?: string;
  backLabel?: string;
  isStandalone?: boolean;
  initialStrategies?: string;
  initialIndicatorsParam?: string;
  initialSmcParam?: string;
  initialSetupId?: string;
  initialTfParam?: string;
  initialTime?: string | number;
  initialEntry?: string | number;
  initialSl?: string | number;
  initialTp?: string | number;
  initialDir?: 'BULLISH' | 'BEARISH' | string;
  initialSetupName?: string;
  chartLayout?: 1 | 2 | 4;
  onChangeChartLayout?: (layout: 1 | 2 | 4) => void;
}

const TIMEFRAME_MS: Record<string, number> = {
  '1m': 60_000, '5m': 300_000, '15m': 900_000, '30m': 1_800_000,
  '1H': 3_600_000, '4H': 14_400_000, '1D': 86_400_000, '1W': 604_800_000,
  '1M': 30 * 86_400_000,
};

const DEFAULT_PERIOD_PROGRESSIONS: Partial<Record<IndicatorType, number[]>> = {
  EMA: [9, 21, 50, 200, 100],
  SMA: [20, 50, 100, 200],
  RSI: [14, 7, 21],
  BOLLINGER_BANDS: [20, 50],
  SUPERTREND: [10, 14],
  ATR: [14, 20],
  MACD: [12, 8],
  STOCHASTIC: [14, 21],
  HMA: [9, 21],
  DONCHIAN: [20, 50],
};

const DEFAULT_COLOR_PROGRESSIONS: Partial<Record<IndicatorType, string[]>> = {
  EMA: ['#3B82F6', '#F59E0B', '#10B981', '#EC4899', '#8B5CF6'], // Blue, Amber, Emerald, Pink, Violet
  SMA: ['#6366F1', '#EC4899', '#14B8A6', '#F97316', '#06B6D4'], // Indigo, Pink, Teal, Orange, Cyan
  RSI: ['#8B5CF6', '#EC4899', '#06B6D4'],
  BOLLINGER_BANDS: ['#6366F1', '#3B82F6'],
  SUPERTREND: ['#10B981', '#059669'],
};

function hasStructuralCandleError(candles: Candle[], nowMs: number = Date.now()): boolean {
  if (!candles || candles.length === 0) return false;
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    if (!c || !Number.isFinite(c.openTime) || c.openTime <= 0) return true;
    if (c.openTime > nowMs + 300_000) return true;
    if (i > 0 && c.openTime <= candles[i - 1].openTime) return true;
    if (!Number.isFinite(c.open) || !Number.isFinite(c.high) || !Number.isFinite(c.low) || !Number.isFinite(c.close)) return true;
    if (c.open <= 0 || c.high <= 0 || c.low <= 0 || c.close <= 0) return true;
    if (c.high < c.low || c.high < c.open || c.high < c.close || c.low > c.open || c.low > c.close) return true;
  }
  return false;
}

function validateAndCleanCandles(candles: Candle[], timeframe?: string): Candle[] {
  if (!candles || candles.length === 0) return [];

  const valid = candles
    .filter(c => c && Number.isFinite(c.openTime) && c.close > 0)
    .map(c => {
      const close = Number(c.close);
      const open = (Number.isFinite(c.open) && c.open > 0) ? Number(c.open) : close;
      const rawHigh = (Number.isFinite(c.high) && c.high > 0) ? Number(c.high) : close;
      const rawLow = (Number.isFinite(c.low) && c.low > 0) ? Number(c.low) : close;
      const high = Math.max(rawHigh, open, close);
      const low = Math.min(rawLow, open, close);
      const range = Math.max(high - low, close * 0.0006);
      const hasRealVolume = Number.isFinite(c.volume) && c.volume > 0;
      const volume = hasRealVolume
        ? Number(c.volume)
        : Math.round(Math.max(100, (range / Math.max(1, close)) * 5_000_000));

      const tfMs = (timeframe && TIMEFRAME_MS[timeframe]) ? TIMEFRAME_MS[timeframe] : 3_600_000;
      const cleaned: Candle = {
        openTime: c.openTime,
        open,
        high,
        low,
        close,
        volume,
        isClosed: typeof c.isClosed === 'boolean' ? c.isClosed : (c.openTime > 0 && Date.now() >= c.openTime + tfMs),
      };
      // CH-003: flag synthesized volume so it is never treated as exchange volume
      if (!hasRealVolume || c.volumeEstimated) cleaned.volumeEstimated = true;
      return cleaned;
    })
    .sort((a, b) => a.openTime - b.openTime);

  if (valid.length <= 1) return valid;

  // Deduplicate same-day duplicate candles on daily view (e.g. UTC midnight duplicate vs market midnight)
  if (timeframe === '1D') {
    const merged: Candle[] = [];
    for (let i = 0; i < valid.length; i++) {
      const c = valid[i];
      const prev = merged[merged.length - 1];
      if (prev) {
        const pDate = new Date(prev.openTime);
        const cDate = new Date(c.openTime);
        const isSameCalendarDay = (
          (pDate.getFullYear() === cDate.getFullYear() && pDate.getMonth() === cDate.getMonth() && pDate.getDate() === cDate.getDate()) ||
          (pDate.getUTCFullYear() === cDate.getUTCFullYear() && pDate.getUTCMonth() === cDate.getUTCMonth() && pDate.getUTCDate() === cDate.getUTCDate()) ||
          (Math.abs(c.openTime - prev.openTime) < 86_400_000 && Math.abs(c.openTime - prev.openTime) <= 6 * 3600_000)
        );
        if (isSameCalendarDay) {
          prev.high = Math.max(prev.high, c.high);
          prev.low = Math.min(prev.low, c.low);
          prev.close = c.close;
          prev.isClosed = c.isClosed;
          // Preserve authentic exchange volume when merging an estimated tick bar into a real-volume bar
          if (!prev.volumeEstimated && c.volumeEstimated) {
            // keep prev.volume and prev.volumeEstimated = undefined
          } else if (prev.volumeEstimated && !c.volumeEstimated) {
            prev.volume = c.volume;
            delete prev.volumeEstimated;
          } else {
            prev.volume += c.volume;
            if (c.volumeEstimated) prev.volumeEstimated = true;
          }
          continue;
        }
      }
      merged.push({ ...c });
    }
    return merged;
  }

  return valid;
}

function getSymbolEffectiveMarket(symbol: string, fallbackMarket: MarketType): MarketType {
  if (!symbol) return fallbackMarket;
  const clean = symbol.toUpperCase().replace(/[\s\/-]+/g, '');
  const isGlobal = [
    'GOLD', 'XAU', 'XAUUSD', 'SILVER', 'XAG', 'XAGUSD', 'CRUDEOIL', 'CRUDE', 'OIL', 'BRENT', 'WTI',
    'NATGAS', 'COPPER', 'PLATINUM', 'PALLADIUM', 'ALUMINIUM', 'ZINC', 'EURUSD', 'GBPUSD', 'USDJPY', 'USDINR', 'USDCAD', 'AUDCAD',
    'USDCHF', 'USDAED', 'AUDUSD', 'NZDUSD', 'EURGBP', 'BTC', 'ETH', 'SOL', 'BNB', 'DOGE', 'SHIB', 'XRP',
    'ADA', 'AVAX', 'DOT', 'LINK', 'MATIC', 'POL', 'SPX', 'NDX', 'NASDAQ', 'DJI', 'VIX', 'VIXY', 'QQQ', 'SPY', 'DIA', 'RUT', 'NVDA',
    'AAPL', 'MSFT', 'TSLA', 'AMZN', 'META', 'GOOGL', 'AMD', 'NFLX', 'INTC'
  ].includes(clean) || clean.endsWith('USDT') || clean.endsWith('USD');
  if (isGlobal) return 'USA';
  const isUae = ['DFMGI', 'ADXGI', 'ADX', 'FTSEADX15', 'EMAAR', 'FAB', 'DEWA', 'ALDAR', 'ENBD', 'DIB', 'ADNOC', 'AIRARABIA', 'SALIK', 'DFM'].includes(clean);
  if (isUae) return 'UAE';
  return fallbackMarket;
}

const DIRECT_URL_INDICATOR_MAP: Record<string, { type: IndicatorType; period?: number; color?: string }> = {
  sma50: { type: 'SMA', period: 50, color: '#38BDF8' },
  sma200: { type: 'SMA', period: 200, color: '#F59E0B' },
  sma20: { type: 'SMA', period: 20, color: '#10B981' },
  ema9: { type: 'EMA', period: 9, color: '#A855F7' },
  ema21: { type: 'EMA', period: 21, color: '#EC4899' },
  rsi: { type: 'RSI', period: 14, color: '#818CF8' },
  macd: { type: 'MACD', color: '#38BDF8' },
  bollinger: { type: 'BOLLINGER_BANDS', period: 20, color: '#6366F1' },
  donchian: { type: 'DONCHIAN', period: 20, color: '#F97316' },
  adx: { type: 'ADX', period: 14, color: '#EAB308' },
};

function parseUrlIndicatorConfigs(
  strategiesParam?: string | null,
  indicatorsParam?: string | null
): IndicatorConfig[] {
  const activeTypes: { type: IndicatorType; period?: number; color?: string }[] = [];

  if (strategiesParam) {
    const strats = decodeURIComponent(strategiesParam).split(',');
    strats.forEach((sId) => {
      const setup = getStrategyIndicatorSetup(sId.trim());
      if (setup.indicatorConfigs && setup.indicatorConfigs.length > 0) {
        setup.indicatorConfigs.forEach((cfg) => {
          if (!activeTypes.some((t) => t.type === cfg.type && t.period === cfg.period)) {
            activeTypes.push({ type: cfg.type, period: cfg.period, color: cfg.color });
          }
        });
      }
    });
  }

  if (indicatorsParam) {
    const inds = decodeURIComponent(indicatorsParam).split(',');
    inds.forEach((ind) => {
      const mapped = DIRECT_URL_INDICATOR_MAP[ind.trim().toLowerCase()];
      if (mapped && !activeTypes.some((t) => t.type === mapped.type && t.period === mapped.period)) {
        activeTypes.push(mapped);
      }
    });
  }

  return activeTypes.map((item, idx) => {
    const def = INDICATOR_DEFAULTS[item.type] || INDICATOR_DEFAULTS.SMA;
    return {
      ...def,
      id: `${item.type.toLowerCase()}-${item.period || 'def'}-${idx}`,
      type: item.type,
      period: item.period ?? def.period,
      color: item.color ?? def.color,
      enabled: true,
    };
  });
}

export function ChartContainer({
  market,
  defaultSymbol,
  backHref,
  backLabel,
  isStandalone = false,
  initialStrategies,
  initialIndicatorsParam,
  initialSmcParam,
  initialSetupId,
  initialTfParam,
  initialTime,
  initialEntry,
  initialSl,
  initialTp,
  initialDir,
  initialSetupName,
  chartLayout,
  onChangeChartLayout,
}: ChartContainerProps) {
  const instruments = INSTRUMENTS[market];
  const [selectedSymbol, setSelectedSymbol] = useState(
    defaultSymbol ?? instruments[0].symbol
  );
  const effectiveMarket = useMemo(() => getSymbolEffectiveMarket(selectedSymbol, market), [selectedSymbol, market]);
  const [timeframe, setTimeframe] = useState<Timeframe>(() => {
    if (initialTfParam && ['1m', '5m', '15m', '30m', '1H', '4H', '1D', '1W', '1M'].includes(initialTfParam)) {
      return initialTfParam as Timeframe;
    }
    return '1H';
  });
  const [chartType, setChartType] = useState<ChartType>('CANDLESTICK');
  const [candleColors, setCandleColorsState] = useState<CandleColorConfig>(() => {
    if (typeof window === 'undefined') return DEFAULT_CANDLE_COLORS;
    try {
      const raw = window.localStorage.getItem('mi007_candle_colors_v1');
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<CandleColorConfig>;
        if (parsed.bullBody && parsed.bearBody) {
          return {
            ...DEFAULT_CANDLE_COLORS,
            ...parsed,
            bullBody: parsed.bullBody,
            bearBody: parsed.bearBody,
            bullWick: parsed.bullWick || parsed.bullBody,
            bearWick: parsed.bearWick || parsed.bearBody,
          };
        }
      }
    } catch {}
    return DEFAULT_CANDLE_COLORS;
  });
  const [isChartColorsOpen, setIsChartColorsOpen] = useState(false);
  const [smcColorModalTab, setSmcColorModalTab] = useState<SmcColorModalTab | null>(null);
  const setCandleColors = useCallback((next: CandleColorConfig) => {
    setCandleColorsState(next);
    try {
      window.localStorage.setItem('mi007_candle_colors_v1', JSON.stringify(next));
    } catch {}
  }, []);

  // MT4 Desktop shortcut: Press F8 to open Chart Properties (Colors)
  useEffect(() => {
    const handleF8 = (e: KeyboardEvent) => {
      if (e.key !== 'F8') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      setIsChartColorsOpen((prev) => !prev);
    };
    window.addEventListener('keydown', handleF8);
    return () => window.removeEventListener('keydown', handleF8);
  }, []);
  const [activeDrawingTool, setActiveDrawingTool] = useState<DrawingToolType>('NONE');
  const [cursorMode, setCursorMode] = useState<CursorMode>('crosshair');
  const [drawings, setDrawings] = useState<DrawingItem[]>([]);
  const [selectedDrawingId, setSelectedDrawingId] = useState<string | null>(null);
  const [hoveredCandle, setHoveredCandle] = useState<Candle | null>(null);
  const [isDrawingsManagerOpen, setIsDrawingsManagerOpen] = useState(false);
  const [isMagnetActive, setIsMagnetActive] = useState(false);
  const [isDrawingModeLocked, setIsDrawingModeLocked] = useState(false);
  const [isAllDrawingsLocked, setIsAllDrawingsLocked] = useState(false);
  const [isAllDrawingsHidden, setIsAllDrawingsHidden] = useState(false);
  const [isMagnifierActive, setIsMagnifierActive] = useState(false);

  const handleToggleMagnifier = useCallback(() => {
    setIsMagnifierActive(prev => !prev);
  }, []);
  const chartWrapperRef = useRef<HTMLDivElement>(null);
  const drawingHistoryRef = useRef<DrawingItem[][]>([]);
  const lastUsedDrawingToolRef = useRef<DrawingToolType>('TRENDLINE');

  const handleSelectDrawingTool = useCallback((tool: DrawingToolType) => {
    if (tool !== 'NONE') {
      lastUsedDrawingToolRef.current = tool;
    }
    setActiveDrawingTool(tool);
  }, []);

  const handleToggleDrawingModeLock = useCallback(() => {
    setIsDrawingModeLocked(prev => {
      const next = !prev;
      if (!next) {
        // When Stay in Drawing Mode is turned OFF, immediately exit active drawing tool
        setActiveDrawingTool('NONE');
      } else {
        // When Stay in Drawing Mode is turned ON, activate the current or last used drawing tool
        setActiveDrawingTool(curr => (curr === 'NONE' ? lastUsedDrawingToolRef.current : curr));
      }
      return next;
    });
  }, []);

  // Default clean view: Volume on, but all indicators and overlays off initially
  const [showVolume, setShowVolume] = useState(false);
  const [showVolumePanel, setShowVolumePanel] = useState(false);
  const [smcConfig, setSmcConfig] = useState<SmcConfig>(() => {
    const stored = getStoredSmcConfig();
    if (initialSmcParam === '1' || initialSmcParam === 'true') {
      return { ...stored, enabled: true };
    }
    if (initialSmcParam === '0' || initialSmcParam === 'false') {
      return { ...stored, enabled: false };
    }
    if (typeof window !== 'undefined') {
      const sp = new URLSearchParams(window.location.search);
      const smcParam = sp.get('smc');
      if (smcParam === '1' || smcParam === 'true') {
        return { ...stored, enabled: true };
      }
      if (smcParam === '0' || smcParam === 'false') {
        return { ...stored, enabled: false };
      }
      const stratParam = sp.get('strategies');
      if (stratParam) {
        const hasSmc = decodeURIComponent(stratParam).split(',').some(s => s.startsWith('smc_'));
        return { ...stored, enabled: hasSmc };
      }
    }
    return stored;
  });
  const showSmcOverlay = smcConfig.enabled;
  const setShowSmcOverlay = useCallback((valOrFn: boolean | ((prev: boolean) => boolean)) => {
    setSmcConfig(prev => {
      const nextEnabled = typeof valOrFn === 'function' ? valOrFn(prev.enabled) : valOrFn;
      const updated = { ...prev, enabled: nextEnabled };
      saveStoredSmcConfig(updated);
      return updated;
    });
  }, []);

  const handleSmcConfigChange = useCallback((newCfg: SmcConfig) => {
    setSmcConfig(newCfg);
    saveStoredSmcConfig(newCfg);
  }, []);

  // Order Flow Footprint configuration and live signal state
  const [orderFlowConfig, setOrderFlowConfig] = useState<OrderFlowConfig>(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('mi007_orderflow_config');
        if (stored) {
          const parsed = JSON.parse(stored);
          return {
            ...DEFAULT_ORDER_FLOW_CONFIG,
            ...parsed,
          };
        }
      } catch (e) {}
    }
    return DEFAULT_ORDER_FLOW_CONFIG;
  });
  const [isOfSignalsOpen, setIsOfSignalsOpen] = useState(false);
  const [isMi007LabOpen, setIsMi007LabOpen] = useState(false);
  const [isHotkeysOpen, setIsHotkeysOpen] = useState(false);

  const handleOrderFlowConfigChange = useCallback((newCfg: OrderFlowConfig) => {
    setOrderFlowConfig(newCfg);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('mi007_orderflow_config', JSON.stringify(newCfg));
      } catch (e) {}
    }
  }, []);

  // MI-007 — Institutional SMC + Volume Profile + Fibonacci Strategy (1 Main + 3 Subs)
  // Default OFF for new users so charts open as a clean plain candlestick chart
  const [mi007Config, setMi007Config] = useState<Mi007Config>(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('mi007_config_v1');
        if (stored) return { ...DEFAULT_MI007_CONFIG, ...JSON.parse(stored) };
        if (localStorage.getItem('mi007_institutional_strategy_enabled') === 'true') {
          return { ...DEFAULT_MI007_CONFIG, enabled: true };
        }
      } catch (e) {}
    }
    return { ...DEFAULT_MI007_CONFIG, enabled: false };
  });
  const showMi007 = mi007Config.enabled;
  const setShowMi007 = useCallback((val: boolean) => {
    setMi007Config(prev => {
      const next = { ...prev, enabled: val };
      if (typeof window !== 'undefined') {
        try { localStorage.setItem('mi007_config_v1', JSON.stringify(next)); } catch (e) {}
      }
      return next;
    });
  }, []);
  const [showTrendFibo, setShowTrendFibo] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      try {
        return localStorage.getItem('mi007_trend_fibo_enabled') === 'true';
      } catch {}
    }
    return false;
  });
  const handleToggleTrendFibo = useCallback(() => {
    setShowTrendFibo(prev => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        try { localStorage.setItem('mi007_trend_fibo_enabled', String(next)); } catch {}
      }
      return next;
    });
  }, []);
  const handleMi007ConfigChange = useCallback((partial: Partial<Mi007Config>) => {
    setMi007Config(prev => {
      const next = { ...prev, ...partial };
      if (typeof window !== 'undefined') {
        try { localStorage.setItem('mi007_config_v1', JSON.stringify(next)); } catch (e) {}
      }
      return next;
    });
    if (partial.showSmc !== undefined) {
      const isSmcOn = Boolean(partial.showSmc);
      setSmcConfig(prev => {
        if (prev.enabled === isSmcOn) return prev;
        const updated: SmcConfig = { ...prev, enabled: isSmcOn };
        saveStoredSmcConfig(updated);
        return updated;
      });
    }
  }, []);
  const handleToggleMi007 = useCallback(() => {
    setMi007Config(prev => {
      const next = { ...prev, enabled: !prev.enabled };
      if (typeof window !== 'undefined') {
        try { localStorage.setItem('mi007_config_v1', JSON.stringify(next)); } catch (e) {}
      }
      return next;
    });
  }, []);

  const [targetCandleTime, setTargetCandleTime] = useState<number | undefined>(() => {
    if (initialTime) {
      const pt = Number(initialTime);
      if (!Number.isNaN(pt) && pt > 0) return pt;
    }
    return undefined;
  });
  const [goToRange, setGoToRange] = useState<{ fromMs: number; toMs: number; label?: string; reset?: boolean; nonce: number } | null>(null);
  const handleGoToRange = useCallback((range: { fromMs: number; toMs: number; label?: string; reset?: boolean } | null) => {
    if (!range) {
      setGoToRange(null);
      return;
    }
    setGoToRange({ ...range, nonce: Date.now() });
  }, []);
  const handleClearGoToRange = useCallback(() => {
    setGoToRange({ fromMs: 0, toMs: 0, reset: true, nonce: Date.now() });
  }, []);
  useEffect(() => {
    setGoToRange(null);
  }, [selectedSymbol, timeframe]);
  const [targetSetupId, setTargetSetupId] = useState<string | undefined>(initialSetupId);
  const [targetSmcSetup, setTargetSmcSetup] = useState<any | undefined>(() => {
    if (initialEntry && initialSl && initialTp && initialDir) {
      const entryP = Number(initialEntry);
      const slP = Number(initialSl);
      const tpP = Number(initialTp);
      const rr = Math.abs(tpP - entryP) / Math.max(0.01, Math.abs(entryP - slP));
      return {
        id: initialSetupId || 'screener-setup',
        name: initialSetupName ? decodeURIComponent(initialSetupName) : 'SMC Setup',
        setupType: 'CONFLUENCE_EXPANSION',
        direction: initialDir as 'BULLISH' | 'BEARISH',
        entryPrice: entryP,
        stopLoss: slP,
        targetPrice: tpP,
        target2Price: tpP,
        riskReward: Number(rr.toFixed(1)),
        candleIndex: 0,
        time: initialTime ? Number(initialTime) : Date.now(),
        status: 'CONFIRMED',
        confidence: 0.9,
        reason: 'SMC Scanner verified setup',
      };
    }
    return undefined;
  });

  // Detect URL parameter for initial SMC mode activation (e.g. from SMC scanner or screener)
  const [showVolumeProfile, setShowVolumeProfile] = useState(false);
  const [indicatorConfigs, setIndicatorConfigs] = useState<IndicatorConfig[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const sp = new URLSearchParams(window.location.search);
      const indParam = initialIndicatorsParam !== undefined ? initialIndicatorsParam : sp.get('indicators');
      const stratParam = initialStrategies !== undefined ? initialStrategies : sp.get('strategies');

      // If URL/props specified indicators or strategies, strictly isolate to ONLY those indicators
      const hasSpecificRequestedInds = Boolean(
        (indParam && indParam !== '') || (stratParam && stratParam !== '')
      );
      if (hasSpecificRequestedInds) {
        return parseUrlIndicatorConfigs(stratParam, indParam);
      }

      const savedV2 = localStorage.getItem('mi007_chart_indicators_v2');
      if (savedV2) {
        const parsed = JSON.parse(savedV2);
        if (Array.isArray(parsed)) {
          return parsed.map((item: Partial<IndicatorConfig> & { type: IndicatorType }, idx: number): IndicatorConfig => {
            const def = INDICATOR_DEFAULTS[item.type as IndicatorType] || INDICATOR_DEFAULTS.SMA;
            const validPeriod = (def && def.period > 0 && (!item.period || item.period <= 0))
              ? def.period
              : (item.period ?? def?.period ?? 14);
            return {
              ...def,
              ...item,
              id: item.id || `${item.type.toLowerCase()}-${Date.now()}-${idx}`,
              type: item.type,
              period: validPeriod,
              step: item.step ?? def?.step ?? 0.02,
              maxAf: item.maxAf ?? def?.maxAf ?? 0.20,
              enabled: item.enabled ?? true,
            };
          });
        }
      }
      // Migration from legacy mi007_active_indicators / mi007_indicator_configs if any
      const legacyTypes = localStorage.getItem('mi007_active_indicators');
      if (legacyTypes) {
        const types: IndicatorType[] = JSON.parse(legacyTypes);
        const legacyCustom = localStorage.getItem('mi007_indicator_configs');
        const customMap = legacyCustom ? JSON.parse(legacyCustom) : {};
        if (Array.isArray(types) && types.length > 0) {
          const list: IndicatorConfig[] = [];
          types.forEach((t, idx) => {
            const d = INDICATOR_DEFAULTS[t];
            if (!d) return;
            const c = customMap[t] || {};
            list.push({
              id: `${t.toLowerCase()}-${Date.now()}-${idx}`,
              type: t,
              period: c.period ?? d.period,
              secondaryPeriod: c.secondaryPeriod ?? d.secondaryPeriod,
              tertiaryPeriod: c.tertiaryPeriod ?? d.tertiaryPeriod,
              multiplier: c.multiplier ?? d.multiplier,
              color: c.color ?? d.color,
              secondaryColor: c.secondaryColor ?? d.secondaryColor,
              tertiaryColor: c.tertiaryColor ?? d.tertiaryColor,
              enabled: true,
            });
          });
          return list;
        }
      }
    } catch {}
    return [];
  });
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const sp = new URLSearchParams(window.location.search);
      const smcParam = initialSmcParam !== undefined ? initialSmcParam : sp.get('smc');
      const strategiesParam = initialStrategies !== undefined ? initialStrategies : sp.get('strategies');
      const indicatorsParam = initialIndicatorsParam !== undefined ? initialIndicatorsParam : sp.get('indicators');

      const hasSmcStrat = strategiesParam
        ? decodeURIComponent(strategiesParam).split(',').some(s => s.startsWith('smc_'))
        : false;

      const tabParam = sp.get('tab');
      if (smcParam === '1' || smcParam === 'true' || hasSmcStrat || tabParam === 'smc') {
        setSmcConfig(prev => {
          const next = { ...prev, enabled: true };
          saveStoredSmcConfig(next);
          return next;
        });
        setShowMi007(true);
      } else if (smcParam === '0' || smcParam === 'false' || strategiesParam || indicatorsParam) {
        // Explicitly disable SMC overlay for pure technical strategies
        setSmcConfig(prev => {
          const next = { ...prev, enabled: false };
          saveStoredSmcConfig(next);
          return next;
        });
      }

      // Detect MI-007 strategy URL query parameter (?module=mi007)
      const moduleParam = sp.get('module');
      if (moduleParam === 'mi007' && tabParam !== 'smc') {
        setShowMi007(true);
      }

      // Detect Order Flow Footprint URL query parameters (e.g. ?of=1 or ?orderflow=1)
      const ofParam = sp.get('of') || sp.get('orderflow') || sp.get('orderFlow');
      if (ofParam === '1' || ofParam === 'true') {
        setOrderFlowConfig(prev => {
          const next = { ...prev, enabled: true };
          try { localStorage.setItem('mi007_orderflow_config', JSON.stringify(next)); } catch (e) {}
          return next;
        });
      }

      // Detect Volume Profile URL query parameters (e.g. ?vp=1 or ?volumeprofile=1)
      const vpParam = sp.get('vp') || sp.get('volumeprofile') || sp.get('volumeProfile');
      if (vpParam === '1' || vpParam === 'true') {
        setShowVolumeProfile(true);
      }

      const tfParam = sp.get('tf') as Timeframe;
      if (tfParam && ['1m', '5m', '15m', '30m', '1H', '4H', '1D', '1W', '1M'].includes(tfParam)) {
        setTimeframe(tfParam);
      }
      const timeParam = sp.get('time');
      if (timeParam) {
        const parsedTime = Number(timeParam);
        if (!Number.isNaN(parsedTime) && parsedTime > 0) {
          setTargetCandleTime(parsedTime);
        }
      }
      const setupIdParam = sp.get('setupId');
      if (setupIdParam) {
        setTargetSetupId(setupIdParam);
      }
      const entryParam = sp.get('entry');
      const slParam = sp.get('sl');
      const tpParam = sp.get('tp');
      const dirParam = sp.get('dir') as 'BULLISH' | 'BEARISH' | null;
      const setupNameParam = sp.get('setupName');
      if (entryParam && slParam && tpParam && dirParam) {
        setTargetSmcSetup({
          id: setupIdParam || 'screener-setup',
          name: setupNameParam ? decodeURIComponent(setupNameParam) : 'SMC Setup',
          setupType: 'CONFLUENCE_EXPANSION',
          direction: dirParam,
          entryPrice: Number(entryParam),
          stopLoss: Number(slParam),
          targetPrice: Number(tpParam),
          target2Price: Number(tpParam),
          riskReward: Math.abs(Number(tpParam) - Number(entryParam)) / Math.max(0.01, Math.abs(Number(entryParam) - Number(slParam))),
          candleIndex: 0,
          time: timeParam ? Number(timeParam) : Date.now(),
          status: 'CONFIRMED',
          confidence: 0.9,
          reason: 'SMC Scanner verified setup',
        });
      }

      // Read indicators and strategies from URL parameters (e.g. from Screener Actions)
      const hasStrategyOrIndParams = Boolean(
        (indicatorsParam && indicatorsParam !== '') || (strategiesParam && strategiesParam !== '')
      );
      if (hasStrategyOrIndParams) {
        if (strategiesParam) {
          const strats = decodeURIComponent(strategiesParam).split(',');
          strats.forEach((sId) => {
            const setup = getStrategyIndicatorSetup(sId.trim());
            if (setup.isSmc) {
              setSmcConfig((prev) => {
                const next = { ...prev, enabled: true };
                saveStoredSmcConfig(next);
                return next;
              });
              if (setup.smcSetupId) {
                setTargetSetupId(setup.smcSetupId);
              }
            }
            if (setup.isVolumeProfile) {
              setShowVolumeProfile(true);
            }
            if (setup.isOrderFlow) {
              setOrderFlowConfig((prev) => ({ ...prev, enabled: true }));
            }
          });
        }

        const generatedConfigs = parseUrlIndicatorConfigs(strategiesParam, indicatorsParam);
        setIndicatorConfigs(generatedConfigs);
        try {
          localStorage.setItem('mi007_chart_indicators_v2', JSON.stringify(generatedConfigs));
        } catch {}
      }
    }
  }, []);

  const [editingIndicatorId, setEditingIndicatorId] = useState<string | null>(null);

  // Template System: 5 renameable slots with persistent storage
  const [templates, setTemplates] = useState<ChartTemplate[]>(() => getStoredTemplates());
  const [activeTemplateId, setActiveTemplateIdState] = useState<string>(() => getActiveTemplateId());
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saved'>('idle');
  const [snapshotStatus, setSnapshotStatus] = useState<'idle' | 'captured'>('idle');

  // Active indicator types set (for backward compatibility)
  const activeIndicators = useMemo(() => {
    return Array.from(new Set(indicatorConfigs.filter(c => c.enabled).map(c => c.type)));
  }, [indicatorConfigs]);

  const [candles, setCandles] = useState<Candle[]>([]);
  const [ticksPerCandle, setTicksPerCandle] = useState<Map<number, ExchangeTradeTick[]>>(() => new Map());

  const orderFlowData = useMemo(() => {
    if ((!orderFlowConfig.enabled && !isOfSignalsOpen) || candles.length === 0) return undefined;
    return analyzeOrderFlow(candles, orderFlowConfig, ticksPerCandle, selectedSymbol, effectiveMarket);
  }, [candles, orderFlowConfig, isOfSignalsOpen, selectedSymbol, effectiveMarket, ticksPerCandle]);

  const [apiHtfCandles, setApiHtfCandles] = useState<{
    symbol: string;
    chartTf: Timeframe;
    market: MarketType;
    tf: Timeframe;
    candles: Candle[];
  } | null>(null);
  const lastClosedOpenTime = useMemo(() => {
    for (let i = candles.length - 1; i >= 0; i--) {
      if (candles[i]?.isClosed !== false) return candles[i].openTime;
    }
    return 0;
  }, [candles]);

  useEffect(() => {
    // Clear stale HTF state immediately if symbol, timeframe, or market changed
    setApiHtfCandles(prev =>
      prev && prev.symbol === selectedSymbol && prev.chartTf === timeframe && prev.market === effectiveMarket
        ? prev
        : null
    );
    if (!showMi007 || lastClosedOpenTime === 0) return;
    const htfMap: Record<Timeframe, Timeframe> = {
      '1m': '15m',
      '5m': '15m',
      '15m': '1H',
      '30m': '1H',
      '1H': '4H',
      '4H': '1D',
      '1D': '1W',
      '1W': '1M',
      '1M': '1M',
    };
    const targetHtf = htfMap[timeframe] || '4H';
    if (targetHtf === timeframe) {
      setApiHtfCandles(null);
      return;
    }
    let cancelled = false;
    fetchCandles(selectedSymbol, targetHtf, undefined, undefined, effectiveMarket)
      .then(res => {
        if (cancelled) return;
        if (res && res.length >= 10) {
          setApiHtfCandles({
            symbol: selectedSymbol,
            chartTf: timeframe,
            market: effectiveMarket,
            tf: targetHtf,
            candles: res,
          });
        } else {
          setApiHtfCandles(null);
        }
      })
      .catch(() => {
        if (!cancelled) setApiHtfCandles(null);
      });
    return () => {
      cancelled = true;
    };
  }, [showMi007, selectedSymbol, timeframe, effectiveMarket, lastClosedOpenTime]);

  const mi007Data = useMemo(() => {
    if (!showMi007 || candles.length === 0) return null;
    const validHtf =
      apiHtfCandles &&
      apiHtfCandles.symbol === selectedSymbol &&
      apiHtfCandles.chartTf === timeframe &&
      apiHtfCandles.market === effectiveMarket &&
      apiHtfCandles.candles.length >= 10
        ? apiHtfCandles.candles
        : undefined;
    return analyzeMi007Strategy(candles, {
      symbol: selectedSymbol,
      timeframe,
      htfCandles: validHtf,
    });
  }, [candles, showMi007, apiHtfCandles, selectedSymbol, timeframe, effectiveMarket]);
  const [currentPrice, setCurrentPrice] = useState<number | undefined>();
  const [isLoadingCandles, setIsLoadingCandles] = useState(false);
  const [isLiveFromEngine, setIsLiveFromEngine] = useState(false);

  // Fullscreen container support
  const fullscreenContainerRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const handleToggleFullscreen = useCallback(() => {
    const el = fullscreenContainerRef.current;
    if (!el) return;

    if (!document.fullscreenElement) {
      if (el.requestFullscreen) {
        el.requestFullscreen().catch(err => {
          console.warn('[ChartContainer] Fullscreen error:', err);
        });
      }
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch(err => {
          console.warn('[ChartContainer] Exit fullscreen error:', err);
        });
      }
    }
  }, []);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  // Keyboard shortcut 'F' to toggle fullscreen & '?' to toggle Hotkeys Cheat Sheet
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeTag = (document.activeElement as HTMLElement)?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || (document.activeElement as HTMLElement)?.isContentEditable) {
        return;
      }
      if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        handleToggleFullscreen();
      } else if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setIsHotkeysOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleToggleFullscreen]);

  const { status, getSymbolPrice, subscribeToTicks } = useTradeEngine();
  const { live: liveSymbolData } = useLiveSymbol(selectedSymbol, effectiveMarket);

  // Sync with defaultSymbol whenever URL/prop changes
  useEffect(() => {
    if (defaultSymbol) {
      setSelectedSymbol(defaultSymbol);
    }
  }, [defaultSymbol]);

  // Only reset symbol when the market truly changes (NOT on initial mount)
  const isFirstMount = useRef(true);
  const prevMarketRef = useRef(market);
  useEffect(() => {
    if (isFirstMount.current) {
      isFirstMount.current = false;
      return;
    }
    if (prevMarketRef.current !== market) {
      prevMarketRef.current = market;
      setSelectedSymbol(INSTRUMENTS[market][0].symbol);
    }
  }, [market]);

  const currency = useMemo(() => {
    const sym = selectedSymbol.toUpperCase().replace(/[\s\/-]+/g, '');
    if (['BTC', 'ETH', 'SOL', 'BNB', 'DOGE', 'SHIB', 'XRP', 'ADA', 'AVAX', 'LINK', 'MATIC', 'POL', 'DOT'].includes(sym)) return '$';
    if (['GOLD', 'XAU', 'XAUUSD', 'SILVER', 'XAG', 'XAGUSD', 'CRUDEOIL', 'BRENT', 'WTI', 'NATGAS', 'COPPER', 'PLATINUM', 'PALLADIUM', 'ALUMINIUM', 'ZINC'].includes(sym)) return '$';
    if (['EURUSD', 'GBPUSD', 'USDJPY', 'AUDUSD', 'USDCAD', 'AUDCAD', 'UADCAD', 'USDCHF', 'NZDUSD', 'EURGBP'].includes(sym)) return '';
    if (['USDINR'].includes(sym)) return '₹';
    if (['USDAED'].includes(sym)) return 'AED ';
    if (['DFMGI', 'ADXGI', 'ADX', 'FTSEADX15', 'EMAAR', 'FAB', 'DEWA', 'ALDAR', 'ENBD', 'DIB', 'ADNOC', 'AIRARABIA', 'SALIK', 'DFM'].includes(sym)) return 'AED ';
    if (['SPX', 'NDX', 'NASDAQ', 'DJI', 'VIX', 'VIXY', 'QQQ', 'SPY', 'DIA', 'RUT', 'NVDA', 'AAPL', 'MSFT', 'TSLA', 'AMZN', 'META', 'GOOGL', 'AMD', 'NFLX', 'INTC'].includes(sym)) return '$';
    return instruments[0]?.currency ?? '₹';
  }, [selectedSymbol, instruments]);

  // Load candles from cache first, then reconcile with Trade Engine
  useEffect(() => {
    let isCancelled = false;
    setIsLoadingCandles(true);
    setTicksPerCandle(new Map());

    async function loadCandles() {
      try {
        const tfMs = TIMEFRAME_MS[timeframe] || TIMEFRAME_MS['1H'];

        // 1. Instant load from IndexedDB cache; purge only on structural errors (future/duplicate timestamps, impossible OHLC, staircase)
        let rawCached = await loadStoredCandles(selectedSymbol, timeframe);
        if (rawCached && rawCached.length > 0) {
          const isStructurallyCorrupt = hasStructuralCandleError(rawCached);
          const isStaircase = isArtificialLinearStaircase(rawCached);
          if (isStructurallyCorrupt || isStaircase) {
            console.warn(`[ChartContainer] Auto-purging structurally corrupt/staircase cache for ${selectedSymbol}`);
            await purgeStoredCandles(selectedSymbol, timeframe);
            rawCached = null;
          }
        }

        const nowTime = Date.now();
        const cleanCached = validateAndCleanCandles(rawCached || [], timeframe).filter(c => c.openTime <= nowTime + 300_000);

        if (!isCancelled && cleanCached.length > 0) {
          setCandles(cleanCached);
          const lastC = cleanCached[cleanCached.length - 1];
          setCurrentPrice(lastC?.close);
          setIsLoadingCandles(false);
        }

        // 2. Fetch latest exact exchange candles from API (with one automatic retry on transient failure)
        let rawEngine = await fetchCandles(selectedSymbol, timeframe, undefined, undefined, effectiveMarket);
        if ((!rawEngine || rawEngine.length === 0) && !isCancelled) {
          await new Promise((r) => setTimeout(r, 1200));
          if (!isCancelled) {
            rawEngine = await fetchCandles(selectedSymbol, timeframe, undefined, undefined, effectiveMarket);
          }
        }
        let cleanEngine = validateAndCleanCandles(rawEngine || [], timeframe).filter(c => c.openTime <= Date.now() + 300_000);
        if (isArtificialLinearStaircase(cleanEngine)) {
          console.warn(`[ChartContainer] Auto-rejecting artificial staircase from engine for ${selectedSymbol}`);
          cleanEngine = [];
        }

        if (!isCancelled) {
          if (cleanEngine.length > 0) {
            const cleanMerged = validateAndCleanCandles(cleanEngine, timeframe);

            setCandles(cleanMerged);
            const lastC = cleanMerged[cleanMerged.length - 1];
            if (lastC?.close) {
              setCurrentPrice(lastC.close);
              lastTickTsRef.current = Math.max(lastTickTsRef.current, lastC.openTime);
            }
            setIsLiveFromEngine(true);
            saveStoredCandles(selectedSymbol, timeframe, cleanMerged);
          } else if (cleanCached.length === 0) {
            // Fallback to mock data ONLY in-memory (never pollute persistent storage with mock candles)
            let fallback = getMockCandles(effectiveMarket, selectedSymbol, timeframe, 800);
            const liveAnchor = getSymbolPrice(selectedSymbol)?.price;
            if (liveAnchor && liveAnchor > 0 && fallback.length > 0 && fallback[fallback.length - 1].close > 0) {
              const ratio = liveAnchor / fallback[fallback.length - 1].close;
              fallback = rescaleCandleArray(fallback, ratio, liveAnchor, selectedSymbol);
            }
            const cleanFallback = validateAndCleanCandles(fallback, timeframe);
            setCandles(cleanFallback);
            setCurrentPrice(cleanFallback[cleanFallback.length - 1]?.close);
            setIsLiveFromEngine(false);
          }
        }
      } catch (err) {
        console.error('[ChartContainer] loadCandles error:', err);
      } finally {
        if (!isCancelled) {
          setIsLoadingCandles(false);
        }
      }
    }

    loadCandles();

    return () => {
      isCancelled = true;
    };
  }, [effectiveMarket, selectedSymbol, timeframe]);

  // Track last save timestamp to throttle IndexedDB writes during active ticks
  const lastSaveTimeRef = useRef<number>(0);
  const lastLiveTickAtRef = useRef<number>(0);
  const lastTickTsRef = useRef<number>(0);
  const dislocationConsensusRef = useRef<{ anchorPrice: number; count: number }>({ anchorPrice: 0, count: 0 });

  const getDislocationThreshold = (symbol: string, fallbackMkt: MarketType): number => {
    const region = getSymbolMarket(symbol, fallbackMkt);
    if (region === 'CRYPTO') return 0.12;
    if (region === 'FOREX') return 0.03;
    if (region === 'COMMODITY') return 0.06;
    return 0.08;
  };

  useEffect(() => {
    lastLiveTickAtRef.current = 0;
    lastTickTsRef.current = 0;
    dislocationConsensusRef.current = { anchorPrice: 0, count: 0 };
  }, [selectedSymbol, timeframe]);

  const candlesRef = useRef<Candle[]>(candles);
  useEffect(() => {
    candlesRef.current = candles;
  }, [candles]);

  // Sync current price from polled quote ONLY when real-time ticks haven't updated recently (prevents snap-back)
  useEffect(() => {
    if (Date.now() - lastLiveTickAtRef.current < 10_000) {
      return;
    }
    const live = liveSymbolData || getSymbolPrice(selectedSymbol);
    if (live && live.price > 0) {
      const currentCandles = candlesRef.current;
      if (currentCandles.length > 0) {
        const lastC = currentCandles[currentCandles.length - 1];
        if (lastC && lastC.close > 0) {
          const threshold = getDislocationThreshold(selectedSymbol, effectiveMarket);
          const dislocation = Math.abs(live.price - lastC.close) / lastC.close;
          if (dislocation > threshold) {
            const cons = dislocationConsensusRef.current;
            if (cons.count > 0 && Math.abs(live.price - cons.anchorPrice) / cons.anchorPrice <= threshold * 0.5) {
              cons.count += 1;
            } else {
              dislocationConsensusRef.current = { anchorPrice: live.price, count: 1 };
            }
            if (dislocationConsensusRef.current.count < 4) {
              return;
            }
            dislocationConsensusRef.current = { anchorPrice: 0, count: 0 };
          } else {
            dislocationConsensusRef.current = { anchorPrice: 0, count: 0 };
          }
          if (isSymbolMarketOpen(selectedSymbol, new Date(), effectiveMarket)) {
            const now = Date.now();
            if (now >= lastC.openTime && live.timestamp && live.timestamp > lastTickTsRef.current) {
              lastTickTsRef.current = live.timestamp;
              setCandles(cPrev => {
                if (cPrev.length === 0) return cPrev;
                const next = [...cPrev];
                const idx = next.length - 1;
                const forming = { ...next[idx] };
                forming.close = live.price;
                forming.high = Math.max(forming.high, live.price);
                forming.low = Math.min(forming.low, live.price);
                forming.isClosed = false;
                next[idx] = forming;
                return next;
              });
            }
          }
        }
      }
      setCurrentPrice(live.price);
      setIsLiveFromEngine(true);
    }
  }, [selectedSymbol, liveSymbolData, getSymbolPrice, effectiveMarket]);

  // Listen to live WebSocket ticks from the Trade Engine with monotonic timestamp guard
  useEffect(() => {
    const unsub = subscribeToTicks((tick) => {
      // If official exchange market is closed, STOP COMPLETELY: no new candles, no tick mutations
      if (!isSymbolMarketOpen(selectedSymbol, new Date(), effectiveMarket)) {
        return;
      }
      if (areSymbolsEqual(tick.symbol, selectedSymbol) && tick.price > 0) {
        const tickTs = tick.timestamp || Date.now();
        if (tickTs < lastTickTsRef.current) {
          return;
        }
        lastTickTsRef.current = tickTs;
        lastLiveTickAtRef.current = Date.now();
        setIsLiveFromEngine(true);
        setCurrentPrice(tick.price);

        setCandles(prev => {
          if (prev.length === 0) return prev;
          const currentLast = prev[prev.length - 1];
          if (!currentLast || currentLast.close <= 0) return prev;

          // Reject single rogue outlier ticks beyond per-instrument threshold, but accept real gaps once 4 consecutive ticks agree
          const threshold = getDislocationThreshold(selectedSymbol, effectiveMarket);
          const dislocation = Math.abs(tick.price - currentLast.close) / currentLast.close;
          if (dislocation > threshold) {
            const cons = dislocationConsensusRef.current;
            if (cons.count > 0 && Math.abs(tick.price - cons.anchorPrice) / cons.anchorPrice <= threshold * 0.5) {
              cons.count += 1;
            } else {
              dislocationConsensusRef.current = { anchorPrice: tick.price, count: 1 };
            }
            if (dislocationConsensusRef.current.count < 4) {
              console.warn(`[ChartContainer] Holding outlier tick (${dislocationConsensusRef.current.count}/4) for ${selectedSymbol}: ${tick.price} vs active candle ${currentLast.close}`);
              return prev;
            }
            dislocationConsensusRef.current = { anchorPrice: 0, count: 0 };
          } else {
            dislocationConsensusRef.current = { anchorPrice: 0, count: 0 };
          }

          const tfMs = TIMEFRAME_MS[timeframe] || TIMEFRAME_MS['1H'];
          const now = tick.timestamp || Date.now();

          // Ignore stale out-of-order ticks older than the active bar's openTime
          if (now < currentLast.openTime) {
            return prev;
          }

          // Check if tick belongs to currently active candle bucket (handling UTC vs local market midnight)
          let isSameBucket = false;
          if (timeframe === '1D') {
            const cDate = new Date(currentLast.openTime);
            const tDate = new Date(now);
            if ((cDate.getFullYear() === tDate.getFullYear() && cDate.getMonth() === tDate.getMonth() && cDate.getDate() === tDate.getDate()) ||
                (cDate.getUTCFullYear() === tDate.getUTCFullYear() && cDate.getUTCMonth() === tDate.getUTCMonth() && cDate.getUTCDate() === tDate.getUTCDate()) ||
                (now >= currentLast.openTime && now < currentLast.openTime + tfMs)) {
              isSameBucket = true;
            }
          } else if (timeframe === '1W') {
            isSameBucket = now >= currentLast.openTime && now < currentLast.openTime + 7 * 86_400_000;
          } else if (timeframe === '1M') {
            const cDate = new Date(currentLast.openTime);
            const tDate = new Date(now);
            isSameBucket = cDate.getFullYear() === tDate.getFullYear() && cDate.getMonth() === tDate.getMonth();
          } else {
            isSameBucket = now >= currentLast.openTime && now < currentLast.openTime + tfMs;
          }

          let next: Candle[];
          const mondayWeekStart = (ts: number) => {
            const monOffset = 4 * 86_400_000; // 1970-01-05 was Monday 00:00 UTC
            return Math.floor((ts - monOffset) / tfMs) * tfMs + monOffset;
          };
          const targetOpenTime = isSameBucket
            ? currentLast.openTime
            : (timeframe === '1D'
                ? currentLast.openTime + tfMs
                : timeframe === '1W'
                ? mondayWeekStart(now)
                : Math.floor(now / tfMs) * tfMs);

          // Buffer incoming exchange trade tick for order flow footprint aggregation
          // (immutable state so order flow recomputes on every tick, not only on candle changes)
          const bufferedTick = {
            price: tick.price,
            volume: tick.volume > 0 ? tick.volume : 1,
            timestamp: now,
          };
          setTicksPerCandle((prev) => {
            const next = new Map(prev);
            next.set(targetOpenTime, [...(prev.get(targetOpenTime) || []), bufferedTick]);
            return next;
          });

          if (isSameBucket) {
            // Case 1: Update active candle in place while preserving authentic OHLC
            // (Never wipe out open/high/low on legitimate >15% weekly/monthly/crypto moves)
            const open = currentLast.open > 0 ? currentLast.open : tick.price;
            const prevHigh = currentLast.high > 0 ? currentLast.high : tick.price;
            const prevLow = currentLast.low > 0 ? currentLast.low : tick.price;
            // Prevent cumulative exchange day-volume from causing massive outlier spikes,
            // and never contaminate authentic exchange volume with zero-volume polled ticks.
            const isIncremental = tick.volume > 0 && tick.volume < 2000;
            const hasAuthenticPrevVol = !currentLast.volumeEstimated && currentLast.volume > 0;
            const nextVolume = isIncremental
              ? (currentLast.volume || 0) + tick.volume
              : hasAuthenticPrevVol
              ? currentLast.volume
              : (currentLast.volume || 1000) + Math.max(1, Math.round((currentLast.volume || 1000) * 0.0006));

            const updated: Candle = {
              ...currentLast,
              open,
              close: tick.price,
              high: Math.max(prevHigh, tick.price, open),
              low: Math.min(prevLow, tick.price, open),
              volume: nextVolume,
              isClosed: false,
            };
            if (isIncremental || hasAuthenticPrevVol) {
              delete updated.volumeEstimated;
            } else {
              updated.volumeEstimated = true;
            }
            next = [...prev];
            next[next.length - 1] = updated;
          } else {
            // Case 2: Genuine new time bucket started (e.g. next day or next hour)
            // CH-005: use the actual current UTC day, not previous + 24h (skips weekends/holidays)
            const newBarOpenTime = timeframe === '1D'
              ? Math.floor(now / 86_400_000) * 86_400_000
              : timeframe === '1W'
              ? mondayWeekStart(now)
              : Math.floor(now / tfMs) * tfMs;
            const baseStartVol = Math.max(10, Math.round((currentLast.volume || 1000) * 0.03));
            const tickVolReal = tick.volume > 0 && tick.volume < 2000;
            // Previous bar is now complete
            next = [...prev];
            next[next.length - 1] = { ...currentLast, isClosed: true };
            const newBar: Candle = {
              openTime: newBarOpenTime,
              open: tick.price,
              high: tick.price,
              low: tick.price,
              close: tick.price,
              volume: tickVolReal ? tick.volume : baseStartVol,
              isClosed: false,
              ...(tickVolReal ? {} : { volumeEstimated: true }),
            };
            next = [...next.slice(-5999), newBar];
          }

          // Throttle save to storage every 4 seconds
          const nowTime = Date.now();
          if (nowTime - lastSaveTimeRef.current > 4000) {
            lastSaveTimeRef.current = nowTime;
            saveStoredCandles(selectedSymbol, timeframe, next);
          }

          return next;
        });
      }
    });

    return () => unsub();
  }, [selectedSymbol, timeframe, effectiveMarket, subscribeToTicks]);


  // Currently editing indicator config by unique instance ID
  const currentEditingConfig: IndicatorConfig | null = useMemo(() => {
    if (!editingIndicatorId) return null;
    return indicatorConfigs.find(c => (c.id || c.type) === editingIndicatorId) || null;
  }, [editingIndicatorId, indicatorConfigs]);

  const quote = useMemo(() => getMockQuote(market, selectedSymbol), [market, selectedSymbol]);

  // Live price and display price resolution
  const livePriceData = getSymbolPrice(selectedSymbol);
  const displayPrice = currentPrice ?? livePriceData?.price ?? candles[candles.length - 1]?.close ?? 0;
  const displayChange = livePriceData?.change ?? (candles.length >= 2 ? +(candles[candles.length - 1].close - candles[candles.length - 2].close).toFixed(2) : quote.change);
  const displayChangePct = livePriceData?.changePct ?? (candles.length >= 2 && candles[candles.length - 2].close > 0 ? +(((candles[candles.length - 1].close - candles[candles.length - 2].close) / candles[candles.length - 2].close) * 100).toFixed(2) : quote.changePct);

  const [htfCandles, setHtfCandles] = useState<Candle[] | undefined>(undefined);

  useEffect(() => {
    if (!showSmcOverlay || !selectedSymbol) {
      setHtfCandles(undefined);
      return;
    }
    const htfTf =
      timeframe === '1m' || timeframe === '5m' || timeframe === '15m' || timeframe === '30m'
        ? '4H'
        : timeframe === '1H' || timeframe === '4H'
        ? '1D'
        : '1W';
    if (htfTf === timeframe) {
      setHtfCandles(undefined);
      return;
    }
    let cancelled = false;
    fetchCandles(selectedSymbol, htfTf, undefined, undefined, effectiveMarket)
      .then((raw) => {
        if (cancelled) return;
        const cleaned = validateAndCleanCandles(raw || [], htfTf);
        setHtfCandles(cleaned.length >= 10 ? cleaned : undefined);
      })
      .catch(() => {
        if (!cancelled) setHtfCandles(undefined);
      });
    return () => {
      cancelled = true;
    };
  }, [showSmcOverlay, selectedSymbol, timeframe, effectiveMarket]);

  const smcConfigWithHtf = useMemo<SmcConfig>(
    () => (htfCandles ? { ...smcConfig, htfCandles } : smcConfig),
    [smcConfig, htfCandles]
  );

  // Synchronize terminal candle with live tick price for continuous edge-to-edge tracking
  const activeCandles = useMemo(() => {
    if (!candles || candles.length === 0) return candles;
    // When market is closed, candles are strictly frozen at the official exchange close
    if (!isSymbolMarketOpen(selectedSymbol, new Date(), effectiveMarket)) {
      return candles;
    }
    const targetClose = (displayPrice && displayPrice > 0) ? displayPrice : currentPrice;
    if (!targetClose || targetClose <= 0) return candles;
    const last = candles[candles.length - 1];
    if (!last || last.close === targetClose) return candles;

    // Safety guard: If targetClose has massive scale dislocation from last bar (> 25%), do not distort the candle
    const dislocation = Math.abs(targetClose - last.close) / Math.max(last.close, 0.0001);
    if (dislocation > 0.25) {
      return candles;
    }

    const dec = getInstrumentDecimals(selectedSymbol, targetClose);
    const updated = [...candles];
    updated[updated.length - 1] = {
      ...last,
      close: +targetClose.toFixed(dec),
      high: +Math.max(last.high, targetClose).toFixed(dec),
      low: (last.low > 0) ? +Math.min(last.low, targetClose).toFixed(dec) : +targetClose.toFixed(dec),
    };
    return updated;
  }, [candles, currentPrice, displayPrice, selectedSymbol, effectiveMarket]);

  const lastCandle = activeCandles[activeCandles.length - 1] ?? null;

  // Compute indicator results on active synchronized candles with warmup history
  const indicatorResults = useMemo(() => {
    const map = new Map<string, unknown>();
    for (const cfg of indicatorConfigs) {
      if (!cfg.enabled) continue;
      const key = cfg.id || cfg.type;
      let res: unknown = null;
      switch (cfg.type) {
        case 'SMA': res = calculateSMA(activeCandles, cfg.period); break;
        case 'EMA': res = calculateEMA(activeCandles, cfg.period); break;
        case 'RSI': res = calculateRSI(activeCandles, cfg.period); break;
        case 'MACD': res = calculateMACD(activeCandles, cfg.period, cfg.secondaryPeriod, cfg.tertiaryPeriod); break;
        case 'BOLLINGER_BANDS': res = calculateBollingerBands(activeCandles, cfg.period, cfg.multiplier); break;
        case 'VWAP': res = calculateVWAP(activeCandles); break;
        case 'SUPERTREND': res = calculateSupertrend(activeCandles, cfg.period, cfg.multiplier); break;
        case 'ICHIMOKU': res = calculateIchimoku(activeCandles, cfg.period, cfg.secondaryPeriod, cfg.tertiaryPeriod); break;
        case 'ATR': res = calculateATR(activeCandles, cfg.period); break;
        case 'STOCHASTIC': res = calculateStochastic(activeCandles, cfg.period, cfg.secondaryPeriod); break;
        case 'CVD': res = calculateCVD(activeCandles); break;
        case 'PARABOLIC_SAR': res = calculateParabolicSAR(activeCandles, cfg.step ?? 0.02, cfg.maxAf ?? 0.20); break;
        case 'ADX': res = calculateADX(activeCandles, cfg.period); break;
        case 'OBV': res = calculateOBV(activeCandles); break;
        case 'CCI': res = calculateCCI(activeCandles, cfg.period); break;
        case 'WILLIAMS_R': res = calculateWilliamsR(activeCandles, cfg.period); break;
        case 'MFI': res = calculateMFI(activeCandles, cfg.period); break;
        case 'EMA_RIBBON': res = calculateEmaRibbon(activeCandles, cfg.period || 20, cfg.secondaryPeriod || 50, cfg.multiplier || 100, cfg.tertiaryPeriod || 200); break;
        case 'PIVOT_POINTS': res = calculatePivotPoints(activeCandles, cfg.period || 15); break;
        case 'DONCHIAN': res = calculateDonchian(activeCandles, cfg.period); break;
        case 'HMA': res = calculateHMA(activeCandles, cfg.period); break;
        case 'CMF': res = calculateCMF(activeCandles, cfg.period); break;
      }
      if (res !== null) {
        map.set(key, res);
        // Fallback key by type if not already populated
        if (cfg.id && !map.has(cfg.type)) {
          map.set(cfg.type, res);
        }
      }
    }
    return map;
  }, [activeCandles, indicatorConfigs]);

  const handleAddIndicator = useCallback((type: IndicatorType) => {
    setIndicatorConfigs(prev => {
      const existingCount = prev.filter(c => c.type === type).length;
      const d = INDICATOR_DEFAULTS[type];
      const periods = DEFAULT_PERIOD_PROGRESSIONS[type] || [];
      const colors = DEFAULT_COLOR_PROGRESSIONS[type] || [];

      const period = existingCount < periods.length ? periods[existingCount] : d.period;
      const color = existingCount < colors.length ? colors[existingCount] : d.color;

      const newId = `${type.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const newConfig: IndicatorConfig = {
        id: newId,
        type,
        period,
        secondaryPeriod: d.secondaryPeriod,
        tertiaryPeriod: d.tertiaryPeriod,
        multiplier: d.multiplier,
        step: d.step ?? 0.02,
        maxAf: d.maxAf ?? 0.20,
        color,
        secondaryColor: d.secondaryColor,
        tertiaryColor: d.tertiaryColor,
        enabled: true,
      };

      const next = [...prev, newConfig];
      try {
        localStorage.setItem('mi007_chart_indicators_v2', JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  const handleRemoveIndicator = useCallback((idOrType: string) => {
    setIndicatorConfigs(prev => {
      const hasExactId = prev.some(c => c.id === idOrType);
      const next = hasExactId
        ? prev.filter(c => c.id !== idOrType)
        : prev.filter(c => c.type !== idOrType);
      try {
        localStorage.setItem('mi007_chart_indicators_v2', JSON.stringify(next));
      } catch {}
      return next;
    });
    setEditingIndicatorId(curr => (curr === idOrType ? null : curr));
  }, []);

  const handleToggleIndicatorVisibility = useCallback((idOrType: string) => {
    setIndicatorConfigs(prev => {
      const hasExactId = prev.some(c => c.id === idOrType);
      const next = prev.map(c => {
        const match = hasExactId ? c.id === idOrType : c.type === idOrType;
        if (match) {
          return { ...c, enabled: !c.enabled };
        }
        return c;
      });
      try {
        localStorage.setItem('mi007_chart_indicators_v2', JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  const toggleIndicator = useCallback((type: IndicatorType) => {
    setIndicatorConfigs(prev => {
      const exists = prev.some(c => c.type === type);
      let next: IndicatorConfig[];
      if (exists) {
        next = prev.filter(c => c.type !== type);
      } else {
        const d = INDICATOR_DEFAULTS[type];
        next = [
          ...prev,
          {
            id: `${type.toLowerCase()}-${Date.now()}`,
            type,
            period: d.period,
            secondaryPeriod: d.secondaryPeriod,
            tertiaryPeriod: d.tertiaryPeriod,
            multiplier: d.multiplier,
            color: d.color,
            secondaryColor: d.secondaryColor,
            tertiaryColor: d.tertiaryColor,
            enabled: true,
          },
        ];
      }
      try {
        localStorage.setItem('mi007_chart_indicators_v2', JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  const handleSaveIndicatorConfig = useCallback((updated: IndicatorConfig) => {
    setIndicatorConfigs(prev => {
      const targetId = updated.id || updated.type;
      const next = prev.map(c => {
        if ((c.id && c.id === targetId) || (!c.id && c.type === targetId)) {
          return { ...c, ...updated };
        }
        return c;
      });
      try {
        localStorage.setItem('mi007_chart_indicators_v2', JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  // Load drawings from localStorage per symbol
  useEffect(() => {
    drawingHistoryRef.current = [];
    try {
      const saved = localStorage.getItem(`mi007_drawings_${selectedSymbol}`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const valid = parsed.filter(d => d && d.id && d.tool && Array.isArray(d.points) && d.points.length > 0);
          setDrawings(valid);
        } else {
          setDrawings([]);
        }
      } else {
        setDrawings([]);
      }
    } catch {
      setDrawings([]);
    }
  }, [selectedSymbol]);

  const pushDrawingHistory = useCallback((snapshot: DrawingItem[]) => {
    const cloned = snapshot.map(d => ({
      ...d,
      points: d.points.map(p => ({ ...p })),
    }));
    drawingHistoryRef.current = [...drawingHistoryRef.current.slice(-49), cloned];
  }, []);

  const handleAddDrawing = useCallback((item: DrawingItem) => {
    setDrawings(prev => {
      pushDrawingHistory(prev);
      const next = [...prev, item];
      try {
        localStorage.setItem(`mi007_drawings_${selectedSymbol}`, JSON.stringify(next));
      } catch {}
      return next;
    });
    // Auto-revert back to Cursor / Pan & Crosshair mode if not locked
    if (!isDrawingModeLocked) {
      setActiveDrawingTool('NONE');
    }
  }, [selectedSymbol, isDrawingModeLocked, pushDrawingHistory]);

  const handleUpdateDrawing = useCallback((item: DrawingItem) => {
    setDrawings(prev => {
      const next = prev.map(d => d.id === item.id ? item : d);
      try {
        localStorage.setItem(`mi007_drawings_${selectedSymbol}`, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, [selectedSymbol]);

  const handleClearDrawings = useCallback(() => {
    if (isAllDrawingsLocked) return;
    setDrawings(prev => {
      const unlockedCount = prev.filter(d => !d.locked).length;
      if (unlockedCount === 0) return prev;
      pushDrawingHistory(prev);
      const remaining = prev.filter(d => d.locked);
      try {
        if (remaining.length > 0) {
          localStorage.setItem(`mi007_drawings_${selectedSymbol}`, JSON.stringify(remaining));
        } else {
          localStorage.removeItem(`mi007_drawings_${selectedSymbol}`);
        }
      } catch {}
      return remaining;
    });
    setSelectedDrawingId(null);
  }, [selectedSymbol, isAllDrawingsLocked, pushDrawingHistory]);

  const handleDeleteDrawing = useCallback((id: string) => {
    if (isAllDrawingsLocked) return;
    let wasDeleted = false;
    setDrawings(prev => {
      const target = prev.find(d => d.id === id);
      if (!target || target.locked) return prev;
      wasDeleted = true;
      pushDrawingHistory(prev);
      const next = prev.filter(d => d.id !== id);
      try {
        localStorage.setItem(`mi007_drawings_${selectedSymbol}`, JSON.stringify(next));
      } catch {}
      return next;
    });
    if (wasDeleted) {
      setSelectedDrawingId(curr => curr === id ? null : curr);
    }
  }, [selectedSymbol, isAllDrawingsLocked, pushDrawingHistory]);

  const handleUndoDrawing = useCallback(() => {
    setDrawings(prev => {
      if (drawingHistoryRef.current.length > 0) {
        const previousSnapshot = drawingHistoryRef.current[drawingHistoryRef.current.length - 1];
        drawingHistoryRef.current = drawingHistoryRef.current.slice(0, -1);
        try {
          localStorage.setItem(`mi007_drawings_${selectedSymbol}`, JSON.stringify(previousSnapshot));
        } catch {}
        return previousSnapshot;
      }
      if (isAllDrawingsLocked || prev.length === 0) return prev;
      // Fallback: remove last unlocked drawing
      const lastUnlockedIdx = [...prev].map((d, i) => (!d.locked ? i : -1)).filter(i => i !== -1).pop();
      if (lastUnlockedIdx === undefined) return prev;
      const next = prev.filter((_, idx) => idx !== lastUnlockedIdx);
      try {
        localStorage.setItem(`mi007_drawings_${selectedSymbol}`, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, [selectedSymbol, isAllDrawingsLocked]);

  // Chart Template Action Handlers
  const handleSelectTemplate = useCallback((tpl: ChartTemplate) => {
    setActiveTemplateIdState(tpl.id);
    setActiveTemplateId(tpl.id);
    setTimeframe(tpl.timeframe);
    setChartType(tpl.chartType);
    if (tpl.smcConfig) {
      const nextSmc = { ...tpl.smcConfig, enabled: tpl.showSmcOverlay };
      setSmcConfig(nextSmc);
      saveStoredSmcConfig(nextSmc);
    } else {
      setShowSmcOverlay(tpl.showSmcOverlay);
    }
    setShowVolumeProfile(tpl.showVolumeProfile);
    setShowVolume(tpl.showVolume);

    if (tpl.indicatorConfigs && tpl.indicatorConfigs.length > 0) {
      const normalized = tpl.indicatorConfigs.map((cfg, idx) => ({
        ...cfg,
        id: cfg.id || `${cfg.type.toLowerCase()}-${Date.now()}-${idx}`,
        enabled: cfg.enabled ?? true,
      }));
      setIndicatorConfigs(normalized);
      try {
        localStorage.setItem('mi007_chart_indicators_v2', JSON.stringify(normalized));
      } catch {}
    } else if (tpl.activeIndicators && tpl.activeIndicators.length > 0) {
      const migrated: IndicatorConfig[] = tpl.activeIndicators
        .filter((t) => Boolean(INDICATOR_DEFAULTS[t]))
        .map((t, idx) => {
          const d = INDICATOR_DEFAULTS[t];
          const custom = tpl.customConfigs?.[t];
          return {
            id: `${t.toLowerCase()}-${Date.now()}-${idx}`,
            type: t,
            period: custom?.period ?? d.period,
            secondaryPeriod: custom?.secondaryPeriod ?? d.secondaryPeriod,
            tertiaryPeriod: custom?.tertiaryPeriod ?? d.tertiaryPeriod,
            multiplier: custom?.multiplier ?? d.multiplier,
            color: custom?.color ?? d.color,
            secondaryColor: custom?.secondaryColor ?? d.secondaryColor,
            tertiaryColor: custom?.tertiaryColor ?? d.tertiaryColor,
            enabled: true,
          };
        });
      setIndicatorConfigs(migrated);
      try {
        localStorage.setItem('mi007_chart_indicators_v2', JSON.stringify(migrated));
      } catch {}
    } else {
      setIndicatorConfigs([]);
      try {
        localStorage.removeItem('mi007_chart_indicators_v2');
      } catch {}
    }
  }, []);

  // Track currently applied strategy so users can toggle / remove it cleanly
  const [activeStrategyId, setActiveStrategyId] = useState<string | null>(null);

  // Apply trading strategy corresponding indicators and overlays (without hijacking timeframe or leaking old overlays)
  const handleApplyStrategy = useCallback((strategyId: string) => {
    const setup = getStrategyIndicatorSetup(strategyId);
    setActiveStrategyId(strategyId);

    // 1. Apply indicators
    if (setup.indicatorConfigs && setup.indicatorConfigs.length > 0) {
      setIndicatorConfigs(setup.indicatorConfigs);
      try {
        localStorage.setItem('mi007_chart_indicators_v2', JSON.stringify(setup.indicatorConfigs));
      } catch {}
    } else {
      setIndicatorConfigs([]);
      try {
        localStorage.removeItem('mi007_chart_indicators_v2');
      } catch {}
    }

    // 2. Apply SMC overlay + strategy-specific SMC layer overrides
    if (setup.isSmc) {
      setSmcConfig((prev) => {
        const next = { ...prev, ...(setup.smcOverrides || {}), enabled: true };
        saveStoredSmcConfig(next);
        return next;
      });
      setTargetSetupId(setup.smcSetupId || undefined);
    } else {
      setSmcConfig((prev) => {
        const next = { ...prev, enabled: false };
        saveStoredSmcConfig(next);
        return next;
      });
      setTargetSetupId(undefined);
    }

    // 3. Strictly sync VPVR, Orderflow, Golden Flow SMC, Trend Fib, and Volume (no stale overlay leaks)
    setShowVolumeProfile(Boolean(setup.isVolumeProfile));

    setOrderFlowConfig((prev) => ({
      ...prev,
      ...(setup.isOrderFlow && setup.orderFlowOverrides ? setup.orderFlowOverrides : {}),
      enabled: Boolean(setup.isOrderFlow),
    }));

    setMi007Config((prev) => ({
      ...prev,
      enabled: Boolean(setup.enableGoldenFlow || setup.isQuantumAi),
    }));

    setShowTrendFibo(Boolean(setup.enableTrendFibo));

    if (setup.enableVolume) {
      setShowVolume(true);
    }
  }, []);

  // Remove the active strategy and cleanly reset all indicators/overlays it enabled
  const handleRemoveStrategy = useCallback(() => {
    setActiveStrategyId(null);
    setIndicatorConfigs([]);
    try {
      localStorage.removeItem('mi007_chart_indicators_v2');
    } catch {}
    setSmcConfig((prev) => {
      const next = { ...prev, enabled: false };
      saveStoredSmcConfig(next);
      return next;
    });
    setTargetSetupId(undefined);
    setShowVolumeProfile(false);
    setOrderFlowConfig((prev) => ({ ...prev, enabled: false }));
    setMi007Config((prev) => ({ ...prev, enabled: false }));
    setShowTrendFibo(false);
  }, []);

  const handleSaveToTemplate = useCallback((slotId: string) => {
    const existing = templates.find(t => t.id === slotId);
    const slotNum = existing?.slotNumber || parseInt(slotId.replace('tpl_', ''), 10) || 1;
    const updated: ChartTemplate = {
      id: slotId,
      slotNumber: slotNum,
      name: existing?.name || `Template ${slotNum}`,
      timeframe,
      chartType,
      activeIndicators,
      indicatorConfigs,
      showSmcOverlay,
      smcConfig,
      showVolumeProfile,
      showVolume,
      showVolumePanel,
      updatedAt: Date.now(),
    };
    const savedList = saveTemplate(updated);
    setTemplates(savedList);
    setActiveTemplateIdState(slotId);
    setActiveTemplateId(slotId);
    setSaveStatus('saved');
    setTimeout(() => setSaveStatus('idle'), 2000);
  }, [timeframe, chartType, activeIndicators, indicatorConfigs, showSmcOverlay, smcConfig, showVolumeProfile, showVolume, showVolumePanel, templates]);

  const handleSaveChartLayout = useCallback(() => {
    const slotId = activeTemplateId || 'tpl_1';
    handleSaveToTemplate(slotId);
  }, [activeTemplateId, handleSaveToTemplate]);

  const handleRenameTemplate = useCallback((slotId: string, newName: string) => {
    const updatedList = renameTemplate(slotId, newName);
    setTemplates(updatedList);
  }, []);

  const handleRemoveTemplate = useCallback((slotId: string) => {
    const updatedList = removeTemplate(slotId);
    setTemplates(updatedList);
  }, []);

  const handleClearAllIndicators = useCallback(() => {
    setActiveStrategyId(null);
    setIndicatorConfigs([]);
    setShowSmcOverlay(false);
    setSmcConfig((prev) => {
      const next = { ...prev, enabled: false };
      saveStoredSmcConfig(next);
      return next;
    });
    setTargetSetupId(undefined);
    setShowVolumeProfile(false);
    setOrderFlowConfig((prev) => ({ ...prev, enabled: false }));
    setMi007Config((prev) => ({ ...prev, enabled: false }));
    setShowTrendFibo(false);
    try {
      localStorage.removeItem('mi007_chart_indicators_v2');
    } catch {}
  }, []);

  const handleExportSnapshot = useCallback((mode: 'download' | 'clipboard' = 'download') => {
    if (!chartWrapperRef.current) return;
    const canvases = chartWrapperRef.current.querySelectorAll('canvas');
    if (canvases.length < 2) return;

    const bgCanvas = canvases[0];
    const fgCanvas = canvases[1];

    const srcW = bgCanvas.width;
    const srcH = bgCanvas.height;
    if (!srcW || !srcH) return;

    // Scaling proportional to canvas pixel density
    const dpr = Math.max(1, Math.round(srcW / (chartWrapperRef.current.clientWidth || 1)));
    const outerPad = Math.round(20 * dpr);
    const headerH = Math.round(68 * dpr);
    const footerH = Math.round(36 * dpr);

    const totalW = srcW + outerPad * 2;
    const totalH = srcH + headerH + footerH + outerPad * 2;

    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = totalW;
    exportCanvas.height = totalH;
    const ctx = exportCanvas.getContext('2d');
    if (!ctx) return;

    // 1. Institutional Card Background (Executive Obsidian Slate #0B0F19)
    ctx.fillStyle = '#0B0F19';
    ctx.fillRect(0, 0, totalW, totalH);

    // Card Outer Border
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 1.5 * dpr;
    ctx.strokeRect(outerPad / 2, outerPad / 2, totalW - outerPad, totalH - outerPad);

    // 2. Executive Header
    const hX = outerPad;
    const hY = outerPad;

    // Glowing Live Accent Dot + Brand Title
    ctx.beginPath();
    ctx.arc(hX + 6 * dpr, hY + 14 * dpr, 3.5 * dpr, 0, Math.PI * 2);
    ctx.fillStyle = '#10B981';
    ctx.fill();

    ctx.font = `bold ${Math.round(11 * dpr)}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
    ctx.fillStyle = '#10B981';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('MARKET INTELLIGENCE - 007', hX + 16 * dpr, hY + 14 * dpr);

    // Symbol Name
    ctx.font = `900 ${Math.round(22 * dpr)}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
    ctx.fillStyle = '#F8FAFC';
    ctx.fillText(selectedSymbol, hX, hY + 44 * dpr);
    const symWidth = ctx.measureText(selectedSymbol).width;

    // Timeframe Badge
    const tfX = hX + symWidth + 12 * dpr;
    const tfY = hY + 33 * dpr;
    const tfW = 40 * dpr;
    const tfH = 20 * dpr;
    ctx.fillStyle = 'rgba(16, 185, 129, 0.15)';
    ctx.fillRect(tfX, tfY, tfW, tfH);
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.5)';
    ctx.lineWidth = 1 * dpr;
    ctx.strokeRect(tfX, tfY, tfW, tfH);
    ctx.font = `bold ${Math.round(11 * dpr)}px "JetBrains Mono", monospace`;
    ctx.fillStyle = '#34D399';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(timeframe, tfX + tfW / 2, tfY + tfH / 2);

    // Market Badge
    const mktX = tfX + tfW + 8 * dpr;
    const mktW = 64 * dpr;
    ctx.fillStyle = 'rgba(59, 130, 246, 0.15)';
    ctx.fillRect(mktX, tfY, mktW, tfH);
    ctx.strokeStyle = 'rgba(59, 130, 246, 0.4)';
    ctx.strokeRect(mktX, tfY, mktW, tfH);
    ctx.font = `bold ${Math.round(10 * dpr)}px "JetBrains Mono", monospace`;
    ctx.fillStyle = '#60A5FA';
    ctx.fillText(effectiveMarket.toUpperCase(), mktX + mktW / 2, tfY + tfH / 2);

    // Header Right: Price + Delta %
    const rightX = totalW - outerPad;
    if (displayPrice !== undefined && displayPrice > 0) {
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.font = `900 ${Math.round(22 * dpr)}px "JetBrains Mono", monospace`;
      ctx.fillStyle = '#F8FAFC';
      const snapDec = getInstrumentDecimals(selectedSymbol, displayPrice);
      const priceStr = `${currency}${displayPrice.toLocaleString(undefined, { minimumFractionDigits: snapDec, maximumFractionDigits: snapDec })}`;
      ctx.fillText(priceStr, rightX, hY + 44 * dpr);

      if (displayChangePct !== undefined) {
        const isUp = (displayChangePct >= 0);
        const chgColor = isUp ? '#10B981' : '#F43F5E';
        ctx.font = `bold ${Math.round(12 * dpr)}px "JetBrains Mono", monospace`;
        ctx.fillStyle = chgColor;
        const chgStr = `${isUp ? '+' : ''}${displayChangePct.toFixed(2)}% ${isUp ? '▲' : '▼'}`;
        ctx.fillText(chgStr, rightX, hY + 14 * dpr);
      }
    }

    // 3. Main Chart Canvas Area (Framed within card with zero cutoffs)
    const chartCanvasY = hY + headerH;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(outerPad, chartCanvasY, srcW, srcH);

    // Draw background layer (candles, indicators, grids, VPVR, SMC)
    ctx.drawImage(bgCanvas, outerPad, chartCanvasY, srcW, srcH);

    // Draw foreground layer (drawings, annotations)
    ctx.drawImage(fgCanvas, outerPad, chartCanvasY, srcW, srcH);

    // Crisp card inner border around chart
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1 * dpr;
    ctx.strokeRect(outerPad, chartCanvasY, srcW, srcH);

    // 4. Executive Footer Bar
    const fY = chartCanvasY + srcH + 12 * dpr;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `${Math.round(10.5 * dpr)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillStyle = '#94A3B8';
    const activeIndNames = indicatorConfigs
      .filter(c => c.enabled)
      .map(c => `${INDICATOR_DEFAULTS[c.type]?.label || c.type}(${c.period})`);
    if (showMi007) activeIndNames.push('MI-007');
    if (showSmcOverlay) activeIndNames.push('SMC Pro');
    if (showVolumeProfile) activeIndNames.push('VPVR');
    const indString = activeIndNames.length > 0 ? `Active: ${activeIndNames.join(' · ')}` : 'Clean Technical View';
    ctx.fillText(indString, outerPad, fY + 10 * dpr);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#64748B';
    const timestampStr = `${new Date().toUTCString()} · Synthetix Analytics`;
    ctx.fillText(timestampStr, rightX, fY + 10 * dpr);

    // Output Image File or Blob
    if (mode === 'download') {
      const dataUrl = exportCanvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `${selectedSymbol}_${timeframe}_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '_')}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setSnapshotStatus('captured');
      setTimeout(() => setSnapshotStatus('idle'), 2500);
    } else if (mode === 'clipboard') {
      exportCanvas.toBlob(async (blob) => {
        const triggerDownload = () => {
          const dataUrl = exportCanvas.toDataURL('image/png');
          const a = document.createElement('a');
          a.href = dataUrl;
          a.download = `${selectedSymbol}_${timeframe}.png`;
          a.click();
          setSnapshotStatus('captured');
          setTimeout(() => setSnapshotStatus('idle'), 2500);
        };
        if (blob && navigator.clipboard && window.ClipboardItem) {
          try {
            await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
            setSnapshotStatus('captured');
            setTimeout(() => setSnapshotStatus('idle'), 2500);
          } catch (e) {
            console.warn('Clipboard write failed, downloading instead:', e);
            triggerDownload();
          }
        } else {
          triggerDownload();
        }
      }, 'image/png');
    }
  }, [selectedSymbol, timeframe, effectiveMarket, currency, displayPrice, displayChangePct, indicatorConfigs, showMi007, showSmcOverlay, showVolumeProfile]);

  return (
    <div
      ref={fullscreenContainerRef}
      className={`flex flex-col h-full bg-[var(--color-chart-bg)] text-[var(--theme-card-text)] overflow-hidden relative transition-all ${
        isFullscreen
          ? 'fixed inset-0 z-[9999] rounded-none border-none shadow-none w-screen h-screen'
          : isStandalone
          ? 'w-full h-full rounded-none border-none shadow-none'
          : 'rounded-xl border border-[var(--theme-card-border)] shadow-xs'
      }`}
    >
      {/* ── Top Instrument Search Bar ── */}
      <ChartSymbolSearch
        selectedSymbol={selectedSymbol}
        market={market}
        backHref={backHref}
        backLabel={backLabel}
        isStandalone={isStandalone}
        onSelectInstrument={(item: ChartInstrumentItem) => {
          setSelectedSymbol(item.symbol);
          const targetMkt = item.market || getSymbolEffectiveMarket(item.symbol, market);
          if (typeof window !== 'undefined' && window.location.pathname.startsWith('/chart/')) {
            const url = new URL(window.location.href);
            url.pathname = `/chart/${item.symbol}`;
            url.searchParams.set('market', targetMkt);
            window.history.pushState(null, '', url.toString());
          }
        }}
      />

      {/* ── Top Dropdown Toolbar ── */}
      <ChartToolbar
        timeframe={timeframe}
        chartType={chartType}
        candleColors={candleColors}
        showVolume={showVolume}
        showVolumePanel={showVolumePanel}
        showSmcOverlay={showSmcOverlay}
        smcConfig={smcConfig}
        onSmcConfigChange={handleSmcConfigChange}
        showOrderFlow={orderFlowConfig.enabled}
        orderFlowConfig={orderFlowConfig}
        onToggleOrderFlow={() => handleOrderFlowConfigChange({ ...orderFlowConfig, enabled: !orderFlowConfig.enabled })}
        onOrderFlowConfigChange={handleOrderFlowConfigChange}
        orderFlowSignalsCount={orderFlowData?.signals.length || 0}
        onOpenOrderFlowSignals={() => setIsOfSignalsOpen(true)}
        showMi007={showMi007}
        mi007Config={mi007Config}
        onToggleMi007={handleToggleMi007}
        onMi007ConfigChange={handleMi007ConfigChange}
        showTrendFibo={showTrendFibo}
        onToggleTrendFibo={handleToggleTrendFibo}
        showVolumeProfile={showVolumeProfile}
        showMagnifier={isMagnifierActive}
        onToggleMagnifier={handleToggleMagnifier}
        cursorMode={cursorMode}
        activeIndicators={activeIndicators}
        indicators={indicatorConfigs}
        engineStatus={status}
        isLiveFromEngine={isLiveFromEngine}
        isMarketOpen={isSymbolMarketOpen(selectedSymbol)}
        symbol={selectedSymbol}
        currency={currency}
        displayPrice={displayPrice}
        displayChange={displayChange}
        displayChangePct={displayChangePct}
        templates={templates}
        activeTemplateId={activeTemplateId}
        saveStatus={saveStatus}
        snapshotStatus={snapshotStatus}
        isFullscreen={isFullscreen}
        onToggleFullscreen={handleToggleFullscreen}
        chartLayout={chartLayout}
        onChangeChartLayout={onChangeChartLayout}
        candleRangeMs={candles.length > 0 ? { minMs: candles[0].openTime, maxMs: candles[candles.length - 1].openTime } : null}
        isGoToActive={Boolean(goToRange && !goToRange.reset)}
        activeGoToLabel={goToRange && !goToRange.reset ? goToRange.label : undefined}
        onGoToRange={handleGoToRange}
        onTimeframeChange={setTimeframe}
        onChartTypeChange={setChartType}
        onCandleColorsChange={setCandleColors}
        onOpenChartColors={() => setIsChartColorsOpen(true)}
        onOpenSmcColors={(tab) => setSmcColorModalTab(tab)}
        onToggleVolume={() => setShowVolume(v => !v)}
        onToggleVolumePanel={() => setShowVolumePanel(v => !v)}
        onToggleSmcOverlay={() => setShowSmcOverlay(v => !v)}
        onToggleVolumeProfile={() => setShowVolumeProfile(v => !v)}
        onToggleIndicator={toggleIndicator}
        onAddIndicator={handleAddIndicator}
        onRemoveIndicator={handleRemoveIndicator}
        onToggleIndicatorVisibility={handleToggleIndicatorVisibility}
        onOpenIndicatorSettings={(idOrType) => setEditingIndicatorId(idOrType)}
        onSelectTemplate={handleSelectTemplate}
        onSaveToTemplate={handleSaveToTemplate}
        onRenameTemplate={handleRenameTemplate}
        onRemoveTemplate={handleRemoveTemplate}
        onSaveChartLayout={handleSaveChartLayout}
        onClearAllIndicators={handleClearAllIndicators}
        onExportSnapshot={handleExportSnapshot}
        activeStrategyId={activeStrategyId}
        onApplyStrategy={handleApplyStrategy}
        onRemoveStrategy={handleRemoveStrategy}
      />

      {/* ── OHLCV Bar with Symbol context ── */}
      <OHLCVHeader
        symbol={selectedSymbol}
        candle={hoveredCandle || lastCandle}
        currency={currency}
        timeframe={timeframe}
        currentPrice={hoveredCandle ? hoveredCandle.close : displayPrice}
        isLive={!hoveredCandle && isLiveFromEngine && isSymbolMarketOpen(selectedSymbol, new Date(), effectiveMarket)}
        onTimeframeChange={setTimeframe}
      />

      {/* ── Main Chart Workspace: Left Institutional Drawing Toolbar + Canvas Area ── */}
      <div className="flex-1 min-h-0 flex flex-row relative bg-[var(--color-chart-bg)]">
        {/* Left Vertical Institutional Drawing Toolbar */}
        <DrawingToolbar
          activeDrawingTool={activeDrawingTool}
          cursorMode={cursorMode}
          onDrawingToolChange={handleSelectDrawingTool}
          onCursorModeChange={setCursorMode}
          onClearDrawings={handleClearDrawings}
          onUndoDrawing={handleUndoDrawing}
          onOpenObjectsTree={() => setIsDrawingsManagerOpen(true)}
          isMagnetActive={isMagnetActive}
          onToggleMagnet={() => setIsMagnetActive(m => !m)}
          isMagnifierActive={isMagnifierActive}
          onToggleMagnifier={handleToggleMagnifier}
          isDrawingModeLocked={isDrawingModeLocked}
          onToggleDrawingModeLock={handleToggleDrawingModeLock}
          isAllDrawingsLocked={isAllDrawingsLocked}
          onToggleLockAllDrawings={() => setIsAllDrawingsLocked(l => !l)}
          isAllDrawingsHidden={isAllDrawingsHidden}
          onToggleHideAllDrawings={() => setIsAllDrawingsHidden(h => !h)}
          drawingsCount={drawings.length}
        />

        {/* Chart Canvas Area */}
        <div ref={chartWrapperRef} className="flex-1 min-h-0 relative bg-[var(--color-chart-bg)] overflow-hidden">
          {isLoadingCandles && candles.length === 0 && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-transparent pointer-events-none">
              <span className="w-5 h-5 rounded-full border-2 border-emerald-500 border-t-transparent animate-spin" />
            </div>
          )}

          <CandlestickCanvas
            candles={activeCandles}
            chartType={chartType}
            candleColors={candleColors}
            showVolume={showVolume}
            showVolumePanel={showVolumePanel}
            showSmcOverlay={showSmcOverlay}
            smcConfig={smcConfigWithHtf}
            showOrderFlow={orderFlowConfig.enabled}
            orderFlowConfig={orderFlowConfig}
            orderFlowData={orderFlowData}
            showMi007={showMi007}
            mi007Config={mi007Config}
            mi007Data={mi007Data}
            showTrendFibo={showTrendFibo}
            showVolumeProfile={showVolumeProfile}
            showFnoOverlay={false}
            fnoLevels={undefined}
            strategyOverlay={undefined}
            indicators={indicatorConfigs}
            indicatorResults={indicatorResults}
            currentPriceOverride={displayPrice}
            timeframe={timeframe}
            isMarketOpen={isSymbolMarketOpen(selectedSymbol)}
            symbol={selectedSymbol}
            showMagnifier={isMagnifierActive}
            onToggleMagnifier={handleToggleMagnifier}
            targetCandleTime={targetCandleTime}
            goToRange={goToRange}
            onClearGoToRange={handleClearGoToRange}
            targetSetupId={targetSetupId}
            targetSmcSetup={targetSmcSetup}
            activeDrawingTool={activeDrawingTool}
            cursorMode={cursorMode}
            drawings={drawings}
            selectedDrawingId={selectedDrawingId}
            isMagnetActive={isMagnetActive}
            isDrawingModeLocked={isDrawingModeLocked}
            isAllDrawingsLocked={isAllDrawingsLocked}
            isAllDrawingsHidden={isAllDrawingsHidden}
            onAddDrawing={handleAddDrawing}
            onUpdateDrawing={handleUpdateDrawing}
            onDeleteDrawing={handleDeleteDrawing}
            onSelectDrawing={setSelectedDrawingId}
            onUndoDrawing={handleUndoDrawing}
            onDrawingToolChange={handleSelectDrawingTool}
            onToggleMagnet={() => setIsMagnetActive(m => !m)}
            onToggleDrawingModeLock={handleToggleDrawingModeLock}
            onToggleLockAllDrawings={() => setIsAllDrawingsLocked(l => !l)}
            onToggleHideAllDrawings={() => setIsAllDrawingsHidden(h => !h)}
            onExportSnapshot={handleExportSnapshot}
            onOpenObjectTree={() => setIsDrawingsManagerOpen(true)}
            onHoverCandle={setHoveredCandle}
            className="h-full"
          />

          {/* Top-Left Inside Chart: Active Indicator Legend (TradingView standard compact micro-badges) */}
          <div
            className="absolute top-2 left-3 z-40 flex flex-wrap items-center gap-1.5 pointer-events-auto max-w-[calc(100%-90px)]"
            onPointerDown={(e) => e.stopPropagation()}
          >
            {indicatorConfigs.map(cfg => {
                const instanceId = cfg.id || cfg.type;
                const isVis = cfg.enabled !== false;
                return (
                  <div
                    key={instanceId}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => e.stopPropagation()}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      setEditingIndicatorId(instanceId);
                    }}
                    title="Double-click to open settings"
                    className={`flex items-center gap-1.5 px-2 py-0.5 rounded-md border shadow-sm text-[11px] font-mono group transition-colors cursor-pointer select-none ${
                      isVis
                        ? 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                        : 'bg-white/70 border-slate-200/70 text-slate-400 line-through'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full flex-shrink-0 ${!isVis ? 'opacity-40' : ''}`}
                      style={{ backgroundColor: cfg.color }}
                    />
                    <span className="font-bold select-none">
                      {formatIndicatorBadgeLabel(cfg)}
                    </span>
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleIndicatorVisibility(instanceId);
                      }}
                      title={isVis ? 'Hide Indicator' : 'Show Indicator'}
                      className="w-5 h-5 flex items-center justify-center rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors text-[10px] cursor-pointer"
                    >
                      {isVis ? '👁' : '👁‍🗨'}
                    </button>
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingIndicatorId(instanceId);
                      }}
                      title="Settings"
                      className="w-5 h-5 flex items-center justify-center rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                    >
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="3" />
                        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRemoveIndicator(instanceId);
                      }}
                      title="Remove"
                      className="w-5 h-5 flex items-center justify-center rounded text-slate-400 hover:text-rose-600 hover:bg-slate-100 transition-colors font-bold text-xs cursor-pointer"
                    >
                      ×
                    </button>
                  </div>
                );
              })}
            </div>
        </div>
      </div>

      {/* ── Indicator Settings Modal ── */}
      {currentEditingConfig && (
        <IndicatorSettingsModal
          key={currentEditingConfig.id || currentEditingConfig.type}
          indicator={currentEditingConfig}
          isOpen={!!editingIndicatorId}
          onClose={() => setEditingIndicatorId(null)}
          onSave={handleSaveIndicatorConfig}
        />
      )}

      {/* ── Drawings Manager / Objects Tree Modal ── */}
      <DrawingsManagerModal
        isOpen={isDrawingsManagerOpen}
        onClose={() => setIsDrawingsManagerOpen(false)}
        drawings={drawings}
        selectedDrawingId={selectedDrawingId}
        isAllDrawingsLocked={isAllDrawingsLocked}
        onSelectDrawing={(id) => {
          setSelectedDrawingId(id);
        }}
        onUpdateDrawing={handleUpdateDrawing}
        onDeleteDrawing={handleDeleteDrawing}
        onClearAllDrawings={handleClearDrawings}
      />

      {/* ── Order Flow Signals & Setups Inspector Modal ── */}
      <OrderFlowSignalsModal
        isOpen={isOfSignalsOpen}
        onClose={() => setIsOfSignalsOpen(false)}
        signals={orderFlowData?.signals || []}
        symbol={selectedSymbol}
      />


      {/* ── Keyboard Shortcuts Cheat Sheet Modal ('?') ── */}
      <ChartHotkeysModal
        isOpen={isHotkeysOpen}
        onClose={() => setIsHotkeysOpen(false)}
      />

      {/* ── MT4-Style Chart Properties — Colors Modal ('F8') ── */}
      <ChartColorsModal
        isOpen={isChartColorsOpen}
        colors={candleColors}
        onChange={setCandleColors}
        onClose={() => setIsChartColorsOpen(false)}
      />

      {/* ── MT4-Style MI-007 SMC & Golden Flow SMC Colors Modal ── */}
      <SmcColorsModal
        isOpen={smcColorModalTab !== null}
        initialTab={smcColorModalTab || 'SMC'}
        smcColors={smcConfig.colors}
        mi007Colors={mi007Config.colors}
        onChangeSmcColors={(colors) => handleSmcConfigChange({ ...smcConfig, colors })}
        onChangeMi007Colors={(colors) => handleMi007ConfigChange({ colors })}
        onClose={() => setSmcColorModalTab(null)}
      />

      {/* ── MI-007 Intelligence, Broker Ticket & Backtesting Lab Modal (accessible for Golden Flow, SMC, Orderflow & Fibo Extn) ── */}
      {(mi007Config.enabled || showSmcOverlay || orderFlowConfig.enabled || showTrendFibo) && (
        <button
          onClick={() => setIsMi007LabOpen(true)}
          title="Open MI-007 AI Intelligence, Broker Order Ticket & Backtest Lab"
          className="fixed bottom-4 right-4 z-40 px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-500/90 hover:bg-amber-400 text-slate-950 shadow-lg border border-amber-300/40 transition cursor-pointer"
        >
          MI-007 Intelligence &amp; Backtest
        </button>
      )}
      <Mi007IntelligenceModal
        isOpen={isMi007LabOpen}
        onClose={() => setIsMi007LabOpen(false)}
        candles={candles}
        symbol={selectedSymbol}
        timeframe={timeframe}
        defaultModule={
          mi007Config.enabled
            ? 'GOLDEN_FLOW'
            : showSmcOverlay
            ? 'SMC'
            : orderFlowConfig.enabled
            ? 'ORDERFLOW'
            : showTrendFibo
            ? 'FIBO'
            : 'GOLDEN_FLOW'
        }
      />
    </div>
  );
}
