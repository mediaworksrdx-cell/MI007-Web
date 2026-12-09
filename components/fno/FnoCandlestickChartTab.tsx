// ─── F&O Interactive Futures & Option Strike Candlestick Charts ───────────────
// Real-time Candlestick Charts for Futures and individual Call (CE) & Put (PE) strikes.
// Full Main Chart Parity: ChartToolbar (Timeframes, Chart Types, 22 Indicators & Strategies,
// MI-007 Hub: SMC / Orderflow / Golden Flow SMC / Trend Fibo, VOL, VPVR, Magnifier, Templates,
// Save, Snapshot, Fullscreen, Go to Date & Time), DrawingToolbar + Object Tree, Split Dual View,
// Candlestick Pattern Recognition, and Option Greeks Breakdown.
'use client';

import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import {
  FnoInstrument,
  OptionChainData,
  FuturesTermStructure,
  OptionType,
  OptionContract,
  TradeAction,
  Greeks,
} from '@/lib/fno/fnoTypes';
import { calculateBSPrice } from '@/lib/fno/blackScholes';
import { getBsmPricingParams } from '@/lib/fno/fnoConfig';
import type {
  Candle,
  ChartType,
  IndicatorType,
  IndicatorConfig,
  Timeframe,
} from '@/lib/types';
import { getInstrumentDecimals } from '@/lib/types';
import type { DrawingItem, DrawingToolType } from '@/lib/drawingTypes';
import {
  INDICATOR_DEFAULTS,
  formatIndicatorBadgeLabel,
  calculateSMA,
  calculateEMA,
  calculateRSI,
  calculateMACD,
  calculateBollingerBands,
  calculateVWAP,
  calculateSupertrend,
  calculateATR,
  calculateStochastic,
  calculateIchimoku,
  calculateCVD,
  calculateParabolicSAR,
  calculateADX,
  calculateOBV,
  calculateCCI,
  calculateWilliamsR,
  calculateMFI,
  calculateEmaRibbon,
  calculatePivotPoints,
  calculateDonchian,
  calculateHMA,
  calculateCMF,
} from '@/lib/chartRenderer';
import { getMockCandles } from '@/lib/mockData';
import { fetchCandles } from '@/lib/tradeEngineClient';
import { useTradeEngine } from '@/lib/tradeEngineContext';
import {
  ChartTemplate,
  getStoredTemplates,
  saveTemplate,
  renameTemplate,
  removeTemplate,
  getActiveTemplateId,
  setActiveTemplateId,
} from '@/lib/chartTemplates';
import {
  SmcConfig,
  getStoredSmcConfig,
  saveStoredSmcConfig,
} from '@/lib/smcEngine';
import {
  OrderFlowConfig,
  DEFAULT_ORDER_FLOW_CONFIG,
} from '@/lib/orderflow/types';
import { analyzeOrderFlow } from '@/lib/orderflow/orderFlowEngine';
import { analyzeMi007Strategy } from '@/lib/mi007/mi007Engine';
import { Mi007Config, DEFAULT_MI007_CONFIG } from '@/lib/mi007/types';
import { getStrategyIndicatorSetup } from '@/lib/screener/strategyIndicatorMap';
import { isSymbolMarketOpen } from '@/lib/marketHours';
import { ChartToolbar } from '@/components/chart/ChartToolbar';
import { CandlestickCanvas } from '@/components/chart/CandlestickCanvas';
import { OHLCVHeader } from '@/components/chart/OHLCVHeader';
import { DrawingToolbar, type CursorMode } from '@/components/chart/DrawingToolbar';
import { IndicatorSettingsModal } from '@/components/chart/IndicatorSettingsModal';
import { DrawingsManagerModal } from '@/components/chart/DrawingsManagerModal';
import { OrderFlowSignalsModal } from '@/components/chart/OrderFlowSignalsModal';
import { Mi007IntelligenceModal } from '@/components/chart/Mi007IntelligenceModal';
import { ChartHotkeysModal } from '@/components/chart/ChartHotkeysModal';

export type ChartContractMode = 'FUTURES' | 'CE' | 'PE';
export type ChartLayoutMode = 'SINGLE' | 'DUAL';

export interface FnoCandlestickChartTabProps {
  instrument: FnoInstrument;
  chainData: OptionChainData;
  termStructure: FuturesTermStructure;
  selectedExpiry: string;
  onSelectExpiry: (exp: string) => void;
  initialContractType?: 'FUTURES' | 'CE' | 'PE';
  initialStrike?: number;
  onAddLegToBuilder?: (
    action: TradeAction,
    instrument: 'CE' | 'PE',
    strike: number,
    price: number,
    iv: number,
    greeks: Greeks
  ) => void;
  onOpenBuilderTab?: () => void;
}

interface PatternInfo {
  name: string;
  type: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  description: string;
  reliability: 'HIGH' | 'MEDIUM' | 'MODERATE';
}

const TIMEFRAME_MS: Record<string, number> = {
  '1m': 60_000,
  '5m': 300_000,
  '15m': 900_000,
  '30m': 1_800_000,
  '1H': 3_600_000,
  '4H': 14_400_000,
  '1D': 86_400_000,
  '1W': 604_800_000,
  '1M': 30 * 86_400_000,
};

const DEFAULT_PERIOD_PROGRESSIONS: Partial<Record<IndicatorType, number[]>> = {
  EMA: [9, 21, 50, 200, 100],
  SMA: [20, 50, 200, 100],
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
  EMA: ['#3B82F6', '#F59E0B', '#10B981', '#EC4899', '#8B5CF6'],
  SMA: ['#6366F1', '#EC4899', '#14B8A6', '#F97316', '#06B6D4'],
  RSI: ['#8B5CF6', '#EC4899', '#06B6D4'],
  BOLLINGER_BANDS: ['#6366F1', '#3B82F6'],
  SUPERTREND: ['#10B981', '#059669'],
};

function computeIndicatorResults(
  candles: Candle[],
  indicatorConfigs: IndicatorConfig[]
): Map<string, unknown> {
  const map = new Map<string, unknown>();
  if (candles.length === 0) return map;
  for (const cfg of indicatorConfigs) {
    if (!cfg.enabled) continue;
    const key = cfg.id || cfg.type;
    let res: unknown = null;
    switch (cfg.type) {
      case 'SMA': res = calculateSMA(candles, cfg.period); break;
      case 'EMA': res = calculateEMA(candles, cfg.period); break;
      case 'RSI': res = calculateRSI(candles, cfg.period); break;
      case 'MACD': res = calculateMACD(candles, cfg.period, cfg.secondaryPeriod, cfg.tertiaryPeriod); break;
      case 'BOLLINGER_BANDS': res = calculateBollingerBands(candles, cfg.period, cfg.multiplier); break;
      case 'VWAP': res = calculateVWAP(candles); break;
      case 'SUPERTREND': res = calculateSupertrend(candles, cfg.period, cfg.multiplier); break;
      case 'ICHIMOKU': res = calculateIchimoku(candles, cfg.period, cfg.secondaryPeriod, cfg.tertiaryPeriod); break;
      case 'ATR': res = calculateATR(candles, cfg.period); break;
      case 'STOCHASTIC': res = calculateStochastic(candles, cfg.period, cfg.secondaryPeriod); break;
      case 'CVD': res = calculateCVD(candles); break;
      case 'PARABOLIC_SAR': res = calculateParabolicSAR(candles, cfg.step ?? 0.02, cfg.maxAf ?? 0.20); break;
      case 'ADX': res = calculateADX(candles, cfg.period); break;
      case 'OBV': res = calculateOBV(candles); break;
      case 'CCI': res = calculateCCI(candles, cfg.period); break;
      case 'WILLIAMS_R': res = calculateWilliamsR(candles, cfg.period); break;
      case 'MFI': res = calculateMFI(candles, cfg.period); break;
      case 'EMA_RIBBON': res = calculateEmaRibbon(candles, cfg.period || 20, cfg.secondaryPeriod || 50, cfg.multiplier || 100, cfg.tertiaryPeriod || 200); break;
      case 'PIVOT_POINTS': res = calculatePivotPoints(candles, cfg.period || 15); break;
      case 'DONCHIAN': res = calculateDonchian(candles, cfg.period); break;
      case 'HMA': res = calculateHMA(candles, cfg.period); break;
      case 'CMF': res = calculateCMF(candles, cfg.period); break;
    }
    if (res !== null) {
      map.set(key, res);
      if (cfg.id && !map.has(cfg.type)) {
        map.set(cfg.type, res);
      }
    }
  }
  return map;
}

