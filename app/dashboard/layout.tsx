'use client';

import React from 'react';
import { TerminalAccessGate } from '@/components/auth/TerminalAccessGate';

export default function DashboardSectionLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <TerminalAccessGate showStatusBanner>{children}</TerminalAccessGate>;
}
