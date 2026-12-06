'use client';

import Image from 'next/image';
import { Falcon3DLogo } from '@/components/3d/logos/Falcon3DLogo';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { useMarket } from '@/lib/marketContext';
import { Icon3D, Icon3DName } from '@/components/ui/Icon3D';
import { useLanguage, type TranslationKey } from '@/lib/i18n/languageContext';

const WHAT_WE_DO: {
  imageSrc?: string;
  icon3d?: Icon3DName;
  glowColor: string;
  titleKey: TranslationKey;
  tagKey: TranslationKey;
  descKey: TranslationKey;
}[] = [
  {
    imageSrc: '/images/icons/global_coverage_3d.jpg',
    icon3d: 'globe',
    glowColor: 'rgba(6, 182, 212, 0.45)',
    titleKey: 'about.wwd1Title',
    tagKey: 'about.wwd1Tag',
    descKey: 'about.wwd1Desc',
  },
  {
    imageSrc: '/images/icons/ai_analytics_3d.jpg',
    icon3d: 'robot',
    glowColor: 'rgba(16, 185, 129, 0.45)',
    titleKey: 'about.wwd2Title',
    tagKey: 'about.wwd2Tag',
    descKey: 'about.wwd2Desc',
  },
];

const MI_EDGE: {
  icon3d: Icon3DName;
  glowColor: string;
  title: string;
  tag: string;
  desc: string;
}[] = [
  {
    icon3d: 'shield',
    glowColor: 'rgba(16, 185, 129, 0.4)',
    title: 'Battle-Tested DNA',
    tag: 'Decades of Lineage',
    desc: 'Built on understanding of decades of institutional trading, risk management, and quantitative strategy.',
  },
  {
    icon3d: 'globe',
    glowColor: 'rgba(2, 132, 199, 0.4)',
    title: 'Global Markets Presence',
    tag: 'Cross-Border Feed',
    desc: 'Instant, AI-driven cross-border intelligence across major financial hubs.',
  },
  {
    icon3d: 'lightning',
    glowColor: 'rgba(245, 158, 11, 0.4)',
    title: 'Unfair Advantage',
    tag: 'Alpha Detection',
    desc: 'High-precision algorithmic insights that detect alpha before the markets wake up.',
  },
  {
    icon3d: 'clock',
    glowColor: 'rgba(249, 115, 22, 0.4)',
    title: 'High-Speed Scalping',
    tag: 'Sub-Minute Routing',
    desc: 'Sub-minute liquidity routing and immediate order-book anomaly detection.',
  },
  {
    icon3d: 'chart',
    glowColor: 'rgba(16, 185, 129, 0.4)',
    title: 'Intraday Momentum',
    tag: 'Volatility Breakouts',
    desc: 'Real-time volume spikes and volatility breakouts across both execution time zones.',
  },
  {
    icon3d: 'wave',
    glowColor: 'rgba(59, 130, 246, 0.4)',
    title: 'Swing Trading',
    tag: 'Macro ML Forecasts',
    desc: 'Multi-day trend predictions driven by macro sentiment shifts and machine learning.',
  },
  {
    icon3d: 'target',
    glowColor: 'rgba(244, 63, 94, 0.4)',
    title: 'Options Architecture',
    tag: 'Derivatives & IV',
    desc: 'Advanced implied volatility analytics, unusual options activity tracking, and dynamic spread modelling.',
  },
  {
    icon3d: 'diamond',
    glowColor: 'rgba(56, 189, 248, 0.4)',
    title: 'Long-Term Alpha',
    tag: 'Algorithmic Screener',
    desc: 'Algorithmic fundamental screening to identify deeply mispriced, high-growth equity assets.',
  },
];

