'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { BlogPost, BlogCategory } from '@/lib/blog/blogService';

const CATEGORIES: Array<'All' | BlogCategory> = [
  'All',
  'SMC Analysis',
  'Macro & Forex',
  'Commodities',
  'Crypto',
  'Order Flow & Institutional',
];

export default function BlogIndexPage() {
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeCategory, setActiveCategory] = useState<'All' | BlogCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    async function fetchPosts() {
      try {
        setLoading(true);
        const res = await fetch('/api/blog/posts');
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.posts)) {
            setPosts(data.posts);
          }
        }
      } catch (err) {
        console.warn('Failed to load blog posts:', err);
      } finally {
        setLoading(false);
      }
    }
    fetchPosts();
  }, []);

  const filteredPosts = posts.filter((p) => {
    const matchesCat = activeCategory === 'All' || p.category === activeCategory;
    const q = searchQuery.toLowerCase().trim();
    const matchesSearch =
      !q ||
      p.title.toLowerCase().includes(q) ||
      p.summary.toLowerCase().includes(q) ||
      p.tags.some((t) => t.toLowerCase().includes(q)) ||
      p.author.name.toLowerCase().includes(q);
    return matchesCat && matchesSearch;
  });

  const featuredPost = filteredPosts.find((p) => p.featured) || filteredPosts[0];
  const regularPosts = filteredPosts.filter((p) => p.id !== featuredPost?.id);

  const formatDate = (iso: string) => {
    try {
      return new Date(iso).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
    } catch {
      return 'Recent';
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[var(--theme-page-bg)] text-[var(--theme-page-text)] transition-colors duration-200">
      <Navbar />

      {/* ── Header / Hero Section ── */}
      <section className="relative overflow-hidden border-b border-[var(--theme-card-border)] pt-[112px] sm:pt-[124px] pb-10 sm:pb-12 bg-[var(--theme-card-surface)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="max-w-3xl">
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] text-[var(--theme-card-text-muted)] text-[11px] font-mono font-semibold tracking-wider uppercase mb-3">
                <span className="w-1.5 h-1.5 rounded-full bg-current opacity-70" />
                Institutional Market Research &amp; SMC Analysis
              </div>
              <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[var(--theme-card-text)] leading-tight">
                Market Intelligence Blog
              </h1>
              <p className="mt-2.5 text-sm sm:text-base text-[var(--theme-card-text-muted)] max-w-2xl leading-relaxed">
                In-depth technical setups, Fair Value Gap breakdowns, macro market rotations, and quantitative trade reviews directly from our research desk.
              </p>
            </div>

            {/* Author / Admin Quick Link */}
            <div className="flex items-center gap-2.5 shrink-0">
              <Link
                href="/blog/admin"
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] hover:border-current/45 text-xs font-sans font-semibold text-[var(--theme-card-text)] transition-colors cursor-pointer"
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="opacity-70">
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
                <span>Author &amp; Admin Portal</span>
              </Link>
              <Link
                href="/chart/GOLD"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md inst-primary-btn text-xs font-sans font-semibold transition-colors cursor-pointer"
              >
                <span>Live Terminal</span>
              </Link>
            </div>
          </div>

          {/* ── Search & Category Filter Bar ── */}
          <div className="mt-7 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            {/* Categories */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 scrollbar-none">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  className={`px-3 py-1.5 rounded-md font-sans text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    activeCategory === cat
                      ? 'inst-primary-btn font-semibold'
                      : 'border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] text-[var(--theme-card-text-muted)] hover:text-[var(--theme-card-text)] hover:border-current/40'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            {/* Search Box */}
            <div className="relative w-full sm:w-72">
              <svg
                className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 opacity-50 pointer-events-none"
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
                placeholder="Search articles, tags, authors..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-9 pl-9 pr-7 rounded-md border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] text-xs font-sans text-[var(--theme-card-text)] placeholder-[var(--theme-card-text-muted)] focus:outline-none focus:border-current/50 transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs opacity-60 hover:opacity-100 cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ── Content Grid ── */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
        {loading ? (
          <div className="py-24 text-center">
            <div className="w-7 h-7 border-2 border-[var(--theme-card-border)] border-t-current rounded-full animate-spin mx-auto mb-3" />
            <div className="text-xs font-sans text-[var(--theme-card-text-muted)]">Loading institutional research articles...</div>
          </div>
        ) : filteredPosts.length === 0 ? (
          <div className="py-20 text-center border border-dashed border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] rounded-lg p-8">
            <h3 className="text-base font-bold text-[var(--theme-card-text)]">No articles found</h3>
            <p className="text-xs text-[var(--theme-card-text-muted)] mt-1 max-w-sm mx-auto">
              {searchQuery
                ? `No articles match "${searchQuery}". Try a different keyword or reset filters.`
                : 'No articles published in this category yet.'}
            </p>
            {searchQuery && (
              <button
                type="button"
                onClick={() => { setSearchQuery(''); setActiveCategory('All'); }}
                className="mt-4 px-3 py-1.5 rounded-md border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] text-[var(--theme-card-text)] text-xs font-semibold transition-colors cursor-pointer"
              >
                Reset Search
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-8">
            {/* ── Featured Hero Card ── */}
            {featuredPost && (
              <article className="group relative rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] hover:border-current/35 overflow-hidden transition-colors grid grid-cols-1 lg:grid-cols-12 gap-0">
                {featuredPost.coverImage && (
                  <div className="lg:col-span-7 relative h-64 sm:h-80 lg:h-full min-h-[280px] overflow-hidden bg-slate-950">
                    <img
                      src={featuredPost.coverImage}
                      alt={featuredPost.title}
                      className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-500"
                    />
                    <div className="absolute top-4 left-4 flex items-center gap-2">
                      <span className="px-2.5 py-1 rounded-md bg-slate-950/90 text-white text-[10px] font-mono font-semibold uppercase tracking-wider">
                        Featured Research
                      </span>
                      <span className="px-2.5 py-1 rounded-md bg-slate-950/80 backdrop-blur-md border border-white/15 text-white text-[10px] font-mono font-semibold">
                        {featuredPost.category}
                      </span>
                    </div>
                  </div>
                )}

                <div className={`p-6 sm:p-8 flex flex-col justify-between ${featuredPost.coverImage ? 'lg:col-span-5' : 'lg:col-span-12'}`}>
                  <div>
                    <div className="flex items-center gap-2 text-[11px] text-[var(--theme-card-text-muted)] font-mono mb-3">
                      <span>{formatDate(featuredPost.publishedAt)}</span>
                      <span>•</span>
                      <span>{featuredPost.readTimeMinutes} min read</span>
                    </div>

                    <Link href={`/blog/${featuredPost.slug}`}>
                      <h2 className="text-xl sm:text-2xl font-bold text-[var(--theme-card-text)] hover:underline transition-colors leading-snug">
                        {featuredPost.title}
                      </h2>
                    </Link>

                    <p className="mt-3 text-xs sm:text-sm text-[var(--theme-card-text-muted)] line-clamp-3 leading-relaxed">
                      {featuredPost.summary}
                    </p>

                    {/* Tag Pills */}
                    <div className="flex flex-wrap gap-1.5 mt-4">
                      {featuredPost.tags.map((t) => (
                        <span
                          key={t}
                          className="px-2 py-0.5 rounded border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] text-[var(--theme-card-text-muted)] text-[10px] font-mono"
                        >
                          #{t}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Author Card Footer */}
                  <div className="pt-5 mt-6 border-t border-[var(--theme-card-border)] flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      {featuredPost.author.avatar ? (
                        <img
                          src={featuredPost.author.avatar}
                          alt={featuredPost.author.name}
                          className="w-8 h-8 rounded-full object-cover border border-[var(--theme-card-border)]"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded-full bg-[var(--theme-card-surface)] border border-[var(--theme-card-border)] text-[var(--theme-card-text)] font-bold text-xs flex items-center justify-center">
                          {featuredPost.author.name[0]}
                        </div>
                      )}
                      <div>
                        <div className="text-xs font-semibold text-[var(--theme-card-text)]">{featuredPost.author.name}</div>
                        <div className="text-[10px] text-[var(--theme-card-text-muted)] font-mono">{featuredPost.author.role}</div>
                      </div>
                    </div>

                    <Link
                      href={`/blog/${featuredPost.slug}`}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--theme-card-text)] hover:underline transition-colors"
                    >
                      <span>Read Article</span>
                      <span>&rarr;</span>
                    </Link>
                  </div>
                </div>
              </article>
            )}

            {/* ── Regular Posts Grid ── */}
            {regularPosts.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {regularPosts.map((post) => (
                  <article
                    key={post.id}
                    className="group rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] hover:border-current/35 flex flex-col justify-between overflow-hidden transition-colors"
                  >
                    <div>
                      {post.coverImage && (
                        <Link href={`/blog/${post.slug}`} className="block relative h-48 overflow-hidden bg-slate-950">
                          <img
                            src={post.coverImage}
                            alt={post.title}
                            className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-300"
                          />
                          <div className="absolute top-3 left-3">
                            <span className="px-2 py-0.5 rounded bg-slate-950/85 backdrop-blur-md border border-white/15 text-white text-[10px] font-mono font-semibold">
                              {post.category}
                            </span>
                          </div>
                        </Link>
                      )}

                      <div className="p-5">
                        <div className="flex items-center gap-2 text-[10.5px] text-[var(--theme-card-text-muted)] font-mono mb-2">
                          <span>{formatDate(post.publishedAt)}</span>
                          <span>•</span>
                          <span>{post.readTimeMinutes} min read</span>
                        </div>

                        <Link href={`/blog/${post.slug}`}>
                          <h3 className="text-[15px] font-semibold text-[var(--theme-card-text)] hover:underline transition-colors leading-snug line-clamp-2">
                            {post.title}
                          </h3>
                        </Link>

                        <p className="mt-2 text-xs text-[var(--theme-card-text-muted)] line-clamp-2 leading-relaxed">
                          {post.summary}
                        </p>

                        <div className="flex flex-wrap gap-1 mt-3">
                          {post.tags.slice(0, 3).map((t) => (
                            <span
                              key={t}
                              className="px-1.5 py-0.5 rounded border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] text-[var(--theme-card-text-muted)] text-[9.5px] font-mono"
                            >
                              #{t}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Card Footer */}
                    <div className="p-4 pt-3 border-t border-[var(--theme-card-border)] flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        {post.author.avatar ? (
                          <img
                            src={post.author.avatar}
                            alt={post.author.name}
                            className="w-6 h-6 rounded-full object-cover border border-[var(--theme-card-border)]"
                          />
                        ) : (
                          <div className="w-6 h-6 rounded-full bg-[var(--theme-card-surface)] border border-[var(--theme-card-border)] text-[var(--theme-card-text)] font-bold text-[10px] flex items-center justify-center">
                            {post.author.name[0]}
                          </div>
                        )}
                        <span className="text-[11px] font-medium text-[var(--theme-card-text)] truncate max-w-[120px]">
                          {post.author.name}
                        </span>
                      </div>

                      <Link
                        href={`/blog/${post.slug}`}
                        className="text-[11.5px] font-semibold text-[var(--theme-card-text)] hover:underline transition-colors flex items-center gap-1"
                      >
                        <span>Read</span>
                        <span>&rarr;</span>
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}
