// ═══════════════════════════════════════════════════════════════════════════
// MARKET INTELLIGENCE AI (MI-007) — ORDER FLOW FOOTPRINT TOOLBAR MENU
// ═══════════════════════════════════════════════════════════════════════════

'use client';

import React from 'react';
import {
  OrderFlowConfig,
  FootprintViewMode,
  DEFAULT_ORDER_FLOW_CONFIG,
} from '../../lib/orderflow/types';

interface OrderFlowToolbarMenuProps {
  isOpen: boolean;
  onClose: () => void;
  onBack?: () => void;
  asFlyout?: boolean;
  config: OrderFlowConfig;
  onChangeConfig: (updates: Partial<OrderFlowConfig>) => void;
  onOpenSignalsModal?: () => void;
  signalsCount?: number;
}

export function OrderFlowToolbarMenu({
  isOpen,
  onClose,
  onBack,
  asFlyout = false,
  config,
  onChangeConfig,
  onOpenSignalsModal,
  signalsCount = 0,
}: OrderFlowToolbarMenuProps) {
  if (!isOpen) return null;

  const isVerified = config.dataSource === 'VERIFIED_L2';

  return (
    <div
      className={`${
        asFlyout
          ? 'w-84 sm:w-96'
          : 'absolute top-full left-0 mt-1 w-84 sm:w-96 z-[100]'
      } rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F19] shadow-xl max-h-[min(520px,calc(100vh-140px))] flex flex-col animate-in fade-in duration-75 overflow-hidden`}
      onClick={(e) => e.stopPropagation()}
    >
      {/* ── 1. Header ── */}
      <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 shrink-0">
        <div className="flex items-center gap-2">
          {onBack && (
            <>
              <button
                type="button"
                onClick={onBack}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                title="Back to MI-007 menu"
              >
                ← MI-007
              </button>
              <span className="text-slate-300 dark:text-slate-700">/</span>
            </>
          )}
          <span className="text-xs font-bold text-slate-800 dark:text-slate-100">Orderflow</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Close Order Flow menu"
          className="w-6 h-6 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer font-bold text-sm"
        >
          ✕
        </button>
      </div>

      {/* ── 2. Master Switch ── */}
      <div
        onClick={() => onChangeConfig({ enabled: !config.enabled })}
        className="px-3.5 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between hover:bg-slate-50/60 dark:hover:bg-slate-900/40 cursor-pointer select-none shrink-0"
      >
        <div>
          <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">Enable Order Flow Footprint</div>
          <div className="text-[10px] text-slate-400 dark:text-slate-500">Render Bid × Ask volume matrices inside candles</div>
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onChangeConfig({ enabled: !config.enabled });
          }}
          className={`w-7 h-4 rounded-full transition-colors relative cursor-pointer shrink-0 ${
            config.enabled ? 'bg-slate-900 dark:bg-slate-100' : 'bg-slate-200 dark:bg-slate-700'
          }`}
        >
          <span
            className={`absolute top-0.5 left-0.5 w-3 h-3 rounded-full transition-transform ${
              config.enabled ? 'translate-x-3 bg-white dark:bg-slate-950' : 'translate-x-0 bg-white dark:bg-slate-300'
            }`}
          />
        </button>
      </div>

      {/* ── 3. Data Integrity Indicator ── */}
      <div className="px-3.5 py-1.5 bg-slate-50/50 dark:bg-slate-900/40 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between text-[10px]">
        <span className="text-slate-500 dark:text-slate-400 font-medium">Data Classification:</span>
        <span
          className={`font-mono font-bold flex items-center gap-1 ${
            isVerified
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-amber-600 dark:text-amber-400'
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              isVerified ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'
            }`}
          />
          {isVerified ? 'L2 Verified Trades' : 'Inferred Microstructure (Estimated)'}
        </span>
      </div>

      {/* ── 4. Scrollable Controls Body ── */}
      <div className="p-3.5 pb-10 space-y-3.5 min-h-0 overflow-y-auto text-xs flex-1">
        {/* A. View Mode Selector */}
        <div>
          <div className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-1.5">
            Footprint View Mode
          </div>
          <div className="grid grid-cols-4 gap-1">
            {(
              [
                { id: 'BID_ASK', label: 'Bid × Ask' },
                { id: 'DELTA', label: 'Delta' },
                { id: 'PROFILE', label: 'Profile' },
                { id: 'HEATMAP', label: 'Heatmap' },
              ] as const
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => onChangeConfig({ viewMode: mode.id as FootprintViewMode })}
                className={`py-1 text-center font-mono text-[10px] font-semibold rounded border transition-colors cursor-pointer ${
                  config.viewMode === mode.id
                    ? 'border-slate-900 dark:border-slate-100 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950'
                    : 'border-slate-200 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-500 text-slate-600 dark:text-slate-400'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>
        </div>

        {/* B. Imbalance Parameters */}
        <div className="space-y-2 pt-1 border-t border-slate-100 dark:border-slate-800/80">
          <div className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
            Diagonal Imbalance Filters
          </div>

          <div className="flex items-center justify-between">
            <span className="text-[11px] text-slate-700 dark:text-slate-300">Imbalance Ratio:</span>
            <div className="flex items-center gap-1 font-mono text-[10px]">
              {[2.5, 3.0, 4.0, 5.0].map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  onClick={() => onChangeConfig({ imbalanceRatio: ratio })}
                  className={`px-2 py-0.5 rounded-md border transition-colors cursor-pointer ${
                    config.imbalanceRatio === ratio
                      ? 'border-slate-900 dark:border-slate-200 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 font-semibold'
                      : 'border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {ratio}×
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-[11px] text-slate-700 dark:text-slate-300">Min Imbalance Volume:</span>
            <div className="flex items-center gap-1 font-mono text-[10px]">
              {[5, 10, 25, 50].map((vol) => (
                <button
                  key={vol}
                  type="button"
                  onClick={() => onChangeConfig({ minImbalanceVolume: vol })}
                  className={`px-2 py-0.5 rounded-md border transition-colors cursor-pointer ${
                    config.minImbalanceVolume === vol
                      ? 'border-slate-900 dark:border-slate-200 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 font-semibold'
                      : 'border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {vol}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* C. Value Area & Session Reset Settings */}
        <div className="space-y-2 pt-1 border-t border-slate-100 dark:border-slate-800/80">
          <div className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
            Value Area &amp; Session Resets
          </div>

          <div className="flex items-center justify-between">
            <span className="text-[11px] text-slate-700 dark:text-slate-300">Value Area %:</span>
            <div className="flex items-center gap-1 font-mono text-[10px]">
              {[68, 70, 80].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => onChangeConfig({ valueAreaPct: pct })}
                  className={`px-2 py-0.5 rounded-md border transition-colors cursor-pointer ${
                    config.valueAreaPct === pct
                      ? 'border-slate-900 dark:border-slate-200 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 font-semibold'
                      : 'border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {pct}%
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-[11px] text-slate-700 dark:text-slate-300">CVD Session Reset:</span>
            <div className="flex items-center gap-1 font-mono text-[10px]">
              {[
                { id: 'DAILY', label: 'Daily (09:15 IST)' },
                { id: 'NONE', label: 'None' },
              ].map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onChangeConfig({ sessionReset: s.id as 'DAILY' | 'NONE' })}
                  className={`px-2 py-0.5 rounded-md border transition-colors cursor-pointer ${
                    config.sessionReset === s.id
                      ? 'border-slate-900 dark:border-slate-200 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 font-semibold'
                      : 'border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* D. Microstructure & Indicator Toggles */}
        <div className="space-y-1.5 pt-1 border-t border-slate-100 dark:border-slate-800/80">
          <div className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-1">
            Display Elements
          </div>

          <ToggleRow
            label="Volume Point of Control (POC)"
            sublabel="Amber box around maximum volume price slice"
            checked={config.showPoc}
            onChange={(v) => onChangeConfig({ showPoc: v })}
          />
          <ToggleRow
            label="Value Area Shading (VAH / VAL)"
            sublabel={`${config.valueAreaPct || 70}% fair value distribution boundary`}
            checked={config.showValueArea}
            onChange={(v) => onChangeConfig({ showValueArea: v })}
          />
          <ToggleRow
            label="Diagonal Imbalances"
            sublabel="Highlight aggressive buying & selling spikes"
            checked={config.showImbalances}
            onChange={(v) => onChangeConfig({ showImbalances: v })}
          />
          <ToggleRow
            label="Stacked Imbalance Zones"
            sublabel="3+ contiguous imbalances as order flow S/R"
            checked={config.showStackedImbalances}
            onChange={(v) => onChangeConfig({ showStackedImbalances: v, showOrderFlowZones: v })}
          />
          <ToggleRow
            label="Passive Absorption Detection"
            sublabel="Aggressive flow absorbed against price displacement"
            checked={config.showAbsorption}
            onChange={(v) => onChangeConfig({ showAbsorption: v })}
          />
          <ToggleRow
            label="Exhaustion Detection"
            sublabel="Identify drying up of aggressive flow at extremes"
            checked={config.showExhaustion}
            onChange={(v) => onChangeConfig({ showExhaustion: v })}
          />
          <ToggleRow
            label="Delta Summary Footer"
            sublabel="Bar Volume, Delta, CVD with session resets, Min/Max"
            checked={config.showDeltaSummary}
            onChange={(v) => onChangeConfig({ showDeltaSummary: v })}
          />
          <ToggleRow
            label="Institutional Signal Setups"
            sublabel="Display detected setups with Entry, SL, TP, R:R"
            checked={config.showSignals}
            onChange={(v) => onChangeConfig({ showSignals: v })}
          />
        </div>
      </div>

      {/* ── 5. Footer Quick Actions ── */}
      <div className="p-2.5 bg-slate-50/90 dark:bg-slate-900/90 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
        <button
          type="button"
          onClick={() => onChangeConfig(DEFAULT_ORDER_FLOW_CONFIG)}
          className="text-[11px] font-mono text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer"
        >
          Reset Defaults
        </button>

        {config.showSignals && (
          <button
            type="button"
            onClick={onOpenSignalsModal}
            className="px-2.5 py-1 rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 font-mono text-[11px] font-semibold border border-slate-900 dark:border-slate-200 hover:bg-slate-800 dark:hover:bg-white transition-colors cursor-pointer flex items-center gap-1.5"
          >
            <span>Setups</span>
            {signalsCount > 0 && (
              <span className="px-1.5 py-0.2 rounded bg-white/20 dark:bg-slate-900/15 text-[9px] font-mono tabular-nums">
                {signalsCount}
              </span>
            )}
          </button>
        )}
      </div>
    </div>
  );
}

function ToggleRow({
  label,
  sublabel,
  checked,
  onChange,
}: {
  label: string;
  sublabel: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div
      onClick={() => onChange(!checked)}
      className="flex items-center justify-between py-1 px-1.5 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer select-none transition-colors"
    >
      <div className="min-w-0 pr-2">
        <div className="text-[11px] font-medium text-slate-700 dark:text-slate-200 leading-tight">
          {label}
        </div>
        <div className="text-[9px] text-slate-400 dark:text-slate-500 leading-tight truncate">
          {sublabel}
        </div>
      </div>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onChange(!checked);
        }}
        className={`w-7 h-4 rounded-full transition-colors relative cursor-pointer shrink-0 ${
          checked ? 'bg-slate-900 dark:bg-slate-100' : 'bg-slate-200 dark:bg-slate-700'
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 w-3 h-3 rounded-full transition-transform ${
            checked ? 'translate-x-3 bg-white dark:bg-slate-950' : 'translate-x-0 bg-white'
          }`}
        />
      </button>
    </div>
  );
}
