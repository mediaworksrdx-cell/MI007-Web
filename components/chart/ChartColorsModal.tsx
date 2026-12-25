'use client';

import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { CandleColorConfig, DEFAULT_CANDLE_COLORS } from '@/lib/types';

interface ChartColorsModalProps {
  isOpen: boolean;
  colors: CandleColorConfig;
  onChange: (next: CandleColorConfig) => void;
  onClose: () => void;
}

type ColorFieldKey =
  | 'bullBody'
  | 'bearBody'
  | 'bullWick'
  | 'bearWick'
  | 'lineColor'
  | 'background'
  | 'gridColor'
  | 'axisTextColor';

interface ColorSchemePreset {
  id: string;
  label: string;
  colors: CandleColorConfig;
}

const MT4_COLOR_SCHEMES: ColorSchemePreset[] = [
  {
    id: 'mi007-classic',
    label: 'MI-007 Classic (White)',
    colors: { ...DEFAULT_CANDLE_COLORS },
  },
  {
    id: 'mt4-green-on-black',
    label: 'MT4 Green on Black',
    colors: {
      bullBody: '#000000',
      bearBody: '#FFFFFF',
      bullWick: '#00FF00',
      bearWick: '#00FF00',
      lineColor: '#00FF00',
      background: '#000000',
      gridColor: '#1E293B',
      axisTextColor: '#E2E8F0',
    },
  },
  {
    id: 'mt4-black-on-white',
    label: 'MT4 Black on White',
    colors: {
      bullBody: '#FFFFFF',
      bearBody: '#0F172A',
      bullWick: '#0F172A',
      bearWick: '#0F172A',
      lineColor: '#0F172A',
      background: '#FFFFFF',
      gridColor: '#E2E8F0',
      axisTextColor: '#0F172A',
    },
  },
  {
    id: 'mt4-yellow-on-black',
    label: 'MT4 Yellow on Black',
    colors: {
      bullBody: '#000000',
      bearBody: '#F8FAFC',
      bullWick: '#FACC15',
      bearWick: '#FACC15',
      lineColor: '#FACC15',
      background: '#090D16',
      gridColor: '#1E293B',
      axisTextColor: '#F8FAFC',
    },
  },
  {
    id: 'tv-pro',
    label: 'TradingView Pro',
    colors: {
      bullBody: '#26A69A',
      bearBody: '#EF5350',
      bullWick: '#26A69A',
      bearWick: '#EF5350',
      lineColor: '#2962FF',
      background: '#FFFFFF',
      gridColor: '#F1F5F9',
      axisTextColor: '#334155',
    },
  },
  {
    id: 'institutional-dark',
    label: 'Institutional Dark',
    colors: {
      bullBody: '#10B981',
      bearBody: '#F43F5E',
      bullWick: '#10B981',
      bearWick: '#F43F5E',
      lineColor: '#38BDF8',
      background: '#0B0F19',
      gridColor: '#1E293B',
      axisTextColor: '#94A3B8',
    },
  },
  {
    id: 'blue-orange',
    label: 'Blue / Orange',
    colors: {
      bullBody: '#2563EB',
      bearBody: '#F97316',
      bullWick: '#1D4ED8',
      bearWick: '#EA580C',
      lineColor: '#2563EB',
      background: '#FFFFFF',
      gridColor: '#E2E8F0',
      axisTextColor: '#334155',
    },
  },
];

const MT4_PALETTE_SWATCHES: string[] = [
  '#089981', '#10B981', '#26A69A', '#00FF00', '#22C55E', '#16A34A',
  '#F23645', '#EF5350', '#F43F5E', '#DC2626', '#F97316', '#F59E0B',
  '#FACC15', '#EAB308', '#2563EB', '#38BDF8', '#06B6D4', '#8B5CF6',
  '#EC4899', '#FFFFFF', '#F1F5F9', '#94A3B8', '#334155', '#000000',
];

const COLOR_ROWS: { key: ColorFieldKey; label: string; hint: string }[] = [
  { key: 'bullBody', label: 'Bull candle', hint: 'Bullish body fill' },
  { key: 'bearBody', label: 'Bear candle', hint: 'Bearish body fill' },
  { key: 'bullWick', label: 'Bar Up', hint: 'Bullish wick & border' },
  { key: 'bearWick', label: 'Bar Down', hint: 'Bearish wick & border' },
  { key: 'lineColor', label: 'Line graph', hint: 'Line & Area chart' },
  { key: 'background', label: 'Background', hint: 'Chart canvas' },
  { key: 'gridColor', label: 'Grid', hint: 'Grid lines' },
  { key: 'axisTextColor', label: 'Foreground', hint: 'Price & time axes' },
];

