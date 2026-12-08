'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { SupportChatWidget } from './SupportChatWidget';

const BASE_BOTTOM_PX = 22;
const FOOTER_GAP_PX = 20;

/**
 * Floating bottom-right MI007 Support launcher:
 * - Circular avatar (60x60) with a compact overlapping "Support" pill tucked underneath.
 * - Dynamically docks above the <footer> whenever the footer enters the viewport (zero footer overlap).
 * - Hidden on /academy/* (strict AARKA Academy isolation), /support (full-page), and /chart or /terminal (protects price axis).
 */
export function FloatingSupportBubble() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [bottomPx, setBottomPx] = useState(BASE_BOTTOM_PX);

  const isHiddenRoute =
    !pathname ||
    pathname.startsWith('/academy') ||
    pathname === '/support' ||
    pathname.startsWith('/chart') ||
    pathname.startsWith('/terminal');

  useEffect(() => {
    if (isHiddenRoute) return;

    const updateOffset = () => {
      const footer = document.querySelector('footer');
      if (!footer) {
        setBottomPx(BASE_BOTTOM_PX);
        return;
      }
      const rect = footer.getBoundingClientRect();
      const visibleFooterHeight = Math.max(0, window.innerHeight - rect.top);
      const nextBottom =
        visibleFooterHeight > 0
          ? Math.max(BASE_BOTTOM_PX, Math.ceil(visibleFooterHeight) + FOOTER_GAP_PX)
          : BASE_BOTTOM_PX;
      setBottomPx((prev) => (prev === nextBottom ? prev : nextBottom));
    };

    updateOffset();
    window.addEventListener('scroll', updateOffset, { passive: true });
    window.addEventListener('resize', updateOffset, { passive: true });

    let ro: ResizeObserver | null = null;
    const footerEl = document.querySelector('footer');
    if (footerEl && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(updateOffset);
      ro.observe(footerEl);
    }

    return () => {
      window.removeEventListener('scroll', updateOffset);
      window.removeEventListener('resize', updateOffset);
      ro?.disconnect();
    };
  }, [isHiddenRoute, pathname]);

  if (isHiddenRoute) {
    return null;
  }

  return (
    <>
      {open && (
        <div
          role="dialog"
          aria-label="MI007 Support"
          style={{ bottom: `${bottomPx + 78}px` }}
          className="fixed right-4 sm:right-6 z-[60] w-[min(400px,calc(100vw-2rem))] drop-shadow-2xl transition-[bottom] duration-75"
        >
          <div className="flex items-center justify-end gap-2 mb-1.5 px-1">
            <Link
              href="/support"
              onClick={() => setOpen(false)}
              className="rounded-md border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] px-2.5 py-1 text-[10px] font-black mono uppercase tracking-wider inst-card-text hover:border-emerald-500/50 transition-colors shadow-sm"
            >
              Open Full Page ↗
            </Link>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close MI007 Support"
              className="rounded-md border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] px-2.5 py-1 text-[10px] font-black mono uppercase tracking-wider inst-card-text hover:border-red-500/50 transition-colors shadow-sm cursor-pointer"
            >
              Close ✕
            </button>
          </div>
          <SupportChatWidget compact />
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? 'Close MI007 Support' : 'Open MI007 Support'}
        aria-expanded={open}
        title="MI007 Support"
        style={{ bottom: `${bottomPx}px` }}
        className="fixed right-4 sm:right-6 z-[60] group bg-transparent border-0 p-0 cursor-pointer transition-[bottom,transform] duration-150 hover:scale-110 active:scale-95 focus:outline-none"
      >
        <img
          src="/mi007-support-avatar-3d.png"
          alt="MI007 Support"
          className="h-[68px] w-auto object-contain select-none pointer-events-none drop-shadow-[0_8px_18px_rgba(0,0,0,0.28)]"
        />
      </button>
    </>
  );
}
