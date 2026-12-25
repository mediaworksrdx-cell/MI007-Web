'use client';

import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { SmcColorConfig, DEFAULT_SMC_COLORS } from '@/lib/smcEngine';
import { Mi007ColorConfig, DEFAULT_MI007_COLORS } from '@/lib/mi007/types';

export type SmcColorModalTab = 'SMC' | 'GOLDEN';

interface SmcColorsModalProps {
  isOpen: boolean;
  initialTab: SmcColorModalTab;
  smcColors?: Partial<SmcColorConfig>;
  mi007Colors?: Partial<Mi007ColorConfig>;
  onChangeSmcColors: (next: SmcColorConfig) => void;
  onChangeMi007Colors: (next: Mi007ColorConfig) => void;
  onClose: () => void;
}

const PALETTE_SWATCHES: string[] = [
  '#059669', '#10B981', '#089981', '#22C55E', '#0284C7', '#2563EB',
  '#38BDF8', '#06B6D4', '#DC2626', '#EF4444', '#F43F5E', '#E11D48',
  '#F97316', '#F59E0B', '#FACC15', '#EAB308', '#8B5CF6', '#A855F7',
  '#EC4899', '#14B8A6', '#64748B', '#334155', '#0F172A', '#000000',
];

const SMC_SCHEMES: { id: string; label: string; colors: SmcColorConfig }[] = [
  {
    id: 'default',
    label: 'MI-007 Institutional (Default)',
    colors: { ...DEFAULT_SMC_COLORS },
  },
  {
    id: 'classic-green-red',
    label: 'Classic Green / Red',
    colors: {
      bullStructure: '#16A34A',
      bearStructure: '#DC2626',
      bullOb: '#16A34A',
      bearOb: '#DC2626',
      bullFvg: '#22C55E',
      bearFvg: '#EF4444',
      bullSweep: '#15803D',
      bearSweep: '#B91C1C',
      pdhPdl: '#2563EB',
    },
  },
  {
    id: 'oceanic-amber',
    label: 'Oceanic Blue / Orange',
    colors: {
      bullStructure: '#2563EB',
      bearStructure: '#EA580C',
      bullOb: '#0284C7',
      bearOb: '#F97316',
      bullFvg: '#38BDF8',
      bearFvg: '#F59E0B',
      bullSweep: '#0EA5E9',
      bearSweep: '#EA580C',
      pdhPdl: '#8B5CF6',
    },
  },
  {
    id: 'cyber-violet',
    label: 'Teal / Violet Pro',
    colors: {
      bullStructure: '#0D9488',
      bearStructure: '#9333EA',
      bullOb: '#14B8A6',
      bearOb: '#A855F7',
      bullFvg: '#06B6D4',
      bearFvg: '#EC4899',
      bullSweep: '#089981',
      bearSweep: '#9333EA',
      pdhPdl: '#F59E0B',
    },
  },
  {
    id: 'monochrome',
    label: 'High-Contrast Monochrome',
    colors: {
      bullStructure: '#0F172A',
      bearStructure: '#64748B',
      bullOb: '#0F172A',
      bearOb: '#475569',
      bullFvg: '#334155',
      bearFvg: '#94A3B8',
      bullSweep: '#0F172A',
      bearSweep: '#475569',
      pdhPdl: '#000000',
    },
  },
];

