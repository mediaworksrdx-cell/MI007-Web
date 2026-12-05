'use client';

import React from 'react';
import { TrainingModule, MarketCode } from '@/lib/academy/academyData';

interface CurriculumTabProps {
  modules: TrainingModule[];
  activeMarket: MarketCode;
  onSelectModule: (module: TrainingModule) => void;
}

export function CurriculumTabView({
  activeMarket,
}: CurriculumTabProps) {
  return (
    <div className="rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] p-10 sm:p-14 text-center shadow-sm">
      <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-amber-500/40 bg-amber-500/10 text-amber-500 mono text-[11px] font-black uppercase tracking-widest mb-4">
        <span>Coming Soon</span>
      </div>
      <h3 className="text-xl sm:text-2xl font-black text-[var(--theme-card-text)] tracking-tight">
        Learning Library ({activeMarket})
      </h3>
      <p className="mt-2.5 max-w-lg mx-auto text-sm text-[var(--theme-card-text-muted)] leading-relaxed">
        Interactive courses, order-book simulations, and institutional playbooks are currently under preparation. Use <span className="font-bold text-emerald-500">Ask Aarka Mentor</span> in the meantime for live Q&amp;A.
      </p>
    </div>
  );
}
