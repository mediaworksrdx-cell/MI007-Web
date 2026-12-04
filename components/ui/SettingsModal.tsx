'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { createPortal } from 'react-dom';
import { useAppTheme, AppTheme } from '@/lib/themeContext';
import { useLanguage } from '@/lib/i18n/languageContext';
import { useMarket } from '@/lib/marketContext';
import { getUserAccount, logoutUser, UserAccount } from '@/lib/auth/userAccount';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type SettingsTab = 'appearance' | 'language' | 'telemetry' | 'security';

export function SettingsModal({ isOpen, onClose }: SettingsModalProps) {
  const { theme, setTheme } = useAppTheme();
  const { language, setLanguage, languages, t } = useLanguage();
  const { market, setMarket } = useMarket();

  const [activeTab, setActiveTab] = useState<SettingsTab>('appearance');
  const [audioFx, setAudioFx] = useState(true);
  const [highSpeedDOM, setHighSpeedDOM] = useState(true);
  const [cloudSyncEnabled, setCloudSyncEnabled] = useState(true);
  const [confirmReset, setConfirmReset] = useState(true);
  const [uiDensity, setUiDensity] = useState<'comfortable' | 'compact'>('comfortable');
  const [timezonePref, setTimezonePref] = useState<'local' | 'utc' | 'ist' | 'est'>('local');
  const [user, setUser] = useState<UserAccount | null>(null);
  const [securityMsg, setSecurityMsg] = useState<string | null>(null);
  const [securityBusy, setSecurityBusy] = useState(false);

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    setUser(getUserAccount());
    setSecurityMsg(null);
    const savedAudio = localStorage.getItem('mi007_config_audio_fx');
    if (savedAudio !== null) setAudioFx(savedAudio !== 'false');
    const savedDom = localStorage.getItem('mi007_config_high_speed_dom');
    if (savedDom !== null) setHighSpeedDOM(savedDom !== 'false');
    const savedSync = localStorage.getItem('mi007_config_cloud_sync');
    if (savedSync !== null) setCloudSyncEnabled(savedSync !== 'false');
    const savedConfirm = localStorage.getItem('mi007_config_confirm_reset');
    if (savedConfirm !== null) setConfirmReset(savedConfirm !== 'false');
    const savedDensity = localStorage.getItem('mi007_config_density');
    if (savedDensity === 'compact' || savedDensity === 'comfortable') setUiDensity(savedDensity);
    const savedTz = localStorage.getItem('mi007_config_timezone');
    if (savedTz === 'local' || savedTz === 'utc' || savedTz === 'ist' || savedTz === 'est') {
      setTimezonePref(savedTz);
    }
  }, [isOpen]);

  // Close on ESC
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'hidden';
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'unset';
    };
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  const toggleConfig = (
    key: string,
    setter: React.Dispatch<React.SetStateAction<boolean>>
  ) => {
    setter((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        localStorage.setItem(key, String(next));
      }
      return next;
    });
  };

  const handleRevokeAllSessions = async () => {
    setSecurityBusy(true);
    setSecurityMsg(null);
    try {
      const res = await fetch('/api/v1/user/sessions', {
        method: 'DELETE',
        credentials: 'include',
      });
      if (res.ok) {
        logoutUser();
        setUser(null);
        setSecurityMsg('All active device sessions have been revoked.');
      } else {
        setSecurityMsg('Sign in required to revoke server sessions.');
      }
    } catch {
      setSecurityMsg('Network error while revoking sessions.');
    } finally {
      setSecurityBusy(false);
    }
  };

  const themeList: {
    id: AppTheme;
    name: string;
    category: 'LIGHT' | 'DARK';
    feel: string;
    accentHex: string;
    bgHex: string;
    panelHex: string;
    bullHex: string;
  }[] = [
    {
      id: 'ocean',
      name: 'Deep Ocean & Turquoise',
      category: 'DARK',
      feel: 'Deep ocean abyss · navy cards · turquoise accents',
      accentHex: '#00E5FF',
      bgHex: '#071322',
      panelHex: '#0E233D',
      bullHex: '#00F59B',
    },
    {
      id: 'violet',
      name: 'Royal Violet & Parrot Green',
      category: 'DARK',
      feel: 'Royal violet obsidian · amethyst cards · parrot green 🦜',
      accentHex: '#22E555',
      bgHex: '#0F081D',
      panelHex: '#1A0F30',
      bullHex: '#22E555',
    },
    {
      id: 'cream',
      name: 'Light & White Cream (Excel Green)',
      category: 'LIGHT',
      feel: 'Warm cream canvas · pure white cards · Excel green',
      accentHex: '#107C41',
      bgHex: '#F9F7F2',
      panelHex: '#FFFFFF',
      bullHex: '#107C41',
    },
    {
      id: 'sky',
      name: 'Sky Blue & Turquoise Breeze',
      category: 'LIGHT',
      feel: 'Sky blue mist · pure white cards · turquoise accents',
      accentHex: '#0284C7',
      bgHex: '#E8F3FA',
      panelHex: '#FFFFFF',
      bullHex: '#22C55E',
    },
  ];

  const tabs: Array<{ id: SettingsTab; icon: string; label: string }> = [
    { id: 'appearance', icon: '🎨', label: 'Appearance' },
    { id: 'language', icon: '🌐', label: 'Language & Region' },
    { id: 'telemetry', icon: '⚡', label: 'Trading & Alerts' },
    { id: 'security', icon: '🛡️', label: 'Account & Data' },
  ];

  return createPortal(
    <div
      className="fixed inset-0 z-[99999] flex items-center justify-center p-3 sm:p-4 bg-black/65 backdrop-blur-md animate-in fade-in duration-150"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="relative w-full max-w-[740px] rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] text-[var(--theme-card-text)] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-[var(--theme-card-border)] bg-[var(--theme-card-surface)]">
          <div className="flex items-center gap-3">
            <div className="flex items-center justify-center w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-500 shrink-0">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold tracking-tight">
                {t('settings.title')}
              </h2>
              <p className="text-[11px] opacity-70">
                {t('settings.subtitle')}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            type="button"
            aria-label="Close Settings"
            className="p-2 rounded-xl opacity-70 hover:opacity-100 hover:bg-black/10 transition-colors cursor-pointer"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Body: Sidebar + Content */}
        <div className="flex flex-col sm:flex-row flex-1 overflow-hidden">
          {/* Navigation Tabs */}
          <nav className="flex sm:flex-col gap-1 p-2.5 sm:p-3 border-b sm:border-b-0 sm:border-r border-[var(--theme-card-border)] bg-[var(--theme-card-surface)]/60 sm:w-48 shrink-0 overflow-x-auto">
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer text-left ${
                    active
                      ? 'bg-emerald-500 text-slate-950 shadow-xs'
                      : 'opacity-75 hover:opacity-100 hover:bg-black/10'
                  }`}
                >
                  <span>{tab.icon}</span>
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Tab Panel */}
          <div className="flex-1 p-5 sm:p-6 overflow-y-auto space-y-6">
            {/* ── TAB 1: APPEARANCE & THEME ── */}
            {activeTab === 'appearance' && (
              <div className="space-y-5">
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-mono uppercase font-bold tracking-wider opacity-75">
                      {t('settings.themeHeading')}
                    </span>
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)]">
                      4 PRO PRESETS
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {themeList.map((item) => {
                      const isActive = theme === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setTheme(item.id)}
                          className={`group flex flex-col justify-between p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                            isActive
                              ? 'border-emerald-500 ring-2 ring-emerald-500/30 bg-emerald-500/5'
                              : 'border-[var(--theme-card-border)] bg-[var(--theme-card-surface)]/50 hover:border-emerald-500/50'
                          }`}
                        >
                          <div className="flex items-center justify-between w-full mb-2">
                            <div className="flex items-center gap-1.5 px-2 py-1 rounded-md border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]">
                              <span className="w-3 h-3 rounded-full border border-black/30" style={{ backgroundColor: item.bgHex }} />
                              <span className="w-3 h-3 rounded-full border border-black/30" style={{ backgroundColor: item.panelHex }} />
                              <span className="w-3 h-3 rounded-full border border-black/30" style={{ backgroundColor: item.accentHex }} />
                              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: item.bullHex }} />
                            </div>
                            <span className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${
                              isActive ? 'bg-emerald-500/20 text-emerald-500' : 'opacity-60'
                            }`}>
                              {isActive ? 'ACTIVE ✓' : item.category}
                            </span>
                          </div>
                          <div className="text-sm font-bold leading-snug">{item.name}</div>
                          <p className="text-[11px] opacity-70 mt-0.5">{item.feel}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Interface Density */}
                <div className="pt-4 border-t border-[var(--theme-card-border)] flex items-center justify-between gap-4">
                  <div>
                    <div className="text-xs font-bold">Terminal Interface Density</div>
                    <div className="text-[11px] opacity-70">Switch between spacious cards or high-density institutional tables</div>
                  </div>
                  <div className="inline-flex rounded-lg border border-[var(--theme-card-border)] p-0.5 bg-[var(--theme-card-surface)] shrink-0">
                    {(['comfortable', 'compact'] as const).map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => {
                          setUiDensity(d);
                          localStorage.setItem('mi007_config_density', d);
                        }}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-mono font-bold capitalize cursor-pointer transition-all ${
                          uiDensity === d ? 'bg-emerald-500 text-slate-950' : 'opacity-70 hover:opacity-100'
                        }`}
                      >
                        {d}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* ── TAB 2: LANGUAGE & REGION (12 LANGUAGES) ── */}
            {activeTab === 'language' && (
              <div className="space-y-5">
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-mono uppercase font-bold tracking-wider opacity-75">
                      {t('settings.languageHeading')}
                    </span>
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                      {languages.length} LANGUAGES
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {languages.map((lang) => {
                      const active = language === lang.code;
                      return (
                        <button
                          key={lang.code}
                          type="button"
                          onClick={() => setLanguage(lang.code)}
                          className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border text-left transition-all cursor-pointer ${
                            active
                              ? 'bg-emerald-500/15 border-emerald-500 ring-1 ring-emerald-500/40'
                              : 'border-[var(--theme-card-border)] bg-[var(--theme-card-surface)]/50 hover:border-emerald-500/40'
                          }`}
                        >
                          <span className="text-base leading-none shrink-0">{lang.flag}</span>
                          <div className="min-w-0 flex-1">
                            <div className="text-[12px] font-bold truncate">{lang.nativeName}</div>
                            <div className="text-[10px] opacity-65 truncate">{lang.name}</div>
                          </div>
                          {active && <span className="text-emerald-500 text-xs font-black">✓</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Default Market & Timezone */}
                <div className="pt-4 border-t border-[var(--theme-card-border)] grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs font-bold block mb-1.5">Default Market Desk</label>
                    <select
                      value={market}
                      onChange={(e) => setMarket(e.target.value as 'INDIA' | 'USA' | 'UAE')}
                      className="w-full px-3 py-2 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] text-xs font-mono font-bold focus:outline-none focus:border-emerald-500 cursor-pointer"
                    >
                      <option value="INDIA">🇮🇳 India (NSE / BSE)</option>
                      <option value="USA">🇺🇸 USA (NYSE / NASDAQ)</option>
                      <option value="UAE">🇦🇪 UAE (DFM / ADX)</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-bold block mb-1.5">Display Clock / Timezone</label>
                    <select
                      value={timezonePref}
                      onChange={(e) => {
                        const v = e.target.value as 'local' | 'utc' | 'ist' | 'est';
                        setTimezonePref(v);
                        localStorage.setItem('mi007_config_timezone', v);
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] text-xs font-mono font-bold focus:outline-none focus:border-emerald-500 cursor-pointer"
                    >
                      <option value="local">Browser Local Time</option>
                      <option value="ist">IST (UTC+5:30 · Mumbai)</option>
                      <option value="est">EST (UTC-5:00 · New York)</option>
                      <option value="utc">UTC (Coordinated Universal)</option>
                    </select>
                  </div>
                </div>
              </div>
            )}

            {/* ── TAB 3: TRADING & TELEMETRY ── */}
            {activeTab === 'telemetry' && (
              <div className="space-y-4">
                {[
                  {
                    title: t('settings.audioTitle'),
                    desc: t('settings.audioDesc'),
                    val: audioFx,
                    onToggle: () => toggleConfig('mi007_config_audio_fx', setAudioFx),
                  },
                  {
                    title: t('settings.domTitle'),
                    desc: t('settings.domDesc'),
                    val: highSpeedDOM,
                    onToggle: () => toggleConfig('mi007_config_high_speed_dom', setHighSpeedDOM),
                  },
                  {
                    title: 'Cloud Workspace Auto-Sync',
                    desc: 'Automatically sync watchlists, drawings, F&O strategies, theme & language to SQLite',
                    val: cloudSyncEnabled,
                    onToggle: () => toggleConfig('mi007_config_cloud_sync', setCloudSyncEnabled),
                  },
                  {
                    title: 'Confirm Destructive Alert Resets',
                    desc: 'Prompt before clearing SMC alert history or resetting watchlists',
                    val: confirmReset,
                    onToggle: () => toggleConfig('mi007_config_confirm_reset', setConfirmReset),
                  },
                ].map((pref) => (
                  <div
                    key={pref.title}
                    className="flex items-center justify-between gap-4 p-3.5 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)]/40"
                  >
                    <div>
                      <span className="text-xs font-bold block">{pref.title}</span>
                      <span className="text-[11px] opacity-70">{pref.desc}</span>
                    </div>
                    <button
                      type="button"
                      onClick={pref.onToggle}
                      className={`w-11 h-6 flex items-center rounded-full p-1 transition-colors shrink-0 cursor-pointer ${
                        pref.val ? 'bg-emerald-500 justify-end' : 'bg-slate-500/40 justify-start'
                      }`}
                    >
                      <span className="w-4 h-4 rounded-full bg-white shadow-md" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* ── TAB 4: ACCOUNT, SECURITY & DATA ── */}
            {activeTab === 'security' && (
              <div className="space-y-4">
                <div className="p-4 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)]/50">
                  <div className="text-[10px] font-mono uppercase tracking-wider opacity-60 font-bold">
                    Authenticated Desk Profile
                  </div>
                  {user ? (
                    <div className="mt-1.5 flex items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-extrabold">{user.name}</div>
                        <div className="text-xs font-mono opacity-75">{user.email}</div>
                      </div>
                      <span className="text-[10px] font-mono font-bold px-2 py-1 rounded bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                        {user.deskId || 'DESK-007'}
                      </span>
                    </div>
                  ) : (
                    <p className="mt-1.5 text-xs opacity-75">
                      Not signed in. Sign in from the account menu to enable cloud sync, alerts, and billing.
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <Link
                    href="/account/billing"
                    onClick={onClose}
                    className="flex items-center justify-between p-3.5 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)]/40 hover:border-emerald-500/50 transition-all text-xs font-bold"
                  >
                    <span>💳 Billing &amp; GST Invoices</span>
                    <span className="opacity-60">→</span>
                  </Link>
                  <a
                    href="/api/v1/user/export"
                    className="flex items-center justify-between p-3.5 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)]/40 hover:border-emerald-500/50 transition-all text-xs font-bold"
                  >
                    <span>📦 Export My Data (JSON)</span>
                    <span className="opacity-60">↓</span>
                  </a>
                </div>

                <div className="pt-2">
                  <button
                    type="button"
                    disabled={securityBusy || !user}
                    onClick={handleRevokeAllSessions}
                    className="w-full py-2.5 px-4 rounded-xl border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 text-xs font-mono font-bold transition-all cursor-pointer disabled:opacity-40"
                  >
                    {securityBusy ? 'Revoking Sessions...' : '🛡️ Log Out All Active Devices'}
                  </button>
                  {securityMsg && (
                    <p className="mt-2 text-xs font-mono text-emerald-500 text-center">{securityMsg}</p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 sm:px-6 py-3 border-t border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] flex items-center justify-between">
          <span className="text-[11px] font-mono opacity-65">
            Changes saved automatically &amp; synced to your account
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs transition-all cursor-pointer shadow-xs"
          >
            Done
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
