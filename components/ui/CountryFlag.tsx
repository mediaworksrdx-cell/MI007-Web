'use client';

import React from 'react';

interface CountryFlagProps {
  code: string;
  label?: string;
  className?: string;
}

/**
 * Crisp inline SVG country flags (renders identically on Windows, macOS, Linux, iOS, Android —
 * avoids Windows Chrome's missing country-flag emoji letters like "AU AU" / "JP JP").
 */
export function CountryFlag({ code, label, className = 'w-6 h-4 rounded-[3px] shadow-xs ring-1 ring-black/10 shrink-0' }: CountryFlagProps) {
  const c = (code || '').trim().toUpperCase();
  const title = label || c;

  switch (c) {
    case 'US':
    case 'USA':
      return (
        <svg viewBox="0 0 24 16" className={className} role="img" aria-label={title}>
          <title>{title}</title>
          <rect width="24" height="16" fill="#FFFFFF" />
          <rect y="0" width="24" height="1.23" fill="#B22234" />
          <rect y="2.46" width="24" height="1.23" fill="#B22234" />
          <rect y="4.92" width="24" height="1.23" fill="#B22234" />
          <rect y="7.38" width="24" height="1.23" fill="#B22234" />
          <rect y="9.84" width="24" height="1.23" fill="#B22234" />
          <rect y="12.3" width="24" height="1.23" fill="#B22234" />
          <rect y="14.77" width="24" height="1.23" fill="#B22234" />
          <rect width="10.2" height="8.6" fill="#3C3B6E" />
          <g fill="#FFFFFF">
            <circle cx="2" cy="1.8" r="0.55" /><circle cx="4.3" cy="1.8" r="0.55" /><circle cx="6.6" cy="1.8" r="0.55" /><circle cx="8.8" cy="1.8" r="0.55" />
            <circle cx="3.1" cy="3.5" r="0.55" /><circle cx="5.4" cy="3.5" r="0.55" /><circle cx="7.7" cy="3.5" r="0.55" />
            <circle cx="2" cy="5.2" r="0.55" /><circle cx="4.3" cy="5.2" r="0.55" /><circle cx="6.6" cy="5.2" r="0.55" /><circle cx="8.8" cy="5.2" r="0.55" />
            <circle cx="3.1" cy="6.9" r="0.55" /><circle cx="5.4" cy="6.9" r="0.55" /><circle cx="7.7" cy="6.9" r="0.55" />
          </g>
        </svg>
      );

    case 'IN':
    case 'IND':
    case 'INDIA':
      return (
        <svg viewBox="0 0 24 16" className={className} role="img" aria-label={title}>
          <title>{title}</title>
          <rect width="24" height="5.33" fill="#FF9933" />
          <rect y="5.33" width="24" height="5.34" fill="#FFFFFF" />
          <rect y="10.67" width="24" height="5.33" fill="#138808" />
          <circle cx="12" cy="8" r="2.1" fill="none" stroke="#000080" strokeWidth="0.7" />
          <circle cx="12" cy="8" r="0.5" fill="#000080" />
        </svg>
      );

    case 'EU':
    case 'EUR':
    case 'EZ':
      return (
        <svg viewBox="0 0 24 16" className={className} role="img" aria-label={title}>
          <title>{title}</title>
          <rect width="24" height="16" fill="#003399" />
          <g fill="#FFCC00">
            <circle cx="12" cy="3.2" r="0.7" />
            <circle cx="14.4" cy="3.8" r="0.7" />
            <circle cx="16.2" cy="5.6" r="0.7" />
            <circle cx="16.8" cy="8" r="0.7" />
            <circle cx="16.2" cy="10.4" r="0.7" />
            <circle cx="14.4" cy="12.2" r="0.7" />
            <circle cx="12" cy="12.8" r="0.7" />
            <circle cx="9.6" cy="12.2" r="0.7" />
            <circle cx="7.8" cy="10.4" r="0.7" />
            <circle cx="7.2" cy="8" r="0.7" />
            <circle cx="7.8" cy="5.6" r="0.7" />
            <circle cx="9.6" cy="3.8" r="0.7" />
          </g>
        </svg>
      );

    case 'GB':
    case 'UK':
      return (
        <svg viewBox="0 0 24 16" className={className} role="img" aria-label={title}>
          <title>{title}</title>
          <rect width="24" height="16" fill="#012169" />
          <path d="M0 0 L24 16 M24 0 L0 16" stroke="#FFFFFF" strokeWidth="3" />
          <path d="M0 0 L24 16 M24 0 L0 16" stroke="#C8102E" strokeWidth="1.4" />
          <path d="M12 0 V16 M0 8 H24" stroke="#FFFFFF" strokeWidth="4.6" />
          <path d="M12 0 V16 M0 8 H24" stroke="#C8102E" strokeWidth="2.6" />
        </svg>
      );

    case 'JP':
    case 'JPN':
      return (
        <svg viewBox="0 0 24 16" className={className} role="img" aria-label={title}>
          <title>{title}</title>
          <rect width="24" height="16" fill="#FFFFFF" />
          <circle cx="12" cy="8" r="4.5" fill="#BC002D" />
        </svg>
      );

    case 'AU':
    case 'AUS':
      return (
        <svg viewBox="0 0 24 16" className={className} role="img" aria-label={title}>
          <title>{title}</title>
          <rect width="24" height="16" fill="#00008B" />
          {/* Union Jack Canton */}
          <rect width="11" height="8" fill="#012169" />
          <path d="M0 0 L11 8 M11 0 L0 8" stroke="#FFFFFF" strokeWidth="1.5" />
          <path d="M0 0 L11 8 M11 0 L0 8" stroke="#C8102E" strokeWidth="0.7" />
          <path d="M5.5 0 V8 M0 4 H11" stroke="#FFFFFF" strokeWidth="2.3" />
          <path d="M5.5 0 V8 M0 4 H11" stroke="#C8102E" strokeWidth="1.2" />
          {/* Commonwealth & Southern Cross Stars */}
          <g fill="#FFFFFF">
            <circle cx="5.5" cy="12" r="1.35" />
            <circle cx="17.8" cy="4.2" r="0.85" />
            <circle cx="20.4" cy="7.1" r="0.85" />
            <circle cx="15.6" cy="7.5" r="0.85" />
            <circle cx="18.2" cy="12.2" r="0.95" />
            <circle cx="19.3" cy="9.4" r="0.55" />
          </g>
        </svg>
      );

    case 'NZ':
      return (
        <svg viewBox="0 0 24 16" className={className} role="img" aria-label={title}>
          <title>{title}</title>
          <rect width="24" height="16" fill="#00247D" />
          <rect width="11" height="8" fill="#012169" />
          <path d="M0 0 L11 8 M11 0 L0 8" stroke="#FFFFFF" strokeWidth="1.4" />
          <path d="M5.5 0 V8 M0 4 H11" stroke="#FFFFFF" strokeWidth="2.2" />
          <path d="M5.5 0 V8 M0 4 H11" stroke="#CC142B" strokeWidth="1.1" />
          <g fill="#CC142B" stroke="#FFFFFF" strokeWidth="0.35">
            <circle cx="18" cy="4" r="0.9" />
            <circle cx="20.5" cy="7.2" r="0.85" />
            <circle cx="15.8" cy="7.5" r="0.85" />
            <circle cx="18" cy="12.3" r="1" />
          </g>
        </svg>
      );

    case 'CN':
    case 'CHN':
      return (
        <svg viewBox="0 0 24 16" className={className} role="img" aria-label={title}>
          <title>{title}</title>
          <rect width="24" height="16" fill="#DE2910" />
          <circle cx="4.8" cy="4.8" r="2" fill="#FFDE00" />
          <circle cx="8.6" cy="2.6" r="0.65" fill="#FFDE00" />
          <circle cx="9.8" cy="4.4" r="0.65" fill="#FFDE00" />
          <circle cx="9.6" cy="6.6" r="0.65" fill="#FFDE00" />
          <circle cx="8.2" cy="8.1" r="0.65" fill="#FFDE00" />
        </svg>
      );

    case 'CA':
    case 'CAN':
      return (
        <svg viewBox="0 0 24 16" className={className} role="img" aria-label={title}>
          <title>{title}</title>
          <rect width="6" height="16" fill="#FF0000" />
          <rect x="6" width="12" height="16" fill="#FFFFFF" />
          <rect x="18" width="6" height="16" fill="#FF0000" />
          <path d="M12 3.8 L13.1 6.7 L15.4 6.2 L14.1 8.4 L15.2 9.8 L12.7 9.7 L12.5 12.4 L11.5 12.4 L11.3 9.7 L8.8 9.8 L9.9 8.4 L8.6 6.2 L10.9 6.7 Z" fill="#FF0000" />
        </svg>
      );

    case 'CH':
      return (
        <svg viewBox="0 0 24 16" className={className} role="img" aria-label={title}>
          <title>{title}</title>
          <rect width="24" height="16" fill="#D52B1E" />
          <rect x="10.2" y="3.5" width="3.6" height="9" fill="#FFFFFF" />
          <rect x="7.5" y="6.2" width="9" height="3.6" fill="#FFFFFF" />
        </svg>
      );

    case 'AE':
    case 'UAE':
      return (
        <svg viewBox="0 0 24 16" className={className} role="img" aria-label={title}>
          <title>{title}</title>
          <rect width="6.5" height="16" fill="#FF0000" />
          <rect x="6.5" y="0" width="17.5" height="5.33" fill="#00732F" />
          <rect x="6.5" y="5.33" width="17.5" height="5.34" fill="#FFFFFF" />
          <rect x="6.5" y="10.67" width="17.5" height="5.33" fill="#000000" />
        </svg>
      );

    case 'DE':
      return (
        <svg viewBox="0 0 24 16" className={className} role="img" aria-label={title}>
          <title>{title}</title>
          <rect width="24" height="5.33" fill="#000000" />
          <rect y="5.33" width="24" height="5.34" fill="#DD0000" />
          <rect y="10.67" width="24" height="5.33" fill="#FFCE00" />
        </svg>
      );

    case 'FR':
      return (
        <svg viewBox="0 0 24 16" className={className} role="img" aria-label={title}>
          <title>{title}</title>
          <rect width="8" height="16" fill="#002395" />
          <rect x="8" width="8" height="16" fill="#FFFFFF" />
          <rect x="16" width="8" height="16" fill="#ED2939" />
        </svg>
      );

    case 'IT':
      return (
        <svg viewBox="0 0 24 16" className={className} role="img" aria-label={title}>
          <title>{title}</title>
          <rect width="8" height="16" fill="#009246" />
          <rect x="8" width="8" height="16" fill="#FFFFFF" />
          <rect x="16" width="8" height="16" fill="#CE2B37" />
        </svg>
      );

    case 'ES':
      return (
        <svg viewBox="0 0 24 16" className={className} role="img" aria-label={title}>
          <title>{title}</title>
          <rect width="24" height="4" fill="#AA151B" />
          <rect y="4" width="24" height="8" fill="#F1BF00" />
          <rect y="12" width="24" height="4" fill="#AA151B" />
        </svg>
      );

    case 'SG':
      return (
        <svg viewBox="0 0 24 16" className={className} role="img" aria-label={title}>
          <title>{title}</title>
          <rect width="24" height="8" fill="#EF3340" />
          <rect y="8" width="24" height="8" fill="#FFFFFF" />
          <circle cx="6.2" cy="4" r="2.3" fill="#FFFFFF" />
          <circle cx="7.1" cy="4" r="2.1" fill="#EF3340" />
        </svg>
      );

    case 'KR':
      return (
        <svg viewBox="0 0 24 16" className={className} role="img" aria-label={title}>
          <title>{title}</title>
          <rect width="24" height="16" fill="#FFFFFF" />
          <path d="M12 4.2 A3.8 3.8 0 0 1 12 11.8 A1.9 1.9 0 0 1 12 8 A1.9 1.9 0 0 0 12 4.2 Z" fill="#CD2E3A" />
          <path d="M12 11.8 A3.8 3.8 0 0 1 12 4.2 A1.9 1.9 0 0 1 12 8 A1.9 1.9 0 0 0 12 11.8 Z" fill="#0047A0" />
        </svg>
      );

    case 'BR':
      return (
        <svg viewBox="0 0 24 16" className={className} role="img" aria-label={title}>
          <title>{title}</title>
          <rect width="24" height="16" fill="#009C3B" />
          <polygon points="12,2.2 21,8 12,13.8 3,8" fill="#FFDF00" />
          <circle cx="12" cy="8" r="2.8" fill="#002776" />
        </svg>
      );

    case 'HK':
      return (
        <svg viewBox="0 0 24 16" className={className} role="img" aria-label={title}>
          <title>{title}</title>
          <rect width="24" height="16" fill="#DE2910" />
          <circle cx="12" cy="8" r="3" fill="#FFFFFF" />
        </svg>
      );

    case 'MX':
      return (
        <svg viewBox="0 0 24 16" className={className} role="img" aria-label={title}>
          <title>{title}</title>
          <rect width="8" height="16" fill="#006847" />
          <rect x="8" width="8" height="16" fill="#FFFFFF" />
          <rect x="16" width="8" height="16" fill="#CE1126" />
          <circle cx="12" cy="8" r="1.4" fill="#8B5A2B" />
        </svg>
      );

    case 'ZA':
      return (
        <svg viewBox="0 0 24 16" className={className} role="img" aria-label={title}>
          <title>{title}</title>
          <rect width="24" height="8" fill="#E03C31" />
          <rect y="8" width="24" height="8" fill="#001489" />
          <path d="M0 0 L10 8 L0 16 Z" fill="#000000" />
          <path d="M0 2 L9.5 8 L0 14 M9.5 8 H24" fill="none" stroke="#007749" strokeWidth="2.8" />
        </svg>
      );

    default:
      // Clean Globe icon for Global / Other
      return (
        <svg viewBox="0 0 24 16" className={className} role="img" aria-label={title}>
          <title>{title}</title>
          <rect width="24" height="16" fill="#0F172A" />
          <circle cx="12" cy="8" r="5.2" fill="none" stroke="#10B981" strokeWidth="1.2" />
          <ellipse cx="12" cy="8" rx="2.5" ry="5.2" fill="none" stroke="#10B981" strokeWidth="1" />
          <line x1="6.8" y1="8" x2="17.2" y2="8" stroke="#10B981" strokeWidth="1" />
        </svg>
      );
  }
}
