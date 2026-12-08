'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { fetchServerSubscriptionStatus } from '@/lib/auth/subscriptionAccess';
import type {
  SupportCitation,
  SupportClientAction,
  SupportClientDiagnostics,
  SupportQuickAction,
} from '@/lib/support/types';

interface UiAttachment {
  name: string;
  mimeType: string;
  sizeBytes: number;
  previewUrl: string;
}

interface UiMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: SupportCitation[];
  quickActions?: SupportQuickAction[];
  escalated?: boolean;
  traceId?: string;
  feedback?: 'up' | 'down';
  attachmentPreview?: string;
  attachmentName?: string;
}

const STORAGE_KEY = 'mi007_support_session_id';

function collectLivePageDiagnostics(
  pathname: string | null,
  attachment: UiAttachment | null
): SupportClientDiagnostics {
  const diag: SupportClientDiagnostics = {
    page: pathname || undefined,
  };

  // Detect active symbol from /chart/[symbol]
  if (pathname && pathname.startsWith('/chart/')) {
    const seg = pathname.split('/')[2];
    if (seg) diag.symbol = decodeURIComponent(seg).toUpperCase();
  }

  if (typeof window !== 'undefined') {
    try {
      const overlays: string[] = [];
      const miRaw = window.localStorage.getItem('mi007_config_v1');
      if (miRaw) {
        const mi = JSON.parse(miRaw) as {
          enabled?: boolean;
          showSmc?: boolean;
          showVolPro?: boolean;
          showVolBubbles?: boolean;
          showFibo?: boolean;
        };
        if (mi.enabled) {
          overlays.push('Golden Flow SMC');
          if (mi.showSmc) overlays.push('MI-007 SMC');
          if (mi.showVolPro) overlays.push('Vol Pro');
          if (mi.showVolBubbles !== false) overlays.push('Vol Bubbles');
          if (mi.showFibo) overlays.push('Fibo');
        }
      }
      if (overlays.length > 0) diag.activeOverlays = overlays;

      const theme = window.localStorage.getItem('mi007_theme') || document.documentElement.dataset.theme;
      if (theme) diag.theme = theme;
      const lang = window.localStorage.getItem('mi007_language') || navigator.language;
      if (lang) diag.language = lang;
    } catch {
      // Ignore storage access errors
    }
  }

  if (attachment) {
    diag.attachment = {
      name: attachment.name,
      mimeType: attachment.mimeType,
      sizeBytes: attachment.sizeBytes,
      note: 'User uploaded screenshot for visual diagnosis',
    };
  }

  return diag;
}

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
        'Hi! I am **MI007 Support**. Ask me anything about MI007—charts, SMC, Golden Flow, alerts, or billing. You can also **speak** or **paste a screenshot**.',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [statusStep, setStatusStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionToast, setActionToast] = useState<string | null>(null);
  const [attachment, setAttachment] = useState<UiAttachment | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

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
          data.session.messages.map(
            (m: {
              id: string;
              role: 'user' | 'assistant';
              content: string;
              citations?: SupportCitation[];
              escalated?: boolean;
            }) => ({
              id: m.id,
              role: m.role,
              content: m.content,
              citations: Array.isArray(m.citations) ? m.citations : [],
              escalated: Boolean(m.escalated),
            })
          )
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
  }, [messages, loading, statusStep]);

  const showToast = (msg: string) => {
    setActionToast(msg);
    setTimeout(() => setActionToast(null), 3200);
  };

  const executeClientAction = (type: SupportClientAction['type']) => {
    if (type === 'SYNC_SUBSCRIPTION') {
      void fetchServerSubscriptionStatus();
      showToast('Synced subscription status from server.');
    } else if (type === 'RESET_LOCAL_CHART_LAYOUT') {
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
        showToast('Cleared local chart layout cache. Reload chart to apply.');
      } catch {
        // Ignore storage errors
      }
    } else if (type === 'RESET_CHART_COLORS') {
      try {
        window.localStorage.removeItem('mi007_candle_colors_v1');
        const miRaw = window.localStorage.getItem('mi007_config_v1');
        if (miRaw) {
          const parsed = JSON.parse(miRaw) as Record<string, unknown>;
          delete parsed.colors;
          window.localStorage.setItem('mi007_config_v1', JSON.stringify(parsed));
        }
        showToast('Restored default MI-007 chart & overlay colors.');
      } catch {
        // Ignore storage errors
      }
    }
  };

  const handleAttachFile = (file: File | null | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please upload an image screenshot (PNG, JPG, WebP).');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setError('Screenshot must be under 4 MB.');
      return;
    }
    setError(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAttachment({
          name: file.name || 'screenshot.png',
          mimeType: file.type,
          sizeBytes: file.size,
          previewUrl: reader.result,
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const toggleVoiceInput = () => {
    if (typeof window === 'undefined') return;
    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRec) {
      setError('Voice input is not supported in this browser.');
      return;
    }
    try {
      const rec = new SpeechRec() as {
        lang: string;
        interimResults: boolean;
        continuous: boolean;
        onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
      rec.lang = navigator.language || 'en-US';
      rec.interimResults = false;
      rec.continuous = false;
      rec.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
        }
      };
      rec.onerror = () => setIsListening(false);
      rec.onend = () => setIsListening(false);
      recognitionRef.current = rec;
      setIsListening(true);
      rec.start();
    } catch {
      setIsListening(false);
    }
  };

  const toggleSpeakMessage = (msgId: string, text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (speakingMsgId === msgId) {
      window.speechSynthesis.cancel();
      setSpeakingMsgId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const plain = text.replace(/[#*`_~[\]()]/g, ' ').replace(/\s+/g, ' ').trim();
    const utter = new SpeechSynthesisUtterance(plain);
    utter.onend = () => setSpeakingMsgId(null);
    utter.onerror = () => setSpeakingMsgId(null);
    setSpeakingMsgId(msgId);
    window.speechSynthesis.speak(utter);
  };

  const sendMessage = async (text?: string) => {
    const rawQuery = (text ?? input).trim();
    if ((!rawQuery && !attachment) || loading) return;

    const query = rawQuery || `Please help diagnose this attached screenshot (${attachment?.name}).`;
    const activeAttachment = attachment;

    setError(null);
    setInput('');
    setAttachment(null);
    const tempUserId = `u_${Date.now()}`;
    const streamAssistantId = `a_${Date.now() + 1}`;

    setMessages((prev) => [
      ...prev,
      {
        id: tempUserId,
        role: 'user',
        content: query,
        attachmentPreview: activeAttachment?.previewUrl,
        attachmentName: activeAttachment?.name,
      },
    ]);
    setLoading(true);
    setStatusStep('Connecting to MI007 Support…');

    const payload = {
      query,
      sessionId: sessionId ?? undefined,
      clientDiagnostics: collectLivePageDiagnostics(pathname, activeAttachment),
    };

    try {
      const res = await fetch('/api/support/chat/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok || !res.body) {
        // Fallback to standard JSON endpoint
        const fallbackRes = await fetch('/api/support/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await fallbackRes.json().catch(() => ({}));
        if (!fallbackRes.ok || !data.ok) {
          setError(data.error || 'Unable to reach MI007 Support. Please try again.');
          return;
        }
        if (typeof data.sessionId === 'string') {
          setSessionId(data.sessionId);
          try {
            window.sessionStorage.setItem(STORAGE_KEY, data.sessionId);
          } catch {}
        }
        if (Array.isArray(data.clientActions)) {
          for (const act of data.clientActions as SupportClientAction[]) {
            executeClientAction(act.type);
          }
        }
        setMessages((prev) => [
          ...prev,
          {
            id: streamAssistantId,
            role: 'assistant',
            content: String(data.reply || ''),
            citations: Array.isArray(data.citations) ? data.citations : [],
            quickActions: Array.isArray(data.quickActions) ? data.quickActions : [],
            escalated: Boolean(data.escalated),
            traceId: typeof data.traceId === 'string' ? data.traceId : undefined,
          },
        ]);
        return;
      }

      // Consume SSE stream smoothly
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let startedBubble = false;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split('\n\n');
        buffer = frames.pop() || '';

        for (const frame of frames) {
          const lines = frame.split('\n');
          let eventName = 'message';
          let dataLine = '';
          for (const line of lines) {
            if (line.startsWith('event:')) eventName = line.slice(6).trim();
            if (line.startsWith('data:')) dataLine += line.slice(5).trim();
          }
          if (!dataLine) continue;
          let parsed: Record<string, unknown> = {};
          try {
            parsed = JSON.parse(dataLine) as Record<string, unknown>;
          } catch {
            continue;
          }

          if (eventName === 'status' && typeof parsed.step === 'string') {
            setStatusStep(parsed.step);
          } else if (eventName === 'chunk' && typeof parsed.text === 'string') {
            const chunkText = parsed.text;
            if (!startedBubble) {
              startedBubble = true;
              setStatusStep(null);
              setMessages((prev) => [
                ...prev,
                { id: streamAssistantId, role: 'assistant', content: chunkText },
              ]);
            } else {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === streamAssistantId ? { ...m, content: m.content + chunkText } : m
                )
              );
            }
          } else if (eventName === 'done') {
            if (typeof parsed.sessionId === 'string') {
              setSessionId(parsed.sessionId);
              try {
                window.sessionStorage.setItem(STORAGE_KEY, parsed.sessionId);
              } catch {}
            }
            if (Array.isArray(parsed.clientActions)) {
              for (const act of parsed.clientActions as SupportClientAction[]) {
                executeClientAction(act.type);
              }
            }
            const finalMsg: UiMessage = {
              id: streamAssistantId,
              role: 'assistant',
              content: String(parsed.reply || ''),
              citations: Array.isArray(parsed.citations) ? (parsed.citations as SupportCitation[]) : [],
              quickActions: Array.isArray(parsed.quickActions)
                ? (parsed.quickActions as SupportQuickAction[])
                : [],
              escalated: Boolean(parsed.escalated),
              traceId: typeof parsed.traceId === 'string' ? parsed.traceId : undefined,
            };
            if (!startedBubble) {
              startedBubble = true;
              setMessages((prev) => [...prev, finalMsg]);
            } else {
              setMessages((prev) =>
                prev.map((m) => (m.id === streamAssistantId ? finalMsg : m))
              );
            }
          } else if (eventName === 'error') {
            setError(String(parsed.error || 'Support stream error. Please try again.'));
          }
        }
      }
    } catch {
      setError('Network error connecting to MI007 Support. Please retry.');
    } finally {
      setLoading(false);
      setStatusStep(null);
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
    setAttachment(null);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      setSpeakingMsgId(null);
    }
    try {
      window.sessionStorage.removeItem(STORAGE_KEY);
    } catch {}
    setMessages([
      {
        id: 'welcome-reset',
        role: 'assistant',
        content: 'Started a fresh **MI007 Support** chat. How can I help you today?',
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
      <div className="relative shrink-0 flex flex-col items-center justify-center py-3 px-4 border-b border-[var(--theme-card-border)] bg-gradient-to-b from-emerald-500/[0.06] via-[var(--theme-card-surface)]/70 to-transparent overflow-hidden">
        <div
          className={`relative h-[74px] w-[68px] flex items-end justify-center transition-transform duration-300 ${
            stageStatus === 'THINKING' ? 'scale-[1.04]' : 'scale-100'
          }`}
        >
          <div className="absolute bottom-0 inset-x-0 h-[66px] w-[66px] mx-auto rounded-full bg-gradient-to-b from-[#142342] via-[#0B1324] to-[#060B16] ring-2 ring-emerald-500/75 shadow-[0_8px_20px_rgba(6,11,22,0.35)]" />
          <div className="relative z-10 h-[74px] w-[66px] rounded-b-full overflow-hidden flex items-end justify-center">
            <img
              src="/mi007-support-avatar-3d.png"
              alt="MI007 Support Specialist"
              className="h-[72px] w-auto object-contain select-none drop-shadow-[0_4px_10px_rgba(0,0,0,0.35)]"
            />
          </div>
        </div>

        <div
          className={`mt-1.5 inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-[10px] font-black mono uppercase tracking-[0.14em] border shadow-xs ${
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
                ? 'Live Diagnostics…'
                : 'Online • Instant Support'}
          </span>
        </div>
      </div>

      {/* Action Confirmation Toast */}
      {actionToast && (
        <div className="px-3.5 py-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-500/12 border-b border-emerald-500/30">
          ✓ {actionToast}
        </div>
      )}

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-3.5 space-y-3">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[90%] rounded-xl px-3.5 py-2.5 text-[13px] leading-relaxed border ${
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

              {m.attachmentPreview && (
                <div className="mb-2">
                  <img
                    src={m.attachmentPreview}
                    alt={m.attachmentName || 'Uploaded screenshot'}
                    className="max-h-36 rounded-lg border border-white/25 object-contain"
                  />
                </div>
              )}

              <div className="prose prose-sm max-w-none dark:prose-invert prose-p:my-1 prose-ul:my-1 prose-li:my-0.5">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown>
              </div>

              {/* 1-Click Interactive Quick Action Buttons */}
              {m.role === 'assistant' && m.quickActions && m.quickActions.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {m.quickActions.map((qa) =>
                    qa.kind === 'LINK' && qa.href ? (
                      <Link
                        key={qa.id}
                        href={qa.href}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/12 hover:bg-emerald-500/20 border border-emerald-500/35 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 transition-colors"
                      >
                        <span>{qa.label}</span>
                        <span>→</span>
                      </Link>
                    ) : qa.kind === 'CLIENT_ACTION' && qa.clientAction ? (
                      <button
                        key={qa.id}
                        type="button"
                        onClick={() => executeClientAction(qa.clientAction!)}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-900/5 dark:bg-white/10 hover:border-emerald-500 border border-[var(--theme-card-border)] px-2.5 py-1 text-[11px] font-bold inst-card-text transition-colors cursor-pointer"
                      >
                        <span>⚡ {qa.label}</span>
                      </button>
                    ) : qa.kind === 'PROMPT' && qa.prompt ? (
                      <button
                        key={qa.id}
                        type="button"
                        onClick={() => void sendMessage(qa.prompt)}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-900/5 dark:bg-white/10 hover:border-emerald-500 border border-[var(--theme-card-border)] px-2.5 py-1 text-[11px] font-bold inst-card-text transition-colors cursor-pointer"
                      >
                        <span>{qa.label}</span>
                      </button>
                    ) : null
                  )}
                </div>
              )}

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
                <div className="mt-2 pt-2 border-t border-[var(--theme-card-border)] flex flex-wrap gap-1.5">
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

              {m.role === 'assistant' && (m.traceId || m.id !== 'welcome') && (
                <div className="mt-2 pt-2 border-t border-[var(--theme-card-border)]/60 flex items-center justify-between gap-2 text-[11px] inst-card-text-muted">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => toggleSpeakMessage(m.id, m.content)}
                      title={speakingMsgId === m.id ? 'Stop reading' : 'Read aloud'}
                      className={`px-1.5 py-0.5 rounded border text-[10px] font-bold transition-colors cursor-pointer ${
                        speakingMsgId === m.id
                          ? 'border-emerald-500 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10'
                          : 'border-[var(--theme-card-border)] hover:border-emerald-500/50'
                      }`}
                    >
                      {speakingMsgId === m.id ? '⏹ Stop' : '🔊'}
                    </button>
                    {m.traceId && <span>Helpful?</span>}
                  </div>
                  {m.traceId && (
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
                  )}
                </div>
              )}
            </div>
          </div>
        ))}

        {/* Live Tool Progress Pill while Streaming */}
        {loading && statusStep && (
          <div className="flex items-start">
            <div className="inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-[11.5px] font-semibold inst-subcard inst-card-text-muted border border-emerald-500/35">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
              <span>{statusStep}</span>
            </div>
          </div>
        )}
      </div>

      {/* Error Bar */}
      {error && (
        <div className="px-4 py-1.5 text-[11.5px] font-semibold text-red-600 dark:text-red-400 bg-red-500/10 border-t border-red-500/30">
          {error}
        </div>
      )}

      {/* Screenshot Attachment Preview */}
      {attachment && (
        <div className="px-3.5 py-2 border-t border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <img
              src={attachment.previewUrl}
              alt={attachment.name}
              className="w-9 h-9 rounded-md object-cover border border-[var(--theme-card-border)]"
            />
            <div className="min-w-0">
              <div className="text-[11px] font-bold inst-card-text truncate">{attachment.name}</div>
              <div className="text-[10px] inst-card-text-muted">
                {Math.max(1, Math.round(attachment.sizeBytes / 1024))} KB screenshot attached
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setAttachment(null)}
            className="text-xs font-bold inst-card-text-muted hover:text-rose-500 px-1.5 py-0.5 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Composer: Screenshot Upload + Voice Mic + Text Input + Send */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage();
        }}
        className="p-3 border-t border-[var(--theme-card-border)] bg-[var(--theme-card-surface)] flex items-center gap-1.5"
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            handleAttachFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          title="Attach screenshot (or Ctrl+V paste)"
          aria-label="Attach screenshot"
          className="shrink-0 w-8 h-8 rounded-lg border border-[var(--theme-card-border)] flex items-center justify-center inst-card-text-muted hover:inst-card-text hover:border-emerald-500/60 transition-colors cursor-pointer"
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
            <circle cx="8.5" cy="8.5" r="1.5" />
            <polyline points="21 15 16 10 5 21" />
          </svg>
        </button>

        <button
          type="button"
          onClick={toggleVoiceInput}
          title={isListening ? 'Stop voice input' : 'Voice input (speak in any language)'}
          aria-label="Voice input"
          className={`shrink-0 w-8 h-8 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
            isListening
              ? 'border-rose-500 bg-rose-500/15 text-rose-500 animate-pulse'
              : 'border-[var(--theme-card-border)] inst-card-text-muted hover:inst-card-text hover:border-emerald-500/60'
          }`}
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
            <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
            <line x1="12" y1="19" x2="12" y2="23" />
            <line x1="8" y1="23" x2="16" y2="23" />
          </svg>
        </button>

        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onPaste={(e) => {
            const items = e.clipboardData?.items;
            if (!items) return;
            for (let i = 0; i < items.length; i++) {
              if (items[i].type.startsWith('image/')) {
                handleAttachFile(items[i].getAsFile());
                break;
              }
            }
          }}
          placeholder={isListening ? 'Listening…' : 'Ask MI007 Support…'}
          maxLength={2000}
          className="flex-1 min-w-0 rounded-lg border border-[var(--theme-card-border)] bg-transparent px-3 py-1.5 text-[13px] inst-card-text font-medium placeholder:text-slate-500 outline-none focus:border-emerald-500/60"
        />
        <button
          type="submit"
          disabled={loading || (!input.trim() && !attachment)}
          className="shrink-0 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white px-3.5 py-1.5 text-[12px] font-black uppercase tracking-wider transition-colors cursor-pointer"
        >
          Send
        </button>
      </form>
    </div>
  );
}