function detectCandlePattern(candles: Candle[]): PatternInfo | null {
  if (candles.length < 3) return null;
  const c1 = candles[candles.length - 1];
  const c2 = candles[candles.length - 2];
  const c3 = candles[candles.length - 3];

  const body1 = Math.abs(c1.close - c1.open);
  const range1 = c1.high - c1.low || 0.001;
  const upperWick1 = c1.high - Math.max(c1.open, c1.close);
  const lowerWick1 = Math.min(c1.open, c1.close) - c1.low;
  const isGreen1 = c1.close >= c1.open;

  const body2 = Math.abs(c2.close - c2.open);
  const isGreen2 = c2.close >= c2.open;

  const body3 = Math.abs(c3.close - c3.open);
  const isGreen3 = c3.close >= c3.open;

  if (lowerWick1 >= 2 * body1 && upperWick1 <= 0.2 * body1 && !isGreen2) {
    return {
      name: 'Hammer Reversal',
      type: 'BULLISH',
      description: 'Long lower shadow indicates institutional absorption of sell orders.',
      reliability: 'HIGH',
    };
  }
  if (upperWick1 >= 2 * body1 && lowerWick1 <= 0.2 * body1 && isGreen2) {
    return {
      name: 'Shooting Star',
      type: 'BEARISH',
      description: 'Long upper shadow reflects buyers rejected at high resistance.',
      reliability: 'HIGH',
    };
  }
  if (isGreen1 && !isGreen2 && c1.open <= c2.close && c1.close >= c2.open && body1 > body2) {
    return {
      name: 'Bullish Engulfing',
      type: 'BULLISH',
      description: 'Buyers completely enveloped previous selling candle with momentum.',
      reliability: 'HIGH',
    };
  }
  if (!isGreen1 && isGreen2 && c1.open >= c2.close && c1.close <= c2.open && body1 > body2) {
    return {
      name: 'Bearish Engulfing',
      type: 'BEARISH',
      description: 'Heavy distribution extinguished previous bullish advance.',
      reliability: 'HIGH',
    };
  }
  if (!isGreen3 && isGreen1 && body2 < body1 * 0.4 && body2 < body3 * 0.4 && c1.close > (c3.open + c3.close) / 2) {
    return {
      name: 'Morning Star',
      type: 'BULLISH',
      description: 'Classic 3-candle exhaustion followed by vigorous trend reversal.',
      reliability: 'HIGH',
    };
  }
  if (body1 / range1 < 0.08) {
    return {
      name: 'Doji Equilibrium',
      type: 'NEUTRAL',
      description: 'Tug-of-war between option writers and buyers in temporary balance.',
      reliability: 'MEDIUM',
    };
  }
  if (body1 / range1 > 0.88) {
    return isGreen1
      ? {
          name: 'Bullish Marubozu',
          type: 'BULLISH',
          description: 'Pure directional expansion with virtually zero wick rejection.',
          reliability: 'MEDIUM',
        }
      : {
          name: 'Bearish Marubozu',
          type: 'BEARISH',
          description: 'Aggressive selling pressure with relentless downside volume.',
          reliability: 'MEDIUM',
        };
  }
  return null;
}

