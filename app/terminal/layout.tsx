'use client';

import React from 'react';
import { TerminalAccessGate } from '@/components/auth/TerminalAccessGate';

export default function TerminalSectionLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <TerminalAccessGate showStatusBanner>{children}</TerminalAccessGate>;
}
