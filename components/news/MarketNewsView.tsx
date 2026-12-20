'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { useLanguage } from '@/lib/i18n/languageContext';
import {
  NewsItem,
  NewsCategory,
  NewsSentiment,
  filterMarketNews,
} from '@/lib/terminal/marketNewsData';

type NewsMarket = 'ALL' | 'INDIA' | 'USA' | 'UAE' | 'GLOBAL';

export function MarketNewsView() {
  const { t } = useLanguage();
  const [news, setNews] = useState<NewsItem[]>([]);
  const [category, setCategory] = useState<NewsCategory>('ALL');
  const [market, setMarket] = useState<NewsMarket>('ALL');
  const [sentimentFilter, setSentimentFilter] = useState<'ALL' | NewsSentiment>('ALL');
  const [search, setSearch] = useState('');
  const [selectedTicker, setSelectedTicker] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>('');
  const [isLiveFeed, setIsLiveFeed] = useState(false);

  // Fetch from live API
  const loadData = useCallback(async (opts?: { force?: boolean; silent?: boolean }) => {
    try {
      if (!opts?.silent) setLoading(true);
      const params = new URLSearchParams();
      params.set('category', category);
      params.set('market', market);
      if (search.trim()) params.set('q', search.trim());
      if (selectedTicker.trim()) params.set('ticker', selectedTicker.trim());
      if (opts?.force) params.set('refresh', '1');

      const res = await fetch(`/api/terminal/news?${params.toString()}`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.news)) {
          setNews(data.news);
          setIsLiveFeed(Boolean(data.isLive && data.news.length > 0));
          setLastSyncedAt(
            new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
          );
        }
      }
    } catch (err) {
      console.warn('[MarketNews] Live API load failed:', err);
    } finally {
      if (!opts?.silent) setLoading(false);
    }
  }, [category, market, search, selectedTicker]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Auto-refresh live news every 60 seconds in the background
  useEffect(() => {
    const interval = setInterval(() => {
      loadData({ silent: true });
    }, 60_000);
    return () => clearInterval(interval);
  }, [loadData]);

  // Compute filtered news (strictly newest-first)
  const filteredNews = useMemo(() => {
    let list = filterMarketNews(news, {
      category,
      market,
      search,
      ticker: selectedTicker,
      limit: 60,
    });
    if (sentimentFilter !== 'ALL') {
      list = list.filter((n) => n.sentiment === sentimentFilter);
    }
    return list;
  }, [news, category, market, search, selectedTicker, sentimentFilter]);

  // Breaking news items
  const breakingNews = useMemo(() => news.filter((n) => n.isBreaking), [news]);

  return (
    <div className="w-full flex flex-col gap-6">
      {/* ── Breaking News Banner ── */}
      {breakingNews.length > 0 && (
        <div className="px-3.5 py-2.5 rounded-lg border border-rose-500/30 bg-[var(--theme-card-bg)] flex items-center gap-3 overflow-hidden">
          <div className="flex items-center px-2 py-0.5 rounded bg-rose-600 text-white font-mono text-[10px] font-bold uppercase tracking-wider shrink-0">
            <span>{t('news.breaking')}</span>
          </div>
          <div className="flex-1 overflow-hidden">
            <div className="truncate text-[13px] font-semibold text-[var(--theme-card-text)]">
              {breakingNews[0].title}
              {breakingNews[0].summary &&
                breakingNews[0].summary.trim().toLowerCase() !== breakingNews[0].title.trim().toLowerCase() && (
                  <>
                    {' — '}
                    <span className="opacity-70 font-normal">{breakingNews[0].summary}</span>
                  </>
                )}
            </div>
          </div>
        </div>
      )}

      {/* ── Compact Institutional Filter Bar (IBM Plex Sans UI) ── */}
      <div className="p-3.5 sm:p-4 rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] flex flex-col gap-3">
        {/* Row 1: Categories + Search */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                { id: 'ALL', label: t('news.allIntelligence') },
                { id: 'EQUITIES', label: t('news.equities') },
                { id: 'COMMODITIES', label: t('term.commodities') },
                { id: 'FOREX', label: t('news.forexRates') },
                { id: 'CRYPTO', label: t('term.crypto') },
                { id: 'MACRO', label: t('news.macro') },
              ] as const
            ).map((cat) => {
              const active = category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setCategory(cat.id);
                    setSelectedTicker('');
                  }}
                  className={`px-3 py-1.5 rounded-md font-sans text-[12.5px] font-medium transition-colors cursor-pointer ${
                    active
                      ? 'inst-primary-btn font-semibold'
                      : 'text-[var(--theme-card-text-muted)] hover:text-[var(--theme-card-text)] hover:bg-current/[0.06]'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-72">
            <svg
              className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 opacity-50 pointer-events-none"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('news.searchPlaceholder')}
              className="w-full pl-8 pr-7 py-1.5 rounded-md border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] text-[var(--theme-card-text)] font-sans text-[12.5px] focus:outline-none focus:border-current/50 transition-colors"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs opacity-60 hover:opacity-100 cursor-pointer font-bold"
              >
                ×
              </button>
            )}
          </div>
        </div>

        {/* Row 2: Market + Sentiment + Count */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2.5 border-t border-[var(--theme-card-border)]/60">
          <div className="flex flex-wrap items-center gap-1">
            <span className="font-sans text-[11px] font-semibold uppercase tracking-wider opacity-55 mr-1">
              {t('news.market')}
            </span>
            {(
              [
                { id: 'ALL', label: t('news.all') },
                { id: 'INDIA', label: 'India' },
                { id: 'USA', label: 'USA' },
                { id: 'UAE', label: 'UAE' },
                { id: 'GLOBAL', label: 'Global' },
              ] as const
            ).map((mkt) => {
              const active = market === mkt.id;
              return (
                <button
                  key={mkt.id}
                  type="button"
                  onClick={() => setMarket(mkt.id)}
                  className={`px-2.5 py-0.5 rounded-md text-[12px] font-sans font-medium border transition-colors cursor-pointer ${
                    active
                      ? 'border-current/35 bg-current/[0.07] text-[var(--theme-card-text)] font-semibold'
                      : 'border-transparent text-[var(--theme-card-text-muted)] hover:text-[var(--theme-card-text)]'
                  }`}
                >
                  {mkt.label}
                </button>
              );
            })}

            <span className="mx-2 h-3.5 w-[1px] bg-current/15 hidden sm:inline-block" />

            <span className="font-sans text-[11px] font-semibold uppercase tracking-wider opacity-55 mr-1">
              {t('news.sentiment')}
            </span>
            {(['ALL', 'BULLISH', 'BEARISH'] as const).map((sent) => {
              const active = sentimentFilter === sent;
              const labels = {
                ALL: t('news.all'),
                BULLISH: t('news.bullish'),
                BEARISH: t('news.bearish'),
              };
              return (
                <button
                  key={sent}
                  type="button"
                  onClick={() => setSentimentFilter(sent)}
                  className={`px-2.5 py-0.5 rounded-md text-[12px] font-sans font-medium border transition-colors cursor-pointer ${
                    active
                      ? 'border-current/35 bg-current/[0.07] text-[var(--theme-card-text)] font-semibold'
                      : 'border-transparent text-[var(--theme-card-text-muted)] hover:text-[var(--theme-card-text)]'
                  }`}
                >
                  {labels[sent]}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            {selectedTicker && (
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-current/[0.08] text-[var(--theme-card-text)] border border-current/25 text-[11px] font-mono font-semibold">
                <span>${selectedTicker}</span>
                <button
                  type="button"
                  onClick={() => setSelectedTicker('')}
                  className="opacity-70 hover:opacity-100 cursor-pointer"
                >
                  ×
                </button>
              </span>
            )}
            <span className="font-sans text-[12px] opacity-60">
              {filteredNews.length} {t('news.reports')}
            </span>
          </div>
        </div>
      </div>

      {/* ── News Cards Grid ── */}
      {loading ? (
        <div className="p-16 text-center font-sans text-sm flex items-center justify-center gap-2.5 opacity-60 rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]">
          <span className="w-3.5 h-3.5 rounded-full border-2 border-current border-t-transparent animate-spin" />
          <span>Aggregating market intelligence feeds...</span>
        </div>
      ) : filteredNews.length === 0 ? (
        <div className="p-16 text-center font-sans text-sm opacity-60 rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]">
          No market news matching the active filters.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filteredNews.map((item) => {
            const hasDistinctSummary =
              Boolean(item.summary?.trim()) &&
              item.summary.trim().toLowerCase() !== item.title.trim().toLowerCase();
            return (
              <div
                key={item.id}
                className="p-4 sm:p-5 rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] hover:border-current/35 transition-colors flex flex-col justify-between gap-3 group"
              >
                <div>
                  {/* Meta Row: Source, Time, Sentiment */}
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded text-[10px] font-mono font-semibold uppercase tracking-wide bg-[var(--theme-card-surface)] border border-[var(--theme-card-border)] text-[var(--theme-card-text)]">
                        {item.source}
                      </span>
                      <span className="font-mono text-[11px] opacity-55">{item.timeAgo}</span>
                    </div>

                    {/* Crisp Institutional Sentiment Label */}
                    <span
                      className={`text-[10.5px] font-mono font-semibold tracking-wide ${
                        item.sentiment === 'BULLISH'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : item.sentiment === 'BEARISH'
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'opacity-50'
                      }`}
                    >
                      {item.sentiment === 'BULLISH' ? 'BULLISH' : item.sentiment === 'BEARISH' ? 'BEARISH' : 'NEUTRAL'}
                    </span>
                  </div>

                  {/* Headline */}
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-sans font-semibold text-[15px] sm:text-[15.5px] leading-snug text-[var(--theme-card-text)] group-hover:underline transition-colors block"
                  >
                    {item.title}
                  </a>

                  {/* Summary (only rendered when distinct from headline) */}
                  {hasDistinctSummary && (
                    <p className="font-sans text-[13px] opacity-70 leading-relaxed mt-1.5 line-clamp-3">
                      {item.summary}
                    </p>
                  )}
                </div>

                {/* Bottom Row: Tickers & Action */}
                <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-[var(--theme-card-border)]/50 mt-1">
                  {/* Ticker Badges */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {item.tickers.map((sym) => (
                      <Link
                        key={sym}
                        href={`/chart/${sym}`}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] hover:bg-current/[0.08] hover:border-current/35 text-[11px] font-mono font-semibold transition-colors"
                        title={`Open interactive chart for ${sym}`}
                      >
                        <span>${sym}</span>
                        <span className="text-[9px] opacity-55">↗</span>
                      </Link>
                    ))}
                  </div>

                  {/* Source link */}
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-sans text-[12px] font-medium opacity-60 hover:opacity-100 hover:underline transition-opacity shrink-0 flex items-center gap-1"
                  >
                    <span>{t('news.readStory')}</span>
                    <span>↗</span>
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
