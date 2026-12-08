'use client';

import React, { useState, useRef, useEffect } from 'react';
import { Timeframe, IndicatorType, IndicatorConfig, INDICATOR_DEFAULTS, OVERLAY_TYPES, PANEL_TYPES, getInstrumentDecimals } from '@/lib/types';
import type { ChartType, CandleColorConfig } from '@/lib/types';
import { DEFAULT_CANDLE_COLORS } from '@/lib/types';
import { ChartTemplate } from '@/lib/chartTemplates';
import { SmcConfig, DEFAULT_SMC_CONFIG } from '@/lib/smcEngine';
import { OrderFlowConfig, DEFAULT_ORDER_FLOW_CONFIG } from '@/lib/orderflow/types';
import { Mi007Config, DEFAULT_MI007_CONFIG } from '@/lib/mi007/types';
import { OrderFlowToolbarMenu } from './OrderFlowToolbarMenu';

import { STRATEGY_INDICATOR_MAP } from '@/lib/screener/strategyIndicatorMap';

const TIMEFRAMES: { value: Timeframe; label: string }[] = [
  { value: '1m',  label: '1m (1 Min)' },
  { value: '5m',  label: '5m (5 Min)' },
  { value: '15m', label: '15m (15 Min)' },
  { value: '30m', label: '30m (30 Min)' },
  { value: '1H',  label: '1H (1 Hour)' },
  { value: '4H',  label: '4H (4 Hours)' },
  { value: '1D',  label: '1D (1 Day)' },
  { value: '1W',  label: '1W (1 Week)' },
  { value: '1M',  label: '1M (1 Month)' },
];

const CHART_TYPES: { value: ChartType; label: string; icon: string }[] = [
  { value: 'CANDLESTICK',   label: 'Candlestick', icon: '❚' },
  { value: 'HOLLOW_CANDLE', label: 'Hollow Candle', icon: '▯' },
  { value: 'LINE',          label: 'Line Chart', icon: '∿' },
  { value: 'AREA',          label: 'Area Mountain', icon: '▲' },
  { value: 'HEIKIN_ASHI',   label: 'Heikin-Ashi', icon: 'HA' },
];


const ALL_INDICATOR_TYPES: IndicatorType[] = [
  ...OVERLAY_TYPES,
  ...PANEL_TYPES,
];

interface ChartToolbarProps {
  timeframe: Timeframe;
  chartType: ChartType;
  candleColors?: CandleColorConfig;
  showVolume: boolean;
  showVolumePanel: boolean;
  showSmcOverlay: boolean;
  smcConfig?: SmcConfig;
  showOrderFlow?: boolean;
  orderFlowConfig?: OrderFlowConfig;
  onToggleOrderFlow?: () => void;
  onOrderFlowConfigChange?: (config: OrderFlowConfig) => void;
  orderFlowSignalsCount?: number;
  onOpenOrderFlowSignals?: () => void;
  showMi007?: boolean;
  mi007Config?: Mi007Config;
  onToggleMi007?: () => void;
  onMi007ConfigChange?: (partial: Partial<Mi007Config>) => void;
  showTrendFibo?: boolean;
  onToggleTrendFibo?: () => void;
  showVolumeProfile: boolean;
  showMagnifier?: boolean;
  onToggleMagnifier?: () => void;
  cursorMode?: import('./DrawingToolbar').CursorMode;
  activeIndicators: IndicatorType[];
  indicators?: IndicatorConfig[];
  engineStatus?: string;
  isLiveFromEngine?: boolean;
  isMarketOpen?: boolean;
  symbol?: string;
  currency?: string;
  displayPrice?: number;
  displayChange?: number;
  displayChangePct?: number;
  templates: ChartTemplate[];
  activeTemplateId: string;
  saveStatus?: 'idle' | 'saved';
  snapshotStatus?: 'idle' | 'captured';
  onTimeframeChange: (tf: Timeframe) => void;
  onChartTypeChange: (type: ChartType) => void;
  onCandleColorsChange?: (colors: CandleColorConfig) => void;
  onOpenChartColors?: () => void;
  onOpenSmcColors?: (tab: 'SMC' | 'GOLDEN') => void;
  onToggleVolume: () => void;
  onToggleVolumePanel: () => void;
  onToggleSmcOverlay: () => void;
  onSmcConfigChange?: (config: SmcConfig) => void;
  onToggleVolumeProfile: () => void;
  onToggleIndicator: (type: IndicatorType) => void;
  onAddIndicator?: (type: IndicatorType) => void;
  onRemoveIndicator?: (idOrType: string) => void;
  onToggleIndicatorVisibility?: (idOrType: string) => void;
  onOpenIndicatorSettings?: (idOrType: string) => void;
  onSelectTemplate: (template: ChartTemplate) => void;
  onSaveToTemplate: (slotId: string) => void;
  onRenameTemplate: (slotId: string, newName: string) => void;
  onRemoveTemplate: (slotId: string) => void;
  onSaveChartLayout: () => void;
  onClearAllIndicators?: () => void;
  onExportSnapshot?: (mode: 'download' | 'clipboard') => void;
  activeStrategyId?: string | null;
  onApplyStrategy?: (strategyId: string) => void;
  onRemoveStrategy?: (strategyId: string) => void;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  chartLayout?: 1 | 2 | 4;
  onChangeChartLayout?: (layout: 1 | 2 | 4) => void;
  candleRangeMs?: { minMs: number; maxMs: number } | null;
  isGoToActive?: boolean;
  activeGoToLabel?: string;
  onGoToRange?: (range: { fromMs: number; toMs: number; label?: string; reset?: boolean } | null) => void;
}

