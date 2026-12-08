'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { fetchServerSubscriptionStatus } from '@/lib/auth/subscriptionAccess';
import type { SupportCitation, SupportClientAction } from '@/lib/support/types';

interface UiMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: SupportCitation[];
  escalated?: boolean;
  traceId?: string;
  feedback?: 'up' | 'down';
}

const STORAGE_KEY = 'mi007_support_session_id';

export function SupportChatWidget({
  compact = false,
  maxHeightPx,
}: { compact?: boolean; maxHeightPx?: number } = {}) {
  const pathname = usePathname();
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<UiMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content:
        'Hi! I am **MI007 Support**. Ask me anything about MI007—if I cannot resolve your issue, I will transfer you to a **Human Support** agent.',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    const restoreSession = async () => {
      let saved: string | null = null;
      try {
        saved = window.sessionStorage.getItem(STORAGE_KEY);
      } catch {
        // Ignore storage access errors
      }
      if (saved && active) setSessionId(saved);

      try {
        const url = saved
          ? `/api/support/chat?sessionId=${encodeURIComponent(saved)}`
          : '/api/support/chat?latest=1';
        const res = await fetch(url, { credentials: 'include', cache: 'no-store' });
        if (!res.ok || !active) return;
        const data = await res.json().catch(() => null);
        if (!data?.ok || !data?.session || !Array.isArray(data.session.messages) || data.session.messages.length === 0) {
          return;
        }
        setSessionId(String(data.session.sessionId));
        try {
          window.sessionStorage.setItem(STORAGE_KEY, String(data.session.sessionId));
        } catch {}
        setMessages(
          data.session.messages.map((m: { id: string; role: 'user' | 'assistant'; content: string; citations?: SupportCitation[]; escalated?: boolean }) => ({
            id: m.id,
            role: m.role,
            content: m.content,
            citations: Array.isArray(m.citations) ? m.citations : [],
            escalated: Boolean(m.escalated),
          }))
        );
      } catch {
        // Non-blocking restore
      }
    };
    void restoreSession();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading]);

  const sendMessage = async (text?: string) => {
    const query = (text ?? input).trim();
    if (!query || loading) return;

    setError(null);
    setInput('');
    const tempUserId = `u_${Date.now()}`;
    setMessages((prev) => [...prev, { id: tempUserId, role: 'user', content: query }]);
    setLoading(true);

    try {
      const res = await fetch('/api/support/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query,
          sessionId: sessionId ?? undefined,
          clientDiagnostics: pathname ? { page: pathname } : undefined,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setError(data.error || 'Unable to reach MI007 Support. Please try again.');
        return;
      }

      if (typeof data.sessionId === 'string') {
        setSessionId(data.sessionId);
        try {
          window.sessionStorage.setItem(STORAGE_KEY, data.sessionId);
        } catch {
          // Ignore storage access errors
        }
      }

      // Execute safe, reversible Tier-1 self-healing client actions (never touches auth)
      if (Array.isArray(data.clientActions)) {
        for (const act of data.clientActions as SupportClientAction[]) {
          if (act.type === 'SYNC_SUBSCRIPTION') {
            void fetchServerSubscriptionStatus();
          } else if (act.type === 'RESET_LOCAL_CHART_LAYOUT') {
            try {
              const keysToClear: string[] = [];
              for (let i = 0; i < window.localStorage.length; i++) {
                const k = window.localStorage.key(i);
                if (
                  k &&
                  (k.startsWith('mi007_chart') ||
                    k.startsWith('mi007_template') ||
                    k.startsWith('mi007_layout') ||
                    k.startsWith('mi007_drawing'))
                ) {
                  keysToClear.push(k);
                }
              }
              keysToClear.forEach((k) => window.localStorage.removeItem(k));
            } catch {
              // Ignore storage access errors
            }
          }
        }
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          content: String(data.reply || ''),
          citations: Array.isArray(data.citations) ? data.citations : [],
          escalated: Boolean(data.escalated),
          traceId: typeof data.traceId === 'string' ? data.traceId : undefined,
        },
      ]);
    } catch {
      setError('Network error connecting to MI007 Support. Please retry.');
    } finally {
      setLoading(false);
    }
  };

  const submitFeedback = async (msgId: string, traceId: string, helpful: boolean) => {
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, feedback: helpful ? 'up' : 'down' } : m))
    );
    try {
      await fetch('/api/support/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ traceId, helpful }),
      });
    } catch {
      // Non-blocking feedback
    }
  };

  const resetSession = () => {
    setSessionId(null);
    setError(null);
    try {
      window.sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
    setMessages([
      {
        id: 'welcome-reset',
        role: 'assistant',
        content:
          'Started a fresh **MI007 Support** chat. How can I help you today?',
      },
    ]);
  };

  const latestAssistant = [...messages].reverse().find((m) => m.role === 'assistant');
  const stageStatus: 'THINKING' | 'ESCALATED' | 'ONLINE' = loading
    ? 'THINKING'
    : latestAssistant?.escalated
      ? 'ESCALATED'
      : 'ONLINE';

  return (
    <div
      style={maxHeightPx ? { height: `${maxHeightPx}px` } : undefined}
      className={`relative rounded-2xl border-2 inst-card shadow-xl overflow-hidden flex flex-col ${
        maxHeightPx ? '' : compact ? 'h-[520px]' : 'h-[640px]'
      }`}
    >
      {/* Clean Header */}
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[var(--theme-card-border)] bg-[var(--theme-card-surface)]">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <h2 className="text-sm font-black inst-card-text tracking-tight">
            MI007 Support
          </h2>
        </div>
        <button
          type="button"
          onClick={resetSession}
          className="shrink-0 whitespace-nowrap rounded-md border border-[var(--theme-card-border)] px-2.5 py-1 text-[11px] font-bold inst-card-text-muted hover:inst-card-text transition-colors cursor-pointer"
        >
          New Chat
        </button>
      </div>

      {/* Pinned Top 3D Pop-Out Avatar Stage */}
      <div className="relative shrink-0 flex flex-col items-center justify-center py-3.5 px-4 border-b border-[var(--theme-card-border)] bg-gradient-to-b from-emerald-500/[0.06] via-[var(--theme-card-surface)]/70 to-transparent overflow-hidden">
        <div
          className={`relative h-[80px] w-[72px] flex items-end justify-center transition-transform duration-300 ${
            stageStatus === 'THINKING' ? 'scale-[1.04]' : 'scale-100'
          }`}
        >
          <div className="absolute bottom-0 inset-x-0 h-[70px] w-[70px] mx-auto rounded-full bg-gradient-to-b from-[#142342] via-[#0B1324] to-[#060B16] ring-2 ring-emerald-500/75 shadow-[0_8px_20px_rgba(6,11,22,0.35)]" />
          <div className="relative z-10 h-[80px] w-[70px] rounded-b-full overflow-hidden flex items-end justify-center">
            <img
              src="/mi007-support-avatar-3d.png"
              alt="MI007 Support Specialist"
              className="h-[78px] w-auto object-contain select-none drop-shadow-[0_4px_10px_rgba(0,0,0,0.35)]"
            />
          </div>
        </div>

        <div
          className={`mt-2 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[10px] font-black mono uppercase tracking-[0.14em] border shadow-xs ${
            stageStatus === 'ESCALATED'
              ? 'bg-amber-500/12 text-amber-600 dark:text-amber-400 border-amber-500/40'
              : stageStatus === 'THINKING'
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/45'
                : 'bg-[var(--theme-card-surface)] inst-card-text border-[var(--theme-card-border)]'
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              stageStatus === 'ESCALATED'
                ? 'bg-amber-500'
                : stageStatus === 'THINKING'
                  ? 'bg-emerald-500 animate-ping'
                  : 'bg-emerald-500'
            }`}
          />
          <span>
            {stageStatus === 'ESCALATED'
              ? 'Transferred to Human Support'
              : stageStatus === 'THINKING'
                ? 'Thinking...'
                : 'Online • Instant Support'}
          </span>
        </div>
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4 space-y-3.5">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[88%] rounded-xl px-4 py-3 text-[13px] leading-relaxed border ${
                m.role === 'user'
                  ? 'bg-emerald-600 text-white border-emerald-500 font-medium'
                  : 'inst-subcard inst-card-text border-[var(--theme-card-border)]'
              }`}
            >
              {m.role === 'assistant' && m.escalated && (
                <div className="mb-2">
                  <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-black mono uppercase tracking-wider bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/40">
                    Transferred to Human Support
                  </span>
                </div>
              )}

              <div className="prose prose-sm max-w-none dark:prose-invert prose-p:my-1 prose-ul:my-1 prose-li:my-0.5">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown>
              </div>

              {m.role === 'assistant' && m.escalated && (
                <div className="mt-2.5">
                  <Link
                    href="/contact"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 px-3 py-1.5 text-[11.5px] font-bold text-amber-700 dark:text-amber-300 transition-colors"
                  >
                    Continue with Human Support →
                  </Link>
                </div>
              )}

              {m.citations && m.citations.length > 0 && (
                <div className="mt-2.5 pt-2 border-t border-[var(--theme-card-border)] flex flex-wrap gap-1.5">
                  {m.citations.slice(0, 1).map((c) => (
                    <Link
                      key={c.id}
                      href={c.url}
                      className="inline-flex items-center gap-1 rounded-md border border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] px-2 py-0.5 text-[11px] font-semibold inst-card-text hover:border-emerald-500/50 transition-colors"
                    >
                      <span>View {c.title} →</span>
                    </Link>
                  ))}
                </div>
              )}

              {m.role === 'assistant' && m.traceId && (
                <div className="mt-2 pt-2 border-t border-[var(--theme-card-border)]/60 flex items-center justify-between gap-2 text-[11px] inst-card-text-muted">
                  <span>Did this help?</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={Boolean(m.feedback)}
                      onClick={() => void submitFeedback(m.id, m.traceId!, true)}
                      className={`px-2 py-0.5 rounded border text-[10px] font-bold transition-colors cursor-pointer ${
                        m.feedback === 'up'
                          ? 'border-emerald-500 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10'
                          : 'border-[var(--theme-card-border)] hover:border-emerald-500/50'
                      }`}
                    >
                      Yes
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(m.feedback)}
                      onClick={() => {
                        void submitFeedback(m.id, m.traceId!, false);
                        void sendMessage('Talk to a human support agent');
                      }}
                      className={`px-2 py-0.5 rounded border text-[10px] font-bold transition-colors cursor-pointer ${
                        m.feedback === 'down'
                          ? 'border-amber-500 text-amber-600 dark:text-amber-400 bg-amber-500/10'
                          : 'border-[var(--theme-card-border)] hover:border-amber-500/50'
                      }`}
                    >
                      Talk to Human
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex items-start">
            <div className="rounded-xl px-4 py-2.5 text-[12px] font-semibold inst-subcard inst-card-text-muted border border-[var(--theme-card-border)]">
              MI007 Support is typing...
            </div>
          </div>
        )}
      </div>

      {/* Error Bar */}
      {error && (
        <div className="px-4 py-2 text-[12px] font-semibold text-red-600 dark:text-red-400 bg-red-500/10 border-t border-red-500/30">
          {error}
        </div>
      )}

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage();
        }}
        className="p-3.5 border-t border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] flex items-center gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask MI007 Support..."
          maxLength={2000}
          className="flex-1 rounded-lg border border-[var(--theme-card-border)] bg-transparent px-3.5 py-2 text-[13px] inst-card-text font-medium placeholder:text-slate-500 outline-none focus:border-emerald-500/60"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white px-4 py-2 text-[12px] font-black uppercase tracking-wider transition-colors cursor-pointer"
        >
          Send
        </button>
      </form>
    </div>
  );
}
