'use client';

import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { SupportChatWidget } from '@/components/support/SupportChatWidget';
import { useMarket } from '@/lib/marketContext';

export default function SupportPage() {
  const { market, setMarket } = useMarket();

  return (
    <>
      <Navbar market={market} onMarketChange={setMarket} />

      <main className="min-h-screen pt-[88px] relative z-10 bg-transparent pb-16">
        <section className="pt-8 pb-6 sm:pt-12 sm:pb-8">
          <div className="mx-auto max-w-3xl px-6 text-center">
            <h1 className="text-3xl sm:text-4xl font-black tracking-tight mb-2 page-heading">
              MI007 Support
            </h1>
            <p className="text-[15px] sm:text-[16px] max-w-xl mx-auto leading-relaxed font-medium page-subtitle">
              Get instant answers about MI007. If we can&apos;t resolve your issue, we&apos;ll transfer you directly to a Human Support agent.
            </p>
          </div>
        </section>

        <section className="mx-auto max-w-3xl px-6">
          <SupportChatWidget />
        </section>
      </main>

      <Footer />
    </>
  );
}
