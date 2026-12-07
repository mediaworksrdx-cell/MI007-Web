'use client';

import { useState, useEffect, use, Suspense } from 'react';
import { Navbar } from '@/components/layout/Navbar';
import { TerminalAccessGate } from '@/components/auth/TerminalAccessGate';
import { ChartContainer } from '@/components/chart/ChartContainer';
import { MarketType } from '@/lib/types';

interface ChartPageProps {
  params: Promise<{ symbol: string }>;
  searchParams: Promise<{
    market?: string;
    from?: string;
    strategies?: string;
    indicators?: string;
    smc?: string;
    of?: string;
    orderflow?: string;
    setupId?: string;
    tf?: string;
    time?: string;
    entry?: string;
    sl?: string;
    tp?: string;
    dir?: string;
    setupName?: string;
  }>;
}

const CRYPTO_SET = new Set(['BTC', 'ETH', 'SOL', 'BNB', 'DOGE', 'SHIB', 'XRP', 'ADA', 'AVAX', 'DOT', 'LINK', 'MATIC', 'POL', 'BTCUSD', 'BTCUSDT', 'ETHUSD', 'ETHUSDT', 'SOLUSD', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT', 'DOGEUSDT']);
const COMMODITIES_SET = new Set(['GOLD', 'XAU', 'XAUUSD', 'SILVER', 'XAG', 'XAGUSD', 'CRUDEOIL', 'CRUDE', 'OIL', 'BRENT', 'WTI', 'NATGAS', 'NATURALGAS', 'COPPER', 'PLATINUM', 'PALLADIUM', 'ALUMINIUM']);
const FOREX_SET = new Set(['EURUSD', 'GBPUSD', 'USDJPY', 'USDINR', 'USDAED', 'AUDUSD', 'USDCAD', 'AUDCAD', 'UADCAD', 'USDCHF', 'NZDUSD', 'EURGBP']);
const USA_SET = new Set([
  'SPX', 'NDX', 'NASDAQ', 'DJI', 'VIX', 'VIXY', 'QQQ', 'RUT', 'SPY', 'DIA',
  'AAPL', 'NVDA', 'MSFT', 'TSLA', 'AMZN', 'META', 'GOOGL', 'GOOG', 'AMD', 'NFLX', 'INTC',
  'S&P 500', 'NASDAQ 100', 'DOW JONES'
]);
const UAE_SET = new Set(['DFMGI', 'ADXGI', 'ADX', 'FTSEADX15', 'EMAAR', 'FAB', 'DEWA', 'ALDAR', 'ENBD', 'DIB', 'ADNOC', 'AIRARABIA', 'DFM GENERAL', 'ADX GENERAL', 'FTSE ADX 15', 'SALIK', 'DFM']);

function ChartPageContent({ params, searchParams }: ChartPageProps) {
  const unwrappedParams = use(params);
  const unwrappedSearchParams = use(searchParams);
  const rawSymbol = unwrappedParams?.symbol || 'NIFTY';
  let symbol = rawSymbol;
  try {
    symbol = decodeURIComponent(rawSymbol);
  } catch {
    symbol = rawSymbol;
  }
  const resolvedSearchParams = unwrappedSearchParams || {};
  const { market: marketParam, from } = resolvedSearchParams;
  const isFromScreener = from === 'screener';

  const cleanSym = symbol.toUpperCase().replace(/[\s\/-]+/g, '');
  const isCommodity = COMMODITIES_SET.has(cleanSym);
  const isForex = FOREX_SET.has(cleanSym) || /^(EUR|GBP|USD|AUD|NZD|CAD|CHF|JPY|INR|AED){2}$/.test(cleanSym);
  const isCrypto = !isForex && !isCommodity && (CRYPTO_SET.has(cleanSym) || cleanSym.endsWith('USDT') || cleanSym.endsWith('USD'));

  const validMarkets: MarketType[] = ['INDIA', 'USA', 'UAE'];
  let defaultMarket: MarketType = 'INDIA';

  // Strict market precedence: Global asset classes (Forex, Commodities, Crypto, US stocks) must always route to USA
  if (isCrypto || isCommodity || isForex || USA_SET.has(cleanSym)) {
    defaultMarket = 'USA';
  } else if (UAE_SET.has(cleanSym)) {
    defaultMarket = 'UAE';
  } else if (marketParam && validMarkets.includes(marketParam as MarketType)) {
    defaultMarket = marketParam as MarketType;
  }

  const [market, setMarket] = useState<MarketType>(defaultMarket);
  const [returnTab, setReturnTab] = useState<string>('analysis');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = sessionStorage.getItem('mi007_return_tab');
        if (stored) setReturnTab(stored);
      } catch {}
    }
  }, []);

  let backHref = '/terminal';
  let backLabel = 'BACK TO TERMINAL';

  if (isFromScreener) {
    if (returnTab === 'smcScanner') {
      backHref = '/terminal/screener?tab=smcScanner';
      backLabel = 'BACK TO SMC SCANNER';
    } else if (returnTab === 'technicalScreener') {
      backHref = '/terminal/screener?tab=technicalScreener';
      backLabel = 'BACK TO STRATEGIES';
    } else if (returnTab === 'watchlists') {
      backHref = '/terminal/screener?tab=watchlists';
      backLabel = 'BACK TO WATCHLISTS';
    } else {
      backHref = `/terminal/screener?tab=analysis&symbol=${cleanSym}`;
      backLabel = `BACK TO ${cleanSym}`;
    }
  }

  const [chartLayout, setChartLayout] = useState<1 | 2 | 4>(1);

  const multiSymbols: string[] = (() => {
    const defaults =
      market === 'USA'
        ? ['QQQ', 'NVDA', 'AAPL', 'GOLD']
        : market === 'UAE'
        ? ['EMAAR', 'FAB', 'DEWA', 'ALDAR']
        : ['NIFTY 50', 'BANKNIFTY', 'RELIANCE', 'TCS'];
    const rest = defaults.filter((s) => s.toUpperCase() !== cleanSym.toUpperCase());
    return [cleanSym, ...rest].slice(0, 4);
  })();

  return (
    <>
      <Navbar market={market} onMarketChange={setMarket} />

      {chartLayout > 1 && (
        <button
          onClick={() => setChartLayout(1)}
          className="fixed top-[92px] right-3 z-[60] px-2.5 py-1 rounded bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold shadow-lg flex items-center gap-1 cursor-pointer transition-colors"
          title="Exit Multi-Chart Mode"
        >
          ✕ Exit {chartLayout}-Chart
        </button>
      )}

      <main className="pt-[84px] sm:pt-[88px] h-[100dvh] max-h-[100dvh] flex flex-col bg-transparent relative z-10 overflow-hidden">
        <TerminalAccessGate showStatusBanner={false}>
        {/* ── Full Chart Terminal (1x1 or 2x2 Independent Multi-Chart) ── */}
        <div className="flex-1 min-h-0 w-full h-full p-0">
          {chartLayout > 1 ? (
            <div className="relative w-full h-full">
              <div className={`grid grid-cols-1 lg:grid-cols-2 ${chartLayout === 4 ? 'lg:grid-rows-2' : ''} gap-1.5 w-full h-full p-1 bg-slate-100/60 dark:bg-slate-950/60 overflow-y-auto lg:overflow-hidden`}>
              {multiSymbols.slice(0, chartLayout).map((slotSym, idx) => (
                <div
                  key={`multi-slot-${idx}`}
                  className="min-h-[380px] lg:min-h-0 w-full h-full rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 shadow-xs"
                >
                  <ChartContainer
                    market={market}
                    defaultSymbol={slotSym}
                    isStandalone={false}
                    chartLayout={chartLayout}
                    onChangeChartLayout={setChartLayout}
                    {...(idx === 0
                      ? {
                          initialStrategies: resolvedSearchParams.strategies,
                          initialIndicatorsParam: resolvedSearchParams.indicators,
                          initialSmcParam: resolvedSearchParams.smc,
                          initialSetupId: resolvedSearchParams.setupId,
                          initialTfParam: resolvedSearchParams.tf,
                          initialTime: resolvedSearchParams.time,
                          initialEntry: resolvedSearchParams.entry,
                          initialSl: resolvedSearchParams.sl,
                          initialTp: resolvedSearchParams.tp,
                          initialDir: resolvedSearchParams.dir,
                          initialSetupName: resolvedSearchParams.setupName,
                        }
                      : {})}
                  />
                </div>
              ))}
              </div>
            </div>
          ) : (
            <ChartContainer
              market={market}
              defaultSymbol={cleanSym}
              backHref={backHref}
              backLabel={backLabel}
              isStandalone={true}
              chartLayout={chartLayout}
              onChangeChartLayout={setChartLayout}
              initialStrategies={resolvedSearchParams.strategies}
              initialIndicatorsParam={resolvedSearchParams.indicators}
              initialSmcParam={resolvedSearchParams.smc}
              initialSetupId={resolvedSearchParams.setupId}
              initialTfParam={resolvedSearchParams.tf}
              initialTime={resolvedSearchParams.time}
              initialEntry={resolvedSearchParams.entry}
              initialSl={resolvedSearchParams.sl}
              initialTp={resolvedSearchParams.tp}
              initialDir={resolvedSearchParams.dir}
              initialSetupName={resolvedSearchParams.setupName}
            />
          )}
        </div>
        </TerminalAccessGate>
      </main>
    </>
  );
}

export default function ChartPage(props: ChartPageProps) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#060A11] text-slate-200 flex flex-col items-center justify-center p-6 select-none">
          <div className="w-6 h-6 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
        </div>
      }
    >
      <ChartPageContent {...props} />
    </Suspense>
  );
}
