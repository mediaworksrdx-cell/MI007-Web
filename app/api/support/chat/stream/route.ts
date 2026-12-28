import { NextRequest } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth/serverAuth';
import { checkRateLimit, getClientIp } from '@/lib/security/rateLimit';
import { getReadOnlyAccountSnapshot } from '@/lib/support/accountAgent';
import { runSupportOrchestrator } from '@/lib/support/orchestrator';
import { getSupportSession } from '@/lib/support/sessionStore';
import type { SupportClientDiagnostics } from '@/lib/support/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function encodeSseEvent(event: string, data: unknown): Uint8Array {
  return new TextEncoder().encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

/**
 * POST /api/support/chat/stream
 * Streams live tool progress pills (`event: status`), incremental reply chunks (`event: chunk`),
 * and final structured metadata (`event: done`) over Server-Sent Events.
 */
export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rate = checkRateLimit('mi007-support-chat', ip, 30, 5 * 60_000);
  if (!rate.allowed) {
    return new Response(
      JSON.stringify({ ok: false, error: `Rate limit exceeded. Retry in ${rate.retryAfterSeconds}s.` }),
      { status: 429, headers: { 'Content-Type': 'application/json' } }
    );
  }

  const body = (await req.json().catch(() => null)) as {
    query?: unknown;
    sessionId?: unknown;
    clientDiagnostics?: Record<string, unknown>;
  } | null;

  const query = typeof body?.query === 'string' ? body.query.trim() : '';
  const sessionId = typeof body?.sessionId === 'string' ? body.sessionId.trim() : undefined;

  if (!query) {
    return new Response(JSON.stringify({ ok: false, error: 'query is required' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  if (query.length > 2000) {
    return new Response(JSON.stringify({ ok: false, error: 'query exceeds maximum length of 2000 characters' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const authUser = getAuthenticatedUser(req);
  const accountSnapshot = getReadOnlyAccountSnapshot(authUser);

  if (sessionId) {
    const existing = await getSupportSession(sessionId);
    if (existing?.userId && (!authUser || authUser.id !== existing.userId)) {
      return new Response(JSON.stringify({ ok: false, error: 'Forbidden session access' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    }
  }

  const rawDiag = body?.clientDiagnostics;
  const rawAtt = rawDiag?.attachment as Record<string, unknown> | undefined;
  const clientDiagnostics: SupportClientDiagnostics | undefined = rawDiag
    ? {
        symbol: typeof rawDiag.symbol === 'string' ? rawDiag.symbol : undefined,
        timeframe: typeof rawDiag.timeframe === 'string' ? rawDiag.timeframe : undefined,
        errorCode: typeof rawDiag.errorCode === 'string' ? rawDiag.errorCode : undefined,
        page: typeof rawDiag.page === 'string' ? rawDiag.page : undefined,
        activeOverlays: Array.isArray(rawDiag.activeOverlays)
          ? rawDiag.activeOverlays.filter((v): v is string => typeof v === 'string').slice(0, 10)
          : undefined,
        theme: typeof rawDiag.theme === 'string' ? rawDiag.theme : undefined,
        language: typeof rawDiag.language === 'string' ? rawDiag.language : undefined,
        recentError: typeof rawDiag.recentError === 'string' ? rawDiag.recentError.slice(0, 300) : undefined,
        attachment:
          rawAtt && typeof rawAtt.name === 'string' && typeof rawAtt.mimeType === 'string'
            ? {
                name: rawAtt.name.slice(0, 120),
                mimeType: rawAtt.mimeType.slice(0, 60),
                sizeBytes: typeof rawAtt.sizeBytes === 'number' ? rawAtt.sizeBytes : 0,
                note: typeof rawAtt.note === 'string' ? rawAtt.note.slice(0, 300) : undefined,
              }
            : undefined,
      }
    : undefined;

  let closed = false;
  const onAbort = () => {
    closed = true;
  };
  req.signal.addEventListener('abort', onAbort, { once: true });

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const safeEnqueue = (event: string, data: unknown): boolean => {
        if (closed || req.signal.aborted) return false;
        try {
          controller.enqueue(encodeSseEvent(event, data));
          return true;
        } catch {
          closed = true;
          return false;
        }
      };

      try {
        const result = await runSupportOrchestrator({
          query,
          sessionId,
          user: {
            authenticated: Boolean(authUser),
            userId: authUser?.id ?? null,
            name: authUser?.name,
            role: authUser?.role,
            deskId: authUser?.deskId,
            accountSnapshot,
          },
          clientDiagnostics,
          onStatus: (step) => {
            safeEnqueue('status', { step });
          },
        });

        // Stream reply smoothly in word-group chunks for responsive UX
        const words = result.reply.split(/(\s+)/);
        const chunkSize = 8;
        for (let i = 0; i < words.length; i += chunkSize) {
          if (closed || req.signal.aborted) break;
          const piece = words.slice(i, i + chunkSize).join('');
          if (!safeEnqueue('chunk', { text: piece })) break;
          await new Promise((r) => setTimeout(r, 14));
        }

        safeEnqueue('done', { ok: true, ...result });
      } catch (err: unknown) {
        console.error('[api/support/chat/stream] Stream error:', err);
        safeEnqueue('error', { ok: false, error: 'Internal server error' });
      } finally {
        closed = true;
        req.signal.removeEventListener('abort', onAbort);
        try {
          controller.close();
        } catch {}
      }
    },
    cancel() {
      closed = true;
      req.signal.removeEventListener('abort', onAbort);
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
