'use client';

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { motion } from 'framer-motion';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { TickerTape } from '@/components/market/TickerTape';
import { MarketType } from '@/lib/types';
import { useMarket } from '@/lib/marketContext';
import { useAppTheme, THEMES, ThemeConfig } from '@/lib/themeContext';
import { useLanguage, AppLanguage, type TranslationKey } from '@/lib/i18n/languageContext';
import { SettingsModal } from '@/components/ui/SettingsModal';
import { LoginModal } from '@/components/auth/LoginModal';
import { Falcon3DLogo } from '@/components/3d/logos/Falcon3DLogo';
import {
  getUserAccount,
  logoutUser,
  deleteUserAccount,
  onAuthChange,
  UserAccount,
} from '@/lib/auth/userAccount';
import {
  evaluateSubscriptionAccess,
  fetchServerSubscriptionStatus,
  SubscriptionAccessState,
} from '@/lib/auth/subscriptionAccess';
import {
  AppNotification,
  NotificationPreferences,
  NotificationType,
} from '@/lib/terminal/notificationTypes';
import {
  pullCloudWorkspace,
  pushCloudWorkspace,
  resetCloudSyncSnapshot,
} from '@/lib/user/cloudWorkspaceSync';
import { workspaceSync } from '@/lib/workspaceSync';

interface NavbarProps {
  market?: MarketType;
  onMarketChange?: (m: MarketType) => void;
  activeTerminalTab?: string;
  onTerminalTabChange?: (tab: 'all' | 'commodities' | 'forex' | 'crypto' | 'charts' | 'alerts') => void;
}

const PUBLIC_NAV_LINKS: { href: string; labelKey: TranslationKey }[] = [
  { href: '/',        labelKey: 'nav.home' },
  { href: '/pricing', labelKey: 'nav.pricing' },
  { href: '/blog',    labelKey: 'nav.blog' },
  { href: '/about',   labelKey: 'nav.about' },
  { href: '/contact', labelKey: 'nav.contact' },
];

const TERMINAL_NAV_LINKS: { href: string; labelKey: TranslationKey }[] = [
  { href: '/terminal',          labelKey: 'nav.dashboard' },
  { href: '/chart/NIFTY',       labelKey: 'nav.charts' },
  { href: '/terminal/screener', labelKey: 'nav.screener' },
  { href: '/terminal/fno',      labelKey: 'nav.fno' },
  { href: '/academy',           labelKey: 'nav.academy' },
  { href: '/calendar',          labelKey: 'nav.calendar' },
  { href: '/news',              labelKey: 'nav.news' },
];

function getPlanBadge(access: SubscriptionAccessState | null): {
  label: string;
  title: string;
  className: string;
} {
  if (!access) {
    return {
      label: 'FREE',
      title: 'Checking plan status',
      className: 'border-current/20 bg-current/[0.05]',
    };
  }
  switch (access.tier) {
    case 'MASTER_PRO':
      return {
        label: 'MASTER PRO',
        title: access.tierLabel || 'Market Master Pro',
        className: 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400',
      };
    case 'PRO':
      return {
        label: 'PRO',
        title: access.tierLabel || 'Market Pro',
        className: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
      };
    case 'PULSE':
      return {
        label: 'PULSE',
        title: access.tierLabel || 'Market Pulse',
        className: 'border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-400',
      };
    case 'TRIAL':
      return {
        label: access.daysRemaining > 0 ? `TRIAL · ${access.daysRemaining}D` : 'TRIAL',
        title: access.tierLabel || '15-Day Free Trial',
        className: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
      };
    case 'UNSUBSCRIBED':
      return {
        label: access.isTrialExpired ? 'EXPIRED' : 'FREE',
        title: access.tierLabel || 'No Active Subscription',
        className: access.isTrialExpired
          ? 'border-rose-500/35 bg-rose-500/10 text-rose-600 dark:text-rose-400'
          : 'border-current/20 bg-current/[0.05]',
      };
    default:
      return {
        label: 'FREE',
        title: access.tierLabel || 'Free Account',
        className: 'border-current/20 bg-current/[0.05]',
      };
  }
}


