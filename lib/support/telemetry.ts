import crypto from 'crypto';
import type { SupportAgentRole, SupportIntent } from './types';

/**
 * Scrubs PII (emails, phone numbers, long numeric tokens) before emitting telemetry to Langfuse.
 */
export function redactPii(text: string): string {
  return text
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED_EMAIL]')
    .replace(/(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)?\d{3}[\s.-]?\d{4}/g, '[REDACTED_PHONE]')
    .replace(/\b\d{12,19}\b/g, '[REDACTED_NUMBER]');
}

export interface SupportTracePayload {
  traceId: string;
  sessionId: string;
  userId: string | null;
  query: string;
  reply: string;
  intent: SupportIntent;
  handledBy: SupportAgentRole;
  engine: string;
  confidence: number;
  escalated: boolean;
  escalationReason?: string;
  citationIds: string[];
  toolsUsed?: string[];
  latencyMs: number;
}

export function createTraceId(): string {
  return `tr_${crypto.randomBytes(12).toString('hex')}`;
}

function getLangfuseConfig(): { baseUrl: string; authHeader: string } | null {
  const publicKey = process.env.LANGFUSE_PUBLIC_KEY?.trim();
  const secretKey = process.env.LANGFUSE_SECRET_KEY?.trim();
  if (!publicKey || !secretKey) return null;
  const baseUrl = (process.env.LANGFUSE_BASE_URL || 'https://cloud.langfuse.com').replace(/\/+$/, '');
  const authHeader = `Basic ${Buffer.from(`${publicKey}:${secretKey}`).toString('base64')}`;
  return { baseUrl, authHeader };
}

/**
 * Emits a structured trace + automated quality scores to Langfuse via REST ingestion.
 * Non-blocking and safe no-op when LANGFUSE_PUBLIC_KEY / LANGFUSE_SECRET_KEY are unset.
 */
export async function emitLangfuseSupportTrace(payload: SupportTracePayload): Promise<void> {
  const cfg = getLangfuseConfig();
  if (!cfg) return;

  const nowIso = new Date().toISOString();
  const body = {
    batch: [
      {
        id: `evt_${crypto.randomBytes(8).toString('hex')}`,
        type: 'trace-create',
        timestamp: nowIso,
        body: {
          id: payload.traceId,
          name: 'mi007-aarka-support-turn',
          sessionId: payload.sessionId,
          userId: payload.userId || 'anonymous',
          input: { query: redactPii(payload.query) },
          output: { reply: redactPii(payload.reply) },
          tags: ['mi007-support', payload.intent, payload.handledBy, payload.engine],
          metadata: {
            confidence: payload.confidence,
            escalated: payload.escalated,
            escalationReason: payload.escalationReason || null,
            citationIds: payload.citationIds,
            toolsUsed: payload.toolsUsed || [],
            latencyMs: payload.latencyMs,
          },
        },
      },
      {
        id: `evt_${crypto.randomBytes(8).toString('hex')}`,
        type: 'score-create',
        timestamp: nowIso,
        body: {
          id: `sc_${crypto.randomBytes(8).toString('hex')}`,
          traceId: payload.traceId,
          name: 'rag_confidence',
          value: Number(payload.confidence.toFixed(4)),
          comment: `Engine: ${payload.engine}`,
        },
      },
      {
        id: `evt_${crypto.randomBytes(8).toString('hex')}`,
        type: 'score-create',
        timestamp: nowIso,
        body: {
          id: `sc_${crypto.randomBytes(8).toString('hex')}`,
          traceId: payload.traceId,
          name: 'escalation_triggered',
          value: payload.escalated ? 1 : 0,
          comment: payload.escalationReason || 'No escalation required',
        },
      },
    ],
  };

  try {
    await fetch(`${cfg.baseUrl}/api/public/ingestion`, {
      method: 'POST',
      headers: {
        Authorization: cfg.authHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    // Telemetry must never break customer support responses
  }
}

/**
 * Emits a customer CSAT or automated evaluation score to Langfuse.
 */
export async function emitLangfuseFeedbackScore(params: {
  traceId: string;
  name: 'user_csat' | 'eval_pass';
  value: number;
  comment?: string;
}): Promise<boolean> {
  const cfg = getLangfuseConfig();
  if (!cfg) return false;

  const nowIso = new Date().toISOString();
  const body = {
    batch: [
      {
        id: `evt_${crypto.randomBytes(8).toString('hex')}`,
        type: 'score-create',
        timestamp: nowIso,
        body: {
          id: `sc_${crypto.randomBytes(8).toString('hex')}`,
          traceId: params.traceId,
          name: params.name,
          value: params.value,
          comment: params.comment ? redactPii(params.comment.slice(0, 300)) : undefined,
        },
      },
    ],
  };

  try {
    const res = await fetch(`${cfg.baseUrl}/api/public/ingestion`, {
      method: 'POST',
      headers: {
        Authorization: cfg.authHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(3000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
