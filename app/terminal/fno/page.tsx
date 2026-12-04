// ─── MI007 F&O Intelligence Hub Terminal Page ───────────────────────────────
'use client';

import React, { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { Navbar } from '@/components/layout/Navbar';
import { useMarket } from '@/lib/marketContext';
import { FnoWorkspace, FnoTabId } from '@/components/fno/FnoWorkspace';

function FnoPageContent() {
  const searchParams = useSearchParams();
  const tabParam = (searchParams.get('tab') as FnoTabId) || 'overview';

  return <FnoWorkspace initialTab={tabParam} />;
}

export default function FnoTerminalPage() {
  const { market, setMarket } = useMarket();

  return (
    <>
      <Navbar market={market} onMarketChange={setMarket} />

      <main className="min-h-screen pt-[86px] sm:pt-[92px] relative z-20 bg-transparent pb-12">
        <Suspense
          fallback={
            <div className="mx-auto max-w-[1700px] px-4 py-6 space-y-4">
              <div className="h-24 rounded-xl mi-shimmer opacity-60" />
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="h-24 rounded-xl mi-shimmer opacity-50" />
                <div className="h-24 rounded-xl mi-shimmer opacity-50" />
                <div className="h-24 rounded-xl mi-shimmer opacity-50" />
                <div className="h-24 rounded-xl mi-shimmer opacity-50" />
              </div>
              <div className="h-64 rounded-xl mi-shimmer opacity-40" />
            </div>
          }
        >
          <FnoPageContent />
        </Suspense>
      </main>
    </>
  );
}
