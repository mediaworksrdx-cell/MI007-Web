// ─── F&O Intelligence Hub Master Workspace ──────────────────────────────────
'use client';

import React, { useState, useMemo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { Falcon3DLogo } from '@/components/3d/logos/Falcon3DLogo';
import { MarketToggle } from '@/components/market/MarketToggle';
import { useMarket } from '@/lib/marketContext';
import { useLanguage } from '@/lib/i18n/languageContext';
import { useTradeEngine } from '@/lib/tradeEngineContext';
import {
  FnoInstrument,
  StrategyLeg,
  TradeAction,
  Greeks,
  TrackedStrategy,
} from '@/lib/fno/fnoTypes';
import {
  getSupportedFnoInstruments,
  findFnoInstrument,
  generateOptionChain,
  getFuturesTermStructure,
  getWeeklyAndMonthlyExpiries,
} from '@/lib/fno/fnoDataService';
import {
  INSTITUTIONAL_STRATEGY_PRESETS,
  buildLegsFromPreset,
} from '@/lib/fno/strategyPresets';
import { useFnoDataFeed } from '@/lib/fno/useFnoDataFeed';
import { getBsmPricingParams } from '@/lib/fno/fnoConfig';
import { FnoCandlestickChartTab } from './FnoCandlestickChartTab';
import { FnoHeader } from './FnoHeader';
import { MarketOverviewTab } from './MarketOverviewTab';
import { OptionChainTab } from './OptionChainTab';
import { BuildupScannerTab } from './BuildupScannerTab';
import { DerivativesAnalyticsTab } from './DerivativesAnalyticsTab';
import { StrategyBuilderTab } from './StrategyBuilderTab';
import { SavedStrategiesTab } from './SavedStrategiesTab';

export type FnoTabId =
  | 'overview'
  | 'chain'
  | 'buildup'
  | 'analytics'
  | 'builder'
  | 'strategies';

interface FnoWorkspaceProps {
  initialTab?: FnoTabId;
}

export function FnoWorkspace({ initialTab = 'overview' }: FnoWorkspaceProps) {
  const { market, setMarket } = useMarket();
  const { livePrices, getSymbolPrice, status: tradeEngineStatus } = useTradeEngine();

  // Active instrument (freshly computed expiries per mount)
  const [selectedInstrument, setSelectedInstrument] = useState<FnoInstrument>(() => {
    const all = getSupportedFnoInstruments();
    return all.find((i) => i.market === market) || all[0];
  });

  // Active expiry
  const [selectedExpiry, setSelectedExpiry] = useState<string>(() => {
    const all = getSupportedFnoInstruments();
    const initialInst = all.find((i) => i.market === market) || all[0];
    return initialInst.currentExpiry;
  });

  // Active workspace tab
  const [activeTab, setActiveTab] = useState<FnoTabId>(initialTab);

  // Synchronize instrument when active market toggle changes
  useEffect(() => {
    if (selectedInstrument.market !== market) {
      const match = getSupportedFnoInstruments().find((i) => i.market === market);
      if (match) {
        handleSelectInstrument(match);
      }
    }
  }, [market, selectedInstrument.market]);

  // Guard against invalid/mismatched expiry date when instrument or market changes
  useEffect(() => {
    if (selectedInstrument && !selectedInstrument.expiries.includes(selectedExpiry)) {
      setSelectedExpiry(selectedInstrument.currentExpiry || selectedInstrument.expiries[0]);
    }
  }, [selectedInstrument, selectedExpiry]);

  // Connect to dedicated Twelve Data F&O Engine (isolated from general trade engine)
  const fnoFeed = useFnoDataFeed({
    symbol: selectedInstrument.symbol,
    market: selectedInstrument.market,
    fallbackSpot: selectedInstrument.spotPrice,
  });

  // Live spot, change and changePct resolution:
  // For Indian instruments, Zerodha Kite Trade Engine (138.91.105.85) is the authoritative source
  const liveSpotData = getSymbolPrice(selectedInstrument.symbol);
  const isIndia = selectedInstrument.market === 'INDIA';

  let liveSpot = selectedInstrument.spotPrice;
  let liveChange = selectedInstrument.change;
  let liveChangePct = selectedInstrument.changePct;

  if (isIndia) {
    if (liveSpotData && liveSpotData.price > 0) {
      liveSpot = liveSpotData.price;
      liveChange = liveSpotData.change;
      liveChangePct = liveSpotData.changePct;
    } else if (fnoFeed.liveSpot && fnoFeed.liveSpot > 0 && fnoFeed.spotQuote) {
      liveSpot = fnoFeed.liveSpot;
      liveChange = fnoFeed.spotQuote.change;
      liveChangePct = fnoFeed.spotQuote.changePercent;
    }
  } else {
    // US or Global instruments: use Twelve Data F&O engine
    if (fnoFeed.liveSpot && fnoFeed.liveSpot > 0) {
      liveSpot = fnoFeed.liveSpot;
      if (fnoFeed.spotQuote) {
        liveChange = fnoFeed.spotQuote.change;
        liveChangePct = fnoFeed.spotQuote.changePercent;
      }
    } else if (liveSpotData && liveSpotData.price > 0) {
      liveSpot = liveSpotData.price;
      liveChange = liveSpotData.change;
      liveChangePct = liveSpotData.changePct;
    }
  }

  // Anchor baseline IV to live India VIX / CBOE VIX:
  // - Indices use live VIX directly
  // - Single stocks/ETFs preserve their per-stock baseline IV, scaled gently by VIX regime
  const bsmMeta = getBsmPricingParams(selectedInstrument.symbol, selectedInstrument.market);
  const liveVixQuote = isIndia
    ? getSymbolPrice('INDIA VIX') || getSymbolPrice('INDIAVIX')
    : getSymbolPrice('VIX');
  const liveBaseIv =
    liveVixQuote && liveVixQuote.price > 5 && liveVixQuote.price < 150
      ? (bsmMeta.isIndex
          ? liveVixQuote.price / 100
          : Math.max(0.10, Math.min(1.0, bsmMeta.defaultBaseIv * Math.max(0.75, Math.min(1.5, liveVixQuote.price / 15.0)))))
      : undefined;

  // Option Chain Data (active selected expiry)
  const chainData = useMemo(() => {
    return generateOptionChain(
      selectedInstrument.symbol,
      selectedExpiry,
      liveSpot,
      liveBaseIv,
      liveChange,
      selectedInstrument.market
    );
  }, [selectedInstrument.symbol, selectedInstrument.market, selectedExpiry, liveSpot, liveBaseIv, liveChange]);

  // Weekly & Monthly Expiries
  const { weeklyExpiry, monthlyExpiry } = useMemo(() => {
    return getWeeklyAndMonthlyExpiries(selectedInstrument.expiries);
  }, [selectedInstrument.expiries]);

  // Weekly Option Chain Data
  const weeklyChainData = useMemo(() => {
    if (selectedExpiry === weeklyExpiry) return chainData;
    return generateOptionChain(
      selectedInstrument.symbol,
      weeklyExpiry,
      liveSpot,
      liveBaseIv,
      liveChange,
      selectedInstrument.market
    );
  }, [selectedInstrument.symbol, selectedInstrument.market, weeklyExpiry, liveSpot, liveBaseIv, liveChange, selectedExpiry, chainData]);

  // Monthly Option Chain Data
  const monthlyChainData = useMemo(() => {
    if (selectedExpiry === monthlyExpiry) return chainData;
    return generateOptionChain(
      selectedInstrument.symbol,
      monthlyExpiry,
      liveSpot,
      liveBaseIv,
      liveChange,
      selectedInstrument.market
    );
  }, [selectedInstrument.symbol, selectedInstrument.market, monthlyExpiry, liveSpot, liveBaseIv, liveChange, selectedExpiry, chainData]);

  // Futures Term Structure
  const termStructure = useMemo(() => {
    return getFuturesTermStructure(
      selectedInstrument.symbol,
      liveSpot,
      liveChange,
      liveChangePct,
      selectedInstrument.market
    );
  }, [selectedInstrument.symbol, selectedInstrument.market, liveSpot, liveChange, liveChangePct]);

  // Active Strategy Legs (Starts clean and empty until user adds legs or selects a preset)
  const [activeLegs, setActiveLegs] = useState<StrategyLeg[]>([]);
  const [loadedStrategy, setLoadedStrategy] = useState<{ id: string; name: string } | null>(null);
  const [activeStrikeChart, setActiveStrikeChart] = useState<{
    contractType: 'CE' | 'PE';
    strike: number;
  } | null>(null);

  // Synchronize active strategy legs' live option prices, IV & Greeks whenever chainData updates
  useEffect(() => {
    if (activeLegs.length === 0 || !chainData?.strikes) return;
    setActiveLegs((prev) =>
      prev.map((leg) => {
        if (leg.instrument === 'FUT') {
          return { ...leg, currentPrice: liveSpot };
        }
        const row = chainData.strikes.find((s) => s.strike === leg.strike);
        if (!row) return leg;
        const opt = leg.instrument === 'CE' ? row.call : row.put;
        if (!opt) return leg;
        return {
          ...leg,
          currentPrice: opt.ltp,
          iv: opt.impliedVolatility,
          greeks: opt.greeks,
        };
      })
    );
  }, [chainData, liveSpot]);

  // Switch instrument
  const handleSelectInstrument = (inst: FnoInstrument) => {
    setSelectedInstrument(inst);
    setSelectedExpiry(inst.currentExpiry);
    if (inst.market && inst.market !== market) {
      setMarket(inst.market);
    }
  };

  // Add leg from Option Chain table
  const handleAddLegFromChain = (
    action: TradeAction,
    instrument: 'CE' | 'PE',
    strike: number,
    price: number,
    iv: number,
    greeks: Greeks
  ) => {
    const newLeg: StrategyLeg = {
      id: `chain-leg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      action,
      instrument,
      strike,
      expiry: selectedExpiry,
      lots: 1,
      lotSize: selectedInstrument.lotSize,
      entryPrice: price,
      currentPrice: price,
      iv,
      greeks,
    };

    setActiveLegs((prev) => [...prev, newLeg]);
  };

  // Load a saved strategy into builder with full underlying, expiry and legs synchronization
  const handleLoadSavedStrategy = (target: TrackedStrategy | StrategyLeg[]) => {
    if (Array.isArray(target)) {
      setActiveLegs(target);
      setLoadedStrategy(null);
    } else {
      if (target.underlyingSymbol) {
        const inst = findFnoInstrument(target.underlyingSymbol);
        setSelectedInstrument(inst);
      }
      if (target.expiry) {
        setSelectedExpiry(target.expiry);
      }
      setActiveLegs(target.legs || []);
      setLoadedStrategy({ id: target.id, name: target.name });
    }
    setActiveTab('builder');
  };

  const { t } = useLanguage();
  const WORKSPACE_TABS = [
    { id: 'overview' as const, label: t('fno.overview') },
    { id: 'chain' as const, label: t('fno.optionChain') },
    { id: 'buildup' as const, label: t('fno.buildupScanner') },
    { id: 'analytics' as const, label: t('fno.analytics') },
    { id: 'builder' as const, label: t('fno.strategyBuilder') },
    { id: 'strategies' as const, label: t('fno.savedStrategies') },
  ];

  return (
    <div className="mx-auto max-w-[1700px] px-3 sm:px-4 lg:px-6 relative z-20 isolate">
      <div className="relative rounded-xl border terminal-page-panel shadow-sm p-3.5 sm:p-6 lg:p-8 overflow-hidden">
        {/* ── Outer Bezel Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 mb-5 sm:mb-6 pb-4 sm:pb-5 border-b border-[var(--theme-card-border)] relative z-30">
          <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
            <Link
              href="/terminal"
              className="px-2.5 sm:px-3 py-1.5 rounded-md border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] text-[var(--theme-card-text)] hover:border-current/40 transition-colors flex items-center gap-1.5 sm:gap-2 mono text-[11px] sm:text-[11.5px] font-semibold shrink-0 group cursor-pointer"
              title="Return to Dashboard"
            >
              <span className="opacity-70 group-hover:-translate-x-0.5 transition-transform">←</span>
              <span className="hidden xs:inline">{t('fno.backToDashboard')}</span>
              <span className="xs:hidden">{t('nav.dashboard')}</span>
            </Link>

            <div className="flex h-[42px] w-[42px] sm:h-[55px] sm:w-[55px] items-center justify-center flex-shrink-0 overflow-visible">
              <Falcon3DLogo
                src="/images/logo-falcon-transparent.png"
                alt="MARKET INTELLIGENCE - 007"
                width={50}
                height={50}
                className="w-full h-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <h1 className="mono text-[16px] sm:text-[21px] md:text-[23px] font-black inst-card-text tracking-wider uppercase truncate">
                {t('fno.title')}
              </h1>
              <p className="mono text-[10px] sm:text-[12px] font-semibold text-[var(--theme-card-subtitle)] tracking-wide uppercase truncate">
                {t('fno.subtitle')}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-2 sm:gap-3 shrink-0">
            <MarketToggle selected={market} onChange={setMarket} market={market} onMarketChange={setMarket} />
          </div>
        </div>

        {/* ── Centered Segmented Module Tabs (IBM Plex Sans Institutional) ── */}
        <div className="flex justify-center mb-6 overflow-x-auto no-scrollbar max-w-full">
          <div className="w-full sm:w-fit inline-flex flex-wrap sm:flex-nowrap items-center justify-center gap-1 p-1 rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)]">
            {WORKSPACE_TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 sm:px-4 py-1.5 rounded-md font-sans text-[12px] sm:text-[12.5px] tracking-wide text-center transition-colors flex items-center justify-center shrink-0 cursor-pointer ${
                    isActive
                      ? 'inst-primary-btn font-semibold'
                      : 'font-medium text-[var(--theme-card-text-muted)] hover:text-[var(--theme-card-text)] hover:bg-current/[0.06]'
                  }`}
                >
                  <span className="whitespace-nowrap">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* ── F&O Market Header ── */}
        <FnoHeader
          selectedInstrument={selectedInstrument}
          onSelectInstrument={handleSelectInstrument}
          selectedExpiry={selectedExpiry}
          onSelectExpiry={setSelectedExpiry}
          chainData={chainData}
          weeklyChainData={weeklyChainData}
          monthlyChainData={monthlyChainData}
          weeklyExpiry={weeklyExpiry}
          monthlyExpiry={monthlyExpiry}
          termStructure={termStructure}
          liveSpot={liveSpot}
          liveChange={liveChange}
          liveChangePct={liveChangePct}
          engineConnected={tradeEngineStatus === 'connected'}
          fnoEngineStatus={fnoFeed.engineStatus}
        />

        {/* ── Data transparency notice ── */}
        <div
          role="note"
          className="mt-2 mb-3 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-amber-300/70 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-900/20 px-3 py-1.5 text-[11px] font-medium text-amber-800 dark:text-amber-300"
        >
          <span className="font-mono font-bold tracking-wide">MODELLED DATA</span>
          <span>
            Option chain strikes, premiums, OI, IV and Greeks are modelled from the live spot price — not exchange-reported values.
          </span>
          {fnoFeed.spotQuote?.source === 'catalog-fallback' && (
            <span className="font-bold">Spot feed unavailable — using reference price.</span>
          )}
        </div>

        {/* ── Active Tab Workspace Body ── */}
        <div>
          {activeTab === 'overview' && (
            <MarketOverviewTab
              instrument={selectedInstrument}
              chainData={chainData}
              termStructure={termStructure}
              onOpenChainTab={() => setActiveTab('chain')}
              onOpenBuildupTab={() => setActiveTab('buildup')}
            />
          )}

          {activeTab === 'chain' && (
            <OptionChainTab
              chainData={chainData}
              onAddLegToBuilder={handleAddLegFromChain}
              onOpenBuilderTab={() => setActiveTab('builder')}
              onOpenChart={(contractType, strike) => setActiveStrikeChart({ contractType, strike })}
            />
          )}

          {activeTab === 'buildup' && (
            <BuildupScannerTab
              market={selectedInstrument.market}
              onSelectInstrument={handleSelectInstrument}
              onOpenChainTab={() => setActiveTab('chain')}
            />
          )}

          {activeTab === 'analytics' && (
            <DerivativesAnalyticsTab
              instrument={selectedInstrument}
              chainData={chainData}
              weeklyChainData={weeklyChainData}
              monthlyChainData={monthlyChainData}
              onDeployStrategy={handleLoadSavedStrategy}
              onOpenBuilderTab={() => setActiveTab('builder')}
            />
          )}

          {activeTab === 'builder' && (
            <StrategyBuilderTab
              instrument={selectedInstrument}
              spotPrice={liveSpot}
              activeLegs={activeLegs}
              onUpdateLegs={setActiveLegs}
              selectedExpiry={selectedExpiry}
              onOpenSavedTab={() => setActiveTab('strategies')}
              chainData={chainData}
              termStructure={termStructure}
              initialStrategyName={loadedStrategy?.name}
              initialStrategyId={loadedStrategy?.id}
            />
          )}

          {activeTab === 'strategies' && (
            <SavedStrategiesTab
              onLoadStrategy={handleLoadSavedStrategy}
              onOpenBuilderTab={() => setActiveTab('builder')}
            />
          )}

          {/* F9: Explicit feed-unavailable notice when no verified spot price exists */}
          {(liveSpot <= 0 || selectedInstrument.feedUnavailable) && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
              <strong>Feed unavailable:</strong> No live or verified reference price is available for{' '}
              <span className="font-mono font-bold">{selectedInstrument.symbol}</span>. Modelled option chains and Greeks are suppressed rather than fabricated.
            </div>
          )}
        </div>
      </div>

      {/* ── Per-Strike Interactive Candlestick Chart Modal ── */}
      {activeStrikeChart &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-2 sm:p-4"
            onClick={() => setActiveStrikeChart(null)}
          >
            <div
              className="relative w-full max-w-6xl max-h-[92vh] overflow-y-auto rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-page-bg)] p-3 sm:p-5 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-3 flex items-center justify-between gap-3 border-b border-[var(--theme-card-border)] pb-2.5">
                <div className="flex items-center gap-2">
                  <span className="mono text-xs sm:text-sm font-black tracking-wide text-[var(--theme-page-text)]">
                    {selectedInstrument.symbol} · {activeStrikeChart.strike} {activeStrikeChart.contractType}
                  </span>
                  <span className="mono rounded px-2 py-0.5 text-[10px] font-bold bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                    {selectedExpiry}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveStrikeChart(null)}
                  className="rounded-lg border border-[var(--theme-card-border)] px-2.5 py-1 text-xs font-bold text-[var(--theme-page-text)] hover:bg-rose-500/15 hover:text-rose-400 transition-colors cursor-pointer"
                >
                  ✕ Close
                </button>
              </div>
              <FnoCandlestickChartTab
                key={`${selectedInstrument.symbol}-${activeStrikeChart.strike}-${activeStrikeChart.contractType}`}
                instrument={selectedInstrument}
                chainData={chainData}
                termStructure={termStructure}
                selectedExpiry={selectedExpiry}
                onSelectExpiry={setSelectedExpiry}
                initialContractType={activeStrikeChart.contractType}
                initialStrike={activeStrikeChart.strike}
                onAddLegToBuilder={(action, instType, strike, price, iv, greeks) => {
                  handleAddLegFromChain(action, instType, strike, price, iv, greeks);
                  setActiveStrikeChart(null);
                }}
                onOpenBuilderTab={() => {
                  setActiveStrikeChart(null);
                  setActiveTab('builder');
                }}
              />
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