// Sample OHLC candles for the live MT4-style preview
const PREVIEW_CANDLES = [
  { o: 58, h: 66, l: 52, c: 63 },
  { o: 63, h: 72, l: 60, c: 70 },
  { o: 70, h: 74, l: 61, c: 64 },
  { o: 64, h: 68, l: 55, c: 57 },
  { o: 57, h: 62, l: 53, c: 61 },
  { o: 61, h: 76, l: 59, c: 74 },
  { o: 74, h: 83, l: 71, c: 80 },
  { o: 80, h: 84, l: 73, c: 75 },
  { o: 75, h: 89, l: 74, c: 87 },
  { o: 87, h: 94, l: 82, c: 91 },
];

function normalizeColors(c: CandleColorConfig): Required<CandleColorConfig> {
  return {
    bullBody: c.bullBody || DEFAULT_CANDLE_COLORS.bullBody,
    bearBody: c.bearBody || DEFAULT_CANDLE_COLORS.bearBody,
    bullWick: c.bullWick || c.bullBody || DEFAULT_CANDLE_COLORS.bullWick,
    bearWick: c.bearWick || c.bearBody || DEFAULT_CANDLE_COLORS.bearWick,
    lineColor: c.lineColor || DEFAULT_CANDLE_COLORS.lineColor || '#2563EB',
    background: c.background || DEFAULT_CANDLE_COLORS.background || '#FFFFFF',
    gridColor: c.gridColor || DEFAULT_CANDLE_COLORS.gridColor || '#E2E8F0',
    axisTextColor: c.axisTextColor || DEFAULT_CANDLE_COLORS.axisTextColor || '#334155',
  };
}