const REGIONS = [
  {
    flag: '🇺🇸',
    name: 'USA — NYSE / NASDAQ',
    city: 'New York, USA',
    description: 'Direct optical connectivity to Wall Street’s financial infrastructure, delivering institutional-grade market microstructure intelligence across US equities, major indices, equity derivatives, forex, commodities, and cryptocurrencies.',
    instruments: 'S&P 500, NASDAQ 100, DOW JONES, NVDA, AAPL, MSFT, TSLA, AMZN',
  },
  {
    flag: '🇮🇳',
    name: 'India — NSE / BSE (HQ)',
    city: 'Chennai, Tamil Nadu',
    description: 'Comprehensive coverage of India’s financial markets through the NSE and BSE, spanning NIFTY 50, BANK NIFTY, NIFTY Midcap 150, sectoral indices, and the full range of F&O instruments—all supported by our global engineering headquarters in Chennai.',
    instruments: 'NIFTY 50, BANK NIFTY, SENSEX, NIFTY IT, NIFTY PHARMA, NIFTY AUTO',
  },
  {
    flag: '🇦🇪',
    name: 'UAE — DFM / ADX',
    city: 'Dubai, UAE',
    description: 'Comprehensive coverage of the Dubai Financial Market (DFM) and Abu Dhabi Securities Exchange (ADX), including GCC blue chips and DIFC-listed instruments.',
    instruments: 'DFMGI, ADXGI, EMAAR, FAB, DEWA, ALDAR, ETISALAT',
  },
];

const DISCLAIMER_TERMS = [
  {
    number: '01',
    title: 'For Informational & Study Purposes Only',
    text: 'MI - 007 (a brand of Synthetix Analytics) is a technology platform provided strictly for general informational and study purposes. The information, reports, and AI-generated insights provided do not constitute investment, legal, tax, or accounting advice. MI - 007 is not a licensed securities dealer, broker, investment adviser, or financial service provider. We strongly urge you to consult with a licensed financial professional before making any investment decisions.',
  },
  {
    number: '02',
    title: 'No Recommendations or Endorsements',
    text: 'Nothing provided by this service represents a recommendation to buy, sell, or hold any stock or financial instrument. The data and AI-generated inputs are indicative only and do not necessarily reflect the views of Synthetix Analytics or its employees.',
  },
  {
    number: '03',
    title: 'Data Accuracy & AI Limitations',
    text: 'Our reports and website inputs are generated by modern artificial intelligence tools using data from third-party suppliers. This information has not been independently verified. Please note that data may be delayed, may not be real-time, and is subject to the reporting cycles (quarterly/annual) of the respective companies. All information is provided "AS IS," and we do not guarantee its accuracy, completeness, or reliability.',
  },
  {
    number: '04',
    title: 'Assumption of Risk & Liability',
    text: 'Trading and investing involve significant risk. You alone assume sole responsibility for any investment decisions and their outcomes. Neither Synthetix Analytics, nor its affiliates, officers, or service providers, shall be held liable for any financial loss or results occurring from the use of our information.',
  },
  {
    number: '05',
    title: 'Intellectual Property',
    text: 'All content, charts, and data reports are the intellectual property of Synthetix Analytics or its providers. This information is for your personal use only. It is strictly prohibited to reproduce, publish, modify, or distribute this data without our explicit prior written permission.',
  },
];

