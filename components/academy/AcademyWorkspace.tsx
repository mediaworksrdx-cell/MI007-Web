'use client';

import React, { useState } from 'react';
import {
  TrainingModule,
  ACADEMY_MODULES_BY_MARKET,
  MarketCode,
} from '@/lib/academy/academyData';
import { useMarket } from '@/lib/marketContext';
import { useLanguage } from '@/lib/i18n/languageContext';
import { CurriculumTabView } from './CurriculumTabView';
import { AskMentorTabView } from './AskMentorTabView';
import { ModuleDetailModal } from './ModuleDetailModal';

export function AcademyWorkspace() {
  const { market } = useMarket();
  const { t } = useLanguage();
  const [selectedTab, setSelectedTab] = useState<'LIBRARY' | 'MENTOR'>('LIBRARY');
  const [selectedModule, setSelectedModule] = useState<TrainingModule | null>(null);
  const [mentorQuery, setMentorQuery] = useState<string | undefined>(undefined);

  // Map market context to MarketCode
  const activeMarketCode: MarketCode =
    market === 'INDIA' ? 'IN' : market === 'UAE' ? 'UAE' : 'US';

  const modules = ACADEMY_MODULES_BY_MARKET[activeMarketCode] ?? ACADEMY_MODULES_BY_MARKET.IN;

  const handleAskMentor = (query: string) => {
    setMentorQuery(query);
    setSelectedTab('MENTOR');
    setSelectedModule(null);
  };

  return (
    <div className="space-y-7">
      {/* Tab Selector Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--theme-card-border)] pb-3.5">
        <div className="flex items-center gap-1.5 font-sans text-[13px] font-medium">
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              setSelectedTab('LIBRARY');
            }}
            className={`px-4 py-1.5 rounded-md transition-colors cursor-pointer ${
              selectedTab === 'LIBRARY'
                ? 'inst-primary-btn font-semibold'
                : 'border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] opacity-80 hover:opacity-100'
            }`}
          >
            {t('acad.learningLibrary')}
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              setSelectedTab('MENTOR');
            }}
            className={`px-4 py-1.5 rounded-md transition-colors cursor-pointer flex items-center gap-2 ${
              selectedTab === 'MENTOR'
                ? 'inst-primary-btn font-semibold'
                : 'border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] opacity-80 hover:opacity-100'
            }`}
          >
            <span>{t('acad.askMentor')}</span>
          </button>
        </div>
      </div>

      {/* Primary Tab Content (preserve DOM elements to prevent layout jumps and maintain chat state) */}
      <div className={selectedTab === 'LIBRARY' ? 'block' : 'hidden'}>
        <CurriculumTabView
          modules={modules}
          activeMarket={activeMarketCode}
          onSelectModule={mod => setSelectedModule(mod)}
        />
      </div>

      <div className={selectedTab === 'MENTOR' ? 'block' : 'hidden'}>
        <AskMentorTabView initialQuery={mentorQuery} />
      </div>

      {/* Module Detail Overlay Modal */}
      {selectedModule && (
        <ModuleDetailModal
          module={selectedModule}
          onClose={() => setSelectedModule(null)}
          onAskMentor={handleAskMentor}
        />
      )}
    </div>
  );
}
