'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { MarketType } from '@/lib/types';

interface MarketToggleProps {
  selected?: MarketType;
  market?: MarketType;
  onChange?: (market: MarketType) => void;
  onMarketChange?: (market: MarketType) => void;
  className?: string;
}

const MARKET_OPTIONS: {
  key: MarketType;
  label: string;
  currency: string;
  exchanges: string;
}[] = [
  { key: 'INDIA', label: 'INDIA', currency: '₹', exchanges: 'NSE · BSE' },
  { key: 'USA',   label: 'USA',   currency: '$', exchanges: 'NYSE · NASDAQ · CBOE' },
  { key: 'UAE',   label: 'UAE',   currency: 'AED', exchanges: 'DFM · ADX' },
];

export function MarketToggle({
  selected,
  market,
  onChange,
  onMarketChange,
  className = '',
}: MarketToggleProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; right: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const currentMarket: MarketType = selected || market || 'INDIA';
  const activeMarket = MARKET_OPTIONS.find((m) => m.key === currentMarket) || MARKET_OPTIONS[0];

  const updatePosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    setMenuPos({
      top: rect.bottom + 6,
      right: Math.max(8, window.innerWidth - rect.right),
    });
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    updatePosition();

    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setIsOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', updatePosition, true);
    window.addEventListener('resize', updatePosition);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', updatePosition, true);
      window.removeEventListener('resize', updatePosition);
    };
  }, [isOpen, updatePosition]);

  const handleSelect = (key: MarketType) => {
    onChange?.(key);
    onMarketChange?.(key);
    setIsOpen(false);
  };

  return (
    <div className={`relative inline-block text-left ${className}`}>
      {/* Trigger Button */}
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        title="Select Market"
        className={`
          flex items-center gap-2 px-3 py-1.5 rounded-md border font-mono font-semibold
          transition-colors duration-150 cursor-pointer select-none
          border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] text-[var(--theme-card-text)]
          hover:border-current/45
          focus:outline-none focus:ring-1 focus:ring-current/30
          text-[12.5px] sm:text-[13px]
          ${isOpen ? 'border-current/50' : ''}
        `}
      >
        <span className="font-mono font-bold tracking-wide">{activeMarket.label}</span>
        <svg
          className={`w-3.5 h-3.5 transition-transform duration-200 ${isOpen ? 'rotate-180 opacity-100' : 'opacity-55'}`}
          viewBox="0 0 20 20"
          fill="currentColor"
          aria-hidden="true"
        >
          <path fillRule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clipRule="evenodd" />
        </svg>
      </button>

      {/* Portal Dropdown Menu (escapes parent overflow/stacking contexts so it never hides behind sibling cards) */}
      {isOpen &&
        menuPos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            style={{ top: `${menuPos.top}px`, right: `${menuPos.right}px` }}
            className="fixed z-[9999] w-56 sm:w-60 rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] p-1.5 shadow-2xl backdrop-blur-md animate-in fade-in zoom-in-95"
          >
            <div className="px-2.5 py-1.5 text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--theme-card-text-muted)] border-b border-[var(--theme-card-border)] mb-1">
              Active Market Region
            </div>
            <div className="flex flex-col gap-0.5">
              {MARKET_OPTIONS.map(({ key, label, currency, exchanges }) => {
                const isActive = currentMarket === key;
                return (
                  <button
                    key={key}
                    role="option"
                    aria-selected={isActive}
                    onClick={() => handleSelect(key)}
                    className={`
                      w-full flex items-center justify-between px-3 py-2 rounded-md text-left font-mono
                      transition-colors duration-150 cursor-pointer
                      ${isActive
                        ? 'bg-current/[0.1] text-[var(--theme-card-text)] font-bold border border-current/20'
                        : 'text-[var(--theme-card-text)] hover:bg-current/[0.06] font-medium border border-transparent'
                      }
                    `}
                  >
                    <div className="flex items-center gap-2.5">
                      <div>
                        <div className="text-[12.5px] font-bold tracking-wide flex items-center gap-1.5">
                          <span>{label}</span>
                          <span className="text-[11px] font-normal opacity-70">({currency})</span>
                        </div>
                        <div className="text-[10px] text-[var(--theme-card-text-muted)] font-mono">
                          {exchanges}
                        </div>
                      </div>
                    </div>
                    {isActive && (
                      <svg className="w-3.5 h-3.5 opacity-85 flex-shrink-0" viewBox="0 0 20 20" fill="currentColor">
                        <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                      </svg>
                    )}
                  </button>
                );
              })}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