export function FnoCandlestickChartTab({
  instrument,
  chainData,
  termStructure,
  selectedExpiry,
  onSelectExpiry,
  initialContractType = 'FUTURES',
  initialStrike,
  onAddLegToBuilder,
  onOpenBuilderTab,
}: FnoCandlestickChartTabProps) {
  const { status: engineStatus } = useTradeEngine();

  // ── F&O Contract Modes & View Layout ──
  const [layoutMode, setLayoutMode] = useState<ChartLayoutMode>('SINGLE');
  const [contractType, setContractType] = useState<ChartContractMode>(initialContractType);
  const [timeframe, setTimeframe] = useState<Timeframe>('5m');
  const [chartType, setChartType] = useState<ChartType>('CANDLESTICK');

  // ── Drawing Tools & Canvas State ──
  const [activeDrawingTool, setActiveDrawingTool] = useState<DrawingToolType>('NONE');
  const [cursorMode, setCursorMode] = useState<CursorMode>('crosshair');
  const [drawings, setDrawings] = useState<DrawingItem[]>([]);
  const [selectedDrawingId, setSelectedDrawingId] = useState<string | null>(null);
  const [isDrawingsManagerOpen, setIsDrawingsManagerOpen] = useState(false);
  const [isMagnetActive, setIsMagnetActive] = useState(false);
  const [isDrawingModeLocked, setIsDrawingModeLocked] = useState(false);
  const [isAllDrawingsLocked, setIsAllDrawingsLocked] = useState(false);
  const [isAllDrawingsHidden, setIsAllDrawingsHidden] = useState(false);
  const [showMagnifier, setShowMagnifier] = useState(() => {
    if (typeof window !== 'undefined') {
      try {
        return localStorage.getItem('mi007_chart_magnifier_active') === 'true';
      } catch {
        return false;
      }
    }
    return false;
  });

  const fullscreenContainerRef = useRef<HTMLDivElement>(null);
  const chartWrapperRef = useRef<HTMLDivElement>(null);
  const drawingHistoryRef = useRef<DrawingItem[][]>([]);
  const lastUsedDrawingToolRef = useRef<DrawingToolType>('TRENDLINE');
  const [isFullscreen, setIsFullscreen] = useState(false);

  const handleToggleMagnifier = useCallback(() => {
    setShowMagnifier((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('mi007_chart_magnifier_active', String(next));
      } catch {}
      return next;
    });
  }, []);

  const handleSelectDrawingTool = useCallback((tool: DrawingToolType) => {
    if (tool !== 'NONE') {
      lastUsedDrawingToolRef.current = tool;
    }
    setActiveDrawingTool(tool);
  }, []);

  const handleToggleDrawingModeLock = useCallback(() => {
    setIsDrawingModeLocked((prev) => {
      const next = !prev;
      if (!next) {
        setActiveDrawingTool('NONE');
      } else {
        setActiveDrawingTool((curr) => (curr === 'NONE' ? lastUsedDrawingToolRef.current : curr));
      }
      return next;
    });
  }, []);

  // ── Volume, VPVR, SMC, OrderFlow, MI-007, Trend Fibo ──
  const [showVolume, setShowVolume] = useState(true);
  const [showVolumePanel, setShowVolumePanel] = useState(false);
  const [showVolumeProfile, setShowVolumeProfile] = useState(false);

  const [smcConfig, setSmcConfig] = useState<SmcConfig>(() => getStoredSmcConfig());
  const showSmcOverlay = smcConfig.enabled;
  const setShowSmcOverlay = useCallback((valOrFn: boolean | ((prev: boolean) => boolean)) => {
    setSmcConfig((prev) => {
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

  const [orderFlowConfig, setOrderFlowConfig] = useState<OrderFlowConfig>(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('mi007_orderflow_config');
        if (stored) return { ...DEFAULT_ORDER_FLOW_CONFIG, ...JSON.parse(stored) };
      } catch {}
    }
    return DEFAULT_ORDER_FLOW_CONFIG;
  });
  const handleOrderFlowConfigChange = useCallback((newCfg: OrderFlowConfig) => {
    setOrderFlowConfig(newCfg);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('mi007_orderflow_config', JSON.stringify(newCfg));
      } catch {}
    }
  }, []);

  const [mi007Config, setMi007Config] = useState<Mi007Config>(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('mi007_config_v1');
        if (stored) return { ...DEFAULT_MI007_CONFIG, ...JSON.parse(stored) };
      } catch {}
    }
    return DEFAULT_MI007_CONFIG;
  });
  const showMi007 = mi007Config.enabled;
  const handleToggleMi007 = useCallback(() => {
    setMi007Config((prev) => {
      const next = { ...prev, enabled: !prev.enabled };
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem('mi007_config_v1', JSON.stringify(next));
        } catch {}
      }
      return next;
    });
  }, []);
  const handleMi007ConfigChange = useCallback((partial: Partial<Mi007Config>) => {
    setMi007Config((prev) => {
      const next = { ...prev, ...partial };
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem('mi007_config_v1', JSON.stringify(next));
        } catch {}
      }
      return next;
    });
    if (partial.showSmc !== undefined) {
      const isSmcOn = Boolean(partial.showSmc);
      setSmcConfig((prev) => {
        if (prev.enabled === isSmcOn) return prev;
        const updated: SmcConfig = { ...prev, enabled: isSmcOn };
        saveStoredSmcConfig(updated);
        return updated;
      });
    }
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
    setShowTrendFibo((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem('mi007_trend_fibo_enabled', String(next));
        } catch {}
      }
      return next;
    });
  }, []);

  // ── Modals State ──
  const [isOfSignalsOpen, setIsOfSignalsOpen] = useState(false);
  const [isMi007LabOpen, setIsMi007LabOpen] = useState(false);
  const [isHotkeysOpen, setIsHotkeysOpen] = useState(false);
  const [editingIndicatorId, setEditingIndicatorId] = useState<string | null>(null);
  const [activeStrategyId, setActiveStrategyId] = useState<string | null>(null);
  const [targetSetupId, setTargetSetupId] = useState<string | undefined>(undefined);

  // ── Multi-Instance Indicators State (Synced with main chart) ──
  const [indicatorConfigs, setIndicatorConfigs] = useState<IndicatorConfig[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const savedV2 = localStorage.getItem('mi007_chart_indicators_v2');
      if (savedV2) {
        const parsed = JSON.parse(savedV2);
        if (Array.isArray(parsed)) {
          return parsed.map((item: Partial<IndicatorConfig> & { type: IndicatorType }, idx: number): IndicatorConfig => {
            const def = INDICATOR_DEFAULTS[item.type as IndicatorType] || INDICATOR_DEFAULTS.SMA;
            const validPeriod =
              def && def.period > 0 && (!item.period || item.period <= 0)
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
    } catch {}
    return [];
  });

  const activeIndicators = useMemo(
    () => Array.from(new Set(indicatorConfigs.filter((c) => c.enabled).map((c) => c.type))),
    [indicatorConfigs]
  );

  const currentEditingConfig: IndicatorConfig | null = useMemo(() => {
    if (!editingIndicatorId) return null;
    return indicatorConfigs.find((c) => (c.id || c.type) === editingIndicatorId) || null;
  }, [editingIndicatorId, indicatorConfigs]);

  // ── Templates, Save & Snapshot Status ──
  const [templates, setTemplates] = useState<ChartTemplate[]>(() => getStoredTemplates());
  const [activeTemplateId, setActiveTemplateIdState] = useState<string>(() => getActiveTemplateId());
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saved'>('idle');
  const [snapshotStatus, setSnapshotStatus] = useState<'idle' | 'captured'>('idle');

  // ── Go To Date & Time Range ──
  const [goToRange, setGoToRange] = useState<{
    fromMs: number;
    toMs: number;
    label?: string;
    reset?: boolean;
    nonce: number;
  } | null>(null);
  const handleGoToRange = useCallback(
    (range: { fromMs: number; toMs: number; label?: string; reset?: boolean } | null) => {
      if (!range) {
        setGoToRange(null);
        return;
      }
      setGoToRange({ ...range, nonce: Date.now() });
    },
    []
  );
  const handleClearGoToRange = useCallback(() => {
    setGoToRange({ fromMs: 0, toMs: 0, reset: true, nonce: Date.now() });
  }, []);

  // ── Active Strike Selection ──
  const liveSpot = chainData.spotPrice;
  const defaultAtmStrike = useMemo(() => {
    if (chainData.strikes.length === 0) return 0;
    return chainData.strikes.reduce((prev, curr) =>
      Math.abs(curr.strike - liveSpot) < Math.abs(prev.strike - liveSpot) ? curr : prev
    ).strike;
  }, [chainData.strikes, liveSpot]);

  const [selectedStrike, setSelectedStrike] = useState<number>(() => initialStrike ?? defaultAtmStrike);

  useEffect(() => {
    if (initialStrike && initialStrike > 0) {
      setSelectedStrike(initialStrike);
    }
  }, [initialStrike]);

  useEffect(() => {
    if (initialContractType) {
      setContractType(initialContractType);
    }
  }, [initialContractType]);

  const activeStrikeRow = useMemo(() => {
    return chainData.strikes.find((s) => s.strike === selectedStrike) || chainData.strikes[0];
  }, [chainData.strikes, selectedStrike]);

  const activeOptionContract: OptionContract | undefined = useMemo(() => {
    if (!activeStrikeRow) return undefined;
    return contractType === 'PE' ? activeStrikeRow.put : activeStrikeRow.call;
  }, [activeStrikeRow, contractType]);

  const curr = instrument.market === 'USA' ? '$' : instrument.market === 'UAE' ? 'AED ' : '₹';
  const loc = instrument.market === 'INDIA' ? 'en-IN' : 'en-US';

  const isAtmStrike = Math.abs(selectedStrike - liveSpot) < (instrument.strikeStep || 50) / 2;
  const currentMoneyness: 'ITM' | 'ATM' | 'OTM' = isAtmStrike
    ? 'ATM'
    : contractType === 'CE'
    ? selectedStrike < liveSpot
      ? 'ITM'
      : 'OTM'
    : selectedStrike > liveSpot
    ? 'ITM'
    : 'OTM';

  const currentFuture = termStructure.contracts[0];
  const basis = currentFuture ? Math.round((currentFuture.ltp - liveSpot) * 100) / 100 : 0;

  const activeContractLabel = useMemo(() => {
    if (contractType === 'FUTURES') {
      return `${instrument.symbol} FUT (${selectedExpiry})`;
    }
    return `${instrument.symbol} ${selectedStrike} ${contractType} (${selectedExpiry})`;
  }, [instrument.symbol, contractType, selectedStrike, selectedExpiry]);

  const activeContractKey = useMemo(() => {
    return contractType === 'FUTURES'
      ? `${instrument.symbol}_FUT_${selectedExpiry}`
      : `${instrument.symbol}_${selectedStrike}_${contractType}_${selectedExpiry}`;
  }, [instrument.symbol, contractType, selectedStrike, selectedExpiry]);

  useEffect(() => {
    setGoToRange(null);
  }, [activeContractKey, timeframe]);

  // ════════════════════════════════════════════════════════════════════════════
  // 1. CANDLE GENERATION ENGINE FOR FUTURES & OPTIONS CONTRACTS
  // ════════════════════════════════════════════════════════════════════════════
  const [baseSpotCandles, setBaseSpotCandles] = useState<Candle[]>(() =>
    getMockCandles(instrument.market, instrument.symbol, timeframe, 200)
  );
  const [isLiveFromEngine, setIsLiveFromEngine] = useState(false);
  const [isLoadingCandles, setIsLoadingCandles] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setIsLoadingCandles(true);
    fetchCandles(instrument.symbol, timeframe, undefined, undefined, instrument.market)
      .then((real) => {
        if (!cancelled && Array.isArray(real) && real.length > 0) {
          setBaseSpotCandles(real);
          setIsLiveFromEngine(true);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setIsLoadingCandles(false);
      });
    return () => {
      cancelled = true;
    };
  }, [instrument.market, instrument.symbol, timeframe]);

  const tfMs = TIMEFRAME_MS[timeframe] || 300_000;

  const futuresCandles: Candle[] = useMemo(() => {
    if (!baseSpotCandles || baseSpotCandles.length === 0) return [];
    const now = Date.now();
    return baseSpotCandles.map((c, idx) => {
      const isLast = idx === baseSpotCandles.length - 1;
      const targetClose = isLast && currentFuture ? currentFuture.ltp : c.close + basis;
      const o = c.open + basis;
      const h = Math.max(c.high + basis, o, targetClose);
      const l = Math.min(c.low + basis, o, targetClose);
      return {
        openTime: c.openTime,
        time: c.time,
        open: Math.round(o * 100) / 100,
        high: Math.round(h * 100) / 100,
        low: Math.round(l * 100) / 100,
        close: Math.round(targetClose * 100) / 100,
        volume: Math.round(c.volume * 0.42),
        isClosed: typeof c.isClosed === 'boolean' ? c.isClosed : c.openTime > 0 && now >= c.openTime + tfMs,
        volumeEstimated: true,
      };
    });
  }, [baseSpotCandles, basis, currentFuture, tfMs]);

  const optionCandles: Candle[] = useMemo(() => {
    if (!baseSpotCandles || baseSpotCandles.length === 0 || !activeOptionContract) return [];
    const iv = activeOptionContract.impliedVolatility || 15;
    const currentDte = Math.max(1 / 24, chainData.daysToExpiry ?? 7);
    const bsmParams = getBsmPricingParams(instrument.symbol, instrument.market);
    const lastBarTime = baseSpotCandles[baseSpotCandles.length - 1]?.openTime || Date.now();
    const isCall = contractType !== 'PE';
    const type: OptionType = isCall ? 'CE' : 'PE';
    const now = Date.now();

    return baseSpotCandles.map((c, idx) => {
      const isLast = idx === baseSpotCandles.length - 1;
      const daysPrior = Math.max(0, (lastBarTime - c.openTime) / 86_400_000);
      const timeYears = (currentDte + daysPrior) / 365;
      const common = {
        strike: selectedStrike,
        timeYears,
        rate: bsmParams.riskFreeRate,
        dividendYield: bsmParams.dividendYield,
        volatility: iv / 100,
        exerciseStyle: bsmParams.exerciseStyle,
      };
      let o = calculateBSPrice(type, { spot: c.open, ...common });
      let cl = isLast
        ? activeOptionContract.ltp
        : calculateBSPrice(type, { spot: c.close, ...common });
      const h1 = calculateBSPrice(type, { spot: isCall ? c.high : c.low, ...common });
      const l1 = calculateBSPrice(type, { spot: isCall ? c.low : c.high, ...common });

      o = Math.max(0.05, Math.round(o * 100) / 100);
      cl = Math.max(0.05, Math.round(cl * 100) / 100);
      const high = Math.max(o, cl, Math.round(h1 * 100) / 100);
      const low = Math.min(o, cl, Math.max(0.05, Math.round(l1 * 100) / 100));

      const seed = Math.abs(Math.sin(c.openTime * 0.0001 + selectedStrike * 0.13 + idx * 0.71));
      const volFactor = 0.8 + seed * 0.4;

      return {
        openTime: c.openTime,
        time: c.time,
        open: o,
        high: Math.round(high * 100) / 100,
        low: Math.round(low * 100) / 100,
        close: cl,
        volume: Math.round((activeOptionContract.volume / 80) * volFactor),
        isClosed: typeof c.isClosed === 'boolean' ? c.isClosed : c.openTime > 0 && now >= c.openTime + tfMs,
        volumeEstimated: true,
      };
    });
  }, [baseSpotCandles, activeOptionContract, contractType, selectedStrike, chainData.daysToExpiry, instrument.symbol, instrument.market, tfMs]);

  const activeCandles = contractType === 'FUTURES' ? futuresCandles : optionCandles;
  const activeDisplayPrice =
    contractType === 'FUTURES'
      ? currentFuture?.ltp || liveSpot
      : activeOptionContract?.ltp || 0;

  const displayChange = useMemo(() => {
    if (activeCandles.length < 2) return 0;
    return +(activeCandles[activeCandles.length - 1].close - activeCandles[activeCandles.length - 2].close).toFixed(2);
  }, [activeCandles]);

  const displayChangePct = useMemo(() => {
    if (activeCandles.length < 2 || activeCandles[activeCandles.length - 2].close <= 0) return 0;
    const prev = activeCandles[activeCandles.length - 2].close;
    const last = activeCandles[activeCandles.length - 1].close;
    return +(((last - prev) / prev) * 100).toFixed(2);
  }, [activeCandles]);

  // ════════════════════════════════════════════════════════════════════════════
  // 2. FULL 22-INDICATOR, ORDER FLOW & MI-007 ENGINES (SINGLE & DUAL)
  // ════════════════════════════════════════════════════════════════════════════
  const indicatorResults = useMemo(
    () => computeIndicatorResults(activeCandles, indicatorConfigs),
    [activeCandles, indicatorConfigs]
  );

  const futuresIndicatorResults = useMemo(
    () => (layoutMode === 'DUAL' ? computeIndicatorResults(futuresCandles, indicatorConfigs) : new Map<string, unknown>()),
    [layoutMode, futuresCandles, indicatorConfigs]
  );

  const orderFlowData = useMemo(() => {
    if ((!orderFlowConfig.enabled && !isOfSignalsOpen) || activeCandles.length === 0) return undefined;
    return analyzeOrderFlow(activeCandles, orderFlowConfig, undefined, activeContractLabel, instrument.market);
  }, [activeCandles, orderFlowConfig, isOfSignalsOpen, activeContractLabel, instrument.market]);

  const futuresOrderFlowData = useMemo(() => {
    if (layoutMode !== 'DUAL' || !orderFlowConfig.enabled || futuresCandles.length === 0) return undefined;
    return analyzeOrderFlow(futuresCandles, orderFlowConfig, undefined, `${instrument.symbol} FUT`, instrument.market);
  }, [layoutMode, futuresCandles, orderFlowConfig, instrument.symbol, instrument.market]);

  const mi007Data = useMemo(() => {
    if (!showMi007 || activeCandles.length === 0) return null;
    return analyzeMi007Strategy(activeCandles, {
      symbol: activeContractLabel,
      timeframe,
    });
  }, [activeCandles, showMi007, activeContractLabel, timeframe]);

  const futuresMi007Data = useMemo(() => {
    if (layoutMode !== 'DUAL' || !showMi007 || futuresCandles.length === 0) return null;
    return analyzeMi007Strategy(futuresCandles, {
      symbol: `${instrument.symbol} FUT`,
      timeframe,
    });
  }, [layoutMode, futuresCandles, showMi007, instrument.symbol, timeframe]);

  const detectedPattern = useMemo(() => detectCandlePattern(activeCandles), [activeCandles]);

  const [hoveredCandle, setHoveredCandle] = useState<Candle | null>(null);
  const [hoveredFuturesCandle, setHoveredFuturesCandle] = useState<Candle | null>(null);

  const intrinsicValue = useMemo(() => {
    if (!activeOptionContract || contractType === 'FUTURES') return 0;
    return contractType === 'CE'
      ? Math.max(0, liveSpot - selectedStrike)
      : Math.max(0, selectedStrike - liveSpot);
  }, [activeOptionContract, contractType, liveSpot, selectedStrike]);

  const extrinsicValue = useMemo(() => {
    if (!activeOptionContract || contractType === 'FUTURES') return 0;
    return Math.max(0, activeOptionContract.ltp - intrinsicValue);
  }, [activeOptionContract, contractType, intrinsicValue]);

  // ════════════════════════════════════════════════════════════════════════════
  // 3. INDICATOR, STRATEGY, TEMPLATE, DRAWING, FULLSCREEN & SNAPSHOT HANDLERS
  // ════════════════════════════════════════════════════════════════════════════
  const handleAddIndicator = useCallback((type: IndicatorType) => {
    setIndicatorConfigs((prev) => {
      const existingCount = prev.filter((c) => c.type === type).length;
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
    setIndicatorConfigs((prev) => {
      const hasExactId = prev.some((c) => c.id === idOrType);
      const next = hasExactId
        ? prev.filter((c) => c.id !== idOrType)
        : prev.filter((c) => c.type !== idOrType);
      try {
        localStorage.setItem('mi007_chart_indicators_v2', JSON.stringify(next));
      } catch {}
      return next;
    });
    setEditingIndicatorId((curr) => (curr === idOrType ? null : curr));
  }, []);

  const handleToggleIndicatorVisibility = useCallback((idOrType: string) => {
    setIndicatorConfigs((prev) => {
      const hasExactId = prev.some((c) => c.id === idOrType);
      const next = prev.map((c) => {
        const match = hasExactId ? c.id === idOrType : c.type === idOrType;
        return match ? { ...c, enabled: !c.enabled } : c;
      });
      try {
        localStorage.setItem('mi007_chart_indicators_v2', JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  const toggleIndicator = useCallback((type: IndicatorType) => {
    setIndicatorConfigs((prev) => {
      const exists = prev.some((c) => c.type === type);
      let next: IndicatorConfig[];
      if (exists) {
        next = prev.filter((c) => c.type !== type);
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
    setIndicatorConfigs((prev) => {
      const targetId = updated.id || updated.type;
      const next = prev.map((c) => {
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

  const handleApplyStrategy = useCallback((strategyId: string) => {
    const setup = getStrategyIndicatorSetup(strategyId);
    setActiveStrategyId(strategyId);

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
    if (setup.enableVolume) setShowVolume(true);
  }, []);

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

  const handleClearAllIndicators = useCallback(() => {
    setActiveStrategyId(null);
    setIndicatorConfigs([]);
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

  // ── Per-Contract Drawing Persistence ──
  const drawingsStorageKey = `mi007_fno_drawings_${activeContractKey}`;

  useEffect(() => {
    drawingHistoryRef.current = [];
    try {
      const saved = localStorage.getItem(drawingsStorageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setDrawings(parsed.filter((d) => d && d.id && d.tool && Array.isArray(d.points) && d.points.length > 0));
          return;
        }
      }
      setDrawings([]);
    } catch {
      setDrawings([]);
    }
  }, [drawingsStorageKey]);

  const pushDrawingHistory = useCallback((snapshot: DrawingItem[]) => {
    const cloned = snapshot.map((d) => ({ ...d, points: d.points.map((p) => ({ ...p })) }));
    drawingHistoryRef.current = [...drawingHistoryRef.current.slice(-49), cloned];
  }, []);

  const handleAddDrawing = useCallback(
    (item: DrawingItem) => {
      setDrawings((prev) => {
        pushDrawingHistory(prev);
        const next = [...prev, item];
        try {
          localStorage.setItem(drawingsStorageKey, JSON.stringify(next));
        } catch {}
        return next;
      });
      if (!isDrawingModeLocked) {
        setActiveDrawingTool('NONE');
      }
    },
    [drawingsStorageKey, isDrawingModeLocked, pushDrawingHistory]
  );

  const handleUpdateDrawing = useCallback(
    (item: DrawingItem) => {
      setDrawings((prev) => {
        const next = prev.map((d) => (d.id === item.id ? item : d));
        try {
          localStorage.setItem(drawingsStorageKey, JSON.stringify(next));
        } catch {}
        return next;
      });
    },
    [drawingsStorageKey]
  );

  const handleClearDrawings = useCallback(() => {
    if (isAllDrawingsLocked) return;
    setDrawings((prev) => {
      const unlockedCount = prev.filter((d) => !d.locked).length;
      if (unlockedCount === 0) return prev;
      pushDrawingHistory(prev);
      const remaining = prev.filter((d) => d.locked);
      try {
        if (remaining.length > 0) {
          localStorage.setItem(drawingsStorageKey, JSON.stringify(remaining));
        } else {
          localStorage.removeItem(drawingsStorageKey);
        }
      } catch {}
      return remaining;
    });
    setSelectedDrawingId(null);
  }, [drawingsStorageKey, isAllDrawingsLocked, pushDrawingHistory]);

  const handleDeleteDrawing = useCallback(
    (id: string) => {
      if (isAllDrawingsLocked) return;
      let wasDeleted = false;
      setDrawings((prev) => {
        const target = prev.find((d) => d.id === id);
        if (!target || target.locked) return prev;
        wasDeleted = true;
        pushDrawingHistory(prev);
        const next = prev.filter((d) => d.id !== id);
        try {
          localStorage.setItem(drawingsStorageKey, JSON.stringify(next));
        } catch {}
        return next;
      });
      if (wasDeleted) {
        setSelectedDrawingId((curr) => (curr === id ? null : curr));
      }
    },
    [drawingsStorageKey, isAllDrawingsLocked, pushDrawingHistory]
  );

  const handleUndoDrawing = useCallback(() => {
    setDrawings((prev) => {
      if (drawingHistoryRef.current.length > 0) {
        const previousSnapshot = drawingHistoryRef.current[drawingHistoryRef.current.length - 1];
        drawingHistoryRef.current = drawingHistoryRef.current.slice(0, -1);
        try {
          localStorage.setItem(drawingsStorageKey, JSON.stringify(previousSnapshot));
        } catch {}
        return previousSnapshot;
      }
      if (isAllDrawingsLocked || prev.length === 0) return prev;
      const lastUnlockedIdx = [...prev]
        .map((d, i) => (!d.locked ? i : -1))
        .filter((i) => i !== -1)
        .pop();
      if (lastUnlockedIdx === undefined) return prev;
      const next = prev.filter((_, idx) => idx !== lastUnlockedIdx);
      try {
        localStorage.setItem(drawingsStorageKey, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, [drawingsStorageKey, isAllDrawingsLocked]);

  // ── Templates ──
  const handleSelectTemplate = useCallback(
    (tpl: ChartTemplate) => {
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
    },
    [setShowSmcOverlay]
  );

  const handleSaveToTemplate = useCallback(
    (slotId: string) => {
      const existing = templates.find((t) => t.id === slotId);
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
    },
    [
      timeframe,
      chartType,
      activeIndicators,
      indicatorConfigs,
      showSmcOverlay,
      smcConfig,
      showVolumeProfile,
      showVolume,
      showVolumePanel,
      templates,
    ]
  );

  const handleSaveChartLayout = useCallback(() => {
    handleSaveToTemplate(activeTemplateId || 'tpl_1');
  }, [activeTemplateId, handleSaveToTemplate]);

  const handleRenameTemplate = useCallback((slotId: string, newName: string) => {
    setTemplates(renameTemplate(slotId, newName));
  }, []);

  const handleRemoveTemplate = useCallback((slotId: string) => {
    setTemplates(removeTemplate(slotId));
  }, []);

  // ── Fullscreen Support & Keyboard Shortcuts ──
  const handleToggleFullscreen = useCallback(() => {
    const el = fullscreenContainerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  useEffect(() => {
    const handleFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', handleFs);
    return () => document.removeEventListener('fullscreenchange', handleFs);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeTag = (document.activeElement as HTMLElement)?.tagName;
      if (
        activeTag === 'INPUT' ||
        activeTag === 'TEXTAREA' ||
        activeTag === 'SELECT' ||
        (document.activeElement as HTMLElement)?.isContentEditable
      ) {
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

  // ── Snapshot Export ──
  const handleExportSnapshot = useCallback(
    (mode: 'download' | 'clipboard' = 'download') => {
      if (!chartWrapperRef.current) return;
      const canvases = chartWrapperRef.current.querySelectorAll('canvas');
      if (canvases.length < 2) return;
      const bgCanvas = canvases[0];
      const fgCanvas = canvases[1];
      const srcW = bgCanvas.width;
      const srcH = bgCanvas.height;
      if (!srcW || !srcH) return;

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

      ctx.fillStyle = '#0B0F19';
      ctx.fillRect(0, 0, totalW, totalH);
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 1.5 * dpr;
      ctx.strokeRect(outerPad / 2, outerPad / 2, totalW - outerPad, totalH - outerPad);

      const hX = outerPad;
      const hY = outerPad;
      ctx.beginPath();
      ctx.arc(hX + 6 * dpr, hY + 14 * dpr, 3.5 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = '#10B981';
      ctx.fill();

      ctx.font = `bold ${Math.round(11 * dpr)}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
      ctx.fillStyle = '#10B981';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('MARKET INTELLIGENCE - 007 · F&O', hX + 16 * dpr, hY + 14 * dpr);

      ctx.font = `900 ${Math.round(20 * dpr)}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
      ctx.fillStyle = '#F8FAFC';
      ctx.fillText(activeContractLabel, hX, hY + 44 * dpr);

      const rightX = totalW - outerPad;
      if (activeDisplayPrice > 0) {
        ctx.textAlign = 'right';
        ctx.font = `900 ${Math.round(20 * dpr)}px "JetBrains Mono", monospace`;
        ctx.fillStyle = '#F8FAFC';
        const snapDec = getInstrumentDecimals(instrument.symbol, activeDisplayPrice);
        ctx.fillText(
          `${curr}${activeDisplayPrice.toLocaleString(loc, { minimumFractionDigits: snapDec, maximumFractionDigits: snapDec })}`,
          rightX,
          hY + 44 * dpr
        );
        const isUp = displayChangePct >= 0;
        ctx.font = `bold ${Math.round(12 * dpr)}px "JetBrains Mono", monospace`;
        ctx.fillStyle = isUp ? '#10B981' : '#F43F5E';
        ctx.fillText(`${isUp ? '+' : ''}${displayChangePct.toFixed(2)}% ${isUp ? '▲' : '▼'}`, rightX, hY + 14 * dpr);
      }

      const chartCanvasY = hY + headerH;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(outerPad, chartCanvasY, srcW, srcH);
      ctx.drawImage(bgCanvas, outerPad, chartCanvasY, srcW, srcH);
      ctx.drawImage(fgCanvas, outerPad, chartCanvasY, srcW, srcH);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1 * dpr;
      ctx.strokeRect(outerPad, chartCanvasY, srcW, srcH);

      const fY = chartCanvasY + srcH + 12 * dpr;
      ctx.textAlign = 'left';
      ctx.font = `${Math.round(10.5 * dpr)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.fillStyle = '#94A3B8';
      const activeIndNames = indicatorConfigs
        .filter((c) => c.enabled)
        .map((c) => `${INDICATOR_DEFAULTS[c.type]?.label || c.type}(${c.period})`);
      if (showMi007) activeIndNames.push('MI-007');
      if (showSmcOverlay) activeIndNames.push('SMC Pro');
      if (showVolumeProfile) activeIndNames.push('VPVR');
      ctx.fillText(
        activeIndNames.length > 0 ? `Active: ${activeIndNames.join(' · ')}` : `Timeframe: ${timeframe}`,
        outerPad,
        fY + 10 * dpr
      );
      ctx.textAlign = 'right';
      ctx.fillStyle = '#64748B';
      ctx.fillText(`${new Date().toUTCString()} · MI-007 F&O`, rightX, fY + 10 * dpr);

      const safeFile = activeContractKey.replace(/[^a-zA-Z0-9_-]/g, '_');
      if (mode === 'download') {
        const a = document.createElement('a');
        a.href = exportCanvas.toDataURL('image/png');
        a.download = `${safeFile}_${timeframe}_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '_')}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setSnapshotStatus('captured');
        setTimeout(() => setSnapshotStatus('idle'), 2500);
      } else {
        exportCanvas.toBlob(async (blob) => {
          const triggerDownload = () => {
            const a = document.createElement('a');
            a.href = exportCanvas.toDataURL('image/png');
            a.download = `${safeFile}_${timeframe}.png`;
            a.click();
            setSnapshotStatus('captured');
            setTimeout(() => setSnapshotStatus('idle'), 2500);
          };
          if (blob && navigator.clipboard && window.ClipboardItem) {
            try {
              await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
              setSnapshotStatus('captured');
              setTimeout(() => setSnapshotStatus('idle'), 2500);
            } catch {
              triggerDownload();
            }
          } else {
            triggerDownload();
          }
        }, 'image/png');
      }
    },
    [
      activeContractLabel,
      activeContractKey,
      activeDisplayPrice,
      instrument.symbol,
      curr,
      loc,
      displayChangePct,
      indicatorConfigs,
      showMi007,
      showSmcOverlay,
      showVolumeProfile,
      timeframe,
    ]
  );

  const isMarketOpen = isSymbolMarketOpen(instrument.symbol, new Date(), instrument.market);

  return (
    <div
      ref={fullscreenContainerRef}
      className={`animate-in fade-in duration-200 ${
        isFullscreen
          ? 'fixed inset-0 z-[9999] flex flex-col bg-[var(--color-chart-bg)] w-screen h-screen overflow-hidden'
          : 'space-y-3'
      }`}
    >
      {/* ── Top F&O Contract, Layout, Strike & Expiry Selector Bar ── */}
      <div
        className={`p-3 border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] flex flex-wrap items-center justify-between gap-3 ${
          isFullscreen ? 'border-b shrink-0' : 'rounded-xl border shadow-xs'
        }`}
      >
        <div className="flex flex-wrap items-center gap-2">
          {/* Layout Mode (Single vs Dual Split) */}
          <div className="flex items-center p-0.5 rounded-lg bg-[var(--theme-card-subsurface)] border border-[var(--theme-card-border)]">
            <button
              type="button"
              onClick={() => setLayoutMode('SINGLE')}
              className={`px-2.5 py-1 rounded-md text-[11px] mono font-bold cursor-pointer transition ${
                layoutMode === 'SINGLE'
                  ? 'inst-primary-btn font-black shadow-xs'
                  : 'text-[var(--theme-card-subtitle)] hover:text-[var(--theme-card-text)]'
              }`}
              title="Single Full Chart"
            >
              SINGLE
            </button>
            <button
              type="button"
              onClick={() => {
                setLayoutMode('DUAL');
                if (contractType === 'FUTURES') setContractType('CE');
              }}
              className={`px-2.5 py-1 rounded-md text-[11px] mono font-bold cursor-pointer transition flex items-center gap-1 ${
                layoutMode === 'DUAL'
                  ? 'inst-primary-btn font-black shadow-xs'
                  : 'text-[var(--theme-card-subtitle)] hover:text-[var(--theme-card-text)]'
              }`}
              title="Dual Split View: Futures (Left) vs Option Strike (Right)"
            >
              <span>DUAL SPLIT</span>
              <span className="text-[9px] px-1 py-0.2 rounded bg-slate-950 text-emerald-300">FUT+OPT</span>
            </button>
          </div>

          <div className="h-5 w-px bg-[var(--theme-card-border)] mx-0.5 hidden sm:block" />

          {/* Contract Type Tabs */}
          <div className="flex items-center p-0.5 rounded-lg bg-[var(--theme-card-subsurface)] border border-[var(--theme-card-border)]">
            {layoutMode === 'SINGLE' && (
              <button
                type="button"
                onClick={() => setContractType('FUTURES')}
                className={`px-3 py-1 rounded-md text-[11px] mono font-bold cursor-pointer transition ${
                  contractType === 'FUTURES'
                    ? 'bg-sky-500 text-white font-black shadow-xs'
                    : 'text-[var(--theme-card-subtitle)] hover:text-[var(--theme-card-text)]'
                }`}
              >
                FUTURES
              </button>
            )}
            <button
              type="button"
              onClick={() => setContractType('CE')}
              className={`px-3 py-1 rounded-md text-[11px] mono font-bold cursor-pointer transition ${
                contractType === 'CE'
                  ? 'bg-emerald-600 text-white font-black shadow-xs'
                  : 'text-[var(--theme-card-subtitle)] hover:text-[var(--theme-card-text)]'
              }`}
            >
              CALL (CE)
            </button>
            <button
              type="button"
              onClick={() => setContractType('PE')}
              className={`px-3 py-1 rounded-md text-[11px] mono font-bold cursor-pointer transition ${
                contractType === 'PE'
                  ? 'bg-rose-600 text-white font-black shadow-xs'
                  : 'text-[var(--theme-card-subtitle)] hover:text-[var(--theme-card-text)]'
              }`}
            >
              PUT (PE)
            </button>
          </div>

          {/* Strike Selector */}
          {(contractType !== 'FUTURES' || layoutMode === 'DUAL') && (
            <div className="flex items-center gap-1.5">
              <label className="text-[10.5px] mono font-bold text-[var(--theme-card-subtitle)] uppercase">
                STRIKE:
              </label>
              <select
                value={selectedStrike}
                onChange={(e) => setSelectedStrike(Number(e.target.value))}
                className="px-2.5 py-1 rounded-lg bg-[var(--theme-card-subsurface)] border border-[var(--theme-card-border)] text-xs mono font-black text-[var(--theme-card-text)] focus:outline-hidden focus:border-current/60 cursor-pointer"
              >
                {chainData.strikes.map((s) => {
                  const isAtm = Math.abs(s.strike - liveSpot) < (instrument.strikeStep || 50) / 2;
                  const callTag = isAtm ? 'ATM' : s.strike < liveSpot ? 'ITM' : 'OTM';
                  const putTag = isAtm ? 'ATM' : s.strike > liveSpot ? 'ITM' : 'OTM';
                  const tag = contractType === 'PE' ? putTag : callTag;
                  return (
                    <option key={s.strike} value={s.strike} className="bg-[var(--theme-card-surface)]">
                      {s.strike} ({tag}) {isAtm ? '★' : ''}
                    </option>
                  );
                })}
              </select>

              <span
                className={`text-[9.5px] mono font-black px-2 py-0.5 rounded-full uppercase border ${
                  currentMoneyness === 'ATM'
                    ? 'bg-amber-500 text-slate-950 border-amber-400 font-extrabold shadow-xs'
                    : currentMoneyness === 'ITM'
                    ? 'bg-amber-500/20 text-amber-400 border-amber-500/40'
                    : 'bg-slate-800 text-slate-300 border-slate-700'
                }`}
              >
                {currentMoneyness} CONTRACT
              </span>
            </div>
          )}

          {/* Expiry Selector */}
          <div className="flex items-center gap-1.5">
            <label className="text-[10.5px] mono font-bold text-[var(--theme-card-subtitle)] uppercase">
              EXPIRY:
            </label>
            <select
              value={selectedExpiry}
              onChange={(e) => onSelectExpiry(e.target.value)}
              className="px-2 py-1 rounded-lg bg-[var(--theme-card-subsurface)] border border-[var(--theme-card-border)] text-xs mono font-bold text-[var(--theme-card-text)] focus:outline-hidden focus:border-current/60 cursor-pointer"
            >
              {instrument.expiries.map((exp) => (
                <option key={exp} value={exp} className="bg-[var(--theme-card-surface)]">
                  {exp}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Right: Quick Contract LTP & Builder Actions when in compact/fullscreen */}
        <div className="flex items-center gap-2 text-xs mono">
          <span className="font-bold text-[var(--theme-card-subtitle)] hidden md:inline">
            {activeContractLabel}
          </span>
          <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-500 font-black">
            {curr}
            {activeDisplayPrice.toLocaleString(loc, { minimumFractionDigits: 2 })}
          </span>
        </div>
      </div>

      {/* ── Key Contract Metrics & Pattern Detection Strip (hidden in fullscreen for max chart area) ── */}
      {!isFullscreen && (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 p-3.5 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-subsurface)] text-xs mono">
          <div className="flex flex-col justify-between">
            <div className="text-[10px] font-bold text-[var(--theme-card-subtitle)] uppercase">
              ACTIVE CONTRACT
            </div>
            <div className="text-base font-black text-[var(--theme-card-text)] truncate mt-0.5">
              {activeContractLabel}
            </div>
            <div className="text-[11px] font-bold text-slate-400 mt-0.5">
              LTP:{' '}
              <strong className="text-emerald-400 text-sm">
                {curr}
                {activeDisplayPrice.toLocaleString(loc, { minimumFractionDigits: 2 })}
              </strong>
            </div>
          </div>

          <div className="flex flex-col justify-between">
            <div className="text-[10px] font-bold text-[var(--theme-card-subtitle)] uppercase flex items-center justify-between">
              <span>CANDLESTICK PATTERN</span>
              {detectedPattern && (
                <span className="text-[9px] px-1 py-0.2 rounded bg-slate-800 text-slate-300">
                  {detectedPattern.reliability}
                </span>
              )}
            </div>
            {detectedPattern ? (
              <div className="mt-1 space-y-0.5">
                <span
                  className={`inline-block px-2 py-0.5 rounded text-[10.5px] font-black border ${
                    detectedPattern.type === 'BULLISH'
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : detectedPattern.type === 'BEARISH'
                      ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                      : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                  }`}
                >
                  {detectedPattern.name}
                </span>
                <p className="text-[10px] text-[var(--theme-card-subtitle)] leading-tight truncate">
                  {detectedPattern.description}
                </p>
              </div>
            ) : (
              <div className="text-[11px] text-[var(--theme-card-subtitle)] mt-1 italic">
                No confirmed single-bar or dual-bar reversal pattern detected.
              </div>
            )}
          </div>

          {contractType !== 'FUTURES' && activeOptionContract ? (
            <div className="flex flex-col justify-between">
              <div className="text-[10px] font-bold text-[var(--theme-card-subtitle)] uppercase">
                OPTION GREEKS &amp; IV
              </div>
              <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[11px] mt-1">
                <div>
                  <span className="text-slate-400">Delta (Δ): </span>
                  <strong className="text-cyan-300">{activeOptionContract.greeks.delta.toFixed(2)}</strong>
                </div>
                <div>
                  <span className="text-slate-400">Theta (Θ): </span>
                  <strong className="text-fuchsia-300">{activeOptionContract.greeks.theta.toFixed(1)}</strong>
                </div>
                <div>
                  <span className="text-slate-400">Gamma (Γ): </span>
                  <strong className="text-amber-300">{activeOptionContract.greeks.gamma.toFixed(4)}</strong>
                </div>
                <div>
                  <span className="text-slate-400">IV: </span>
                  <strong className="text-emerald-300">{activeOptionContract.impliedVolatility.toFixed(1)}%</strong>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-col justify-between">
              <div className="text-[10px] font-bold text-[var(--theme-card-subtitle)] uppercase">
                FUTURES CARRY &amp; BASIS
              </div>
              <div className="text-[12px] font-bold mt-1 space-y-0.5">
                <div>
                  Basis:{' '}
                  <strong className={basis >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                    {basis >= 0 ? '+' : ''}
                    {basis}
                  </strong>
                </div>
                <div className="text-[10.5px] text-slate-400">
                  Annualized Cost-of-Carry:{' '}
                  <strong className="text-sky-300">
                    {((basis / liveSpot) * (365 / Math.max(1, chainData.daysToExpiry ?? 7)) * 100).toFixed(2)}%
                  </strong>
                </div>
              </div>
            </div>
          )}

          <div className="flex flex-col justify-between">
            <div className="text-[10px] font-bold text-[var(--theme-card-subtitle)] uppercase">
              VALUE COMPOSITION &amp; TRADE
            </div>
            {contractType !== 'FUTURES' && activeOptionContract ? (
              <div className="space-y-1 mt-0.5">
                <div className="flex justify-between text-[10.5px]">
                  <span className="text-amber-300">
                    Intrinsic: {curr}
                    {intrinsicValue.toFixed(2)}
                  </span>
                  <span className="text-sky-300">
                    Extrinsic: {curr}
                    {extrinsicValue.toFixed(2)}
                  </span>
                </div>
                {onAddLegToBuilder && (
                  <div className="flex items-center gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        onAddLegToBuilder(
                          'BUY',
                          contractType,
                          selectedStrike,
                          activeOptionContract.ltp,
                          activeOptionContract.impliedVolatility,
                          activeOptionContract.greeks
                        );
                        onOpenBuilderTab?.();
                      }}
                      className="flex-1 py-1 px-2 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 text-[10px] font-black hover:bg-emerald-500 hover:text-slate-950 transition cursor-pointer"
                    >
                      + BUY TO BUILDER
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onAddLegToBuilder(
                          'SELL',
                          contractType,
                          selectedStrike,
                          activeOptionContract.ltp,
                          activeOptionContract.impliedVolatility,
                          activeOptionContract.greeks
                        );
                        onOpenBuilderTab?.();
                      }}
                      className="flex-1 py-1 px-2 rounded bg-rose-500/20 text-rose-400 border border-rose-500/40 text-[10px] font-black hover:bg-rose-500 hover:text-white transition cursor-pointer"
                    >
                      + SELL TO BUILDER
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-[11px] text-slate-400 mt-1">
                Near Month Contract: {currentFuture?.expiry || selectedExpiry}
                <div className="text-[10px] text-slate-500 mt-0.5">
                  Lot Size: {instrument.lotSize} · Step: {instrument.strikeStep}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Full Institutional Chart Workspace (Full Feature Parity with Main Chart) ── */}
      <div
        className={`flex flex-col bg-[var(--color-chart-bg)] text-[var(--theme-card-text)] overflow-hidden relative ${
          isFullscreen
            ? 'flex-1 min-h-0'
            : 'rounded-2xl border border-[var(--theme-card-border)] shadow-md'
        }`}
      >
        {/* Full Main ChartToolbar */}
        <ChartToolbar
          timeframe={timeframe}
          chartType={chartType}
          showVolume={showVolume}
          showVolumePanel={showVolumePanel}
          showSmcOverlay={showSmcOverlay}
          smcConfig={smcConfig}
          onSmcConfigChange={handleSmcConfigChange}
          showOrderFlow={orderFlowConfig.enabled}
          orderFlowConfig={orderFlowConfig}
          onToggleOrderFlow={() =>
            handleOrderFlowConfigChange({ ...orderFlowConfig, enabled: !orderFlowConfig.enabled })
          }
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
          showMagnifier={showMagnifier}
          onToggleMagnifier={handleToggleMagnifier}
          cursorMode={cursorMode}
          activeIndicators={activeIndicators}
          indicators={indicatorConfigs}
          engineStatus={engineStatus}
          isLiveFromEngine={isLiveFromEngine}
          isMarketOpen={isMarketOpen}
          symbol={activeContractLabel}
          currency={curr}
          displayPrice={activeDisplayPrice}
          displayChange={displayChange}
          displayChangePct={displayChangePct}
          templates={templates}
          activeTemplateId={activeTemplateId}
          saveStatus={saveStatus}
          snapshotStatus={snapshotStatus}
          isFullscreen={isFullscreen}
          onToggleFullscreen={handleToggleFullscreen}
          candleRangeMs={
            activeCandles.length > 0
              ? { minMs: activeCandles[0].openTime, maxMs: activeCandles[activeCandles.length - 1].openTime }
              : null
          }
          isGoToActive={Boolean(goToRange && !goToRange.reset)}
          activeGoToLabel={goToRange && !goToRange.reset ? goToRange.label : undefined}
          onGoToRange={handleGoToRange}
          onTimeframeChange={setTimeframe}
          onChartTypeChange={setChartType}
          onToggleVolume={() => setShowVolume((v) => !v)}
          onToggleVolumePanel={() => setShowVolumePanel((v) => !v)}
          onToggleSmcOverlay={() => setShowSmcOverlay((v) => !v)}
          onToggleVolumeProfile={() => setShowVolumeProfile((v) => !v)}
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

        {layoutMode === 'SINGLE' ? (
          /* ════ Single Full-Feature Chart ════ */
          <>
            <OHLCVHeader
              symbol={activeContractLabel}
              candle={
                hoveredCandle || (activeCandles.length > 0 ? activeCandles[activeCandles.length - 1] : null)
              }
              currency={curr}
              timeframe={timeframe}
              currentPrice={hoveredCandle ? hoveredCandle.close : activeDisplayPrice}
              isLive={!hoveredCandle && isLiveFromEngine && isMarketOpen}
              onTimeframeChange={setTimeframe}
            />

            <div
              className={`flex flex-row relative bg-[var(--color-chart-bg)] ${
                isFullscreen ? 'flex-1 min-h-0' : 'h-[580px]'
              }`}
            >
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
                onToggleMagnet={() => setIsMagnetActive((m) => !m)}
                isMagnifierActive={showMagnifier}
                onToggleMagnifier={handleToggleMagnifier}
                isDrawingModeLocked={isDrawingModeLocked}
                onToggleDrawingModeLock={handleToggleDrawingModeLock}
                isAllDrawingsLocked={isAllDrawingsLocked}
                onToggleLockAllDrawings={() => setIsAllDrawingsLocked((l) => !l)}
                isAllDrawingsHidden={isAllDrawingsHidden}
                onToggleHideAllDrawings={() => setIsAllDrawingsHidden((h) => !h)}
                drawingsCount={drawings.length}
              />

              {/* Main Chart Canvas Area */}
              <div
                ref={chartWrapperRef}
                className="flex-1 min-h-0 relative bg-[var(--color-chart-bg)] overflow-hidden"
              >
                {isLoadingCandles && activeCandles.length === 0 && (
                  <div className="absolute inset-0 z-20 flex items-center justify-center bg-transparent pointer-events-none">
                    <span className="w-5 h-5 rounded-full border-2 border-emerald-500 border-t-transparent animate-spin" />
                  </div>
                )}

                <CandlestickCanvas
                  candles={activeCandles}
                  chartType={chartType}
                  showVolume={showVolume}
                  showVolumePanel={showVolumePanel}
                  showSmcOverlay={showSmcOverlay}
                  smcConfig={smcConfig}
                  showOrderFlow={orderFlowConfig.enabled}
                  orderFlowConfig={orderFlowConfig}
                  orderFlowData={orderFlowData}
                  showMi007={showMi007}
                  mi007Config={mi007Config}
                  mi007Data={mi007Data}
                  showTrendFibo={showTrendFibo}
                  showVolumeProfile={showVolumeProfile}
                  indicators={indicatorConfigs}
                  indicatorResults={indicatorResults}
                  currentPriceOverride={activeDisplayPrice}
                  timeframe={timeframe}
                  isMarketOpen={isMarketOpen}
                  symbol={activeContractLabel}
                  showMagnifier={showMagnifier}
                  onToggleMagnifier={handleToggleMagnifier}
                  goToRange={goToRange}
                  onClearGoToRange={handleClearGoToRange}
                  targetSetupId={targetSetupId}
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
                  onToggleMagnet={() => setIsMagnetActive((m) => !m)}
                  onToggleDrawingModeLock={handleToggleDrawingModeLock}
                  onToggleLockAllDrawings={() => setIsAllDrawingsLocked((l) => !l)}
                  onToggleHideAllDrawings={() => setIsAllDrawingsHidden((h) => !h)}
                  onExportSnapshot={handleExportSnapshot}
                  onOpenObjectTree={() => setIsDrawingsManagerOpen(true)}
                  onHoverCandle={setHoveredCandle}
                  className="h-full"
                />

                {/* Top-Left Inside Chart: Active Indicator Legend Micro-Badges */}
                <div
                  className="absolute top-2 left-3 z-40 flex flex-wrap items-center gap-1.5 pointer-events-auto max-w-[calc(100%-90px)]"
                  onPointerDown={(e) => e.stopPropagation()}
                >
                  {indicatorConfigs.map((cfg) => {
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
                        <span className="font-bold select-none">{formatIndicatorBadgeLabel(cfg)}</span>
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
                          <svg
                            width="12"
                            height="12"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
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
          </>
        ) : (
          /* ════ Dual Split Chart (Futures Left, Option Strike Right — Both Full Featured) ════ */
          <div
            className={`flex flex-row relative bg-[var(--color-chart-bg)] ${
              isFullscreen ? 'flex-1 min-h-0' : 'min-h-[540px]'
            }`}
          >
            <DrawingToolbar
              activeDrawingTool={activeDrawingTool}
              cursorMode={cursorMode}
              onDrawingToolChange={handleSelectDrawingTool}
              onCursorModeChange={setCursorMode}
              onClearDrawings={handleClearDrawings}
              onUndoDrawing={handleUndoDrawing}
              onOpenObjectsTree={() => setIsDrawingsManagerOpen(true)}
              isMagnetActive={isMagnetActive}
              onToggleMagnet={() => setIsMagnetActive((m) => !m)}
              isMagnifierActive={showMagnifier}
              onToggleMagnifier={handleToggleMagnifier}
              isDrawingModeLocked={isDrawingModeLocked}
              onToggleDrawingModeLock={handleToggleDrawingModeLock}
              isAllDrawingsLocked={isAllDrawingsLocked}
              onToggleLockAllDrawings={() => setIsAllDrawingsLocked((l) => !l)}
              isAllDrawingsHidden={isAllDrawingsHidden}
              onToggleHideAllDrawings={() => setIsAllDrawingsHidden((h) => !h)}
              drawingsCount={drawings.length}
            />

            <div className="flex-1 min-w-0 grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[var(--theme-card-border)]">
              {/* Left Pane: Futures Candlestick Chart */}
              <div className="flex flex-col min-h-0">
                <div className="px-3 py-1.5 bg-slate-900 text-white font-mono text-[11px] font-black flex items-center justify-between border-b border-slate-700">
                  <span className="flex items-center gap-1.5 text-sky-300">
                    <span>📈</span>
                    <span>
                      {instrument.symbol} FUTURES ({selectedExpiry})
                    </span>
                  </span>
                  <span className="text-slate-300">
                    Basis: {basis >= 0 ? '+' : ''}
                    {basis}
                  </span>
                </div>
                <OHLCVHeader
                  symbol={`${instrument.symbol} FUT`}
                  candle={
                    hoveredFuturesCandle ||
                    (futuresCandles.length > 0 ? futuresCandles[futuresCandles.length - 1] : null)
                  }
                  currency={curr}
                  timeframe={timeframe}
                  currentPrice={
                    hoveredFuturesCandle ? hoveredFuturesCandle.close : currentFuture?.ltp || liveSpot
                  }
                  isLive={!hoveredFuturesCandle && isLiveFromEngine && isMarketOpen}
                  onTimeframeChange={setTimeframe}
                />
                <div className={`w-full relative ${isFullscreen ? 'flex-1 min-h-0' : 'h-[480px]'}`}>
                  <CandlestickCanvas
                    candles={futuresCandles}
                    chartType={chartType}
                    showVolume={showVolume}
                    showVolumePanel={showVolumePanel}
                    showSmcOverlay={showSmcOverlay}
                    smcConfig={smcConfig}
                    showOrderFlow={orderFlowConfig.enabled}
                    orderFlowConfig={orderFlowConfig}
                    orderFlowData={futuresOrderFlowData}
                    showMi007={showMi007}
                    mi007Config={mi007Config}
                    mi007Data={futuresMi007Data}
                    showTrendFibo={showTrendFibo}
                    showVolumeProfile={showVolumeProfile}
                    indicators={indicatorConfigs}
                    indicatorResults={futuresIndicatorResults}
                    currentPriceOverride={currentFuture?.ltp || liveSpot}
                    timeframe={timeframe}
                    isMarketOpen={isMarketOpen}
                    symbol={`${instrument.symbol} FUT`}
                    showMagnifier={showMagnifier}
                    onToggleMagnifier={handleToggleMagnifier}
                    goToRange={goToRange}
                    onClearGoToRange={handleClearGoToRange}
                    cursorMode={cursorMode}
                    onHoverCandle={setHoveredFuturesCandle}
                    className="h-full"
                  />
                </div>
              </div>

              {/* Right Pane: Option Strike Candlestick Chart */}
              <div className="flex flex-col min-h-0">
                <div className="px-3 py-1.5 bg-slate-900 text-white font-mono text-[11px] font-black flex items-center justify-between border-b border-slate-700">
                  <span className="flex items-center gap-1.5 text-emerald-300">
                    <span>📊</span>
                    <span>
                      {instrument.symbol} {selectedStrike} {contractType}
                    </span>
                    <span className="px-1.5 py-0.2 rounded bg-amber-500 text-slate-950 text-[9px] font-black">
                      {currentMoneyness}
                    </span>
                  </span>
                  <span className="text-emerald-400">
                    LTP: {curr}
                    {activeOptionContract?.ltp.toFixed(2) || '0.00'}
                  </span>
                </div>
                <OHLCVHeader
                  symbol={`${selectedStrike} ${contractType}`}
                  candle={
                    hoveredCandle ||
                    (optionCandles.length > 0 ? optionCandles[optionCandles.length - 1] : null)
                  }
                  currency={curr}
                  timeframe={timeframe}
                  currentPrice={hoveredCandle ? hoveredCandle.close : activeOptionContract?.ltp || 0}
                  isLive={!hoveredCandle && isLiveFromEngine && isMarketOpen}
                  onTimeframeChange={setTimeframe}
                />
                <div
                  ref={chartWrapperRef}
                  className={`w-full relative ${isFullscreen ? 'flex-1 min-h-0' : 'h-[480px]'}`}
                >
                  <CandlestickCanvas
                    candles={optionCandles}
                    chartType={chartType}
                    showVolume={showVolume}
                    showVolumePanel={showVolumePanel}
                    showSmcOverlay={showSmcOverlay}
                    smcConfig={smcConfig}
                    showOrderFlow={orderFlowConfig.enabled}
                    orderFlowConfig={orderFlowConfig}
                    orderFlowData={orderFlowData}
                    showMi007={showMi007}
                    mi007Config={mi007Config}
                    mi007Data={mi007Data}
                    showTrendFibo={showTrendFibo}
                    showVolumeProfile={showVolumeProfile}
                    indicators={indicatorConfigs}
                    indicatorResults={indicatorResults}
                    currentPriceOverride={activeOptionContract?.ltp || 0}
                    timeframe={timeframe}
                    isMarketOpen={isMarketOpen}
                    symbol={activeContractLabel}
                    showMagnifier={showMagnifier}
                    onToggleMagnifier={handleToggleMagnifier}
                    goToRange={goToRange}
                    onClearGoToRange={handleClearGoToRange}
                    targetSetupId={targetSetupId}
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
                    onToggleMagnet={() => setIsMagnetActive((m) => !m)}
                    onToggleDrawingModeLock={handleToggleDrawingModeLock}
                    onToggleLockAllDrawings={() => setIsAllDrawingsLocked((l) => !l)}
                    onToggleHideAllDrawings={() => setIsAllDrawingsHidden((h) => !h)}
                    onExportSnapshot={handleExportSnapshot}
                    onOpenObjectTree={() => setIsDrawingsManagerOpen(true)}
                    onHoverCandle={setHoveredCandle}
                    className="h-full"
                  />
                </div>
              </div>
            </div>
          </div>
        )}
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
        onSelectDrawing={(id) => setSelectedDrawingId(id)}
        onUpdateDrawing={handleUpdateDrawing}
        onDeleteDrawing={handleDeleteDrawing}
        onClearAllDrawings={handleClearDrawings}
      />

      {/* ── Order Flow Signals & Setups Inspector Modal ── */}
      <OrderFlowSignalsModal
        isOpen={isOfSignalsOpen}
        onClose={() => setIsOfSignalsOpen(false)}
        signals={orderFlowData?.signals || []}
        symbol={activeContractLabel}
      />

      {/* ── Keyboard Shortcuts Cheat Sheet Modal ('?') ── */}
      <ChartHotkeysModal isOpen={isHotkeysOpen} onClose={() => setIsHotkeysOpen(false)} />

      {/* ── MI-007 Intelligence & Backtesting Lab Modal ── */}
      {mi007Config.enabled && (
        <button
          type="button"
          onClick={() => setIsMi007LabOpen(true)}
          title="Open MI-007 AI Intelligence & Backtest Lab"
          className="fixed bottom-4 right-4 z-40 px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-500/90 hover:bg-amber-400 text-slate-950 shadow-lg border border-amber-300/40 transition cursor-pointer"
        >
          MI-007 Intelligence &amp; Backtest
        </button>
      )}
      <Mi007IntelligenceModal
        isOpen={isMi007LabOpen}
        onClose={() => setIsMi007LabOpen(false)}
        candles={activeCandles}
        symbol={activeContractLabel}
        timeframe={timeframe}
      />
    </div>
  );
}
