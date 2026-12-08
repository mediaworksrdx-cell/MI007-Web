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

  const [viewportH, setViewportH] = useState(900);

  useEffect(() => {
    if (isHiddenRoute) return;

    const updateOffset = () => {
      const vh = window.innerHeight || 900;
      setViewportH(vh);
      const footer = document.querySelector('footer');
      if (!footer) {
        setBottomPx(BASE_BOTTOM_PX);
        return;
      }
      const rect = footer.getBoundingClientRect();
      const visibleFooterHeight = Math.max(0, vh - rect.top);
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

  // Keep open drawer docked cleanly right above the footer and never pushed past the top navbar
  const drawerMaxHeight = Math.max(360, Math.min(520, viewportH - bottomPx - 110));
  const drawerBottomPx = Math.min(bottomPx, Math.max(BASE_BOTTOM_PX, viewportH - drawerMaxHeight - 104));

  return (
    <>
      {open ? (
        <div
          role="dialog"
          aria-label="MI007 Support"
          style={{ bottom: `${drawerBottomPx}px` }}
          className="fixed right-4 sm:right-6 z-[60] w-[min(380px,calc(100vw-2rem))] drop-shadow-2xl transition-[bottom] duration-75"
        >
          <div className="flex items-center justify-end gap-2 mb-1.5 px-0.5">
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
          <SupportChatWidget compact maxHeightPx={drawerMaxHeight} />
        </div>
      ) : (
        <div
          style={{ bottom: `${bottomPx}px` }}
          className="fixed right-4 sm:right-6 z-[60] flex flex-col items-center gap-2.5 transition-[bottom] duration-75"
        >
          {/* 3D Pop-Out Support Avatar */}
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label="Open MI007 Support"
            aria-expanded={false}
            title="MI007 Support"
            className="group bg-transparent border-0 p-0 cursor-pointer transition-transform duration-150 hover:scale-105 active:scale-95 focus:outline-none"
          >
            <div className="relative h-[64px] w-[58px] flex items-end justify-center">
              {/* Dark Midnight-Navy Emerald-Ringed Circular Medallion */}
              <div className="absolute bottom-0 inset-x-0 h-[56px] w-[56px] mx-auto rounded-full bg-gradient-to-b from-[#142342] via-[#0B1324] to-[#060B16] ring-2 ring-emerald-500/80 group-hover:ring-emerald-400 shadow-[0_10px_24px_rgba(6,11,22,0.45)]" />

              {/* 3D Pop-Out Portrait: shoulders clipped cleanly to bottom circle, head pops above rim */}
              <div className="relative z-10 h-[64px] w-[56px] rounded-b-full overflow-hidden flex items-end justify-center">
                <img
                  src="/mi007-support-avatar-3d.png"
                  alt="MI007 Support"
                  className="h-[62px] w-auto object-contain select-none pointer-events-none drop-shadow-[0_4px_10px_rgba(0,0,0,0.35)]"
                />
              </div>

              {/* Subtle Live Online Indicator */}
              <span className="absolute bottom-0.5 right-0.5 z-20 flex h-3 w-3">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500 ring-2 ring-[#0B1324]" />
              </span>
            </div>
          </button>

          {/* WhatsApp Channel Button directly below avatar */}
          <a
            href="https://whatsapp.com/channel/0029Vb6uyIp3WHTe7dd5CZ1y"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Follow Market Intelligence - 007 on WhatsApp"
            title="Follow Market Intelligence - 007 on WhatsApp"
            className="flex h-[44px] w-[44px] items-center justify-center rounded-full bg-[#25D366] hover:bg-[#20BD5A] text-white shadow-[0_8px_20px_rgba(37,211,102,0.38)] ring-2 ring-white/25 transition-transform duration-150 hover:scale-105 active:scale-95"
          >
            <svg
              viewBox="0 0 32 32"
              fill="currentColor"
              className="h-6 w-6"
              aria-hidden="true"
            >
              <path d="M16.004 3.2c-7.06 0-12.8 5.74-12.8 12.8 0 2.26.59 4.46 1.71 6.4L3.1 28.8l6.58-1.73a12.74 12.74 0 0 0 6.32 1.67h.01c7.06 0 12.8-5.74 12.8-12.8 0-3.42-1.33-6.63-3.75-9.05A12.71 12.71 0 0 0 16.004 3.2Zm0 23.38h-.01a10.6 10.6 0 0 1-5.41-1.48l-.39-.23-3.9 1.02 1.04-3.8-.25-.4a10.56 10.56 0 0 1-1.63-5.69c0-5.84 4.75-10.59 10.6-10.59 2.83 0 5.49 1.1 7.49 3.1a10.52 10.52 0 0 1 3.1 7.49c0 5.85-4.76 10.58-10.64 10.58Zm5.81-7.92c-.32-.16-1.88-.93-2.17-1.03-.29-.11-.5-.16-.72.16-.21.32-.82 1.03-1.01 1.24-.18.21-.37.24-.69.08-.32-.16-1.34-.5-2.56-1.58-.95-.85-1.59-1.89-1.77-2.21-.19-.32-.02-.49.14-.65.14-.14.32-.37.48-.56.16-.19.21-.32.32-.53.11-.21.05-.4-.03-.56-.08-.16-.72-1.73-.98-2.37-.26-.62-.52-.54-.72-.55h-.61c-.21 0-.56.08-.85.4-.29.32-1.12 1.09-1.12 2.66s1.15 3.09 1.31 3.3c.16.21 2.26 3.45 5.47 4.84.76.33 1.36.53 1.82.68.77.24 1.46.21 2.01.13.61-.09 1.88-.77 2.15-1.51.26-.74.26-1.38.18-1.51-.08-.13-.29-.21-.61-.37Z" />
            </svg>
          </a>
        </div>
      )}
    </>
  );
}