export function Navbar({ market: propMarket, onMarketChange: propOnMarketChange, activeTerminalTab, onTerminalTabChange }: NavbarProps) {
  const pathname = usePathname();
  const context = useMarket();
  const { language, setLanguage, languages, currentLanguageConfig, t } = useLanguage();
  const { theme, setTheme, currentThemeConfig } = useAppTheme();
  const market = propMarket ?? context.market ?? 'USA';
  const isTerminalOrDashboard =
    pathname.startsWith('/terminal') ||
    pathname.startsWith('/dashboard') ||
    pathname.startsWith('/chart') ||
    pathname.startsWith('/screener') ||
    pathname.startsWith('/academy') ||
    pathname.startsWith('/calendar') ||
    pathname.startsWith('/news') ||
    pathname.startsWith('/account') ||
    pathname.startsWith('/fno');

  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [loginMode, setLoginMode] = useState<'signin' | 'signup'>('signin');
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [notificationMenuOpen, setNotificationMenuOpen] = useState(false);

  // ── Unified Per-User SQLite Notification Centre State (News, Calendar, Signals) ──
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [notifFilter, setNotifFilter] = useState<NotificationType>('ALL');
  const [notifLoading, setNotifLoading] = useState(false);
  const [notifAuthenticated, setNotifAuthenticated] = useState(false);
  const [notifPrefs, setNotifPrefs] = useState<NotificationPreferences | null>(null);
  const [notifPrefsOpen, setNotifPrefsOpen] = useState(false);
  const [desktopAlertsEnabled, setDesktopAlertsEnabled] = useState(false);

  const unreadCount = useMemo(() => notifications.filter((n) => !n.isRead).length, [notifications]);
  const seenNotificationIdsRef = useRef<Set<string>>(new Set());
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [planAccess, setPlanAccess] = useState<SubscriptionAccessState | null>(null);
  const planBadge = useMemo(() => getPlanBadge(planAccess), [planAccess]);

  const [brandHovered, setBrandHovered] = useState(false);

  const accountMenuRef = useRef<HTMLDivElement>(null);
  const notificationMenuRef = useRef<HTMLDivElement>(null);

  const hasHydratedNotifsRef = useRef(false);

  const fireDesktopAlertsSafely = useCallback((active: AppNotification[]) => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;
    // Strictly opt-in: only fire OS popups when user explicitly enabled them and has not muted them
    const explicitlyEnabled = localStorage.getItem('mi007_desktop_alerts_enabled') === 'true';
    const isMuted = localStorage.getItem('mi007_desktop_alerts_muted') === 'true';
    if (!explicitlyEnabled || isMuted) return;

    // Never fire a burst of popups on initial page load / hydration
    if (!hasHydratedNotifsRef.current) return;

    let persistedIds: string[] = [];
    try {
      const raw = localStorage.getItem('mi007_notified_desktop_ids');
      if (raw) persistedIds = JSON.parse(raw);
    } catch {}
    const notifiedSet = new Set<string>(persistedIds);

    // Cap to at most 1 OS popup per sync cycle and deduplicate via persisted IDs + OS tag
    let fired = 0;
    for (const n of active) {
      if (fired >= 1) break;
      if (!seenNotificationIdsRef.current.has(n.id) && !notifiedSet.has(n.id) && !n.isRead && n.priority === 'HIGH') {
        try {
          new Notification(n.title, { body: n.desc, icon: '/favicon.ico', tag: n.id });
          notifiedSet.add(n.id);
          fired++;
        } catch {}
      }
    }

    if (fired > 0) {
      try {
        localStorage.setItem('mi007_notified_desktop_ids', JSON.stringify(Array.from(notifiedSet).slice(-200)));
      } catch {}
    }
  }, []);

  // Load strictly per-user SQLite notifications from API
  const loadNotifications = useCallback(async (silent = false, force = false) => {
    try {
      if (!silent) setNotifLoading(true);
      const url = force ? '/api/terminal/notifications?refresh=1' : '/api/terminal/notifications';
      const res = await fetch(url, { cache: 'no-store', credentials: 'include' });
      if (res.ok) {
        const data = await res.json();
        setNotifAuthenticated(Boolean(data.authenticated));
        if (data.preferences) {
          setNotifPrefs(data.preferences);
        } else if (!data.authenticated) {
          setNotifPrefs(null);
        }
        if (Array.isArray(data.notifications)) {
          const active: AppNotification[] = data.notifications;

          if (silent && data.authenticated) {
            fireDesktopAlertsSafely(active);
          }

          seenNotificationIdsRef.current = new Set(active.map((n) => n.id));
          hasHydratedNotifsRef.current = true;
          setNotifications(active);
        }
      }
    } catch (err) {
      console.warn('[Navbar] Failed to sync notifications:', err);
    } finally {
      if (!silent) setNotifLoading(false);
    }
  }, [fireDesktopAlertsSafely]);

  useEffect(() => {
    loadNotifications(true);
    // Fallback safety poll every 120s in case SSE stream is interrupted
    const interval = setInterval(() => {
      loadNotifications(true);
    }, 120_000);
    // Listen for real-time triggered alerts dispatched anywhere in the app
    const onAppNotification = (e: Event) => {
      const detail = (e as CustomEvent<AppNotification>).detail;
      if (!detail || !detail.id) return;
      setNotifications((prev) => {
        if (prev.some((item) => item.id === detail.id)) return prev;
        return [{ ...detail, isRead: false }, ...prev].slice(0, 50);
      });
    };
    window.addEventListener('mi007:notification', onAppNotification);
    return () => {
      clearInterval(interval);
      window.removeEventListener('mi007:notification', onAppNotification);
    };
  }, [loadNotifications]);

  // Real-time Server-Sent Events (SSE) push stream for authenticated users
  useEffect(() => {
    if (!notifAuthenticated || typeof window === 'undefined' || typeof EventSource === 'undefined') return;
    const es = new EventSource('/api/terminal/notifications/stream');
    const onNotifications = (e: MessageEvent) => {
      try {
        const data = JSON.parse(e.data);
        if (data.preferences) setNotifPrefs(data.preferences);
        if (Array.isArray(data.notifications)) {
          const active: AppNotification[] = data.notifications;
          fireDesktopAlertsSafely(active);
          seenNotificationIdsRef.current = new Set(active.map((n) => n.id));
          hasHydratedNotifsRef.current = true;
          setNotifications(active);
        }
      } catch {}
    };
    es.addEventListener('notifications', onNotifications as EventListener);
    return () => {
      es.removeEventListener('notifications', onNotifications as EventListener);
      es.close();
    };
  }, [notifAuthenticated, fireDesktopAlertsSafely]);

  // Check desktop browser notification opt-in & mute state (OFF by default to prevent unsolicited OS popups)
  useEffect(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      const explicitlyEnabled = localStorage.getItem('mi007_desktop_alerts_enabled') === 'true';
      const isMuted = localStorage.getItem('mi007_desktop_alerts_muted') === 'true';
      setDesktopAlertsEnabled(Notification.permission === 'granted' && explicitlyEnabled && !isMuted);
    }
  }, []);

  const disableDesktopAlerts = () => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('mi007_desktop_alerts_enabled', 'false');
      localStorage.setItem('mi007_desktop_alerts_muted', 'true');
    }
    setDesktopAlertsEnabled(false);
  };

  const requestDesktopPermission = async () => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      // If currently enabled, clicking toggles desktop alerts OFF immediately without needing browser settings
      if (desktopAlertsEnabled) {
        disableDesktopAlerts();
        return;
      }
      try {
        const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
        if (perm === 'granted') {
          localStorage.setItem('mi007_desktop_alerts_enabled', 'true');
          localStorage.setItem('mi007_desktop_alerts_muted', 'false');
          setDesktopAlertsEnabled(true);
          new Notification('MI-007 Notifications Activated', {
            body: 'You will receive real-time alerts for Breaking Market News, Macro Calendar releases, and SMC triggers.',
            icon: '/favicon.ico',
            tag: 'mi007-activated',
          });
        } else {
          setDesktopAlertsEnabled(false);
        }
      } catch (err) {
        console.warn('Desktop notification error:', err);
      }
    }
  };

  const markAllAsRead = async () => {
    if (!notifAuthenticated || unreadCount === 0) return;
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    try {
      await fetch('/api/terminal/notifications/read', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
    } catch {}
  };

  const dismissNotification = async (id: string) => {
    setNotifications((prev) => prev.filter((item) => item.id !== id));
    if (!notifAuthenticated) return;
    try {
      await fetch('/api/terminal/notifications/dismiss', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: [id] }),
      });
    } catch {}
  };

  const clearAllNotifications = async () => {
    setNotifications([]);
    if (!notifAuthenticated) return;
    try {
      await fetch('/api/terminal/notifications/dismiss', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
    } catch {}
  };

  const toggleNotifPref = async (key: 'newsEnabled' | 'calendarEnabled' | 'signalsEnabled' | 'highImpactOnly') => {
    if (!notifAuthenticated || !notifPrefs) return;
    const nextVal = !notifPrefs[key];
    setNotifPrefs({ ...notifPrefs, [key]: nextVal });
    try {
      const res = await fetch('/api/terminal/notifications/preferences', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [key]: nextVal }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.preferences) setNotifPrefs(data.preferences);
        loadNotifications(true);
      }
    } catch {}
  };

  // Filtered notifications
  const filteredNotifications = useMemo(() => {
    if (notifFilter === 'ALL') return notifications;
    return notifications.filter((n) => n.type === notifFilter);
  }, [notifications, notifFilter]);

  // Category counts
  const notifCounts = useMemo(() => {
    return {
      all: notifications.length,
      news: notifications.filter((n) => n.type === 'NEWS').length,
      calendar: notifications.filter((n) => n.type === 'CALENDAR').length,
      signal: notifications.filter((n) => n.type === 'SIGNAL').length,
    };
  }, [notifications]);

  useEffect(() => {
    setCurrentUser(getUserAccount());
    setPlanAccess(evaluateSubscriptionAccess());
    const unsubscribe = onAuthChange((acc) => {
      setCurrentUser(acc);
      setPlanAccess(evaluateSubscriptionAccess());
      // Immediately switch SQLite inbox & cloud workspace on login / logout / account switch
      setNotifications([]);
      setNotifPrefsOpen(false);
      resetCloudSyncSnapshot();
      loadNotifications(true);
      if (acc) {
        pullCloudWorkspace();
      }
    });
    const unsubSync = workspaceSync.subscribe((ev) => {
      if (ev.type === 'USER_SESSION_CHANGED') {
        // Another tab logged out or switched accounts: reload so no in-memory user data leaks
        try {
          window.location.reload();
        } catch {}
      }
    });
    return () => {
      unsubscribe();
      unsubSync();
    };
  }, [loadNotifications]);

  // Sync authoritative server subscription tier (PRO / MASTER PRO / PULSE / TRIAL)
  useEffect(() => {
    if (!currentUser) {
      setPlanAccess(null);
      return;
    }
    let cancelled = false;
    setPlanAccess(evaluateSubscriptionAccess());
    fetchServerSubscriptionStatus().then((serverState) => {
      if (!cancelled && serverState) {
        setPlanAccess(serverState);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [currentUser?.id]);

  // Refresh badge when opening the account dropdown so plan upgrades reflect immediately
  useEffect(() => {
    if (!accountMenuOpen || !currentUser) return;
    let cancelled = false;
    fetchServerSubscriptionStatus().then((serverState) => {
      if (!cancelled && serverState) {
        setPlanAccess(serverState);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [accountMenuOpen, currentUser]);

  // Automatic cross-device cloud workspace sync (watchlists, templates, drawings, F&O strategies, SMC alerts)
  useEffect(() => {
    if (!notifAuthenticated) return;
    if (typeof window !== 'undefined' && localStorage.getItem('mi007_config_cloud_sync') === 'false') {
      return;
    }
    pullCloudWorkspace();
    const interval = setInterval(() => {
      if (localStorage.getItem('mi007_config_cloud_sync') !== 'false') {
        pushCloudWorkspace(false);
      }
    }, 20_000);
    const onVisibility = () => {
      if (document.visibilityState === 'hidden' && localStorage.getItem('mi007_config_cloud_sync') !== 'false') {
        pushCloudWorkspace(false);
      }
    };
    const onBeforeUnload = () => {
      if (localStorage.getItem('mi007_config_cloud_sync') !== 'false') {
        pushCloudWorkspace(false);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [notifAuthenticated]);

  // Click outside & Escape key handler to close Account/Settings, Notification & Charts dropdowns
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
      if (notificationMenuRef.current && !notificationMenuRef.current.contains(e.target as Node)) {
        setNotificationMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAccountMenuOpen(false);
        setNotificationMenuOpen(false);
      }
    };

    if (accountMenuOpen || notificationMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [accountMenuOpen, notificationMenuOpen]);

  const handleMarketChange = (m: MarketType) => {
    if (propOnMarketChange) {
      propOnMarketChange(m);
    }
    context.setMarket(m);
  };

  useEffect(() => {
    const handler = () => setScrolled(window.scrollY > 12);
    window.addEventListener('scroll', handler, { passive: true });
    return () => window.removeEventListener('scroll', handler);
  }, []);

  return (
    <header
      className={`fixed top-0 left-0 right-0 z-50 transition-all duration-300 border-b ${
        scrolled ? 'shadow-sm backdrop-blur-md' : 'backdrop-blur-sm'
      }`}
    >
      <div className="mx-auto flex h-14 sm:h-[60px] max-w-[1600px] items-center justify-between gap-2 px-2.5 sm:px-4 lg:px-6">
        {/* ── Cyber Falcon Logo with Interactive 3D Pop-Up (Zero Background) ── */}
        <Link
          href="/"
          className="flex items-center gap-2 sm:gap-3.5 select-none group min-w-0 flex-1 sm:flex-initial overflow-hidden"
          onMouseEnter={() => setBrandHovered(true)}
          onMouseLeave={() => setBrandHovered(false)}
        >
          <div className="relative z-50 h-9 w-9 sm:h-[50px] sm:w-[50px] flex-shrink-0 flex items-center justify-center overflow-visible">
            <Falcon3DLogo
              src="/images/logo-falcon-transparent.png"
              alt="MARKET INTELLIGENCE - 007"
              width={50}
              height={50}
              priority
              className="w-full h-full object-contain"
              popoutScale={1.12}
              isNavbar={true}
              isHoveredExternal={brandHovered}
            />
          </div>
          <div className="flex flex-col leading-none min-w-0 justify-center">
            <span className="navbar-brand-title brand-title-dark text-[13.5px] sm:text-[16px] md:text-[17px] font-black tracking-[0.06em] uppercase whitespace-nowrap truncate">
              <span className="sm:hidden">MI - 007</span>
              <span className="hidden sm:inline">MARKET INTELLIGENCE - 007</span>
            </span>
            {/* Tagline Always Visible */}
            <span className="navbar-brand-subtitle text-[7.5px] sm:text-[9.5px] tracking-[0.14em] sm:tracking-[0.2em] font-semibold uppercase font-mono mt-0.5 sm:mt-1 opacity-75 truncate block">
              {t('nav.tagline')}
            </span>
          </div>
        </Link>

        {/* ── Desktop Nav Links (High Contrast, Clear Active State) ── */}
        <nav className="hidden lg:flex items-center gap-1 xl:gap-1.5">
          {(isTerminalOrDashboard ? TERMINAL_NAV_LINKS : PUBLIC_NAV_LINKS).map(({ href, labelKey }) => {
            const isChartsTab = pathname === '/terminal' && activeTerminalTab === 'charts';
            const isActive =
              (href === '/terminal'
                ? (pathname === '/terminal' && !isChartsTab) || pathname === '/dashboard'
                : pathname === href) ||
              (href === '/chart/NIFTY' && (pathname.startsWith('/chart') || isChartsTab)) ||
              (href === '/terminal/screener' && (pathname.startsWith('/terminal/screener') || pathname.startsWith('/screener'))) ||
              (href === '/terminal/fno' && (pathname.startsWith('/terminal/fno') || pathname.startsWith('/fno'))) ||
              (href === '/academy' && (pathname.startsWith('/academy') || pathname.startsWith('/terminal/academy'))) ||
              (href === '/calendar' && pathname.startsWith('/calendar')) ||
              (href === '/news' && pathname.startsWith('/news'));
            return (
              <Link
                key={href}
                href={href}
                onClick={(e) => {
                  if (href === '/terminal' && pathname === '/terminal' && onTerminalTabChange) {
                    e.preventDefault();
                    onTerminalTabChange('all');
                  }
                }}
                className={`relative px-3 py-1 rounded-md text-[13px] sm:text-[13.5px] font-semibold transition-all duration-150 ${
                  isActive ? 'nav-link-active' : 'nav-link-inactive'
                }`}
              >
                {t(labelKey)}
                {isActive && (
                  <motion.span
                    layoutId="mi007-nav-active-indicator"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute left-2.5 right-2.5 -bottom-[2px] h-[2px] rounded-full bg-current opacity-85 pointer-events-none"
                  />
                )}
              </Link>
            );
          })}
        </nav>

        {/* ── Top-Right Institutional Cluster: Single Terminal CTA + 1 Unified Account/Settings Icon ── */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {/* ── Single Launch / Exit Terminal Button (Directly before Bell Icon) ── */}
          {isTerminalOrDashboard && currentUser ? (
            <Link
              href="/"
              className="inline-flex items-center justify-center whitespace-nowrap rounded-md bg-rose-600 hover:bg-rose-700 text-white border border-rose-600 px-2.5 sm:px-3.5 py-1.5 text-[10px] sm:text-[11px] font-mono font-bold tracking-wider transition-all shadow-xs cursor-pointer active:scale-95"
            >
              <span className="sm:hidden">EXIT</span>
              <span className="hidden sm:inline">EXIT TERMINAL</span>
            </Link>
          ) : (
            <Link
              href="/terminal"
              className="inline-flex items-center justify-center whitespace-nowrap rounded-md bg-emerald-600 hover:bg-emerald-700 text-white border border-emerald-600 px-2.5 sm:px-3.5 py-1.5 text-[10px] sm:text-[11px] font-mono font-bold tracking-wider transition-all shadow-xs cursor-pointer active:scale-95"
            >
              <span className="sm:hidden">TERMINAL</span>
              <span className="hidden sm:inline">{t('nav.launchTerminal')}</span>
            </Link>
          )}

          {currentUser ? (
            <>
          {/* ── Notification Bell Icon with Live Alerts Flyout ── */}
          <div className="relative" ref={notificationMenuRef}>
            <button
              type="button"
              onClick={() => {
                const nextOpen = !notificationMenuOpen;
                setNotificationMenuOpen(nextOpen);
                setAccountMenuOpen(false);
                if (nextOpen) {
                  markAllAsRead();
                }
              }}
              className={`account-menu-btn relative flex items-center justify-center w-8.5 h-8.5 rounded-md border transition-all duration-150 cursor-pointer active:scale-95 ${
                notificationMenuOpen ? 'ring-1 ring-current/40 border-current/40' : 'opacity-90 hover:opacity-100'
              }`}
              title="Market Alerts & Notifications"
              aria-label="Market Notifications"
              aria-expanded={notificationMenuOpen}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                <path
                  d="M18 8.5a6 6 0 1 0-12 0c0 5.5-2.5 7.5-2.5 7.5h17S18 14 18 8.5Z"
                  fill="currentColor"
                  fillOpacity="0.1"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M10 19a2 2 0 0 0 4 0"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              {unreadCount > 0 && (
                <span className="notif-count-badge absolute -top-1.5 -right-1.5 min-w-[17px] h-[17px] px-1 flex items-center justify-center rounded-full text-[9.5px] font-bold font-mono leading-none shadow-xs">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </button>

            {/* Notification Flyout Menu */}
            {notificationMenuOpen && (
              <div className="account-settings-dropdown absolute right-0 mt-2 w-80 sm:w-96 rounded-lg p-3 flex flex-col gap-2.5 z-50 animate-in fade-in slide-in-from-top-2 duration-150">
                {/* Header with Title, Count, Sync & Clear */}
                <div className="flex items-center justify-between px-1.5 py-1 border-b border-current/15 pb-2">
                  <div className="flex items-center gap-2">
                    <span className={`w-1.5 h-1.5 rounded-full ${notifCounts.all > 0 ? 'bg-current animate-pulse' : 'bg-current/35'}`} />
                    <span className="text-[11px] font-mono font-bold uppercase tracking-wider">
                      {t('notif.title')}
                    </span>
                    {notifCounts.all > 0 && (
                      <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded border border-current/20 bg-current/5">
                        {notifCounts.all}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {notifAuthenticated && (
                      <button
                        type="button"
                        onClick={() => setNotifPrefsOpen((v) => !v)}
                        className={`p-1 rounded-md hover:bg-current/10 cursor-pointer transition-colors ${notifPrefsOpen ? 'bg-current/15 opacity-100' : 'opacity-65 hover:opacity-100'}`}
                        title="Notification preferences"
                        aria-label="Notification preferences"
                      >
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                          <circle cx="12" cy="12" r="3" />
                          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09c-.66 0-1.25.4-1.51 1z" />
                        </svg>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => loadNotifications(false, true)}
                      disabled={notifLoading}
                      className="p-1 rounded-md opacity-70 hover:opacity-100 hover:bg-current/10 cursor-pointer disabled:opacity-40 transition-colors"
                      title="Refresh notifications"
                      aria-label="Refresh notifications"
                    >
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={notifLoading ? 'animate-spin' : ''}>
                        <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                        <polyline points="21 3 21 9 15 9" />
                      </svg>
                    </button>
                    {notifCounts.all > 0 && (
                      <button
                        type="button"
                        onClick={clearAllNotifications}
                        className="text-[11px] font-mono opacity-75 hover:opacity-100 hover:underline cursor-pointer"
                      >
                        Clear All
                      </button>
                    )}
                  </div>
                </div>

                {/* Per-User SQLite Notification Preferences Drawer */}
                {notifAuthenticated && notifPrefsOpen && notifPrefs && (
                  <div className="p-2.5 rounded-md border border-current/15 bg-current/[0.04] flex flex-col gap-1.5 text-[11px] font-mono">
                    <div className="text-[10px] uppercase tracking-wider opacity-60 font-semibold mb-0.5">
                      Your Alert Feeds (Saved to Account)
                    </div>
                    {(
                      [
                        { key: 'newsEnabled', label: 'Breaking Market News' },
                        { key: 'calendarEnabled', label: 'Economic Calendar Releases' },
                        { key: 'signalsEnabled', label: 'My SMC & Price Alerts' },
                        { key: 'highImpactOnly', label: 'High Impact Only' },
                      ] as const
                    ).map((pref) => (
                      <label key={pref.key} className="flex items-center justify-between cursor-pointer py-0.5">
                        <span>{pref.label}</span>
                        <input
                          type="checkbox"
                          checked={notifPrefs[pref.key]}
                          onChange={() => toggleNotifPref(pref.key)}
                          className="accent-slate-900 dark:accent-slate-100 cursor-pointer"
                        />
                      </label>
                    ))}
                  </div>
                )}

                {/* Filter Tabs */}
                <div className="grid grid-cols-4 gap-1 p-0.5 rounded-md border border-current/15 bg-current/[0.04] text-[11px] font-mono font-semibold">
                  {(
                    [
                      { id: 'ALL', label: `All (${notifCounts.all})` },
                      { id: 'NEWS', label: `News (${notifCounts.news})` },
                      { id: 'CALENDAR', label: `Macro (${notifCounts.calendar})` },
                      { id: 'SIGNAL', label: `Signals (${notifCounts.signal})` },
                    ] as const
                  ).map((tab) => {
                    const active = notifFilter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setNotifFilter(tab.id)}
                        className={`py-1 rounded text-[10px] sm:text-[10.5px] truncate transition-all cursor-pointer ${
                          active
                            ? 'inst-primary-btn font-bold'
                            : 'opacity-70 hover:opacity-100'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                {/* Notifications List */}
                <div className="flex flex-col gap-1.5 max-h-80 overflow-y-auto pr-0.5">
                  {filteredNotifications.length === 0 ? (
                    <div className="py-7 px-4 text-center flex flex-col items-center justify-center gap-2">
                      <div className="w-9 h-9 rounded-md border border-current/15 bg-current/[0.04] flex items-center justify-center opacity-75">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                        </svg>
                      </div>
                      <div className="text-xs font-mono font-bold">
                        {notifAuthenticated ? 'No notifications' : 'Sign in for live alerts'}
                      </div>
                      <p className="text-[11px] opacity-65 leading-relaxed max-w-[240px]">
                        {!notifAuthenticated
                          ? 'Sign in to get your own private inbox for live breaking news, macro calendar releases, and SMC alerts.'
                          : notifFilter === 'ALL'
                          ? "You're all caught up. New breaking news, upcoming macro releases, and triggered SMC alerts will appear here."
                          : `No ${notifFilter.toLowerCase()} notifications right now.`}
                      </p>
                      {!notifAuthenticated ? (
                        <button
                          type="button"
                          onClick={() => {
                            setNotificationMenuOpen(false);
                            setLoginOpen(true);
                          }}
                          className="inst-primary-btn mt-1 text-[11px] font-mono font-semibold px-3 py-1 rounded-md transition-colors cursor-pointer"
                        >
                          Sign In →
                        </button>
                      ) : (
                        <Link
                          href="/terminal"
                          onClick={() => setNotificationMenuOpen(false)}
                          className="mt-1 text-[11px] font-mono font-semibold px-3 py-1 rounded-md border border-current/20 hover:bg-current/10 transition-colors cursor-pointer"
                        >
                          Manage Alerts →
                        </Link>
                      )}
                    </div>
                  ) : (
                    filteredNotifications.map((n) => (
                        <Link
                          key={n.id}
                          href={n.href}
                          onClick={() => setNotificationMenuOpen(false)}
                          className="group relative p-2.5 rounded-md border border-current/12 bg-current/[0.03] hover:border-current/35 transition-all flex items-start gap-2 text-left cursor-pointer"
                        >
                          <div className="flex-1 min-w-0 pr-5">
                            <div className="flex items-center gap-1.5 flex-wrap mb-1">
                              {n.isBreaking && (
                                <span className="px-1.5 py-0.2 rounded bg-rose-600 text-white text-[9px] font-mono font-bold uppercase tracking-wider">
                                  BREAKING
                                </span>
                              )}
                              <span className="px-1.5 py-0.2 rounded border border-current/20 bg-current/[0.05] text-[9px] font-mono font-semibold uppercase tracking-wider opacity-85">
                                {n.badge}
                              </span>
                              <span className="text-[10px] font-mono opacity-50 ml-auto shrink-0">{n.time}</span>
                            </div>

                            <div className="text-xs font-semibold font-mono leading-snug line-clamp-2 group-hover:underline">
                              {n.title}
                            </div>
                            <p className="text-[11px] opacity-70 leading-snug mt-1 line-clamp-2">{n.desc}</p>

                            <div className="flex items-center justify-between mt-1.5 pt-1 border-t border-current/10 text-[10px] font-mono font-semibold opacity-75">
                              <span className="px-1.5 py-0.5 rounded border border-current/15 bg-current/[0.04]">{n.market}</span>
                              <span className="opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-0.5">
                                Open {n.type === 'CALENDAR' ? 'Calendar' : n.type === 'NEWS' ? 'News' : 'Chart'} →
                              </span>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              dismissNotification(n.id);
                            }}
                            className="absolute top-2 right-2 w-5 h-5 rounded-md flex items-center justify-center opacity-40 hover:opacity-100 hover:bg-current/10 transition-all text-xs font-mono cursor-pointer"
                            title="Dismiss notification"
                            aria-label="Dismiss notification"
                          >
                            ✕
                          </button>
                        </Link>
                      ))
                  )}
                </div>

                {/* Footer with Quick Links & Desktop Notification Toggle */}
                <div className="border-t border-current/15 pt-2 flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-[10.5px] font-mono font-semibold opacity-80">
                    <Link
                      href="/terminal/screener"
                      onClick={() => setNotificationMenuOpen(false)}
                      className="hover:opacity-100 hover:underline flex items-center gap-0.5 group"
                    >
                      <span>Screeners</span>
                      <span className="opacity-50 group-hover:translate-x-0.5 transition-transform">→</span>
                    </Link>
                    <Link
                      href="/academy"
                      onClick={() => setNotificationMenuOpen(false)}
                      className="hover:opacity-100 hover:underline flex items-center gap-0.5 group"
                    >
                      <span>Academy</span>
                      <span className="opacity-50 group-hover:translate-x-0.5 transition-transform">→</span>
                    </Link>
                    <Link
                      href="/calendar"
                      onClick={() => setNotificationMenuOpen(false)}
                      className="hover:opacity-100 hover:underline flex items-center gap-0.5 group"
                    >
                      <span>Calendar</span>
                      <span className="opacity-50 group-hover:translate-x-0.5 transition-transform">→</span>
                    </Link>
                    <Link
                      href="/news"
                      onClick={() => setNotificationMenuOpen(false)}
                      className="hover:opacity-100 hover:underline flex items-center gap-0.5 group"
                    >
                      <span>Newsroom</span>
                      <span className="opacity-50 group-hover:translate-x-0.5 transition-transform">→</span>
                    </Link>
                  </div>

                  {/* Browser Desktop Notification Toggle */}
                  <div className="pt-1.5 border-t border-current/10 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={requestDesktopPermission}
                      className="text-[10px] font-mono opacity-75 hover:opacity-100 flex items-center gap-1.5 cursor-pointer transition-opacity"
                      title={desktopAlertsEnabled ? 'Click to mute desktop/browser alerts' : 'Click to enable desktop/browser alerts'}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${desktopAlertsEnabled ? 'bg-emerald-500' : 'bg-current/40'}`} />
                      <span>{desktopAlertsEnabled ? 'Desktop alerts ON (click to pause)' : 'Enable browser alerts'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (desktopAlertsEnabled) {
                          disableDesktopAlerts();
                        }
                        setNotificationMenuOpen(false);
                      }}
                      className="text-[10px] font-mono opacity-65 hover:opacity-100 cursor-pointer"
                    >
                      {desktopAlertsEnabled ? 'Mute & Dismiss' : 'Dismiss'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* ── 1 Unified Icon for Settings & Login (Like Top Platforms) ── */}
          <div className="relative" ref={accountMenuRef}>
            <button
              type="button"
              onClick={() => setAccountMenuOpen((v) => !v)}
              className={`account-menu-btn relative flex items-center justify-center w-8.5 h-8.5 rounded-md border transition-all duration-150 cursor-pointer active:scale-95 ${
                accountMenuOpen ? 'ring-1 ring-current/40 border-current/40' : 'opacity-90 hover:opacity-100'
              }`}
              title={currentUser ? `${currentUser.name} · Settings & Themes` : 'Account, Settings & Themes'}
              aria-label="Account, Settings and Themes"
              aria-expanded={accountMenuOpen}
            >
              {/* Crisp Institutional User Profile Icon */}
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
              >
                <circle
                  cx="12"
                  cy="8"
                  r="4"
                  fill="currentColor"
                  fillOpacity="0.1"
                  stroke="currentColor"
                  strokeWidth="1.75"
                />
                <path
                  d="M4.5 20.2c.9-3.1 3.9-5.2 7.5-5.2s6.6 2.1 7.5 5.2"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                />
              </svg>

              {/* Status / Active Theme Pip */}
              <span
                className={`absolute -top-1 -right-1 w-2 h-2 rounded-full border border-white/80 ${
                  currentUser ? 'bg-emerald-500' : ''
                }`}
                style={!currentUser ? { backgroundColor: currentThemeConfig.palette.accent } : undefined}
                title={currentUser ? `Connected: ${currentUser.name}` : `Theme: ${currentThemeConfig.name}`}
              />
            </button>

            {/* ── Institutional Account & Settings Menu ── */}
            {accountMenuOpen && (
              <div className="account-settings-dropdown absolute right-0 mt-2 w-72 rounded-lg py-2 z-50 animate-in fade-in slide-in-from-top-2 duration-150 border border-[var(--theme-card-border)]">
                {/* 1. Profile Header or Sign In */}
                {currentUser ? (
                  <div className="px-3.5 py-2.5 border-b border-current/10 flex items-center gap-2.5">
                    <div className="w-8.5 h-8.5 rounded-md border border-current/25 bg-current/[0.06] flex items-center justify-center font-mono font-bold text-sm shrink-0">
                      {(currentUser.name || 'T').charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="font-semibold text-[13px] truncate">
                          {currentUser.name}
                        </span>
                        <span
                          title={planBadge.title}
                          className={`text-[9px] font-mono font-semibold px-1.5 py-0.5 rounded border shrink-0 ${planBadge.className}`}
                        >
                          {planBadge.label}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono opacity-65 truncate">
                        {currentUser.email}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="px-2.5 pb-2 border-b border-current/10">
                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        setLoginOpen(true);
                      }}
                      className="inst-primary-btn w-full px-3 py-2 rounded-md font-semibold text-xs flex items-center justify-between transition-colors cursor-pointer"
                    >
                      <span>{t('account.signIn')}</span>
                      <span>→</span>
                    </button>
                  </div>
                )}

                {/* 2. Clean Menu: Billing, Settings, Sign Out */}
                <div className="py-1.5 px-1.5 flex flex-col gap-0.5">
                  {currentUser && (
                    <Link
                      href="/account/billing"
                      onClick={() => setAccountMenuOpen(false)}
                      className="w-full flex items-center justify-between px-2.5 py-2 rounded-md hover:bg-current/[0.07] transition-colors text-[12.5px] font-medium group"
                    >
                      <span className="flex items-center gap-2.5">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="opacity-70">
                          <rect x="2" y="5" width="20" height="14" rx="2" />
                          <line x1="2" y1="10" x2="22" y2="10" />
                        </svg>
                        <span>{t('account.billing')}</span>
                      </span>
                      <span className="text-xs opacity-40">›</span>
                    </Link>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      setSettingsOpen(true);
                    }}
                    className="w-full flex items-center justify-between px-2.5 py-2 rounded-md hover:bg-current/[0.07] transition-colors text-left cursor-pointer group"
                  >
                    <span className="flex items-center gap-2.5 text-[12.5px] font-medium">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="opacity-70">
                        <circle cx="12" cy="12" r="3" />
                        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09c-.66 0-1.25.4-1.51 1z" />
                      </svg>
                      <span>{t('account.settings')}</span>
                    </span>
                    <span className="text-[10px] font-mono opacity-50">⌘,</span>
                  </button>
                </div>

                {/* 3. Sign Out */}
                {currentUser && (
                  <div className="pt-1.5 px-1.5 border-t border-current/10">
                    <button
                      type="button"
                      onClick={() => {
                        logoutUser();
                        setCurrentUser(null);
                        setAccountMenuOpen(false);
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md hover:bg-current/[0.07] text-[12.5px] font-medium transition-colors cursor-pointer text-left"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="opacity-70">
                        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                        <polyline points="16 17 21 12 16 7" />
                        <line x1="21" y1="12" x2="9" y2="12" />
                      </svg>
                      <span>{t('account.signOut')}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
            </>
          ) : (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setLoginMode('signin');
                  setLoginOpen(true);
                }}
                className="account-menu-btn h-8.5 px-3 rounded-md border text-[12px] font-mono font-semibold transition-all duration-150 cursor-pointer active:scale-95 hover:opacity-100 opacity-90"
              >
                Log In
              </button>
              <button
                type="button"
                onClick={() => {
                  setLoginMode('signup');
                  setLoginOpen(true);
                }}
                className="inst-primary-btn h-8.5 px-3 rounded-md text-[12px] font-mono font-semibold transition-all duration-150 cursor-pointer active:scale-95"
              >
                Sign Up
              </button>
            </div>
          )}

          {/* Mobile hamburger - 44x44px minimum touch target for iOS & Android */}
          <button
            type="button"
            aria-label="Toggle navigation menu"
            className="lg:hidden flex items-center justify-center min-h-[44px] min-w-[44px] p-2 rounded-md touch-manipulation cursor-pointer opacity-80 hover:opacity-100"
            onClick={() => setMenuOpen((v) => !v)}
          >
            <svg width="22" height="22" viewBox="0 0 20 20" fill="currentColor">
              {menuOpen ? (
                <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
              ) : (
                <path fillRule="evenodd" d="M3 5a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zM3 10a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zM3 15a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1z" clipRule="evenodd" />
              )}
            </svg>
          </button>
        </div>
      </div>

      {/* ── Seamless Horizontal Micro Ticker Ribbon Loop ── */}
      <TickerTape market={market} />

      {/* ── Mobile Menu with iOS Safe Area Handling ── */}
      {menuOpen && (
        <div className="lg:hidden mobile-drawer-panel border-t px-4 py-3 pb-6 safe-bottom flex flex-col gap-2 shadow-xl max-h-[calc(100dvh-5.5rem)] overflow-y-auto">
          {/* Mobile Quick Action Buttons: Combined Settings & Login */}
          <div className="py-2.5 border-b border-current/15 mb-2 flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                setSettingsOpen(true);
              }}
              className="flex-1 flex items-center justify-center gap-2 px-3 py-2.5 rounded-md border border-current/25 text-[12.5px] font-mono font-semibold active:scale-95 cursor-pointer opacity-85 hover:opacity-100"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
              <span>Settings & Themes</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                setLoginOpen(true);
              }}
              className="inst-primary-btn flex-1 flex items-center justify-center gap-2 px-3 py-2.5 rounded-md text-[12.5px] font-mono font-semibold active:scale-95 cursor-pointer"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
                <circle cx="12" cy="7" r="4" />
              </svg>
              <span className="truncate">{currentUser ? currentUser.name : 'Sign In'}</span>
            </button>
          </div>

          {(isTerminalOrDashboard ? TERMINAL_NAV_LINKS : PUBLIC_NAV_LINKS).map(({ href, labelKey }) => {
            const isChartsTab = pathname === '/terminal' && activeTerminalTab === 'charts';
            const isActive =
              (href === '/terminal'
                ? (pathname === '/terminal' && !isChartsTab) || pathname === '/dashboard'
                : pathname === href) ||
              (href === '/chart/NIFTY' && (pathname.startsWith('/chart') || isChartsTab)) ||
              (href === '/terminal/screener' && (pathname.startsWith('/terminal/screener') || pathname.startsWith('/screener'))) ||
              (href === '/terminal/fno' && (pathname.startsWith('/terminal/fno') || pathname.startsWith('/fno'))) ||
              (href === '/academy' && (pathname.startsWith('/academy') || pathname.startsWith('/terminal/academy'))) ||
              (href === '/calendar' && pathname.startsWith('/calendar')) ||
              (href === '/news' && pathname.startsWith('/news'));
            return (
              <Link
                key={href}
                href={href}
                onClick={(e) => {
                  setMenuOpen(false);
                  if (href === '/terminal' && pathname === '/terminal' && onTerminalTabChange) {
                    e.preventDefault();
                    onTerminalTabChange('all');
                  }
                }}
                className={`block px-3.5 py-3 rounded-md text-[15px] font-semibold min-h-[44px] flex items-center transition-colors ${
                  isActive ? 'nav-link-active' : 'nav-link-inactive'
                }`}
              >
                {t(labelKey)}
              </Link>
            );
          })}

          {isTerminalOrDashboard && currentUser ? (
            <Link
              href="/"
              onClick={() => setMenuOpen(false)}
              className="mt-1 flex items-center justify-center rounded-md bg-rose-600 hover:bg-rose-700 text-white border border-rose-600 px-3.5 py-3 text-[14px] font-bold mono min-h-[44px] transition-colors"
            >
              <span>EXIT TERMINAL</span>
            </Link>
          ) : !isTerminalOrDashboard ? (
            <Link
              href="/terminal"
              onClick={() => setMenuOpen(false)}
              className="mt-1 flex items-center justify-center rounded-md bg-emerald-600 hover:bg-emerald-700 text-white border border-emerald-600 px-3.5 py-3 text-[14px] font-bold mono min-h-[44px] transition-colors"
            >
              <span>{t('nav.launchTerminal')}</span>
            </Link>
          ) : null}
        </div>
      )}

      {/* ── Settings Modal & Login Modal ── */}
      <SettingsModal isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <LoginModal
        isOpen={loginOpen}
        onClose={() => setLoginOpen(false)}
        onLoginSuccess={(u) => setCurrentUser(u)}
        initialMode={loginMode}
      />
    </header>
  );
}
