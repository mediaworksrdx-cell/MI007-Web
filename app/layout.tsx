import type { Metadata, Viewport } from 'next';
import { IBM_Plex_Sans, IBM_Plex_Mono, Cinzel, Great_Vibes } from 'next/font/google';
import './globals.css';
import { MarketProvider } from '@/lib/marketContext';
import { ThemeProvider } from '@/lib/themeContext';
import { LanguageProvider } from '@/lib/i18n/languageContext';
import { TradeEngineProvider } from '@/lib/tradeEngineContext';
import { GlobalCommandPalette } from '@/components/ui/GlobalCommandPalette';
import { GoogleAdsScripts } from '@/components/ads/GoogleAdsScripts';
import { GuestTrialPrompt } from '@/components/auth/GuestTrialPrompt';

const ibmPlexSans = IBM_Plex_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-ibm-plex-sans',
  display: 'swap',
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-ibm-plex-mono',
  display: 'swap',
});

const cinzel = Cinzel({
  subsets: ['latin'],
  weight: ['500', '600', '700', '800', '900'],
  variable: '--font-cinzel',
  display: 'swap',
});

const greatVibes = Great_Vibes({
  subsets: ['latin'],
  weight: ['400'],
  variable: '--font-great-vibes',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL('https://marketintelligence-007.com'),
  title: {
    default: 'Market Intelligence - 007 | Intelligence Beyond the Noise',
    template: '%s | Market Intelligence - 007',
  },
  description: 'Intelligence Beyond the Noise. Quantitative charting, SMC analytics, and multi-market telemetry across India, USA & UAE financial markets.',
  openGraph: {
    title: 'Market Intelligence - 007 | Intelligence Beyond the Noise',
    description: 'Intelligence Beyond the Noise. Quantitative charting, SMC analytics, and multi-market telemetry across India, USA & UAE financial markets.',
    siteName: 'Market Intelligence - 007',
    url: 'https://marketintelligence-007.com',
    type: 'website',
    images: [{ url: '/logo-falcon.png', width: 512, height: 512, alt: 'Market Intelligence - 007' }],
  },
  twitter: {
    card: 'summary',
    title: 'Market Intelligence - 007 | Intelligence Beyond the Noise',
    description: 'Intelligence Beyond the Noise. Quantitative charting, SMC analytics, and multi-market telemetry across India, USA & UAE financial markets.',
    images: ['/logo-falcon.png'],
  },
  icons: { icon: '/favicon.png', apple: '/logo-falcon.png' },
  manifest: '/manifest.json',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  viewportFit: 'cover',
  themeColor: '#060A11',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const adsenseClient = (process.env.NEXT_PUBLIC_ADSENSE_CLIENT_ID || '').trim();
  return (
    <html lang="en" suppressHydrationWarning className={`${ibmPlexSans.variable} ${ibmPlexMono.variable} ${cinzel.variable} ${greatVibes.variable}`}>
      <head>
        {adsenseClient && <meta name="google-adsense-account" content={adsenseClient} />}
        <script
          dangerouslySetInnerHTML={{
            __html: `
              try {
                var saved = localStorage.getItem('mi007_active_theme');
                var theme = 'cream';
                if (saved === 'ocean' || saved === 'violet' || saved === 'cream' || saved === 'sky') {
                  theme = saved;
                } else if (saved === 'arctic' || saved === 'lightblue' || saved === 'quartz') {
                  theme = 'sky';
                } else if (saved === 'ivory' || saved === 'champagne' || saved === 'excel' || saved === 'falcon') {
                  theme = 'cream';
                } else if (saved === 'graphite' || saved === 'metallic' || saved === 'obsidian' || saved === 'cyberpunk') {
                  theme = 'ocean';
                } else if (saved === 'capital' || saved === 'azure' || saved === 'techno') {
                  theme = 'violet';
                }
                document.documentElement.setAttribute('data-theme', theme);
                if (theme !== 'cream' && theme !== 'sky') {
                  document.documentElement.classList.add('dark');
                } else {
                  document.documentElement.classList.remove('dark');
                }
              } catch (e) {}
            `,
          }}
        />
      </head>
      <body className="font-sans antialiased min-h-screen flex flex-col relative transition-colors duration-200">
        <LanguageProvider>
          <ThemeProvider>
            <MarketProvider>
              <TradeEngineProvider>
                {children}
                <GlobalCommandPalette />
                <GuestTrialPrompt />
                <GoogleAdsScripts />
              </TradeEngineProvider>
            </MarketProvider>
          </ThemeProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