const GOLDEN_SCHEMES: {
  id: string;
  label: string;
  colors: Mi007ColorConfig;
  smcColors: SmcColorConfig;
}[] = [
  {
    id: 'default',
    label: 'Golden Flow Institutional (Default)',
    colors: { ...DEFAULT_MI007_COLORS },
    smcColors: { ...DEFAULT_SMC_COLORS },
  },
  {
    id: 'gold-emerald',
    label: 'Gold & Emerald',
    colors: {
      vpPoc: '#D97706',
      vpValueArea: '#10B981',
      vpOutside: '#64748B',
      deltaBull: '#059669',
      deltaBear: '#DC2626',
      bubbleBuy: '#10B981',
      bubbleSell: '#EF4444',
      absorptionRing: '#F59E0B',
      fiboLine: '#0F172A',
    },
    smcColors: {
      bullStructure: '#059669',
      bearStructure: '#DC2626',
      bullOb: '#10B981',
      bearOb: '#DC2626',
      bullFvg: '#22C55E',
      bearFvg: '#EF4444',
      bullSweep: '#059669',
      bearSweep: '#B91C1C',
      pdhPdl: '#D97706',
    },
  },
  {
    id: 'blue-fire',
    label: 'Cobalt & Crimson',
    colors: {
      vpPoc: '#F97316',
      vpValueArea: '#2563EB',
      vpOutside: '#94A3B8',
      deltaBull: '#0284C7',
      deltaBear: '#EF4444',
      bubbleBuy: '#38BDF8',
      bubbleSell: '#F43F5E',
      absorptionRing: '#FACC15',
      fiboLine: '#1E293B',
    },
    smcColors: {
      bullStructure: '#2563EB',
      bearStructure: '#EF4444',
      bullOb: '#0284C7',
      bearOb: '#F97316',
      bullFvg: '#38BDF8',
      bearFvg: '#F43F5E',
      bullSweep: '#2563EB',
      bearSweep: '#DC2626',
      pdhPdl: '#F97316',
    },
  },
  {
    id: 'neon-violet',
    label: 'Cyber Teal & Violet',
    colors: {
      vpPoc: '#FACC15',
      vpValueArea: '#8B5CF6',
      vpOutside: '#64748B',
      deltaBull: '#06B6D4',
      deltaBear: '#EC4899',
      bubbleBuy: '#14B8A6',
      bubbleSell: '#A855F7',
      absorptionRing: '#F59E0B',
      fiboLine: '#334155',
    },
    smcColors: {
      bullStructure: '#06B6D4',
      bearStructure: '#EC4899',
      bullOb: '#14B8A6',
      bearOb: '#A855F7',
      bullFvg: '#06B6D4',
      bearFvg: '#EC4899',
      bullSweep: '#089981',
      bearSweep: '#9333EA',
      pdhPdl: '#F59E0B',
    },
  },
  {
    id: 'high-contrast',
    label: 'Minimal Monochrome + Gold POC',
    colors: {
      vpPoc: '#F59E0B',
      vpValueArea: '#334155',
      vpOutside: '#94A3B8',
      deltaBull: '#0F172A',
      deltaBear: '#64748B',
      bubbleBuy: '#0F172A',
      bubbleSell: '#64748B',
      absorptionRing: '#F59E0B',
      fiboLine: '#000000',
    },
    smcColors: {
      bullStructure: '#0F172A',
      bearStructure: '#64748B',
      bullOb: '#0F172A',
      bearOb: '#475569',
      bullFvg: '#334155',
      bearFvg: '#94A3B8',
      bullSweep: '#0F172A',
      bearSweep: '#475569',
      pdhPdl: '#F59E0B',
    },
  },
];

const SMC_ROWS: { key: keyof SmcColorConfig; label: string; hint: string }[] = [
  { key: 'bullStructure', label: 'Bullish BOS / CHoCH', hint: 'Bullish structure breaks' },
  { key: 'bearStructure', label: 'Bearish BOS / CHoCH', hint: 'Bearish structure breaks' },
  { key: 'bullOb', label: 'Demand Order Block', hint: 'Bullish OB zone & border' },
  { key: 'bearOb', label: 'Supply Order Block', hint: 'Bearish OB zone & border' },
  { key: 'bullFvg', label: 'Bullish FVG', hint: 'Bullish Fair Value Gap' },
  { key: 'bearFvg', label: 'Bearish FVG', hint: 'Bearish Fair Value Gap' },
  { key: 'bullSweep', label: 'SSL Sweep (Bull)', hint: 'Sell-side liquidity sweep' },
  { key: 'bearSweep', label: 'BSL Sweep (Bear)', hint: 'Buy-side liquidity sweep' },
  { key: 'pdhPdl', label: 'PDH / PDL Levels', hint: 'Previous day high & low' },
];

type GoldenColorStringKey = Exclude<keyof Mi007ColorConfig, 'bubbleSizeScale'>;

const GOLDEN_ROWS: { key: GoldenColorStringKey; label: string; hint: string }[] = [
  { key: 'vpPoc', label: 'POC Level & Bar', hint: 'Point of Control (Gold)' },
  { key: 'vpValueArea', label: '70% Value Area', hint: 'VA bars + VAH / VAL lines' },
  { key: 'vpOutside', label: 'Outside Value Area', hint: 'Non-VA volume histogram' },
  { key: 'deltaBull', label: 'Buy Delta Profile', hint: 'Positive delta histogram' },
  { key: 'deltaBear', label: 'Sell Delta Profile', hint: 'Negative delta histogram' },
  { key: 'bubbleBuy', label: 'Buy Vol Bubbles', hint: 'Bullish volume surge bubbles' },
  { key: 'bubbleSell', label: 'Sell Vol Bubbles', hint: 'Bearish volume surge bubbles' },
  { key: 'absorptionRing', label: 'Absorption Ring', hint: 'Passive absorption halo' },
  { key: 'fiboLine', label: 'Fibo Lines & Labels', hint: 'Retracement & extension ink' },
];

