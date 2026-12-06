'use client';

import React from 'react';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { EconomicCalendarView } from '@/components/calendar/EconomicCalendarView';

export default function EconomicCalendarPage() {
  return (
    <div className="min-h-screen flex flex-col bg-[var(--theme-page-bg)] text-[var(--theme-page-text)] transition-colors duration-300">
      <Navbar />

      <main className="flex-1 pt-[86px] sm:pt-[92px] pb-10 sm:pb-14 px-3 sm:px-6 lg:px-8 max-w-[1600px] mx-auto w-full">
        {/* Calendar View Container */}
        <div className="relative rounded-lg border terminal-page-panel p-5 sm:p-6 lg:p-7 overflow-hidden bg-[var(--theme-card-bg)]">
          <EconomicCalendarView />
        </div>
      </main>

      <Footer />
    </div>
  );
}