export function ChartColorsModal({
  isOpen,
  colors,
  onChange,
  onClose,
}: ChartColorsModalProps) {
  const [mounted, setMounted] = useState(false);
  const [initialColors, setInitialColors] = useState<Required<CandleColorConfig>>(() =>
    normalizeColors(colors)
  );
  const [draft, setDraft] = useState<Required<CandleColorConfig>>(() =>
    normalizeColors(colors)
  );
  const [activePicker, setActivePicker] = useState<ColorFieldKey | null>(null);
  const [syncWicks, setSyncWicks] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Snapshot initial colors each time the modal opens so Cancel cleanly reverts
  useEffect(() => {
    if (isOpen) {
      const snap = normalizeColors(colors);
      setInitialColors(snap);
      setDraft(snap);
      setActivePicker(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Close & revert on Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onChange(initialColors);
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, initialColors, onChange, onClose]);

  if (!isOpen || !mounted) return null;

  const updateField = (key: ColorFieldKey, hex: string) => {
    const next: Required<CandleColorConfig> = { ...draft, [key]: hex };
    if (syncWicks) {
      if (key === 'bullBody') next.bullWick = hex;
      if (key === 'bearBody') next.bearWick = hex;
    }
    setDraft(next);
    onChange(next);
  };

  const applyScheme = (schemeId: string) => {
    const preset = MT4_COLOR_SCHEMES.find((s) => s.id === schemeId);
    if (!preset) return;
    const next = normalizeColors(preset.colors);
    setDraft(next);
    onChange(next);
  };

  const handleReset = () => {
    const def = normalizeColors(DEFAULT_CANDLE_COLORS);
    setDraft(def);
    onChange(def);
    setActivePicker(null);
  };

  const handleCancel = () => {
    onChange(initialColors);
    onClose();
  };

  const handleOk = () => {
    onChange(draft);
    onClose();
  };

  const matchedSchemeId =
    MT4_COLOR_SCHEMES.find((s) => {
      const n = normalizeColors(s.colors);
      return (
        n.bullBody.toLowerCase() === draft.bullBody.toLowerCase() &&
        n.bearBody.toLowerCase() === draft.bearBody.toLowerCase() &&
        n.bullWick.toLowerCase() === draft.bullWick.toLowerCase() &&
        n.bearWick.toLowerCase() === draft.bearWick.toLowerCase() &&
        n.background.toLowerCase() === draft.background.toLowerCase()
      );
    })?.id || 'custom';

  // Preview coordinate helpers (SVG 260 x 210)
  const svgW = 260;
  const svgH = 210;
  const plotW = 212;
  const plotH = 182;
  const minP = 48;
  const maxP = 98;
  const toY = (p: number) => 10 + ((maxP - p) / (maxP - minP)) * (plotH - 16);

  const modalContent = (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/55 backdrop-blur-[2px] p-3"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) handleCancel();
      }}
    >
      <div
        className="w-full max-w-[660px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F19] shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/70">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="13.5" cy="6.5" r=".5" fill="currentColor" />
                <circle cx="17.5" cy="10.5" r=".5" fill="currentColor" />
                <circle cx="8.5" cy="7.5" r=".5" fill="currentColor" />
                <circle cx="6.5" cy="12.5" r=".5" fill="currentColor" />
                <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z" />
              </svg>
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xs sm:text-sm font-bold tracking-tight">
                  Chart Properties — Colors
                </h2>
                <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                  F8
                </span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleCancel}
            title="Close (Esc)"
            className="w-7 h-7 rounded-md flex items-center justify-center text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors cursor-pointer text-sm"
          >
            ✕
          </button>
        </div>

        {/* Body: MT4 2-Column Layout */}
        <div className="grid grid-cols-1 md:grid-cols-[276px_1fr] gap-4 p-4">
          {/* Left Column: Live MT4 Chart Preview */}
          <div className="flex flex-col gap-2.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Live Preview
            </div>
            <div
              className="rounded-lg border border-slate-300 dark:border-slate-700 overflow-hidden shadow-inner"
              style={{ backgroundColor: draft.background }}
            >
              <svg
                viewBox={`0 0 ${svgW} ${svgH}`}
                className="w-full h-[215px] block select-none"
                role="img"
                aria-label="Live candlestick chart color preview"
              >
                {/* Background */}
                <rect x="0" y="0" width={svgW} height={svgH} fill={draft.background} />

                {/* Horizontal Grid Lines + Price Axis */}
                {[95, 85, 75, 65, 55].map((p) => {
                  const y = toY(p);
                  return (
                    <g key={p}>
                      <line
                        x1="0"
                        y1={y}
                        x2={plotW}
                        y2={y}
                        stroke={draft.gridColor}
                        strokeWidth="1"
                        strokeDasharray="2 3"
                      />
                      <text
                        x={svgW - 6}
                        y={y + 3}
                        textAnchor="end"
                        fill={draft.axisTextColor}
                        fontSize="9"
                        fontFamily="monospace"
                      >
                        {(24000 + p * 10).toFixed(0)}
                      </text>
                    </g>
                  );
                })}

                {/* Vertical Grid Lines */}
                {[40, 96, 152, 200].map((x) => (
                  <line
                    key={x}
                    x1={x}
                    y1="0"
                    x2={x}
                    y2={plotH}
                    stroke={draft.gridColor}
                    strokeWidth="1"
                    strokeDasharray="2 3"
                  />
                ))}

                {/* Axis Separators */}
                <line x1={plotW} y1="0" x2={plotW} y2={plotH} stroke={draft.gridColor} strokeWidth="1" />
                <line x1="0" y1={plotH} x2={svgW} y2={plotH} stroke={draft.gridColor} strokeWidth="1" />

                {/* Subtle Line Graph Preview (Close trend) */}
                <polyline
                  fill="none"
                  stroke={draft.lineColor}
                  strokeWidth="1.2"
                  strokeOpacity="0.55"
                  points={PREVIEW_CANDLES.map((c, idx) => `${16 + idx * 20},${toY(c.c)}`).join(' ')}
                />

                {/* Candlesticks */}
                {PREVIEW_CANDLES.map((c, idx) => {
                  const isBull = c.c >= c.o;
                  const cx = 16 + idx * 20;
                  const bodyW = 11;
                  const topY = toY(Math.max(c.o, c.c));
                  const botY = toY(Math.min(c.o, c.c));
                  const bodyH = Math.max(3, botY - topY);
                  const fill = isBull ? draft.bullBody : draft.bearBody;
                  const wick = isBull ? draft.bullWick : draft.bearWick;
                  return (
                    <g key={idx}>
                      {/* Wick */}
                      <line
                        x1={cx}
                        y1={toY(c.h)}
                        x2={cx}
                        y2={toY(c.l)}
                        stroke={wick}
                        strokeWidth="1.4"
                      />
                      {/* Body + Border (MT4 Bar Up / Bar Down) */}
                      <rect
                        x={cx - bodyW / 2}
                        y={topY}
                        width={bodyW}
                        height={bodyH}
                        fill={fill}
                        stroke={wick}
                        strokeWidth="1.2"
                      />
                    </g>
                  );
                })}

                {/* Bottom Time Axis Labels */}
                {['09:30', '11:00', '13:30', '15:00'].map((t, i) => (
                  <text
                    key={t}
                    x={22 + i * 54}
                    y={svgH - 8}
                    fill={draft.axisTextColor}
                    fontSize="8.5"
                    fontFamily="monospace"
                  >
                    {t}
                  </text>
                ))}
              </svg>
            </div>

            {/* Quick Legend & Sync Option */}
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-2.5 space-y-2">
              <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={syncWicks}
                  onChange={(e) => setSyncWicks(e.target.checked)}
                  className="rounded border-slate-300 accent-emerald-600 cursor-pointer"
                />
                <span>Sync Bar Up/Down with Candle Body</span>
              </label>
              <p className="text-[10px] leading-relaxed text-slate-500 dark:text-slate-400">
                Changes preview live on your chart. Click <strong>OK</strong> to save or <strong>Cancel</strong> to revert.
              </p>
            </div>
          </div>

          {/* Right Column: Color Scheme + MT4 Color Fields */}
          <div className="flex flex-col gap-3 min-w-0">
            {/* Color Scheme Dropdown */}
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
              <label
                htmlFor="mi007-color-scheme"
                className="text-xs font-bold text-slate-700 dark:text-slate-200 shrink-0"
              >
                Color Scheme:
              </label>
              <select
                id="mi007-color-scheme"
                value={matchedSchemeId}
                onChange={(e) => applyScheme(e.target.value)}
                className="flex-1 max-w-[215px] h-7 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:border-emerald-500 cursor-pointer"
              >
                {matchedSchemeId === 'custom' && (
                  <option value="custom">Custom Scheme</option>
                )}
                {MT4_COLOR_SCHEMES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Individual Color Rows */}
            <div className="space-y-1.5 max-h-[290px] overflow-y-auto pr-0.5">
              {COLOR_ROWS.map((row) => {
                const value = draft[row.key];
                const isOpenPalette = activePicker === row.key;
                return (
                  <div
                    key={row.key}
                    className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/40 px-2.5 py-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 leading-tight">
                          {row.label}
                        </div>
                        <div className="text-[10px] text-slate-400 dark:text-slate-500 leading-tight">
                          {row.hint}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setActivePicker(isOpenPalette ? null : row.key)
                        }
                        className={`flex items-center gap-2 h-7 px-2 rounded-md border text-[11px] font-mono transition-colors cursor-pointer ${
                          isOpenPalette
                            ? 'border-emerald-500 bg-emerald-50/60 dark:bg-emerald-500/10'
                            : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-slate-400'
                        }`}
                      >
                        <span
                          className="w-5 h-3.5 rounded-sm border border-black/20 shrink-0"
                          style={{ backgroundColor: value }}
                        />
                        <span className="uppercase text-slate-700 dark:text-slate-200 w-[54px] text-left">
                          {value}
                        </span>
                        <span className="text-[9px] text-slate-400">
                          {isOpenPalette ? '▲' : '▼'}
                        </span>
                      </button>
                    </div>

                    {/* Inline MT4 Color Palette Dropdown */}
                    {isOpenPalette && (
                      <div className="mt-2 pt-2 border-t border-slate-200/70 dark:border-slate-800 space-y-2">
                        <div className="grid grid-cols-8 gap-1.5">
                          {MT4_PALETTE_SWATCHES.map((hex) => {
                            const selected = value.toLowerCase() === hex.toLowerCase();
                            return (
                              <button
                                key={hex}
                                type="button"
                                title={hex}
                                onClick={() => updateField(row.key, hex)}
                                className={`h-5 w-full rounded transition-transform hover:scale-110 cursor-pointer ${
                                  selected
                                    ? 'ring-2 ring-offset-1 ring-emerald-500 scale-105'
                                    : 'ring-1 ring-black/20'
                                }`}
                                style={{ backgroundColor: hex }}
                              />
                            );
                          })}
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                            Pick any custom shade:
                          </span>
                          <label className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-0.5 text-[10.5px] font-bold text-slate-700 dark:text-slate-200 hover:border-emerald-500 cursor-pointer">
                            <span>Custom…</span>
                            <input
                              type="color"
                              value={value}
                              onChange={(e) => updateField(row.key, e.target.value)}
                              className="w-4 h-4 border-0 bg-transparent p-0 cursor-pointer"
                            />
                          </label>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer Actions: Reset | Cancel | OK */}
        <div className="flex items-center justify-between px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/70">
          <button
            type="button"
            onClick={handleReset}
            className="h-8 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            Reset
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCancel}
              className="h-8 px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleOk}
              className="h-8 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
            >
              OK
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  const portalTarget = typeof document !== 'undefined' ? (document.fullscreenElement || document.body) : null;
  if (!portalTarget) return null;
  return createPortal(modalContent, portalTarget);
}