export default function AboutPage() {
  const { market, setMarket } = useMarket();
  const { t } = useLanguage();

  return (
    <>
      <Navbar market={market} onMarketChange={setMarket} />

      <main className="min-h-screen pt-[88px] relative z-10 bg-transparent">
        {/* ── Hero ── */}
        <section className="py-20 lg:py-24">
          <div className="mx-auto max-w-4xl px-6 text-center">
            {/* Tech Platform / Study Notice Pill */}
            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full border page-section-pill mb-3 shadow-xs">
              <span className="w-2 h-2 rounded-full bg-emerald-600 animate-pulse" />
              <span className="mono text-[13px] tracking-[0.25em] uppercase font-black page-section-pill-text">
                {t('about.pill')}
              </span>
            </div>
            
            <h1 className="text-xl xs:text-2xl sm:text-3xl md:text-4xl font-black tracking-tight mb-4 page-heading flex flex-col items-center justify-center gap-1">
              <span>{t('about.welcomeTo')}</span>
              <span className="whitespace-nowrap font-black tracking-[0.06em] uppercase brand-title-dark text-[18px] xs:text-[21px] sm:text-2xl md:text-3xl">
                MARKET INTELLIGENCE - 007
              </span>
            </h1>

            <p className="text-[17px] sm:text-[19px] max-w-2xl mx-auto leading-relaxed font-medium page-subtitle mb-4">
              {t('about.heroSub1')}
            </p>

            <p className="text-[15px] sm:text-[16px] max-w-2xl mx-auto leading-relaxed font-normal page-subtitle mb-8 opacity-90">
              {t('about.heroSub2')}
            </p>

            {/* Informational & Risk Disclaimer Banner */}
            <div className="mx-auto max-w-2xl rounded-2xl border inst-card p-4 shadow-md text-left flex items-start gap-3.5">
              <Icon3D name="info" size="sm" glowColor="rgba(2, 132, 199, 0.4)" />
              <p className="text-xs sm:text-[13px] inst-card-text leading-relaxed font-medium">
                <strong className="font-bold text-[var(--theme-card-text)]">{t('about.importantNotice')}</strong> {t('about.noticeText')}
              </p>
            </div>
          </div>
        </section>

        {/* ── Who We Are ── */}
        <section className="mx-auto max-w-5xl px-6 py-20">
          <div className="rounded-3xl border-2 inst-card p-8 sm:p-12 shadow-xl relative overflow-hidden">
            <div className="relative z-10 max-w-3xl">
              <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full border page-section-pill mb-4 shadow-xs">
                <span className="w-2 h-2 rounded-full bg-cyan-500 animate-pulse" />
                <span className="mono text-[13px] tracking-[0.25em] uppercase font-black page-section-pill-text">
                  {t('about.genesisPill')}
                </span>
              </div>
              <h2 className="text-3xl sm:text-4xl md:text-5xl font-black tracking-tight mb-2 inst-card-text">
                {t('about.whoWeAre')}
              </h2>
              <div className="text-[15px] sm:text-[17px] font-bold text-[var(--theme-card-text)] mb-4 tracking-wide">
                {t('nav.tagline')}
              </div>
              <p className="text-[17px] sm:text-[19px] leading-relaxed font-medium inst-card-text mb-4 opacity-95">
                {t('about.whoP1')}
              </p>
              <p className="text-[15px] sm:text-[16px] leading-relaxed font-normal inst-card-text-muted mb-4">
                {t('about.whoP2')}
              </p>
              <p className="text-[16px] sm:text-[17px] text-[var(--theme-card-text)] font-bold leading-relaxed">
                {t('about.whoP3')}
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 sm:grid-cols-3 gap-4 pt-8 border-t border-[var(--theme-card-border)]">
              <div className="p-4 rounded-2xl border inst-subcard shadow-xs">
                <div className="mono text-2xl sm:text-3xl font-black inst-card-text">{t('about.stat1Title')}</div>
                <div className="text-xs inst-card-text-muted font-bold uppercase tracking-wider mt-1">{t('about.stat1Sub')}</div>
              </div>
              <div className="p-4 rounded-2xl border inst-subcard shadow-xs">
                <div className="mono text-2xl sm:text-3xl font-black text-[var(--theme-card-text)]">{t('about.stat2Title')}</div>
                <div className="text-xs inst-card-text-muted font-bold uppercase tracking-wider mt-1">{t('about.stat2Sub')}</div>
              </div>
              <div className="p-4 rounded-2xl border inst-subcard shadow-xs">
                <div className="mono text-2xl sm:text-3xl font-black text-sky-400">{t('about.stat3Title')}</div>
                <div className="text-xs inst-card-text-muted font-bold uppercase tracking-wider mt-1">{t('about.stat3Sub')}</div>
              </div>
            </div>
          </div>
        </section>

        {/* ── What We Do ── */}
        <section className="mx-auto max-w-6xl px-6 py-20">
          <div className="mb-12 text-center max-w-3xl mx-auto">
            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full border page-section-pill mb-3 shadow-xs">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span className="mono text-[13px] tracking-[0.25em] uppercase font-black page-section-pill-text">
                {t('about.whatWeDoPill')}
              </span>
            </div>
            <h2 className="text-3xl sm:text-4xl md:text-5xl font-black tracking-tight mb-3 page-heading">{t('about.whatWeDo')}</h2>
            <p className="text-[17px] sm:text-[19px] max-w-2xl mx-auto leading-relaxed font-medium page-subtitle">
              {t('about.whatWeDoSub')}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl mx-auto">
            {WHAT_WE_DO.map(({ imageSrc, icon3d, glowColor, titleKey, tagKey, descKey }) => {
              const title = t(titleKey);
              return (
              <div
                key={titleKey}
                className="rounded-2xl border-2 inst-card p-7 hover:shadow-xl transition-all flex flex-col justify-between group"
              >
                <div>
                  <div className="flex items-center justify-between mb-5">
                    {imageSrc ? (
                      <div
                        className="relative w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-2xl overflow-hidden shrink-0 select-none shadow-lg transition-transform duration-300 group-hover:scale-105 border border-white/20 p-1 bg-white/10 dark:bg-white/5 backdrop-blur-md"
                        style={{
                          boxShadow: `0 8px 24px -4px ${glowColor}`,
                        }}
                      >
                        <Image
                          src={imageSrc}
                          alt={title}
                          width={72}
                          height={72}
                          className="w-full h-full object-cover rounded-xl"
                          priority
                        />
                      </div>
                    ) : (
                      <Icon3D name={icon3d!} size="lg" glowColor={glowColor} />
                    )}
                    <span className="text-[11px] mono font-bold px-3 py-1 rounded-full border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] inst-card-text shadow-2xs">
                      {t(tagKey)}
                    </span>
                  </div>
                  <h3 className="font-black inst-card-text text-xl mb-3 tracking-tight">{title}</h3>
                  <p className="text-[14px] inst-card-text-muted leading-relaxed font-medium">{t(descKey)}</p>
                </div>
              </div>
              );
            })}
          </div>
        </section>

        {/* ── Our Mission ── */}
        <section className="mx-auto max-w-5xl px-6 py-20">
          <div className="rounded-3xl border-2 inst-card p-8 sm:p-12 shadow-xl text-center">
            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full border page-section-pill mb-4 shadow-xs">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span className="mono text-[13px] tracking-[0.25em] uppercase font-black page-section-pill-text">
                {t('about.missionPill')}
              </span>
            </div>
            <h2 className="text-3xl sm:text-4xl md:text-5xl font-black tracking-tight mb-4 inst-card-text">
              {t('about.ourMission')}
            </h2>
            <h3 className="text-xl sm:text-2xl font-black text-[var(--theme-card-text)] mb-4">
              {t('about.missionHeadline')}
            </h3>
            <p className="text-[17px] sm:text-[19px] inst-card-text font-medium leading-relaxed max-w-3xl mx-auto mb-4">
              {t('about.missionP1')}
            </p>
            <p className="text-[15px] sm:text-[16px] inst-card-text-muted font-normal leading-relaxed max-w-3xl mx-auto">
              {t('about.missionP2')}
            </p>
          </div>
        </section>

        {/* ── The MI - 007 Edge ── */}
        <section className="mx-auto max-w-6xl px-6 py-20">
          <div className="mb-12 text-center max-w-3xl mx-auto">
            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full border page-section-pill mb-3 shadow-xs">
              <span className="w-2 h-2 rounded-full bg-cyan-500 animate-pulse" />
              <span className="mono text-[13px] tracking-[0.25em] uppercase font-black page-section-pill-text">
                {t('about.edgePill')}
              </span>
            </div>
            <h2 className="text-3xl sm:text-4xl md:text-5xl font-black tracking-tight mb-3 page-heading">{t('about.theEdge')}</h2>
            <p className="text-[17px] sm:text-[19px] max-w-2xl mx-auto leading-relaxed font-medium page-subtitle">
              {t('about.theEdgeSub')}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {MI_EDGE.map(({ icon3d, glowColor, title, tag, desc }) => (
              <div
                key={title}
                className="rounded-2xl border-2 inst-card p-6 hover:shadow-xl hover:scale-[1.02] transition-all flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <Icon3D name={icon3d} size="md" glowColor={glowColor} />
                    <span className="text-[10px] mono font-bold px-2.5 py-1 rounded-md border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] inst-card-text">
                      {tag}
                    </span>
                  </div>
                  <h3 className="font-bold inst-card-text text-base mb-2">{title}</h3>
                  <p className="text-[13px] inst-card-text-muted leading-relaxed font-medium">{desc}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* ── Multi-Region Coverage ── */}
        <section className="mx-auto max-w-6xl px-6 py-20">
          <div className="mb-12 text-center">
            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full border page-section-pill mb-3 shadow-xs">
              <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
              <span className="mono text-[13px] tracking-[0.25em] uppercase font-black page-section-pill-text">
                {t('about.regionsPill')}
              </span>
            </div>
            <h2 className="text-3xl sm:text-4xl md:text-5xl font-black tracking-tight mb-3 page-heading">{t('about.multiRegion')}</h2>
            <p className="text-[17px] sm:text-[19px] max-w-2xl mx-auto leading-relaxed font-medium page-subtitle">
              {t('about.multiRegionSub')}
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 max-w-6xl mx-auto">
            {REGIONS.map(({ flag, name, city, description, instruments }) => (
              <div key={name} className="rounded-2xl border-2 inst-card p-6 flex flex-col gap-4 shadow-xl">
                <div className="flex items-start gap-3">
                  <span className="text-3xl">{flag}</span>
                  <div>
                    <div className="font-bold inst-card-text text-[15px]">{name}</div>
                    <div className="text-[11px] inst-card-text-muted mono font-medium flex items-center gap-1">
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-[var(--theme-card-text)] shrink-0">
                        <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                        <circle cx="12" cy="10" r="3" />
                      </svg>
                      <span>{city}</span>
                    </div>
                  </div>
                </div>
                <p className="text-[12.5px] inst-card-text-muted leading-relaxed">{description}</p>
                <div className="rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] p-3">
                  <div className="text-[10px] inst-card-text-muted font-bold mono tracking-widest uppercase mb-1.5">{t('about.instruments')}</div>
                  <div className="text-[12px] inst-card-text mono font-medium leading-relaxed">{instruments}</div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* ── Quant Philosophy Card ── */}
        <section className="py-16">
          <div className="mx-auto max-w-3xl px-6">
            <div className="rounded-3xl border-2 inst-card p-8 sm:p-12 shadow-xl text-center">
              <div className="mb-5 flex justify-center">
                <div className="h-[67px] w-[67px] sm:h-[83px] sm:w-[83px] flex items-center justify-center">
                  <Falcon3DLogo
                    src="/images/logo-falcon-transparent.png"
                    alt="MARKET INTELLIGENCE - 007"
                    width={83}
                    height={83}
                    className="w-full h-full object-contain"
                  />
                </div>
              </div>
              <blockquote className="text-lg md:text-xl italic font-semibold inst-card-text leading-relaxed">
                &ldquo;{t('about.quote')}&rdquo;
              </blockquote>
              <p className="mt-4 inst-card-text-muted text-sm font-medium">{t('about.quoteAuthor')}</p>
            </div>
          </div>
        </section>

        {/* ── Disclaimer & Terms of Use ── */}
        <section className="py-20">
          <div className="mx-auto max-w-5xl px-6">
            <div className="mb-12 text-center max-w-3xl mx-auto">
              <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full border page-section-pill mb-3 shadow-xs">
                <span className="w-2 h-2 rounded-full bg-amber-600 animate-pulse" />
                <span className="mono text-[13px] tracking-[0.25em] uppercase font-black page-section-pill-text">
                  {t('about.legalPill')}
                </span>
              </div>
              <h2 className="text-3xl sm:text-4xl md:text-5xl font-black tracking-tight mb-3 page-heading">
                {t('about.disclaimerTitle')}
              </h2>
              <p className="text-[17px] sm:text-[19px] max-w-2xl mx-auto leading-relaxed font-medium page-subtitle">
                {t('about.disclaimerSub')}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {DISCLAIMER_TERMS.map(({ number, title, text }) => (
                <div
                  key={number}
                  className={`rounded-2xl border-2 inst-card p-6 sm:p-7 shadow-xl hover:shadow-2xl transition-all ${
                    number === '05' ? 'md:col-span-2' : ''
                  }`}
                >
                  <div className="flex items-center gap-3 mb-3">
                    <span className="mono text-xs font-black px-2.5 py-1 rounded-md border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] inst-card-text">
                      {number}
                    </span>
                    <h3 className="text-base sm:text-lg font-bold inst-card-text tracking-tight">
                      {title}
                    </h3>
                  </div>
                  <p className="text-xs sm:text-[13.5px] inst-card-text-muted leading-relaxed font-medium">
                    {text}
                  </p>
                </div>
              ))}
            </div>

            <div className="mt-8 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] p-4 text-center">
              <p className="text-xs mono inst-card-text-muted font-semibold">
                {t('about.disclaimerAck')}
              </p>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </>
  );
}