function SmcToggleRow({
  label,
  sublabel,
  checked,
  onChange,
  badge,
}: {
  label: string;
  sublabel?: string;
  checked: boolean;
  onChange: (val: boolean) => void;
  badge?: string;
  badgeColor?: string;
  accent?: string;
}) {
  return (
    <div
      onClick={() => onChange(!checked)}
      className="flex items-center justify-between py-1.5 px-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800/60 transition-colors cursor-pointer select-none"
    >
      <div className="min-w-0 pr-2">
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-medium text-slate-700 dark:text-slate-200">{label}</span>
          {badge && (
            <span className="text-[9px] font-mono text-slate-400 dark:text-slate-500 px-1 py-0.2 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700">
              {badge}
            </span>
          )}
        </div>
        {sublabel && (
          <div className="text-[10px] text-slate-400 dark:text-slate-500 leading-tight mt-0.5">
            {sublabel}
          </div>
        )}
      </div>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onChange(!checked);
        }}
        className={`w-8 h-4.5 rounded-full transition-colors relative shrink-0 cursor-pointer ${
          checked ? 'bg-emerald-600 dark:bg-emerald-500' : 'bg-slate-200 dark:bg-slate-700'
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 w-3.5 h-3.5 rounded-full bg-white transition-transform ${
            checked ? 'translate-x-3.5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
}

// Hoisted out of render (React Compiler: no component creation during render)
const MonoCheck = ({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) => (
  <button
    type="button"
    onClick={() => onChange(!checked)}
    className="flex items-center gap-2 w-full px-2 py-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800/80 text-left transition-colors cursor-pointer"
  >
    <span
      className={`w-3.5 h-3.5 rounded-[3px] border flex items-center justify-center text-[10px] leading-none shrink-0 transition-colors ${
        checked
          ? 'bg-slate-900 dark:bg-slate-100 border-slate-900 dark:border-slate-100 text-white dark:text-slate-950'
          : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600 text-transparent'
      }`}
    >
      ✓
    </span>
    <span className="text-[11.5px] font-medium text-slate-800 dark:text-slate-200 truncate">{label}</span>
  </button>
);

const MonoSwitch = ({
  checked,
  onToggle,
}: {
  checked: boolean;
  onToggle: (e: React.MouseEvent) => void;
}) => (
  <button
    type="button"
    onClick={onToggle}
    className={`w-7 h-4 rounded-full transition-colors relative cursor-pointer shrink-0 ${
      checked ? 'bg-slate-900 dark:bg-slate-100' : 'bg-slate-200 dark:bg-slate-700'
    }`}
  >
    <span
      className={`absolute top-0.5 left-0.5 w-3 h-3 rounded-full transition-transform ${
        checked
          ? 'translate-x-3 bg-white dark:bg-slate-950'
          : 'translate-x-0 bg-white dark:bg-slate-300'
      }`}
    />
  </button>
);


export function ChartToolbar({
  timeframe,
  chartType,
  candleColors = DEFAULT_CANDLE_COLORS,
  showVolume,
  showVolumePanel: _showVolumePanel,
  showSmcOverlay,
  smcConfig,
  showOrderFlow = false,
  orderFlowConfig,
  onToggleOrderFlow,
  onOrderFlowConfigChange,
  orderFlowSignalsCount = 0,
  onOpenOrderFlowSignals,
  showMi007 = false,
  mi007Config,
  onToggleMi007,
  onMi007ConfigChange,
  showTrendFibo = false,
  onToggleTrendFibo,
  showVolumeProfile,
  showMagnifier = false,
  onToggleMagnifier,
  cursorMode = 'crosshair',
  activeIndicators,
  indicators,
  engineStatus,
  isLiveFromEngine,
  isMarketOpen = true,
  symbol,
  currency = '₹',
  displayPrice,
  displayChange,
  displayChangePct,
  templates,
  activeTemplateId,
  saveStatus = 'idle',
  snapshotStatus = 'idle',
  onTimeframeChange,
  onChartTypeChange,
  onCandleColorsChange: _onCandleColorsChange,
  onOpenChartColors,
  onOpenSmcColors,
  onToggleVolume,
  onToggleVolumePanel: _onToggleVolumePanel,
  onToggleSmcOverlay,
  onSmcConfigChange,
  onToggleVolumeProfile,
  onToggleIndicator,
  onAddIndicator,
  onRemoveIndicator,
  onToggleIndicatorVisibility,
  onOpenIndicatorSettings,
  onSaveChartLayout,
  onClearAllIndicators,
  onExportSnapshot,
  onSelectTemplate,
  activeStrategyId,
  onApplyStrategy,
  onRemoveStrategy,
  isFullscreen,
  onToggleFullscreen,
  chartLayout = 1,
  onChangeChartLayout,
  candleRangeMs,
  isGoToActive = false,
  activeGoToLabel,
  onGoToRange,
}: ChartToolbarProps) {
  const [openMenu, setOpenMenu] = useState<'TF' | 'CANDLES' | 'INDICATORS' | 'TEMPLATES' | 'GOTO' | 'MULTICHART' | 'MI007_HUB' | 'SMC' | 'ORDER_FLOW' | 'MI007' | null>(null);
  const [hoveredMi007Sub, setHoveredMi007Sub] = useState<'SMC' | 'ORDER_FLOW' | 'GOLDEN' | null>(null);
  const [goToDateFrom, setGoToDateFrom] = useState('');
  const [goToDateTill, setGoToDateTill] = useState('');
  const [goToTimeFrom, setGoToTimeFrom] = useState('00:00');
  const [goToTimeTill, setGoToTimeTill] = useState('23:59');
  const [goToError, setGoToError] = useState<string | null>(null);

  useEffect(() => {
    setGoToDateFrom('');
    setGoToDateTill('');
    setGoToTimeFrom('00:00');
    setGoToTimeTill('23:59');
    setGoToError(null);
  }, [symbol, timeframe]);
  const [fxTab, setFxTab] = useState<'indicators' | 'strategies'>('indicators');
  const [indicatorSearch, setIndicatorSearch] = useState('');
  const [strategySearch, setStrategySearch] = useState('');
  const [recentlyAddedType, setRecentlyAddedType] = useState<string | null>(null);
  const [recentlyAppliedStrategy, setRecentlyAppliedStrategy] = useState<string | null>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);



  const activeOfConfig: OrderFlowConfig = orderFlowConfig || {
    ...DEFAULT_ORDER_FLOW_CONFIG,
    enabled: showOrderFlow,
  };

  const activeSmcConfig: SmcConfig = smcConfig || {
    ...DEFAULT_SMC_CONFIG,
    enabled: showSmcOverlay,
  };

  const handleUpdateSmc = (partial: Partial<SmcConfig>) => {
    const updated: SmcConfig = { ...activeSmcConfig, ...partial };
    if (onSmcConfigChange) {
      onSmcConfigChange(updated);
    } else {
      if (partial.enabled !== undefined && partial.enabled !== showSmcOverlay) {
        onToggleSmcOverlay();
      }
    }
  };

  const handleSetPreset = (preset: 'all' | 'bullish' | 'bearish' | 'structure' | 'zones' | 'reset') => {
    if (preset === 'all') {
      handleUpdateSmc({
        enabled: true,
        showBullishSetups: true,
        showBearishSetups: true,
        showBos: true,
        showChoch: true,
        showBullishStructure: true,
        showBearishStructure: true,
        showSwings: true,
        showSweeps: true,
        showSslSweeps: true,
        showBslSweeps: true,
        showEqualHighLow: false,
        showLiquidityLevels: false,
        showBullishOb: true,
        showBearishOb: true,
        showBreakers: true,
        showBullishBreakers: true,
        showBearishBreakers: true,
        showMitigatedOb: true,
        showBullishFvg: true,
        showBearishFvg: true,
        showBullishIfvg: true,
        showBearishIfvg: true,
        showFvgMidpoint: true,
        showMitigatedFvg: true,
        showBullishConfluence: true,
        showBearishConfluence: true,
        showPremiumDiscount: true,
        showEquilibrium: true,
        showOte: true,
        showPdhPdl: true,
      });
    } else if (preset === 'bullish') {
      handleUpdateSmc({
        enabled: true,
        showBullishSetups: true,
        showBearishSetups: false,
        showBos: true,
        showChoch: true,
        showBullishStructure: true,
        showBearishStructure: false,
        showSwings: true,
        showSweeps: true,
        showSslSweeps: true,
        showBslSweeps: false,
        showEqualHighLow: false,
        showLiquidityLevels: false,
        showBullishOb: true,
        showBearishOb: false,
        showBreakers: true,
        showBullishBreakers: true,
        showBearishBreakers: false,
        showMitigatedOb: true,
        showBullishFvg: true,
        showBearishFvg: false,
        showBullishIfvg: true,
        showBearishIfvg: false,
        showFvgMidpoint: true,
        showMitigatedFvg: true,
        showBullishConfluence: true,
        showBearishConfluence: false,
        showPremiumDiscount: true,
        showEquilibrium: true,
        showOte: true,
        showPdhPdl: true,
      });
    } else if (preset === 'bearish') {
      handleUpdateSmc({
        enabled: true,
        showBullishSetups: false,
        showBearishSetups: true,
        showBos: true,
        showChoch: true,
        showBullishStructure: false,
        showBearishStructure: true,
        showSwings: true,
        showSweeps: true,
        showSslSweeps: false,
        showBslSweeps: true,
        showEqualHighLow: false,
        showLiquidityLevels: false,
        showBullishOb: false,
        showBearishOb: true,
        showBreakers: true,
        showBullishBreakers: false,
        showBearishBreakers: true,
        showMitigatedOb: true,
        showBullishFvg: false,
        showBearishFvg: true,
        showBullishIfvg: false,
        showBearishIfvg: true,
        showFvgMidpoint: true,
        showMitigatedFvg: true,
        showBullishConfluence: false,
        showBearishConfluence: true,
        showPremiumDiscount: true,
        showEquilibrium: true,
        showOte: true,
        showPdhPdl: true,
      });
    } else if (preset === 'structure') {
      handleUpdateSmc({
        enabled: true,
        showBullishSetups: true,
        showBearishSetups: true,
        showBullishConfluence: false,
        showBearishConfluence: false,
        showBos: true,
        showChoch: true,
        showBullishStructure: true,
        showBearishStructure: true,
        showSwings: true,
        showSweeps: true,
        showSslSweeps: true,
        showBslSweeps: true,
        showEqualHighLow: false,
        showLiquidityLevels: false,
        showBullishOb: false,
        showBearishOb: false,
        showBreakers: false,
        showBullishBreakers: true,
        showBearishBreakers: true,
        showBullishFvg: false,
        showBearishFvg: false,
        showBullishIfvg: false,
        showBearishIfvg: false,
        showFvgMidpoint: false,
        showPremiumDiscount: true,
        showEquilibrium: true,
      });
    } else if (preset === 'zones') {
      handleUpdateSmc({
        enabled: true,
        showBullishSetups: true,
        showBearishSetups: true,
        showBullishConfluence: false,
        showBearishConfluence: false,
        showBos: false,
        showChoch: false,
        showBullishStructure: true,
        showBearishStructure: true,
        showSwings: false,
        showSweeps: false,
        showSslSweeps: true,
        showBslSweeps: true,
        showEqualHighLow: false,
        showLiquidityLevels: false,
        showBullishOb: true,
        showBearishOb: true,
        showBreakers: true,
        showBullishBreakers: true,
        showBearishBreakers: true,
        showBullishFvg: true,
        showBearishFvg: true,
        showBullishIfvg: false,
        showBearishIfvg: false,
        showFvgMidpoint: true,
        showPremiumDiscount: true,
        showEquilibrium: true,
      });
    } else if (preset === 'reset') {
      handleUpdateSmc({ ...DEFAULT_SMC_CONFIG, enabled: true });
    }
  };

  // Close menus on outside click or Escape key
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (toolbarRef.current && !toolbarRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpenMenu(null);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const currentChartType = CHART_TYPES.find((c) => c.value === chartType) || CHART_TYPES[0];
  const activeTemplate = templates.find((t) => t.id === activeTemplateId) || templates[0];
  const isIndicatorActive = (t: IndicatorType) => activeIndicators.includes(t);

  return (
    <div
      ref={toolbarRef}
      className={`flex flex-wrap ${chartLayout > 1 ? '' : 'xl:flex-nowrap'} items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0F19] px-1.5 sm:px-3 py-1 text-xs text-slate-800 dark:text-slate-200 shadow-xs gap-1 sm:gap-2 relative z-50 select-none overflow-visible`}
    >
      {/* ── Left Controls: Timeframe, Chart Type, Indicators, Drawing, Overlays, Save & Templates ── */}
      <div className={`flex flex-wrap ${chartLayout > 1 ? '' : 'xl:flex-nowrap'} items-center gap-1 sm:gap-1.5 min-w-0 overflow-visible`}>
        {/* 1. Timeframe Simple Dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setOpenMenu(openMenu === 'TF' ? null : 'TF')}
            className={`h-7 flex items-center gap-1 px-2.5 rounded-lg border font-bold font-mono text-xs transition-colors cursor-pointer ${
              openMenu === 'TF'
                ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400'
                : 'border-slate-200 dark:border-slate-700 hover:border-current/45 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800'
            }`}
          >
            <span>{timeframe}</span>
            <span className="text-[9px] text-slate-400 dark:text-slate-500">▼</span>
          </button>

          {openMenu === 'TF' && (
            <div className="absolute top-full left-0 mt-1 w-36 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F19] shadow-xl py-1 z-[100] animate-in fade-in duration-75">
              <div className="px-3 py-1 text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider border-b border-slate-100 dark:border-slate-800">
                Timeframe
              </div>
              {TIMEFRAMES.map((tf) => (
                <button
                  key={tf.value}
                  type="button"
                  onClick={() => {
                    onTimeframeChange(tf.value);
                    setOpenMenu(null);
                  }}
                  className={`flex items-center justify-between w-full px-3 py-1.5 text-left text-xs font-mono font-medium transition-colors cursor-pointer ${
                    timeframe === tf.value
                      ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 font-bold'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span>{tf.label}</span>
                  {timeframe === tf.value && <span className="text-emerald-600 dark:text-emerald-400 font-bold text-xs">✓</span>}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 2. Chart Type Simple Dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setOpenMenu(openMenu === 'CANDLES' ? null : 'CANDLES')}
            className={`h-7 flex items-center gap-1.5 px-2.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
              openMenu === 'CANDLES'
                ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400'
                : 'border-slate-200 dark:border-slate-700 hover:border-current/45 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800'
            }`}
          >
            <span className="font-mono text-sm leading-none">{currentChartType.icon}</span>
            <span className="font-bold hidden sm:inline">{currentChartType.label}</span>
            <span className="text-[9px] text-slate-400 dark:text-slate-500">▼</span>
          </button>

          {openMenu === 'CANDLES' && (
            <div className="absolute top-full left-0 mt-1 w-56 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F19] shadow-xl py-1 z-[100] animate-in fade-in duration-75">
              <div className="px-3 py-1 text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <span>Chart Style</span>
                {onOpenChartColors && (
                  <span className="text-[9px] font-mono text-slate-400">F8 Colors</span>
                )}
              </div>
              {CHART_TYPES.map((ct) => {
                const isSelected = chartType === ct.value;
                const showColorBtn = Boolean(
                  onOpenChartColors &&
                    (ct.value === 'CANDLESTICK' ||
                      ct.value === 'HOLLOW_CANDLE' ||
                      ct.value === 'HEIKIN_ASHI' ||
                      isSelected)
                );
                return (
                  <div
                    key={ct.value}
                    className={`group flex items-center justify-between w-full px-2.5 py-1 text-xs font-medium transition-colors ${
                      isSelected
                        ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 font-bold'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onChartTypeChange(ct.value);
                        setOpenMenu(null);
                      }}
                      className="flex items-center gap-2.5 flex-1 py-0.5 text-left cursor-pointer min-w-0"
                    >
                      <span className="font-mono text-sm w-4 text-center shrink-0">{ct.icon}</span>
                      <span className="truncate">{ct.label}</span>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0 pl-1">
                      {isSelected && (
                        <span className="text-emerald-600 dark:text-emerald-400 text-xs font-bold">✓</span>
                      )}
                      {showColorBtn && onOpenChartColors && (
                        <button
                          type="button"
                          title="Chart Colors & Properties (F8)"
                          aria-label="Chart Colors & Properties"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenMenu(null);
                            onOpenChartColors();
                          }}
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border transition-colors cursor-pointer ${
                            ct.value === 'CANDLESTICK' || isSelected
                              ? 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-500 text-slate-600 dark:text-slate-300'
                              : 'opacity-0 group-hover:opacity-100 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-500 text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          <span
                            className="w-2 h-2 rounded-full ring-1 ring-black/15"
                            style={{ backgroundColor: candleColors.bullBody }}
                          />
                          <span
                            className="w-2 h-2 rounded-full ring-1 ring-black/15"
                            style={{ backgroundColor: candleColors.bearBody }}
                          />
                          <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <circle cx="13.5" cy="6.5" r=".5" fill="currentColor" />
                            <circle cx="17.5" cy="10.5" r=".5" fill="currentColor" />
                            <circle cx="8.5" cy="7.5" r=".5" fill="currentColor" />
                            <circle cx="6.5" cy="12.5" r=".5" fill="currentColor" />
                            <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z" />
                          </svg>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="h-4 w-px bg-slate-200 dark:bg-slate-800 mx-0.5" />

        {/* 3. TradingView-Standard Multi-Instance Indicators Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setOpenMenu(openMenu === 'INDICATORS' ? null : 'INDICATORS')}
            className={`h-7 flex items-center gap-1.5 px-2.5 rounded-md border text-xs font-medium transition-colors cursor-pointer ${
              openMenu === 'INDICATORS' || (indicators ? indicators.length > 0 : activeIndicators.length > 0)
                ? 'border-slate-900 dark:border-slate-200 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white font-semibold'
                : 'border-slate-200 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-500 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <span className="font-mono font-bold text-xs text-slate-800 dark:text-slate-100">ƒx</span>
            <span className="hidden xs:inline">Indicators</span>
            {((indicators && indicators.length > 0) || activeIndicators.length > 0) && (
              <span className="text-[10px] font-mono font-semibold text-slate-500 dark:text-slate-400">
                ({indicators ? indicators.length : activeIndicators.length})
              </span>
            )}
            <span className="text-[9px] text-slate-400 dark:text-slate-500">▾</span>
          </button>

          {openMenu === 'INDICATORS' && (
            <div
              className="absolute top-full left-0 mt-1 w-80 sm:w-96 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F19] shadow-xl z-[100] max-h-[520px] flex flex-col animate-in fade-in duration-75 overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="flex items-center justify-between px-3 py-2 border-b border-slate-100 dark:border-slate-800 shrink-0">
                <span className="text-xs font-semibold text-slate-900 dark:text-white">Indicators &amp; Strategies</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setOpenMenu(null);
                  }}
                  title="Close"
                  className="w-5 h-5 rounded flex items-center justify-center text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer text-xs"
                >
                  ✕
                </button>
              </div>

              {/* Monochrome Underline Tabs */}
              <div className="flex border-b border-slate-100 dark:border-slate-800 shrink-0 px-3 gap-4">
                <button
                  type="button"
                  onClick={() => setFxTab('indicators')}
                  className={`py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                    fxTab === 'indicators'
                      ? 'border-slate-900 dark:border-white text-slate-900 dark:text-white'
                      : 'border-transparent text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                  }`}
                >
                  Indicators ({ALL_INDICATOR_TYPES.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFxTab('strategies')}
                  className={`py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                    fxTab === 'strategies'
                      ? 'border-slate-900 dark:border-white text-slate-900 dark:text-white'
                      : 'border-transparent text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                  }`}
                >
                  Strategies ({Object.values(STRATEGY_INDICATOR_MAP).filter((s) => !s.isSmc && !s.isOrderFlow && !s.strategyId.startsWith('smc_') && !s.strategyId.startsWith('of_') && s.strategyId !== 'quantum_ai_smc_resonance').length})
                </button>
              </div>

              {/* ── TAB A: INDICATORS ── */}
              {fxTab === 'indicators' && (
                <>
                  {/* Search Bar */}
                  <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 shrink-0">
                    <div className="relative">
                      <input
                        type="text"
                        value={indicatorSearch}
                        onChange={(e) => setIndicatorSearch(e.target.value)}
                        placeholder="Search indicators..."
                        className="w-full pl-7 pr-7 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-hidden focus:border-slate-900 dark:focus:border-slate-300"
                      />
                      <svg
                        className="w-3.5 h-3.5 absolute left-2 top-2 text-slate-400 pointer-events-none"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <circle cx="11" cy="11" r="7" />
                        <path d="M21 21l-4.35-4.35" />
                      </svg>
                      {indicatorSearch && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setIndicatorSearch('');
                          }}
                          title="Clear search"
                          className="absolute right-2 top-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white text-xs font-bold cursor-pointer"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Active Indicators on Chart */}
                  {indicators && indicators.length > 0 && (
                    <div className="px-3 py-2 bg-slate-50/60 dark:bg-slate-900/40 border-b border-slate-100 dark:border-slate-800 shrink-0">
                      <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5 flex items-center justify-between">
                        <span>Active</span>
                        <span className="font-mono text-slate-500">{indicators.length}</span>
                      </div>
                      <div className="space-y-1 max-h-32 overflow-y-auto pr-1">
                        {indicators.map((cfg, idx) => {
                          const id = cfg.id || cfg.type;
                          return (
                            <div
                              key={`${id}-${idx}`}
                              className="flex items-center justify-between px-2 py-1 rounded bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 text-xs"
                            >
                              <div className="flex items-center gap-2 min-w-0 flex-1">
                                <span className="w-1.5 h-1.5 rounded-full bg-slate-900 dark:bg-slate-100 shrink-0" />
                                <span className={`font-mono text-[11px] truncate ${cfg.enabled !== false ? 'font-semibold text-slate-800 dark:text-slate-100' : 'text-slate-400 line-through'}`}>
                                  {INDICATOR_DEFAULTS[cfg.type]?.label || cfg.type} ({cfg.period})
                                </span>
                              </div>
                              <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                                <button
                                  type="button"
                                  onPointerDown={(e) => e.stopPropagation()}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onToggleIndicatorVisibility?.(id);
                                  }}
                                  title={cfg.enabled !== false ? "Hide" : "Show"}
                                  className="px-1 h-5 flex items-center justify-center rounded text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 text-[10px] font-medium cursor-pointer"
                                >
                                  {cfg.enabled !== false ? 'Hide' : 'Show'}
                                </button>
                                <button
                                  type="button"
                                  onPointerDown={(e) => e.stopPropagation()}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenIndicatorSettings?.(id);
                                    setOpenMenu(null);
                                  }}
                                  title="Settings"
                                  className="w-5 h-5 flex items-center justify-center rounded text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] cursor-pointer"
                                >
                                  ⚙
                                </button>
                                <button
                                  type="button"
                                  onPointerDown={(e) => e.stopPropagation()}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onRemoveIndicator?.(id);
                                  }}
                                  title="Remove"
                                  className="w-5 h-5 flex items-center justify-center rounded text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 text-xs cursor-pointer"
                                >
                                  ✕
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Indicators Library (Strict Monochrome) */}
                  <div className="flex-1 overflow-y-auto py-1">
                    {ALL_INDICATOR_TYPES.filter(type => {
                      if (!indicatorSearch.trim()) return true;
                      const query = indicatorSearch.toLowerCase();
                      const meta = INDICATOR_DEFAULTS[type];
                      return meta.label.toLowerCase().includes(query) || type.toLowerCase().includes(query);
                    }).map((type) => {
                      const meta = INDICATOR_DEFAULTS[type];
                      const matching = indicators ? indicators.filter(c => c.type === type) : [];
                      const count = indicators ? matching.length : (isIndicatorActive(type) ? 1 : 0);
                      const isJustAdded = recentlyAddedType === type;

                      const handleAdd = () => {
                        if (onAddIndicator) {
                          onAddIndicator(type);
                        } else {
                          onToggleIndicator(type);
                        }
                        setRecentlyAddedType(type);
                        setTimeout(() => setRecentlyAddedType(null), 1000);
                      };

                      return (
                        <div
                          key={type}
                          className="flex items-center justify-between px-3 py-1.5 transition-colors cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800/80 text-slate-800 dark:text-slate-200"
                          onClick={handleAdd}
                        >
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
                            {count > 0 && (
                              <span className="w-1.5 h-1.5 rounded-full bg-slate-900 dark:bg-slate-100 shrink-0" />
                            )}
                            <span className="text-xs font-medium truncate">
                              {meta.label}
                            </span>
                            {count > 0 && (
                              <span className="text-[10px] font-mono text-slate-400 shrink-0">
                                ({count})
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={handleAdd}
                              title={`Add ${meta.label}`}
                              className={`px-2 py-0.5 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                                isJustAdded
                                  ? 'bg-slate-900 dark:bg-slate-100 border-slate-900 dark:border-slate-100 text-white dark:text-slate-950'
                                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:border-slate-900 dark:hover:border-slate-200 text-slate-700 dark:text-slate-200'
                              }`}
                            >
                              {isJustAdded ? '✓ Added' : '+ Add'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}

              {/* ── TAB B: STRATEGIES LIBRARY (Strict Monochrome) ── */}
              {fxTab === 'strategies' && (
                <>
                  {/* Search Bar */}
                  <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 shrink-0">
                    <div className="relative">
                      <input
                        type="text"
                        value={strategySearch}
                        onChange={(e) => setStrategySearch(e.target.value)}
                        placeholder="Search strategies..."
                        className="w-full pl-7 pr-7 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-hidden focus:border-slate-900 dark:focus:border-slate-300"
                      />
                      <svg
                        className="w-3.5 h-3.5 absolute left-2 top-2 text-slate-400 pointer-events-none"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <circle cx="11" cy="11" r="7" />
                        <path d="M21 21l-4.35-4.35" />
                      </svg>
                      {strategySearch && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setStrategySearch('');
                          }}
                          title="Clear search"
                          className="absolute right-2 top-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white text-xs font-bold cursor-pointer"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Strategies List */}
                  <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60">
                    {Object.values(STRATEGY_INDICATOR_MAP)
                      .filter((s) => !s.isSmc && !s.isOrderFlow && !s.strategyId.startsWith('smc_') && !s.strategyId.startsWith('of_') && s.strategyId !== 'quantum_ai_smc_resonance')
                      .filter((s) => {
                        if (!strategySearch.trim()) return true;
                        const q = strategySearch.toLowerCase();
                        return (
                          s.strategyName.toLowerCase().includes(q) ||
                          s.category.toLowerCase().includes(q) ||
                          s.correspondingIndicators.some((ind) => ind.toLowerCase().includes(q))
                        );
                      })
                      .map((strat) => {
                        const isActive = activeStrategyId === strat.strategyId;
                        const isRecentlyApplied = recentlyAppliedStrategy === strat.strategyId;
                        return (
                          <div
                            key={strat.strategyId}
                            className={`px-3 py-2.5 transition-colors flex flex-col gap-1.5 text-left ${
                              isActive
                                ? 'bg-slate-50 dark:bg-slate-800/70'
                                : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                {isActive && (
                                  <span className="w-1.5 h-1.5 rounded-full bg-slate-900 dark:bg-slate-100 shrink-0" title="Active" />
                                )}
                                <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                                  {strat.strategyName}
                                </span>
                                <span className="px-1.5 py-0.5 rounded text-[9.5px] font-mono text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 shrink-0">
                                  {strat.category}
                                </span>
                              </div>

                              {isActive ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onRemoveStrategy?.(strat.strategyId);
                                    setRecentlyAppliedStrategy(null);
                                  }}
                                  className="px-2 py-0.5 rounded text-[11px] font-medium border bg-slate-900 dark:bg-slate-100 border-slate-900 dark:border-slate-100 text-white dark:text-slate-950 hover:bg-slate-700 dark:hover:bg-slate-300 transition-colors cursor-pointer shrink-0"
                                >
                                  Remove
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onApplyStrategy?.(strat.strategyId);
                                    setRecentlyAppliedStrategy(strat.strategyId);
                                    setTimeout(() => setRecentlyAppliedStrategy(null), 1200);
                                  }}
                                  className={`px-2 py-0.5 rounded text-[11px] font-medium border transition-colors cursor-pointer shrink-0 ${
                                    isRecentlyApplied
                                      ? 'bg-slate-900 dark:bg-slate-100 border-slate-900 dark:border-slate-100 text-white dark:text-slate-950'
                                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:border-slate-900 dark:hover:border-slate-200 text-slate-700 dark:text-slate-200'
                                  }`}
                                >
                                  {isRecentlyApplied ? '✓ Added' : '+ Add'}
                                </button>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-1">
                              {strat.correspondingIndicators.map((ind, i) => (
                                <span
                                  key={i}
                                  className="px-1.5 py-0.5 rounded text-[9.5px] font-mono text-slate-500 dark:text-slate-400 bg-slate-100/80 dark:bg-slate-800/80"
                                >
                                  {ind}
                                </span>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                  </div>
                </>
              )}

              {((indicators && indicators.length > 0) || activeIndicators.length > 0 || Boolean(activeStrategyId)) && onClearAllIndicators && (
                <div className="px-3 py-1.5 border-t border-slate-100 dark:border-slate-800 shrink-0 flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      onClearAllIndicators();
                      setOpenMenu(null);
                    }}
                    className="text-[11px] font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                  >
                    Clear All
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="h-4 w-px bg-slate-200 dark:bg-slate-800 mx-0.5" />

        {/* 4. Option 2 — Institutional Monochrome MI-007 Dropdown with 2-Column Hover Flyout */}
        {(() => {
          const activeMi007: Mi007Config = mi007Config || { ...DEFAULT_MI007_CONFIG, enabled: showMi007 };
          const updateMi007 = (partial: Partial<Mi007Config>) => {
            if (onMi007ConfigChange) {
              onMi007ConfigChange(partial);
            } else if (partial.enabled !== undefined) {
              onToggleMi007?.();
            }
          };
          const activeCount =
            (activeSmcConfig.enabled ? 1 : 0) +
            (activeOfConfig.enabled ? 1 : 0) +
            (activeMi007.enabled ? 1 : 0) +
            (showTrendFibo ? 1 : 0);
          const isHubMenuOpen = openMenu === 'MI007_HUB';

          return (
            <div className="relative flex items-center">
              <button
                type="button"
                onClick={() => {
                  if (isHubMenuOpen) {
                    setOpenMenu(null);
                    setHoveredMi007Sub(null);
                  } else {
                    setOpenMenu('MI007_HUB');
                    setHoveredMi007Sub(null);
                  }
                }}
                title="MI-007"
                className={`h-7 flex items-center gap-1.5 px-2.5 rounded-md border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isHubMenuOpen || activeCount > 0
                    ? 'border-slate-900 dark:border-slate-200 bg-white dark:bg-slate-900 text-slate-900 dark:text-white'
                    : 'border-slate-200 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-500 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <span className="tracking-tight font-bold">MI-007</span>
                <span className="text-[9px] text-slate-400 dark:text-slate-500">▾</span>
              </button>

              {/* Main Institutional Dropdown (Strict Monochrome, Simple Words) */}
              {openMenu === 'MI007_HUB' && (
                <div
                  className="absolute top-full left-0 mt-1 w-56 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F19] shadow-xl z-[100] py-1 overflow-visible animate-in fade-in duration-75"
                  onClick={(e) => e.stopPropagation()}
                  onMouseLeave={() => setHoveredMi007Sub(null)}
                >
                  {/* 1. SMC */}
                  <div
                    onMouseEnter={() => setHoveredMi007Sub('SMC')}
                    onClick={() => setHoveredMi007Sub('SMC')}
                    className={`flex items-center justify-between px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      hoveredMi007Sub === 'SMC'
                        ? 'bg-slate-100 dark:bg-slate-800/80 text-slate-950 dark:text-white'
                        : 'text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="truncate">SMC</span>
                      {activeSmcConfig.enabled && (
                        <span className="w-1.5 h-1.5 rounded-full bg-slate-900 dark:bg-slate-100 shrink-0" />
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {onOpenSmcColors && (
                        <button
                          type="button"
                          title="Customize MI-007 SMC Colors"
                          aria-label="Customize MI-007 SMC Colors"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenMenu(null);
                            setHoveredMi007Sub(null);
                            onOpenSmcColors('SMC');
                          }}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-500 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
                        >
                          <span
                            className="w-2 h-2 rounded-full ring-1 ring-black/15"
                            style={{ backgroundColor: activeSmcConfig.colors?.bullStructure || '#059669' }}
                          />
                          <span
                            className="w-2 h-2 rounded-full ring-1 ring-black/15"
                            style={{ backgroundColor: activeSmcConfig.colors?.bearStructure || '#DC2626' }}
                          />
                          <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <circle cx="13.5" cy="6.5" r=".5" fill="currentColor" />
                            <circle cx="17.5" cy="10.5" r=".5" fill="currentColor" />
                            <circle cx="8.5" cy="7.5" r=".5" fill="currentColor" />
                            <circle cx="6.5" cy="12.5" r=".5" fill="currentColor" />
                            <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z" />
                          </svg>
                        </button>
                      )}
                      <span className="text-slate-400 text-sm leading-none">›</span>
                    </div>
                  </div>

                  {/* 2. Orderflow */}
                  <div
                    onMouseEnter={() => setHoveredMi007Sub('ORDER_FLOW')}
                    onClick={() => setHoveredMi007Sub('ORDER_FLOW')}
                    className={`flex items-center justify-between px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                      hoveredMi007Sub === 'ORDER_FLOW'
                        ? 'bg-slate-100 dark:bg-slate-800/80 text-slate-950 dark:text-white'
                        : 'text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span>Orderflow</span>
                      {activeOfConfig.enabled && (
                        <span className="w-1.5 h-1.5 rounded-full bg-slate-900 dark:bg-slate-100" />
                      )}
                    </div>
                    <span className="text-slate-400 text-sm leading-none">›</span>
                  </div>

                  {/* 3. Golden Flow SMC */}
                  <div
                    onMouseEnter={() => setHoveredMi007Sub('GOLDEN')}
                    onClick={() => setHoveredMi007Sub('GOLDEN')}
                    className={`flex items-center justify-between px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      hoveredMi007Sub === 'GOLDEN'
                        ? 'bg-slate-100 dark:bg-slate-800/80 text-slate-950 dark:text-white'
                        : 'text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="truncate">Golden Flow SMC</span>
                      {activeMi007.enabled && (
                        <span className="w-1.5 h-1.5 rounded-full bg-slate-900 dark:bg-slate-100 shrink-0" />
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {onOpenSmcColors && (
                        <button
                          type="button"
                          title="Customize Golden Flow SMC Colors"
                          aria-label="Customize Golden Flow SMC Colors"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenMenu(null);
                            setHoveredMi007Sub(null);
                            onOpenSmcColors('GOLDEN');
                          }}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-500 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
                        >
                          <span
                            className="w-2 h-2 rounded-full ring-1 ring-black/15"
                            style={{ backgroundColor: activeMi007.colors?.vpPoc || '#F59E0B' }}
                          />
                          <span
                            className="w-2 h-2 rounded-full ring-1 ring-black/15"
                            style={{ backgroundColor: activeMi007.colors?.vpValueArea || '#0284C7' }}
                          />
                          <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <circle cx="13.5" cy="6.5" r=".5" fill="currentColor" />
                            <circle cx="17.5" cy="10.5" r=".5" fill="currentColor" />
                            <circle cx="8.5" cy="7.5" r=".5" fill="currentColor" />
                            <circle cx="6.5" cy="12.5" r=".5" fill="currentColor" />
                            <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z" />
                          </svg>
                        </button>
                      )}
                      <span className="text-slate-400 text-sm leading-none">›</span>
                    </div>
                  </div>

                  <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

                  {/* 4. Fibo Extn (Direct Monochrome Switch) */}
                  <div
                    onMouseEnter={() => setHoveredMi007Sub(null)}
                    onClick={() => onToggleTrendFibo?.()}
                    className="flex items-center justify-between px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
                  >
                    <span>Fibo Extn</span>
                    <MonoSwitch
                      checked={Boolean(showTrendFibo)}
                      onToggle={(e) => {
                        e.stopPropagation();
                        onToggleTrendFibo?.();
                      }}
                    />
                  </div>

                  {/* Flyout 1: SMC — 2-Column Institutional Grid (Zero Scrolling) */}
                  {hoveredMi007Sub === 'SMC' && (
                    <div
                      className="absolute top-0 left-full pl-1.5 z-[110]"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="w-[330px] rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F19] shadow-xl overflow-hidden animate-in fade-in duration-75">
                        {/* Header with Master Switch + Direction Filter Pills (Both / Bullish / Bearish) */}
                        <div className="flex items-center justify-between px-3 py-2 border-b border-slate-100 dark:border-slate-800 gap-2">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-semibold text-slate-900 dark:text-white">SMC</span>
                            {onOpenSmcColors && (
                              <button
                                type="button"
                                title="Customize SMC Colors"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setOpenMenu(null);
                                  setHoveredMi007Sub(null);
                                  onOpenSmcColors('SMC');
                                }}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 hover:border-emerald-500 text-[10px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                              >
                                <span
                                  className="w-2 h-2 rounded-full"
                                  style={{ backgroundColor: activeSmcConfig.colors?.bullStructure || '#059669' }}
                                />
                                <span>Colors</span>
                              </button>
                            )}
                          </div>
                          <div className="flex items-center gap-1">
                            {(() => {
                              const isBullOn = activeSmcConfig.showBullishSetups !== false;
                              const isBearOn = activeSmcConfig.showBearishSetups !== false;
                              const applyDir = (bull: boolean, bear: boolean) => {
                                const anyStruct = activeSmcConfig.showBos === true || activeSmcConfig.showChoch === true;
                                const obOn = Boolean(activeSmcConfig.showBullishOb || activeSmcConfig.showBearishOb);
                                const fvgOn = Boolean(activeSmcConfig.showBullishFvg || activeSmcConfig.showBearishFvg);
                                const brkOn = Boolean(activeSmcConfig.showBreakers);
                                const ifvgOn = Boolean(activeSmcConfig.showBullishIfvg || activeSmcConfig.showBearishIfvg);
                                const sweepOn = Boolean(activeSmcConfig.showSweeps);
                                const confOn = Boolean(activeSmcConfig.showBullishConfluence || activeSmcConfig.showBearishConfluence);
                                handleUpdateSmc({
                                  showBullishSetups: bull,
                                  showBearishSetups: bear,
                                  showBullishStructure: anyStruct && bull,
                                  showBearishStructure: anyStruct && bear,
                                  showBullishOb: obOn && bull,
                                  showBearishOb: obOn && bear,
                                  showBullishFvg: fvgOn && bull,
                                  showBearishFvg: fvgOn && bear,
                                  showBullishBreakers: brkOn && bull,
                                  showBearishBreakers: brkOn && bear,
                                  showBullishIfvg: ifvgOn && bull,
                                  showBearishIfvg: ifvgOn && bear,
                                  showSslSweeps: sweepOn && bull,
                                  showBslSweeps: sweepOn && bear,
                                  showBullishConfluence: confOn && bull,
                                  showBearishConfluence: confOn && bear,
                                });
                              };
                              return (
                                <div className="flex items-center rounded border border-slate-200 dark:border-slate-700 overflow-hidden text-[10px] font-semibold">
                                  <button
                                    type="button"
                                    onClick={() => applyDir(!isBullOn || !isBearOn ? true : false, isBearOn || !isBullOn)}
                                    className={`px-1.5 py-0.5 transition-colors cursor-pointer ${
                                      isBullOn
                                        ? 'bg-emerald-600 text-white'
                                        : 'bg-white dark:bg-slate-900 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                                    }`}
                                    title="Toggle Bullish SMC elements"
                                  >
                                    Bull
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => applyDir(isBullOn || !isBearOn, !isBearOn || !isBullOn ? true : false)}
                                    className={`px-1.5 py-0.5 border-l border-slate-200 dark:border-slate-700 transition-colors cursor-pointer ${
                                      isBearOn
                                        ? 'bg-rose-600 text-white'
                                        : 'bg-white dark:bg-slate-900 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                                    }`}
                                    title="Toggle Bearish SMC elements"
                                  >
                                    Bear
                                  </button>
                                </div>
                              );
                            })()}
                            <MonoSwitch
                              checked={activeSmcConfig.enabled}
                              onToggle={(e) => {
                                e.stopPropagation();
                                handleUpdateSmc({ enabled: !activeSmcConfig.enabled });
                              }}
                            />
                          </div>
                        </div>

                        {/* 2-Column Checkbox Grid */}
                        <div
                          className={`p-2 grid grid-cols-2 gap-x-2 gap-y-0.5 ${
                            !activeSmcConfig.enabled ? 'opacity-40 pointer-events-none' : ''
                          }`}
                        >
                          <MonoCheck
                            label="BOS"
                            checked={activeSmcConfig.showBos === true}
                            onChange={(v) => {
                              const anyStruct = v || activeSmcConfig.showChoch === true;
                              handleUpdateSmc({
                                showBos: v,
                                showBullishStructure: anyStruct && activeSmcConfig.showBullishSetups !== false,
                                showBearishStructure: anyStruct && activeSmcConfig.showBearishSetups !== false,
                              });
                            }}
                          />
                          <MonoCheck
                            label="Premium / Discount"
                            checked={Boolean(activeSmcConfig.showPremiumDiscount || activeSmcConfig.showEquilibrium || activeSmcConfig.showOte)}
                            onChange={(v) => handleUpdateSmc({ showPremiumDiscount: v, showEquilibrium: v, showOte: v })}
                          />
                          <MonoCheck
                            label="CHoCH"
                            checked={activeSmcConfig.showChoch === true}
                            onChange={(v) => {
                              const anyStruct = v || activeSmcConfig.showBos === true;
                              handleUpdateSmc({
                                showChoch: v,
                                showBullishStructure: anyStruct && activeSmcConfig.showBullishSetups !== false,
                                showBearishStructure: anyStruct && activeSmcConfig.showBearishSetups !== false,
                              });
                            }}
                          />
                          <MonoCheck
                            label="Breakers & IFVG"
                            checked={Boolean(activeSmcConfig.showBreakers || activeSmcConfig.showBullishIfvg || activeSmcConfig.showBearishIfvg)}
                            onChange={(v) =>
                              handleUpdateSmc({
                                showBreakers: v,
                                showBullishBreakers: v && activeSmcConfig.showBullishSetups !== false,
                                showBearishBreakers: v && activeSmcConfig.showBearishSetups !== false,
                                showBullishIfvg: v && activeSmcConfig.showBullishSetups !== false,
                                showBearishIfvg: v && activeSmcConfig.showBearishSetups !== false,
                              })
                            }
                          />
                          <MonoCheck
                            label="Order Blocks"
                            checked={Boolean(activeSmcConfig.showBullishOb || activeSmcConfig.showBearishOb)}
                            onChange={(v) =>
                              handleUpdateSmc({
                                showBullishOb: v && activeSmcConfig.showBullishSetups !== false,
                                showBearishOb: v && activeSmcConfig.showBearishSetups !== false,
                              })
                            }
                          />
                          <MonoCheck
                            label="Mitigated OB"
                            checked={Boolean(activeSmcConfig.showMitigatedOb)}
                            onChange={(v) =>
                              handleUpdateSmc({
                                showMitigatedOb: v,
                                ...(v && !activeSmcConfig.showBullishOb && !activeSmcConfig.showBearishOb
                                  ? {
                                      showBullishOb: activeSmcConfig.showBullishSetups !== false,
                                      showBearishOb: activeSmcConfig.showBearishSetups !== false,
                                    }
                                  : {}),
                              })
                            }
                          />
                          <MonoCheck
                            label="FVG"
                            checked={Boolean(activeSmcConfig.showBullishFvg || activeSmcConfig.showBearishFvg)}
                            onChange={(v) =>
                              handleUpdateSmc({
                                showBullishFvg: v && activeSmcConfig.showBullishSetups !== false,
                                showBearishFvg: v && activeSmcConfig.showBearishSetups !== false,
                              })
                            }
                          />
                          <MonoCheck
                            label="Mitigated FVG"
                            checked={Boolean(activeSmcConfig.showMitigatedFvg)}
                            onChange={(v) =>
                              handleUpdateSmc({
                                showMitigatedFvg: v,
                                ...(v && !activeSmcConfig.showBullishFvg && !activeSmcConfig.showBearishFvg
                                  ? {
                                      showBullishFvg: activeSmcConfig.showBullishSetups !== false,
                                      showBearishFvg: activeSmcConfig.showBearishSetups !== false,
                                    }
                                  : {}),
                              })
                            }
                          />
                          <MonoCheck
                            label="Swings"
                            checked={Boolean(activeSmcConfig.showSwings)}
                            onChange={(v) => handleUpdateSmc({ showSwings: v })}
                          />
                          <MonoCheck
                            label="PDH / PDL"
                            checked={Boolean(activeSmcConfig.showPdhPdl)}
                            onChange={(v) => handleUpdateSmc({ showPdhPdl: v })}
                          />
                          <MonoCheck
                            label="Sweeps"
                            checked={Boolean(activeSmcConfig.showSweeps)}
                            onChange={(v) =>
                              handleUpdateSmc({
                                showSweeps: v,
                                showSslSweeps: v && activeSmcConfig.showBullishSetups !== false,
                                showBslSweeps: v && activeSmcConfig.showBearishSetups !== false,
                                showLiquidityLevels: false,
                                showEqualHighLow: false,
                              })
                            }
                          />
                          <MonoCheck
                            label="Trade Brackets"
                            checked={Boolean(activeSmcConfig.showBullishConfluence || activeSmcConfig.showBearishConfluence)}
                            onChange={(v) =>
                              handleUpdateSmc({
                                showBullishConfluence: v && activeSmcConfig.showBullishSetups !== false,
                                showBearishConfluence: v && activeSmcConfig.showBearishSetups !== false,
                              })
                            }
                          />
                        </div>

                        {/* Minimal Footer: Core 6 · All · Clear | Scanner ↗ */}
                        <div className="px-3 py-1.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateSmc({
                                  enabled: true,
                                  visualizationMode: 'clean',
                                  enableCollisionControl: true,
                                  enableHistoricalFading: true,
                                  showMajorStructureOnly: true,
                                  showInternalStructure: false,
                                  showBos: true,
                                  showChoch: true,
                                  showBullishStructure: true,
                                  showBearishStructure: true,
                                  showBullishOb: true,
                                  showBearishOb: true,
                                  showBullishFvg: true,
                                  showBearishFvg: true,
                                  showSweeps: true,
                                  showSslSweeps: true,
                                  showBslSweeps: true,
                                  showEqualHighLow: false,
                                  showLiquidityLevels: false,
                                  showPremiumDiscount: true,
                                  showEquilibrium: true,
                                  showOte: true,
                                  showBreakers: false,
                                  showBullishBreakers: false,
                                  showBearishBreakers: false,
                                  showBullishIfvg: false,
                                  showBearishIfvg: false,
                                  showMitigatedOb: false,
                                  showMitigatedFvg: false,
                                  showFvgMidpoint: false,
                                  showSwings: false,
                                  showPdhPdl: false,
                                  showPwhPwl: false,
                                  showBullishConfluence: false,
                                  showBearishConfluence: false,
                                })
                              }
                              className="hover:text-slate-900 dark:hover:text-white font-medium cursor-pointer"
                            >
                              Core 6
                            </button>
                            <span className="opacity-40">·</span>
                            <button
                              type="button"
                              onClick={() => handleSetPreset('all')}
                              className="hover:text-slate-900 dark:hover:text-white font-medium cursor-pointer"
                            >
                              All
                            </button>
                            <span className="opacity-40">·</span>
                            <button
                              type="button"
                              onClick={() => handleSetPreset('reset')}
                              className="hover:text-slate-900 dark:hover:text-white font-medium cursor-pointer"
                            >
                              Clear
                            </button>
                          </div>
                          <a
                            href="/terminal/screener?tab=smcScanner"
                            className="hover:text-slate-900 dark:hover:text-white font-medium"
                          >
                            Scanner ↗
                          </a>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Flyout 2: Orderflow */}
                  {hoveredMi007Sub === 'ORDER_FLOW' && (
                    <div
                      className="absolute top-0 left-full pl-1.5 z-[110]"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <OrderFlowToolbarMenu
                        isOpen={true}
                        asFlyout={true}
                        onClose={() => {
                          setOpenMenu(null);
                          setHoveredMi007Sub(null);
                        }}
                        config={activeOfConfig}
                        onChangeConfig={(updates) => {
                          const updated = { ...activeOfConfig, ...updates };
                          onOrderFlowConfigChange?.(updated);
                        }}
                        onOpenSignalsModal={onOpenOrderFlowSignals}
                        signalsCount={orderFlowSignalsCount}
                      />
                    </div>
                  )}

                  {/* Flyout 3: Golden Flow SMC */}
                  {hoveredMi007Sub === 'GOLDEN' && (
                    <div
                      className="absolute top-0 left-full pl-1.5 z-[110]"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="w-56 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F19] shadow-xl overflow-hidden animate-in fade-in duration-75">
                        <div className="flex items-center justify-between px-3 py-2 border-b border-slate-100 dark:border-slate-800 gap-2">
                          <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">Golden Flow SMC</span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {onOpenSmcColors && (
                              <button
                                type="button"
                                title="Customize Golden Flow SMC Colors"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setOpenMenu(null);
                                  setHoveredMi007Sub(null);
                                  onOpenSmcColors('GOLDEN');
                                }}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 hover:border-emerald-500 text-[10px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                              >
                                <span
                                  className="w-2 h-2 rounded-full"
                                  style={{ backgroundColor: activeMi007.colors?.vpPoc || '#F59E0B' }}
                                />
                                <span>Colors</span>
                              </button>
                            )}
                            <MonoSwitch
                              checked={activeMi007.enabled}
                              onToggle={(e) => {
                                e.stopPropagation();
                                updateMi007({ enabled: !activeMi007.enabled });
                              }}
                            />
                          </div>
                        </div>
                        <div className={`p-1.5 space-y-0.5 ${!activeMi007.enabled ? 'opacity-40 pointer-events-none' : ''}`}>
                          <MonoCheck
                            label="SMC"
                            checked={activeMi007.showSmc}
                            onChange={(v) => updateMi007({ showSmc: v })}
                          />
                          <MonoCheck
                            label="Vol Pro"
                            checked={activeMi007.showVolPro}
                            onChange={(v) => updateMi007({ showVolPro: v })}
                          />
                          <MonoCheck
                            label="Vol Bubbles"
                            checked={activeMi007.showVolBubbles !== false}
                            onChange={(v) => updateMi007({ showVolBubbles: v })}
                          />
                          <MonoCheck
                            label="Fibo"
                            checked={activeMi007.showFibo}
                            onChange={(v) => updateMi007({ showFibo: v })}
                          />
                          <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                          <MonoCheck
                            label="HUD Card"
                            checked={Boolean(activeMi007.showHud)}
                            onChange={(v) => updateMi007({ showHud: v })}
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })()}

        <div className="h-4 w-px bg-slate-200 dark:bg-slate-800 mx-0.5" />
        
        {/* 5. Optional Clean Overlays (VOL, VPVR, Magnify) */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onToggleVolume}
            title="Toggle Volume Bars"
            className={`h-7 px-2 rounded-md text-[11px] font-semibold font-mono border transition-colors cursor-pointer ${
              showVolume
                ? 'border-slate-900 dark:border-slate-200 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:border-slate-400 dark:hover:border-slate-500 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            VOL
          </button>
          <button
            type="button"
            onClick={onToggleVolumeProfile}
            title="Toggle Volume Profile Visible Range (VPVR)"
            className={`h-7 px-2 rounded-md text-[11px] font-semibold font-mono border transition-colors cursor-pointer ${
              showVolumeProfile
                ? 'border-slate-900 dark:border-slate-200 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:border-slate-400 dark:hover:border-slate-500 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            VPVR
          </button>
          {onToggleMagnifier && (
            <button
              type="button"
              onClick={onToggleMagnifier}
              title={showMagnifier ? 'Disable Magnifier Loupe (Hotkey: M)' : 'Enable Magnifier Loupe (Hotkey: M)'}
              className={`h-7 px-2 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                showMagnifier
                  ? 'border-slate-900 dark:border-slate-200 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:border-slate-400 dark:hover:border-slate-500 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="11" cy="11" r="7" />
                <path d="M21 21l-4.35-4.35" />
              </svg>
              <span>Magnify</span>
            </button>
          )}
        </div>

        <div className="h-4 w-px bg-slate-200 dark:bg-slate-800 mx-0.5" />

        {/* 6. SAVE BUTTON */}
        <button
          type="button"
          onClick={onSaveChartLayout}
          title="Save Layout"
          className={`h-7 px-2.5 rounded-md border text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
            saveStatus === 'saved'
              ? 'border-slate-900 dark:border-slate-100 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 font-semibold'
              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800'
          }`}
        >
          {saveStatus === 'saved' ? (
            <span className="text-[11px] font-bold">✓</span>
          ) : (
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
              <polyline points="17 21 17 13 7 13 7 21" />
              <polyline points="7 3 7 8 15 8" />
            </svg>
          )}
          <span className="hidden sm:inline">{saveStatus === 'saved' ? 'Saved' : 'Save'}</span>
        </button>

        {/* 7. SNAPSHOT CAMERA TOOL */}
        {onExportSnapshot && (
          <button
            type="button"
            onClick={() => onExportSnapshot('download')}
            title="Download PNG Snapshot (Hotkey: S)"
            className={`h-7 px-2.5 rounded-md border text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
              snapshotStatus === 'captured'
                ? 'border-slate-900 dark:border-slate-100 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 font-semibold'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {snapshotStatus === 'captured' ? (
              <span className="text-[11px] font-bold">✓</span>
            ) : (
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                <circle cx="12" cy="13" r="4" />
              </svg>
            )}
            <span className="hidden sm:inline">{snapshotStatus === 'captured' ? 'Saved' : 'Snapshot'}</span>
          </button>
        )}

        {/* 7.5 FULLSCREEN TOGGLE */}
        {onChangeChartLayout && (
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'MULTICHART' ? null : 'MULTICHART')}
              title="Multi-Chart Layout (1, 2, or 4 Charts)"
              className={`h-7 px-2.5 rounded-md border text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
                chartLayout > 1
                  ? 'border-emerald-600 dark:border-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-semibold'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <span>⊞</span>
              <span className="hidden sm:inline">
                {chartLayout === 1 ? 'Multi-Chart' : `${chartLayout}-Chart`}
              </span>
              <span className="text-[9px] opacity-70">▾</span>
            </button>
            {openMenu === 'MULTICHART' && (
              <div className="absolute left-0 top-full mt-1 w-40 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl py-1 z-50">
                {([
                  { layout: 1 as const, label: '1-Chart (1×1)' },
                  { layout: 2 as const, label: '2-Chart (1×2)' },
                  { layout: 4 as const, label: '4-Chart (2×2)' },
                ]).map((opt) => (
                  <button
                    key={opt.layout}
                    type="button"
                    onClick={() => {
                      onChangeChartLayout(opt.layout);
                      setOpenMenu(null);
                    }}
                    className={`w-full text-left px-3 py-1.5 text-xs flex items-center justify-between hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer ${
                      chartLayout === opt.layout
                        ? 'font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50/60 dark:bg-emerald-950/30'
                        : 'text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <span>{opt.label}</span>
                    {chartLayout === opt.layout && <span>✓</span>}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {onToggleFullscreen && (
          <button
            type="button"
            onClick={onToggleFullscreen}
            title={isFullscreen ? 'Exit Full Screen (Esc / F)' : 'Full Screen (F)'}
            className={`h-7 px-2.5 rounded-md border text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
              isFullscreen
                ? 'border-slate-900 dark:border-slate-200 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white font-semibold'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {isFullscreen ? (
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" />
              </svg>
            ) : (
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
              </svg>
            )}
            <span className="hidden md:inline">{isFullscreen ? 'Exit' : 'Full'}</span>
          </button>
        )}

        {/* 8. TEMPLATES DROPDOWN */}
        <div className="relative hidden sm:block">
          <button
            type="button"
            onClick={() => setOpenMenu(openMenu === 'TEMPLATES' ? null : 'TEMPLATES')}
            className={`h-7 flex items-center gap-1.5 px-2.5 rounded-md border text-xs font-medium transition-colors cursor-pointer ${
              openMenu === 'TEMPLATES'
                ? 'border-slate-900 dark:border-slate-200 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white font-semibold'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <svg className="w-3.5 h-3.5 text-slate-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <line x1="3" y1="9" x2="21" y2="9" />
              <line x1="9" y1="21" x2="9" y2="9" />
            </svg>
            <span className="max-w-[100px] truncate">{activeTemplate?.name || 'Template'}</span>
            <span className="text-[9px] text-slate-400 dark:text-slate-500">▾</span>
          </button>

          {openMenu === 'TEMPLATES' && (
            <div className="absolute top-full right-0 mt-1 w-48 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F19] shadow-xl py-1 z-[100] animate-in fade-in duration-75">
              <div className="px-3 py-1.5 text-[10px] font-semibold text-slate-400 uppercase tracking-wider border-b border-slate-100 dark:border-slate-800">
                Templates
              </div>
              {templates.slice(0, 5).map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    onSelectTemplate(tpl);
                    setOpenMenu(null);
                  }}
                  className={`flex items-center justify-between w-full px-3 py-1.5 text-left text-xs font-medium transition-colors cursor-pointer ${
                    tpl.id === activeTemplateId
                      ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white font-semibold'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <span className="truncate">{tpl.name}</span>
                  {tpl.id === activeTemplateId && <span className="text-slate-900 dark:text-white text-xs font-bold">✓</span>}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 9. GO TO (DATE FROM/TILL + TIME FROM/TILL) */}
        <div className="relative flex items-center">
          <button
            type="button"
            onClick={() => {
              const nextOpen = openMenu === 'GOTO' ? null : 'GOTO';
              if (nextOpen === 'GOTO' && candleRangeMs) {
                const toDateStr = (ms: number) => {
                  const d = new Date(ms);
                  const y = d.getFullYear();
                  const m = String(d.getMonth() + 1).padStart(2, '0');
                  const day = String(d.getDate()).padStart(2, '0');
                  return `${y}-${m}-${day}`;
                };
                const minStr = toDateStr(candleRangeMs.minMs);
                const maxStr = toDateStr(candleRangeMs.maxMs);
                if (!goToDateFrom || goToDateFrom < minStr || goToDateFrom > maxStr) {
                  const oneDayPriorMs = Math.max(candleRangeMs.minMs, candleRangeMs.maxMs - 24 * 3600_000);
                  setGoToDateFrom(toDateStr(oneDayPriorMs));
                }
                if (!goToDateTill || goToDateTill < minStr || goToDateTill > maxStr) {
                  setGoToDateTill(maxStr);
                }
                setGoToError(null);
              }
              setOpenMenu(nextOpen);
            }}
            className={`h-7 flex items-center gap-1.5 px-2.5 border text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              isGoToActive ? 'rounded-l-md border-r-0' : 'rounded-md'
            } ${
              openMenu === 'GOTO' || isGoToActive
                ? 'border-slate-900 dark:border-slate-200 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white font-semibold'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
            title={isGoToActive && activeGoToLabel ? `Viewing range: ${activeGoToLabel} (click to edit)` : 'Go to Date & Time'}
          >
            <svg className="w-3.5 h-3.5 text-slate-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="4" width="18" height="18" rx="2" />
              <line x1="16" y1="2" x2="16" y2="6" />
              <line x1="8" y1="2" x2="8" y2="6" />
              <line x1="3" y1="10" x2="21" y2="10" />
            </svg>
            <span>Go to</span>
            <span className="text-[9px] text-slate-400 dark:text-slate-500">▾</span>
          </button>

          {isGoToActive && (
            <button
              type="button"
              onClick={() => {
                onGoToRange?.({ fromMs: 0, toMs: 0, reset: true });
                setOpenMenu(null);
              }}
              className="h-7 px-1.5 rounded-r-md border border-slate-900 dark:border-slate-200 bg-slate-900 dark:bg-slate-100 hover:bg-slate-700 dark:hover:bg-slate-300 text-white dark:text-slate-950 text-[11px] font-bold transition-colors cursor-pointer"
              title="Reset view to latest live candles"
            >
              ✕
            </button>
          )}

          {openMenu === 'GOTO' && (() => {
            const isDailyOrHigher = timeframe === '1D' || timeframe === '1W' || timeframe === '1M';
            const fmtShort = (ms: number) => {
              const d = new Date(ms);
              return isDailyOrHigher
                ? d.toLocaleDateString([], { day: '2-digit', month: 'short', year: '2-digit' })
                : d.toLocaleString([], { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
            };

            const handleApplyGoTo = (e?: React.FormEvent) => {
              if (e) e.preventDefault();
              const cleanFrom = goToDateFrom.trim();
              if (!cleanFrom) {
                setGoToError('Please enter Date From.');
                return;
              }
              let tillDate = goToDateTill.trim() || cleanFrom;
              // If user typed a newer Date From without updating Date Till, auto-sync Till = From
              if (tillDate < cleanFrom) {
                tillDate = cleanFrom;
                setGoToDateTill(cleanFrom);
              }
              const fromT = isDailyOrHigher ? '00:00' : (goToTimeFrom || '00:00');
              const tillT = isDailyOrHigher ? '23:59' : (goToTimeTill || '23:59');
              let fromMs = new Date(`${cleanFrom}T${fromT}:00`).getTime();
              let toMs = new Date(`${tillDate}T${tillT}:59.999`).getTime();
              if (Number.isNaN(fromMs) || Number.isNaN(toMs)) {
                setGoToError('Please finish typing a valid date.');
                return;
              }
              if (toMs < fromMs) {
                // Same day with Time Till earlier than Time From: treat as full day up to 23:59
                toMs = new Date(`${tillDate}T23:59:59.999`).getTime();
              }
              if (candleRangeMs) {
                const WEEKEND_GRACE_MS = 7 * 86_400_000;
                if (fromMs > candleRangeMs.maxMs) {
                  if (fromMs - candleRangeMs.maxMs <= WEEKEND_GRACE_MS) {
                    // User typed today/weekend date shortly after last market close: snap to latest session
                    fromMs = Math.max(candleRangeMs.minMs, candleRangeMs.maxMs - 24 * 3600_000);
                    toMs = candleRangeMs.maxMs;
                  } else {
                    setGoToError(
                      `Future date selected. Latest loaded bar is ${fmtShort(candleRangeMs.maxMs)}.`
                    );
                    return;
                  }
                } else if (toMs < candleRangeMs.minMs) {
                  setGoToError(
                    `Outside loaded ${timeframe} history (${fmtShort(candleRangeMs.minMs)} – ${fmtShort(candleRangeMs.maxMs)}). Switch to 1D for older dates.`
                  );
                  return;
                } else {
                  fromMs = Math.max(fromMs, candleRangeMs.minMs);
                  toMs = Math.min(toMs, candleRangeMs.maxMs);
                }
              }
              const label = isDailyOrHigher
                ? `${cleanFrom} → ${tillDate}`
                : `${cleanFrom} ${fromT} → ${tillDate} ${tillT}`;
              onGoToRange?.({ fromMs, toMs, label });
              setGoToError(null);
              setOpenMenu(null);
            };

            return (
              <form
                onSubmit={handleApplyGoTo}
                noValidate
                className="absolute top-full right-0 mt-1 w-76 max-w-[calc(100vw-1.5rem)] rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F19] shadow-xl p-3 z-[100] animate-in fade-in duration-75 select-text"
              >
                <div className="flex items-center justify-between pb-2 mb-2.5 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">
                      Go to Date &amp; Time
                    </span>
                    {isGoToActive && (
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[9px] font-semibold uppercase">
                        Active
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setOpenMenu(null)}
                    className="text-slate-400 hover:text-slate-900 dark:hover:text-white text-xs px-1 cursor-pointer"
                  >
                    ✕
                  </button>
                </div>

                <div className="space-y-2.5">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1">
                        Date From
                      </label>
                      <input
                        type="date"
                        value={goToDateFrom}
                        onChange={(e) => {
                          const nextFrom = e.target.value;
                          setGoToDateFrom(nextFrom);
                          if (nextFrom && goToDateTill && goToDateTill < nextFrom) {
                            setGoToDateTill(nextFrom);
                          }
                          setGoToError(null);
                        }}
                        className="w-full h-7 px-2 rounded border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900 text-[11px] font-mono text-slate-800 dark:text-slate-100 focus:outline-none focus:border-slate-900 dark:focus:border-slate-300"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1">
                        Date Till
                      </label>
                      <input
                        type="date"
                        value={goToDateTill}
                        onChange={(e) => { setGoToDateTill(e.target.value); setGoToError(null); }}
                        className="w-full h-7 px-2 rounded border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900 text-[11px] font-mono text-slate-800 dark:text-slate-100 focus:outline-none focus:border-slate-900 dark:focus:border-slate-300"
                      />
                    </div>
                  </div>

                  {!isDailyOrHigher ? (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1">
                          Time From
                        </label>
                        <input
                          type="time"
                          value={goToTimeFrom}
                          onChange={(e) => { setGoToTimeFrom(e.target.value); setGoToError(null); }}
                          className="w-full h-7 px-2 rounded border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900 text-[11px] font-mono text-slate-800 dark:text-slate-100 focus:outline-none focus:border-slate-900 dark:focus:border-slate-300"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1">
                          Time Till
                        </label>
                        <input
                          type="time"
                          value={goToTimeTill}
                          onChange={(e) => { setGoToTimeTill(e.target.value); setGoToError(null); }}
                          className="w-full h-7 px-2 rounded border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900 text-[11px] font-mono text-slate-800 dark:text-slate-100 focus:outline-none focus:border-slate-900 dark:focus:border-slate-300"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">
                      {timeframe} bars match full calendar days automatically.
                    </div>
                  )}

                  {candleRangeMs && (
                    <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/60 px-2 py-1 rounded border border-slate-100 dark:border-slate-800">
                      Loaded: {fmtShort(candleRangeMs.minMs)} – {fmtShort(candleRangeMs.maxMs)}
                    </div>
                  )}

                  {goToError && (
                    <div className="flex flex-col gap-1.5 text-[10px] font-semibold text-rose-600 dark:text-rose-400 leading-snug">
                      <span>{goToError}</span>
                      {!isDailyOrHigher && goToError.includes('Switch to 1D') && (
                        <button
                          type="button"
                          onClick={() => {
                            onTimeframeChange('1D');
                            setGoToError(null);
                          }}
                          className="self-start px-2 py-0.5 rounded bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 text-[10px] font-semibold cursor-pointer hover:opacity-90"
                        >
                          Switch to 1D (10Y History)
                        </button>
                      )}
                    </div>
                  )}

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="submit"
                      className="flex-1 h-7 rounded bg-slate-900 dark:bg-slate-100 hover:bg-slate-700 dark:hover:bg-slate-300 text-white dark:text-slate-950 text-xs font-semibold transition-colors cursor-pointer"
                    >
                      Go to Range
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onGoToRange?.({ fromMs: 0, toMs: 0, reset: true });
                        setOpenMenu(null);
                      }}
                      className="h-7 px-2.5 rounded border border-slate-200 dark:border-slate-700 hover:border-slate-900 dark:hover:border-slate-200 text-slate-700 dark:text-slate-200 text-xs font-medium transition-colors cursor-pointer"
                    >
                      Reset
                    </button>
                  </div>
                </div>
              </form>
            );
          })()}
        </div>
      </div>

      {/* ── Right Controls: Live Beacon & Quote ── */}
      <div className="flex items-center gap-2.5 shrink-0 ml-auto">
        {/* Beacon — reflects real market open/closed status & engine connection */}
        {!isMarketOpen ? (
          <div
            title="Official exchange market is currently closed. Live trading and real-time candle creation are paused."
            className="flex items-center gap-1.5 px-2 py-0.5 rounded-full border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-[11px] font-mono font-bold text-slate-600 dark:text-slate-300 shadow-xs"
          >
            <span className="w-2 h-2 rounded-full bg-slate-400" />
            <span className="hidden sm:inline">MARKET CLOSED</span>
          </div>
        ) : isLiveFromEngine ? (
          <div
            title="Official exchange market is open."
            className="flex items-center gap-1.5 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/40 text-[11px] font-mono font-bold text-emerald-700 dark:text-emerald-300 shadow-xs"
          >
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="hidden sm:inline">MARKET OPEN</span>
          </div>
        ) : (
          <div
            title="Official exchange market is open. Syncing live market data."
            className="flex items-center gap-1.5 px-2 py-0.5 rounded-full border border-amber-300 dark:border-amber-700/70 bg-amber-50 dark:bg-amber-900/30 text-[11px] font-mono font-bold text-amber-700 dark:text-amber-300 shadow-xs"
          >
            <span className="w-2 h-2 rounded-full bg-amber-500" />
            <span className="hidden sm:inline">MARKET OPEN</span>
          </div>
        )}

        {/* Price Tracker */}
        {displayPrice !== undefined && displayPrice > 0 && (() => {
          const dec = getInstrumentDecimals(symbol, displayPrice);
          return (
            <div
              className="flex items-center gap-1.5 sm:gap-2.5 font-mono tabular-nums bg-slate-50 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700/80 px-2 sm:px-2.5 py-0.5 rounded-lg shadow-xs"
              style={{ fontVariantNumeric: 'tabular-nums' }}
            >
              <span className="text-[14px] sm:text-[16px] font-black text-slate-900 dark:text-white tracking-tight tabular-nums">
                {currency}
                {displayPrice.toLocaleString(undefined, {
                  minimumFractionDigits: dec,
                  maximumFractionDigits: dec,
                })}
              </span>
              {displayChange !== undefined && displayChangePct !== undefined && (
                <span
                  className={`text-[12px] sm:text-[13px] font-extrabold tabular-nums hidden xs:inline ${
                    displayChange >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {displayChange >= 0 ? '+' : ''}
                  {displayChange.toFixed(dec)} ({displayChangePct >= 0 ? '+' : ''}
                  {displayChangePct.toFixed(2)}%)
                </span>
              )}
            </div>
          );
        })()}
      </div>
    </div>
  );
}
