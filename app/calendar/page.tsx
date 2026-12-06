'use client';

import React from 'react';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { EconomicCalendarView } from '@/components/calendar/EconomicCalendarView';

export default function EconomicCalendarPage() {
  return (
    <div className="min-h-screen flex flex-col bg-[var(--theme-page-bg)] text-[var(--theme-page-text)] transition-colors duration-300">
      <Navbar />

      <main className="flex-1 pt-[88px] sm:pt-[94px] pb-10 sm:pb-14 px-3 sm:px-6 lg:px-8 max-w-[1600px] mx-auto w-full">
        <EconomicCalendarView />
      </main>

      <Footer />
    </div>
  );
}