function mergeSmc(c?: Partial<SmcColorConfig>): SmcColorConfig {
  return { ...DEFAULT_SMC_COLORS, ...(c || {}) };
}

function mergeGolden(c?: Partial<Mi007ColorConfig>): Mi007ColorConfig {
  return { ...DEFAULT_MI007_COLORS, ...(c || {}) };
}

export function SmcColorsModal({
  isOpen,
  initialTab,
  smcColors,
  mi007Colors,
  onChangeSmcColors,
  onChangeMi007Colors,
  onClose,
}: SmcColorsModalProps) {
  const [mounted, setMounted] = useState(false);
  const [activeTab, setActiveTab] = useState<SmcColorModalTab>(initialTab);
  const [initSmc, setInitSmc] = useState<SmcColorConfig>(() => mergeSmc(smcColors));
  const [initGolden, setInitGolden] = useState<Mi007ColorConfig>(() => mergeGolden(mi007Colors));
  const [draftSmc, setDraftSmc] = useState<SmcColorConfig>(() => mergeSmc(smcColors));
  const [draftGolden, setDraftGolden] = useState<Mi007ColorConfig>(() => mergeGolden(mi007Colors));
  const [activePicker, setActivePicker] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (isOpen) {
      const s = mergeSmc(smcColors);
      const g = mergeGolden(mi007Colors);
      setActiveTab(initialTab);
      setInitSmc(s);
      setInitGolden(g);
      setDraftSmc(s);
      setDraftGolden(g);
      setActivePicker(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onChangeSmcColors(initSmc);
        onChangeMi007Colors(initGolden);
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, initSmc, initGolden, onChangeSmcColors, onChangeMi007Colors, onClose]);

  if (!isOpen || !mounted) return null;

  const updateSmcField = (key: keyof SmcColorConfig, hex: string) => {
    const next = { ...draftSmc, [key]: hex };
    setDraftSmc(next);
    onChangeSmcColors(next);
  };

  const updateGoldenField = (key: GoldenColorStringKey, hex: string) => {
    const next = { ...draftGolden, [key]: hex };
    setDraftGolden(next);
    onChangeMi007Colors(next);
  };

  const updateBubbleScale = (scale: number) => {
    const clamped = Math.max(0.5, Math.min(2.5, Number(scale.toFixed(2))));
    const next = { ...draftGolden, bubbleSizeScale: clamped };
    setDraftGolden(next);
    onChangeMi007Colors(next);
  };

  const handleReset = () => {
    if (activeTab === 'SMC') {
      const def = { ...DEFAULT_SMC_COLORS };
      setDraftSmc(def);
      onChangeSmcColors(def);
    } else {
      const defG = { ...DEFAULT_MI007_COLORS };
      const defS = { ...DEFAULT_SMC_COLORS };
      setDraftGolden(defG);
      setDraftSmc(defS);
      onChangeMi007Colors(defG);
      onChangeSmcColors(defS);
    }
    setActivePicker(null);
  };

  const handleCancel = () => {
    onChangeSmcColors(initSmc);
    onChangeMi007Colors(initGolden);
    onClose();
  };

  const handleOk = () => {
    onChangeSmcColors(draftSmc);
    onChangeMi007Colors(draftGolden);
    onClose();
  };

  const matchedSmcScheme =
    SMC_SCHEMES.find((s) =>
      (Object.keys(DEFAULT_SMC_COLORS) as (keyof SmcColorConfig)[]).every(
        (k) => s.colors[k].toLowerCase() === draftSmc[k].toLowerCase()
      )
    )?.id || 'custom';

  const matchedGoldenScheme =
    GOLDEN_SCHEMES.find(
      (s) =>
        GOLDEN_ROWS.every(
          (r) => (s.colors[r.key] || '').toLowerCase() === (draftGolden[r.key] || '').toLowerCase()
        ) &&
        (Object.keys(DEFAULT_SMC_COLORS) as (keyof SmcColorConfig)[]).every(
          (k) => s.smcColors[k].toLowerCase() === draftSmc[k].toLowerCase()
        )
    )?.id || 'custom';

  const previewBubbleScale = Math.max(0.5, Math.min(2.5, draftGolden.bubbleSizeScale ?? 1.0));

  const modalContent = (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/55 backdrop-blur-[2px] p-3"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) handleCancel();
      }}
    >
      <div
        className="w-full max-w-[680px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F19] shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header with SMC / Golden Flow SMC Switcher Tabs */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/70 gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 shrink-0">
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="13.5" cy="6.5" r=".5" fill="currentColor" />
                <circle cx="17.5" cy="10.5" r=".5" fill="currentColor" />
                <circle cx="8.5" cy="7.5" r=".5" fill="currentColor" />
                <circle cx="6.5" cy="12.5" r=".5" fill="currentColor" />
                <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z" />
              </svg>
            </span>
            <h2 className="text-xs sm:text-sm font-bold tracking-tight truncate">
              MI-007 Overlay Colors
            </h2>
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('SMC');
                  setActivePicker(null);
                }}
                className={`px-2.5 py-0.5 rounded-md transition-colors cursor-pointer ${
                  activeTab === 'SMC'
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                MI-007 SMC
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('GOLDEN');
                  setActivePicker(null);
                }}
                className={`px-2.5 py-0.5 rounded-md transition-colors cursor-pointer ${
                  activeTab === 'GOLDEN'
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Golden Flow SMC
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCancel}
            title="Close (Esc)"
            className="w-7 h-7 rounded-md flex items-center justify-center text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors cursor-pointer text-sm shrink-0"
          >
            ✕
          </button>
        </div>

        {/* Body: MT4 2-Column Layout */}
        <div className="grid grid-cols-1 md:grid-cols-[276px_1fr] gap-4 p-4">
          {/* Left Column: Live Visual Overlay Preview */}
          <div className="flex flex-col gap-2.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {activeTab === 'SMC' ? 'Live SMC Preview' : 'Live Golden Flow Preview'}
            </div>

            <div className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white overflow-hidden shadow-inner">
              {activeTab === 'SMC' ? (
                <svg viewBox="0 0 260 210" className="w-full h-[215px] block select-none">
                  <rect x="0" y="0" width="260" height="210" fill="#FFFFFF" />
                  {/* Subtle grid */}
                  {[42, 84, 126, 168].map((y) => (
                    <line key={y} x1="0" y1={y} x2="260" y2={y} stroke="#E2E8F0" strokeDasharray="2 3" />
                  ))}

                  {/* PDH Line */}
                  <line x1="10" y1="24" x2="248" y2="24" stroke={draftSmc.pdhPdl} strokeWidth="1.3" strokeDasharray="5 3" />
                  <text x="14" y="20" fill={draftSmc.pdhPdl} fontSize="8" fontWeight="bold" fontFamily="monospace">
                    PDH
                  </text>

                  {/* Supply OB Zone */}
                  <rect x="135" y="34" width="110" height="22" fill={draftSmc.bearOb} fillOpacity="0.14" stroke={draftSmc.bearOb} strokeWidth="1.1" />
                  <text x="140" y="48" fill={draftSmc.bearOb} fontSize="7.5" fontWeight="bold" fontFamily="monospace">
                    -OB SUPPLY
                  </text>

                  {/* Bearish FVG */}
                  <rect x="155" y="64" width="88" height="18" fill={draftSmc.bearFvg} fillOpacity="0.14" stroke={draftSmc.bearFvg} strokeWidth="1" />
                  <text x="160" y="76" fill={draftSmc.bearFvg} fontSize="7.5" fontWeight="bold" fontFamily="monospace">
                    -FVG
                  </text>

                  {/* Bullish BOS Line + Badge */}
                  <line x1="36" y1="96" x2="128" y2="96" stroke={draftSmc.bullStructure} strokeWidth="1.4" />
                  <rect x="66" y="89" width="32" height="13" rx="2" fill={draftSmc.bullStructure} />
                  <text x="82" y="98" textAnchor="middle" fill="#FFFFFF" fontSize="7.5" fontWeight="bold" fontFamily="monospace">
                    +BOS
                  </text>

                  {/* Bearish CHoCH Line + Badge */}
                  <line x1="145" y1="112" x2="236" y2="112" stroke={draftSmc.bearStructure} strokeWidth="1.4" />
                  <rect x="170" y="105" width="40" height="13" rx="2" fill={draftSmc.bearStructure} />
                  <text x="190" y="114" textAnchor="middle" fill="#FFFFFF" fontSize="7.5" fontWeight="bold" fontFamily="monospace">
                    -CHoCH
                  </text>

                  {/* Bullish FVG */}
                  <rect x="28" y="128" width="96" height="18" fill={draftSmc.bullFvg} fillOpacity="0.15" stroke={draftSmc.bullFvg} strokeWidth="1" />
                  <text x="33" y="140" fill={draftSmc.bullFvg} fontSize="7.5" fontWeight="bold" fontFamily="monospace">
                    +FVG
                  </text>

                  {/* Demand OB Zone */}
                  <rect x="18" y="156" width="118" height="22" fill={draftSmc.bullOb} fillOpacity="0.14" stroke={draftSmc.bullOb} strokeWidth="1.1" />
                  <text x="23" y="170" fill={draftSmc.bullOb} fontSize="7.5" fontWeight="bold" fontFamily="monospace">
                    +OB DEMAND
                  </text>

                  {/* SSL & BSL Sweep Badges */}
                  <rect x="26" y="185" width="30" height="12" rx="2" fill={draftSmc.bullSweep} />
                  <text x="41" y="194" textAnchor="middle" fill="#FFFFFF" fontSize="7" fontWeight="bold" fontFamily="monospace">
                    SSL ▲
                  </text>
                  <rect x="194" y="10" width="32" height="12" rx="2" fill={draftSmc.bearSweep} />
                  <text x="210" y="19" textAnchor="middle" fill="#FFFFFF" fontSize="7" fontWeight="bold" fontFamily="monospace">
                    BSL ▼
                  </text>
                </svg>
              ) : (
                <svg viewBox="0 0 260 210" className="w-full h-[215px] block select-none">
                  <rect x="0" y="0" width="260" height="210" fill="#FFFFFF" />

                  {/* Split Spine (Delta Left | Vol Pro Right) */}
                  <line x1="36" y1="14" x2="36" y2="196" stroke="#CBD5E1" strokeWidth="1" />

                  {/* Volume Profile & Delta Bars */}
                  {[
                    { y: 24, v: 22, d: 10, inVa: false, poc: false, buy: false },
                    { y: 40, v: 34, d: 14, inVa: true, poc: false, buy: false },
                    { y: 56, v: 46, d: 22, inVa: true, poc: false, buy: true },
                    { y: 72, v: 58, d: 28, inVa: true, poc: true, buy: true },
                    { y: 88, v: 48, d: 18, inVa: true, poc: false, buy: true },
                    { y: 104, v: 40, d: 20, inVa: true, poc: false, buy: false },
                    { y: 120, v: 32, d: 16, inVa: true, poc: false, buy: true },
                    { y: 136, v: 24, d: 12, inVa: false, poc: false, buy: false },
                    { y: 152, v: 18, d: 10, inVa: false, poc: false, buy: true },
                    { y: 168, v: 14, d: 8, inVa: false, poc: false, buy: false },
                  ].map((b, i) => (
                    <g key={i}>
                      {/* Volume bar right of spine */}
                      <rect
                        x="36"
                        y={b.y}
                        width={b.v}
                        height="12"
                        fill={b.poc ? draftGolden.vpPoc : b.inVa ? draftGolden.vpValueArea : draftGolden.vpOutside}
                        fillOpacity={b.poc ? 0.95 : b.inVa ? 0.72 : 0.35}
                      />
                      {/* Delta bar left of spine */}
                      <rect
                        x={36 - b.d}
                        y={b.y}
                        width={b.d}
                        height="12"
                        fill={b.buy ? draftGolden.deltaBull : draftGolden.deltaBear}
                        fillOpacity="0.78"
                      />
                    </g>
                  ))}

                  {/* POC, VAH, VAL Horizontal Lines */}
                  <line x1="6" y1="44" x2="215" y2="44" stroke={draftGolden.vpValueArea} strokeWidth="1" strokeDasharray="4 3" />
                  <line x1="6" y1="78" x2="245" y2="78" stroke={draftGolden.vpPoc} strokeWidth="1.8" />
                  <line x1="6" y1="130" x2="215" y2="130" stroke={draftGolden.vpValueArea} strokeWidth="1" strokeDasharray="4 3" />

                  {/* POC Badge */}
                  <rect x="8" y="71" width="32" height="13" rx="2" fill={draftGolden.vpPoc} />
                  <text x="24" y="80" textAnchor="middle" fill="#0F172A" fontSize="7.5" fontWeight="bold" fontFamily="monospace">
                    POC
                  </text>

                  {/* Fibo Retracement Lines */}
                  {[
                    { y: 28, lbl: '0.00' },
                    { y: 98, lbl: '0.50' },
                    { y: 120, lbl: '0.618' },
                    { y: 146, lbl: '0.786' },
                    { y: 180, lbl: '1.00' },
                  ].map((f) => (
                    <g key={f.lbl}>
                      <line
                        x1="108"
                        y1={f.y}
                        x2="252"
                        y2={f.y}
                        stroke={draftGolden.fiboLine}
                        strokeWidth={f.lbl === '0.618' || f.lbl === '0.50' ? '1.8' : '1.2'}
                        strokeOpacity="0.82"
                      />
                      <text x="250" y={f.y - 3} textAnchor="end" fill={draftGolden.fiboLine} fontSize="7.5" fontWeight="bold" fontFamily="monospace">
                        {f.lbl}
                      </text>
                    </g>
                  ))}

                  {/* SMC Overlay Preview inside Golden Flow (+OB, -OB, +BOS) */}
                  <rect x="112" y="34" width="96" height="15" fill={draftSmc.bearOb} fillOpacity="0.14" stroke={draftSmc.bearOb} strokeWidth="1" />
                  <text x="116" y="44" fill={draftSmc.bearOb} fontSize="6.5" fontWeight="bold" fontFamily="monospace">-OB</text>

                  <line x1="112" y1="86" x2="188" y2="86" stroke={draftSmc.bullStructure} strokeWidth="1.2" />
                  <rect x="136" y="80" width="28" height="11" rx="2" fill={draftSmc.bullStructure} />
                  <text x="150" y="88" textAnchor="middle" fill="#FFFFFF" fontSize="6.5" fontWeight="bold" fontFamily="monospace">+BOS</text>

                  <rect x="112" y="154" width="96" height="15" fill={draftSmc.bullOb} fillOpacity="0.14" stroke={draftSmc.bullOb} strokeWidth="1" />
                  <text x="116" y="164" fill={draftSmc.bullOb} fontSize="6.5" fontWeight="bold" fontFamily="monospace">+OB</text>

                  {/* Order Flow Volume Bubbles + Absorption Ring */}
                  <circle cx="136" cy="144" r={Math.min(18, 10 * previewBubbleScale)} fill={draftGolden.bubbleBuy} fillOpacity="0.40" stroke={draftGolden.absorptionRing} strokeWidth="2.2" />
                  <circle cx="174" cy="96" r={Math.min(15, 8 * previewBubbleScale)} fill={draftGolden.bubbleBuy} fillOpacity="0.40" stroke={draftGolden.bubbleBuy} strokeWidth="1.3" />
                  <circle cx="204" cy="54" r={Math.min(17, 9 * previewBubbleScale)} fill={draftGolden.bubbleSell} fillOpacity="0.42" stroke={draftGolden.absorptionRing} strokeWidth="2.2" />
                </svg>
              )}
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-2.5">
              <p className="text-[10px] leading-relaxed text-slate-500 dark:text-slate-400">
                All color changes preview live on your chart. Click <strong>OK</strong> to save, <strong>Reset</strong> for MI-007 defaults, or <strong>Cancel</strong> to revert.
              </p>
            </div>
          </div>

          {/* Right Column: Scheme Presets + Individual Color Rows */}
          <div className="flex flex-col gap-3 min-w-0">
            {/* Scheme Preset Selector */}
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
              <label
                htmlFor="mi007-overlay-scheme"
                className="text-xs font-bold text-slate-700 dark:text-slate-200 shrink-0"
              >
                Color Scheme:
              </label>
              {activeTab === 'SMC' ? (
                <select
                  id="mi007-overlay-scheme"
                  value={matchedSmcScheme}
                  onChange={(e) => {
                    const preset = SMC_SCHEMES.find((s) => s.id === e.target.value);
                    if (preset) {
                      setDraftSmc({ ...preset.colors });
                      onChangeSmcColors({ ...preset.colors });
                    }
                  }}
                  className="flex-1 max-w-[225px] h-7 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:border-emerald-500 cursor-pointer"
                >
                  {matchedSmcScheme === 'custom' && <option value="custom">Custom Scheme</option>}
                  {SMC_SCHEMES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              ) : (
                <select
                  id="mi007-overlay-scheme"
                  value={matchedGoldenScheme}
                  onChange={(e) => {
                    const preset = GOLDEN_SCHEMES.find((s) => s.id === e.target.value);
                    if (preset) {
                      const nextGolden = { ...preset.colors, bubbleSizeScale: previewBubbleScale };
                      setDraftGolden(nextGolden);
                      setDraftSmc({ ...preset.smcColors });
                      onChangeMi007Colors(nextGolden);
                      onChangeSmcColors({ ...preset.smcColors });
                    }
                  }}
                  className="flex-1 max-w-[225px] h-7 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:border-emerald-500 cursor-pointer"
                >
                  {matchedGoldenScheme === 'custom' && <option value="custom">Custom Scheme</option>}
                  {GOLDEN_SCHEMES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Color Rows */}
            <div className="space-y-1.5 max-h-[295px] overflow-y-auto pr-0.5">
              {(() => {
                const renderColorRow = (
                  group: 'SMC' | 'GOLDEN',
                  row: { key: string; label: string; hint: string }
                ) => {
                  const value =
                    group === 'SMC'
                      ? draftSmc[row.key as keyof SmcColorConfig]
                      : draftGolden[row.key as GoldenColorStringKey];
                  const pickerId = `${activeTab}:${group}:${row.key}`;
                  const isOpenPalette = activePicker === pickerId;

                  const onPick = (hex: string) => {
                    if (group === 'SMC') {
                      updateSmcField(row.key as keyof SmcColorConfig, hex);
                    } else {
                      updateGoldenField(row.key as GoldenColorStringKey, hex);
                    }
                  };

                  return (
                    <div
                      key={pickerId}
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
                          onClick={() => setActivePicker(isOpenPalette ? null : pickerId)}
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

                      {isOpenPalette && (
                        <div className="mt-2 pt-2 border-t border-slate-200/70 dark:border-slate-800 space-y-2">
                          <div className="grid grid-cols-8 gap-1.5">
                            {PALETTE_SWATCHES.map((hex) => {
                              const selected = value.toLowerCase() === hex.toLowerCase();
                              return (
                                <button
                                  key={hex}
                                  type="button"
                                  title={hex}
                                  onClick={() => onPick(hex)}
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
                                onChange={(e) => onPick(e.target.value)}
                                className="w-4 h-4 border-0 bg-transparent p-0 cursor-pointer"
                              />
                            </label>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                };

                if (activeTab === 'SMC') {
                  return SMC_ROWS.map((row) => renderColorRow('SMC', row));
                }

                return (
                  <>
                    <div className="px-1 pt-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      Vol Pro, Bubbles &amp; Fibo
                    </div>
                    {/* Volume Bubble Size Slider */}
                    <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/40 px-2.5 py-2 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 leading-tight">
                            Vol Bubble Size
                          </div>
                          <div className="text-[10px] text-slate-400 dark:text-slate-500 leading-tight">
                            Scale volume surge bubbles (50% – 250%)
                          </div>
                        </div>
                        <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                          {Math.round(previewBubbleScale * 100)}%
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-mono text-slate-400">S</span>
                        <input
                          type="range"
                          min={0.5}
                          max={2.5}
                          step={0.1}
                          value={previewBubbleScale}
                          onChange={(e) => updateBubbleScale(parseFloat(e.target.value))}
                          className="flex-1 h-1.5 accent-emerald-600 cursor-pointer"
                        />
                        <span className="text-[10px] font-mono text-slate-400">XL</span>
                      </div>
                    </div>
                    {GOLDEN_ROWS.map((row) => renderColorRow('GOLDEN', row))}
                    <div className="px-1 pt-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 border-t border-slate-100 dark:border-slate-800">
                      SMC Layers (BOS · OB · FVG · Sweeps)
                    </div>
                    {SMC_ROWS.map((row) => renderColorRow('SMC', row))}
                  </>
                );
              })()}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/70">
          <button
            type="button"
            onClick={handleReset}
            className="h-8 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            Reset {activeTab === 'SMC' ? 'SMC' : 'Golden Flow'}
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
