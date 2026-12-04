'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { createPortal } from 'react-dom';
import { useAppTheme, THEMES, AppTheme, ThemeConfig } from '@/lib/themeContext';
import { useLanguage, AppLanguage } from '@/lib/i18n/languageContext';
import { useMarket } from '@/lib/marketContext';
import { getUserAccount, logoutUser, deleteUserAccount, UserAccount } from '@/lib/auth/userAccount';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function SettingsModal({ isOpen, onClose }: SettingsModalProps) {
  const { theme, setTheme, currentThemeConfig } = useAppTheme();
  const { language, setLanguage, languages, t } = useLanguage();
  const { market, setMarket } = useMarket();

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
        setSecurityMsg('All active device sessions revoked.');
      } else {
        setSecurityMsg('Sign in required to revoke server sessions.');
      }
    } catch {
      setSecurityMsg('Network error while revoking sessions.');
    } finally {
      setSecurityBusy(false);
    }
  };

  const selectClass =
    'min-w-[190px] sm:min-w-[220px] px-3 py-1.5 rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] text-xs font-semibold focus:outline-none focus:border-emerald-500 cursor-pointer';

  return createPortal(
    <div
      className="fixed inset-0 z-[99999] flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="relative w-full max-w-[540px] rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] text-[var(--theme-card-text)] shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--theme-card-border)]">
          <div className="flex items-center gap-2.5">
            <span className="text-base">⚙️</span>
            <h2 className="text-[15px] font-bold tracking-tight">{t('settings.title')}</h2>
          </div>
          <button
            onClick={onClose}
            type="button"
            aria-label="Close Settings"
            className="p-1.5 rounded-lg opacity-60 hover:opacity-100 hover:bg-black/10 transition-colors cursor-pointer"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Simple Dropdown & Toggle List */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {/* Section 1: Display & Language */}
          <div className="space-y-3">
            <div className="text-[10px] font-mono font-bold uppercase tracking-wider opacity-55">
              Display &amp; Language
            </div>

            {/* Theme Dropdown */}
            <div className="flex items-center justify-between gap-3 py-1">
              <div className="min-w-0">
                <div className="text-[13px] font-semibold flex items-center gap-2">
                  <span>{t('account.theme')}</span>
                  <span
                    className="w-2.5 h-2.5 rounded-full border border-black/30 inline-block"
                    style={{ backgroundColor: currentThemeConfig.palette.accent }}
                  />
                </div>
                <div className="text-[11px] opacity-60">Color palette &amp; light/dark mode</div>
              </div>
              <select
                aria-label="Select theme"
                value={theme}
                onChange={(e) => setTheme(e.target.value as AppTheme)}
                className={selectClass}
              >
                {(Object.values(THEMES) as ThemeConfig[]).map((th) => (
                  <option key={th.id} value={th.id} className="bg-slate-900 text-white">
                    {th.name} ({th.mode === 'dark' ? 'Dark' : 'Light'})
                  </option>
                ))}
              </select>
            </div>

            {/* Language Dropdown (12 Languages) */}
            <div className="flex items-center justify-between gap-3 py-1 border-t border-[var(--theme-card-border)]/50 pt-3">
              <div className="min-w-0">
                <div className="text-[13px] font-semibold">{t('account.language')}</div>
                <div className="text-[11px] opacity-60">12 supported languages</div>
              </div>
              <select
                aria-label="Select language"
                value={language}
                onChange={(e) => setLanguage(e.target.value as AppLanguage)}
                className={selectClass}
              >
                {languages.map((lang) => (
                  <option key={lang.code} value={lang.code} className="bg-slate-900 text-white">
                    {lang.flag} {lang.nativeName} ({lang.name})
                  </option>
                ))}
              </select>
            </div>

            {/* Default Market Dropdown */}
            <div className="flex items-center justify-between gap-3 py-1 border-t border-[var(--theme-card-border)]/50 pt-3">
              <div className="min-w-0">
                <div className="text-[13px] font-semibold">Default Market</div>
                <div className="text-[11px] opacity-60">Primary exchange region</div>
              </div>
              <select
                aria-label="Select default market"
                value={market}
                onChange={(e) => setMarket(e.target.value as 'INDIA' | 'USA' | 'UAE')}
                className={selectClass}
              >
                <option value="INDIA" className="bg-slate-900 text-white">🇮🇳 India (NSE / BSE)</option>
                <option value="USA" className="bg-slate-900 text-white">🇺🇸 USA (NYSE / NASDAQ)</option>
                <option value="UAE" className="bg-slate-900 text-white">🇦🇪 UAE (DFM / ADX)</option>
              </select>
            </div>

            {/* Timezone Dropdown */}
            <div className="flex items-center justify-between gap-3 py-1 border-t border-[var(--theme-card-border)]/50 pt-3">
              <div className="min-w-0">
                <div className="text-[13px] font-semibold">Timezone</div>
                <div className="text-[11px] opacity-60">Clock format for charts &amp; calendar</div>
              </div>
              <select
                aria-label="Select timezone"
                value={timezonePref}
                onChange={(e) => {
                  const v = e.target.value as 'local' | 'utc' | 'ist' | 'est';
                  setTimezonePref(v);
                  localStorage.setItem('mi007_config_timezone', v);
                }}
                className={selectClass}
              >
                <option value="local" className="bg-slate-900 text-white">Browser Local Time</option>
                <option value="ist" className="bg-slate-900 text-white">IST (UTC+5:30)</option>
                <option value="est" className="bg-slate-900 text-white">EST (UTC-5:00)</option>
                <option value="utc" className="bg-slate-900 text-white">UTC</option>
              </select>
            </div>

            {/* Density Dropdown */}
            <div className="flex items-center justify-between gap-3 py-1 border-t border-[var(--theme-card-border)]/50 pt-3">
              <div className="min-w-0">
                <div className="text-[13px] font-semibold">Interface Density</div>
                <div className="text-[11px] opacity-60">Layout spacing</div>
              </div>
              <select
                aria-label="Select interface density"
                value={uiDensity}
                onChange={(e) => {
                  const d = e.target.value as 'comfortable' | 'compact';
                  setUiDensity(d);
                  localStorage.setItem('mi007_config_density', d);
                }}
                className={selectClass}
              >
                <option value="comfortable" className="bg-slate-900 text-white">Comfortable</option>
                <option value="compact" className="bg-slate-900 text-white">Compact</option>
              </select>
            </div>
          </div>

          {/* Section 2: Alerts & Telemetry */}
          <div className="space-y-3 pt-4 border-t border-[var(--theme-card-border)]">
            <div className="text-[10px] font-mono font-bold uppercase tracking-wider opacity-55">
              Alerts &amp; Telemetry
            </div>

            {[
              {
                title: t('settings.audioTitle'),
                desc: 'Play sound chime on triggered SMC alerts',
                val: audioFx,
                onToggle: () => toggleConfig('mi007_config_audio_fx', setAudioFx),
              },
              {
                title: t('settings.domTitle'),
                desc: '60fps real-time orderbook depth streaming',
                val: highSpeedDOM,
                onToggle: () => toggleConfig('mi007_config_high_speed_dom', setHighSpeedDOM),
              },
              {
                title: 'Cloud Workspace Auto-Sync',
                desc: 'Sync watchlists, theme & language to your account',
                val: cloudSyncEnabled,
                onToggle: () => toggleConfig('mi007_config_cloud_sync', setCloudSyncEnabled),
              },
              {
                title: 'Confirm Alert Resets',
                desc: 'Ask before clearing alert history',
                val: confirmReset,
                onToggle: () => toggleConfig('mi007_config_confirm_reset', setConfirmReset),
              },
            ].map((item) => (
              <div key={item.title} className="flex items-center justify-between gap-3 py-1">
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold">{item.title}</div>
                  <div className="text-[11px] opacity-60">{item.desc}</div>
                </div>
                <button
                  type="button"
                  onClick={item.onToggle}
                  className={`w-10 h-5.5 flex items-center rounded-full p-0.5 transition-colors shrink-0 cursor-pointer ${
                    item.val ? 'bg-emerald-500 justify-end' : 'bg-slate-500/40 justify-start'
                  }`}
                >
                  <span className="w-4 h-4 rounded-full bg-white shadow-sm" />
                </button>
              </div>
            ))}
          </div>

          {/* Section 3: Account & Security */}
          <div className="space-y-2.5 pt-4 border-t border-[var(--theme-card-border)]">
            <div className="text-[10px] font-mono font-bold uppercase tracking-wider opacity-55">
              Account &amp; Security
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Link
                href="/account/billing"
                onClick={onClose}
                className="px-3 py-1.5 rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] hover:border-emerald-500/50 text-xs font-semibold transition-colors"
              >
                💳 Billing &amp; Invoices
              </Link>
              <Link
                href="/pricing"
                onClick={onClose}
                className="px-3 py-1.5 rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] hover:border-emerald-500/50 text-xs font-semibold transition-colors"
              >
                ⚡ Plans &amp; Pricing
              </Link>
              <a
                href="/api/v1/user/export"
                className="px-3 py-1.5 rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] hover:border-emerald-500/50 text-xs font-semibold transition-colors"
              >
                📦 Export Data (JSON)
              </a>
              <button
                type="button"
                disabled={securityBusy || !user}
                onClick={handleRevokeAllSessions}
                className="px-3 py-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40"
              >
                {securityBusy ? 'Revoking...' : '🛡️ Log Out All Devices'}
              </button>
              {user && (
                <button
                  type="button"
                  onClick={() => {
                    if (
                      typeof window !== 'undefined' &&
                      window.confirm(
                        'Are you sure you want to delete your personal account? This will permanently delete your profile, saved alert settings, and phone verification.'
                      )
                    ) {
                      deleteUserAccount();
                      setUser(null);
                      onClose();
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 text-xs font-semibold transition-colors cursor-pointer"
                >
                  🗑️ {t('account.delete')}
                </button>
              )}
            </div>
            {securityMsg && (
              <p className="text-xs font-mono text-emerald-500">{securityMsg}</p>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[var(--theme-card-border)] bg-[var(--theme-card-surface)]/50 flex items-center justify-between">
          <span className="text-[11px] opacity-60">Saved automatically</span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
