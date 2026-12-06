'use client';

import { motion, useInView } from 'framer-motion';
import { useRef, useState } from 'react';
import { Icon3D, Icon3DName } from '@/components/ui/Icon3D';
import { useLanguage, type TranslationKey } from '@/lib/i18n/languageContext';

const engines: {
  id: string;
  titleKey: TranslationKey;
  icon3d: Icon3DName;
  color: string;
  descKey: TranslationKey;
}[] = [
  { id: '01', titleKey: 'home.eng1Title', icon3d: 'pattern', color: '#00FF88', descKey: 'home.eng1Desc' },
  { id: '02', titleKey: 'home.eng2Title', icon3d: 'chart', color: '#00E5FF', descKey: 'home.eng2Desc' },
  { id: '03', titleKey: 'home.eng3Title', icon3d: 'trend', color: '#FFD600', descKey: 'home.eng3Desc' },
  { id: '04', titleKey: 'home.eng4Title', icon3d: 'footprint', color: '#B388FF', descKey: 'home.eng4Desc' },
  { id: '05', titleKey: 'home.eng5Title', icon3d: 'support', color: '#00FF88', descKey: 'home.eng5Desc' },
  { id: '06', titleKey: 'home.eng6Title', icon3d: 'microstructure', color: '#00E5FF', descKey: 'home.eng6Desc' },
  { id: '07', titleKey: 'home.eng7Title', icon3d: 'scale', color: '#FFD600', descKey: 'home.eng7Desc' },
  { id: '08', titleKey: 'home.eng8Title', icon3d: 'risk', color: '#FF5252', descKey: 'home.eng8Desc' },
];

export default function CapabilitiesSection() {
  const { t } = useLanguage();
  const containerRef = useRef<HTMLDivElement>(null);
  const isInView = useInView(containerRef, { once: true, margin: '-100px' });
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  return (
    <section
      ref={containerRef}
      id="intelligence-engine"
      className="relative min-h-screen bg-transparent z-10 py-28 flex flex-col justify-center overflow-hidden"
    >
      <div className="max-w-6xl mx-auto px-6 w-full">
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: 25 }}
          animate={isInView ? { opacity: 1, y: 0 } : {}}
          transition={{ duration: 0.8 }}
          className="text-center mb-10"
        >
          <div className="inline-flex items-center gap-2 px-3 sm:px-3.5 py-1 rounded-full border page-section-pill mb-3 shadow-xs max-w-full">
            <span className="w-2 h-2 rounded-full bg-emerald-600 animate-pulse shrink-0" />
            <span className="mono text-[10.5px] xs:text-[12px] sm:text-[13px] tracking-[0.14em] xs:tracking-[0.18em] sm:tracking-[0.25em] uppercase font-black page-section-pill-text truncate">
              04 // MARKET INTELLIGENCE - 007 ENGINES
            </span>
          </div>

          <h2 className="text-3xl sm:text-4xl md:text-5xl font-black tracking-tight mb-3 page-heading">
            {t('home.enginesTitlePrefix')} <span className="text-transparent bg-clip-text bg-gradient-to-r from-amber-600 via-emerald-600 to-teal-700">{t('home.enginesTitleAccent')}</span>
          </h2>
          <p className="text-[17px] sm:text-[19px] font-medium max-w-xl mx-auto leading-relaxed page-subtitle">
            <strong className="font-bold text-[var(--theme-card-text)]">{t('nav.tagline')}.</strong> {t('home.enginesSubtitle')}
          </p>
        </motion.div>

        {/* 8 Engine Modular Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {engines.map((eng, idx) => (
            <motion.div
              key={eng.id}
              initial={{ opacity: 0, y: 25 }}
              animate={isInView ? { opacity: 1, y: 0 } : {}}
              transition={{ delay: idx * 0.05, duration: 0.5 }}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              onMouseMove={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                e.currentTarget.style.setProperty('--spot-x', `${e.clientX - rect.left}px`);
                e.currentTarget.style.setProperty('--spot-y', `${e.clientY - rect.top}px`);
              }}
              className="p-5 rounded-2xl border engine-card mi-spotlight-card flex flex-col justify-between hover:shadow-md transition-all duration-300 relative group overflow-hidden shadow-xs"
              style={{
                boxShadow: hoveredIdx === idx ? `0 0 25px ${eng.color}25` : undefined,
                ['--spot-color' as string]: `${eng.color}24`,
              }}
            >
              <div>
                <div className="flex items-center justify-between mb-3.5">
                  <span className="mono text-[13px] font-black engine-mod-id">MOD // {eng.id}</span>
                  <Icon3D name={eng.icon3d} size="sm" glowColor={`${eng.color}40`} />
                </div>
                <h3 className="text-[17px] font-bold mb-2 tracking-wide font-sans engine-card-title">
                  {t(eng.titleKey)}
                </h3>
                <p className="text-[14px] font-medium leading-relaxed font-sans engine-card-desc">
                  {t(eng.descKey)}
                </p>
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}
