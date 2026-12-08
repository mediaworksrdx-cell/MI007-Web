import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth/serverAuth';
import { checkRateLimit, getClientIp } from '@/lib/security/rateLimit';
import { getReadOnlyAccountSnapshot } from '@/lib/support/accountAgent';
import {
  getLatestUserConversation,
  getUserLongTermMemory,
  listUserConversations,
} from '@/lib/support/memoryStore';
import { runSupportOrchestrator } from '@/lib/support/orchestrator';
import { getSupportSession } from '@/lib/support/sessionStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/support/chat?sessionId=sup_...
 * Reloads an existing Redis/memory support session (enforcing ownership when authenticated).
 */
export async function GET(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = checkRateLimit('mi007-support-chat-get', ip, 40, 5 * 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: `Rate limit exceeded. Retry in ${rate.retryAfterSeconds}s.` },
        { status: 429 }
      );
    }

    const authUser = getAuthenticatedUser(req);
    const sessionId = req.nextUrl.searchParams.get('sessionId')?.trim() || '';
    const latest = req.nextUrl.searchParams.get('latest') === '1';

    // Restore latest persistent conversation & memory summary for authenticated user across devices
    if (!sessionId && latest) {
      if (!authUser) {
        return NextResponse.json({ ok: true, session: null, conversations: [], memoryCount: 0 });
      }
      const latestSession = getLatestUserConversation(authUser.id);
      const conversations = listUserConversations(authUser.id, 10);
      const memory = getUserLongTermMemory(authUser.id);
      return NextResponse.json({
        ok: true,
        session: latestSession,
        conversations,
        memoryCount: memory.length,
      });
    }

    if (!sessionId) {
      return NextResponse.json({ error: 'sessionId is required' }, { status: 400 });
    }

    const session = await getSupportSession(sessionId);
    if (!session) {
      return NextResponse.json({ error: 'Support session not found' }, { status: 404 });
    }

    if (session.userId && (!authUser || authUser.id !== session.userId)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    return NextResponse.json({ ok: true, session });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Internal Server Error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * POST /api/support/chat
 * Runs the AARKA Support Orchestrator with server-verified MI007 user identity.
 */
export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = checkRateLimit('mi007-support-chat', ip, 30, 5 * 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: `Rate limit exceeded. Retry in ${rate.retryAfterSeconds}s.` },
        { status: 429 }
      );
    }

    const body = (await req.json().catch(() => null)) as {
      query?: unknown;
      sessionId?: unknown;
      clientDiagnostics?: {
        symbol?: unknown;
        timeframe?: unknown;
        errorCode?: unknown;
        page?: unknown;
      };
    } | null;

    const query = typeof body?.query === 'string' ? body.query.trim() : '';
    const sessionId = typeof body?.sessionId === 'string' ? body.sessionId.trim() : undefined;

    if (!query) {
      return NextResponse.json({ error: 'query is required' }, { status: 400 });
    }
    if (query.length > 2000) {
      return NextResponse.json(
        { error: 'query exceeds maximum length of 2000 characters' },
        { status: 400 }
      );
    }

    // Server-side verified identity (never trust client-supplied userId)
    const authUser = getAuthenticatedUser(req);
    const accountSnapshot = getReadOnlyAccountSnapshot(authUser);

    // Prevent cross-user session hijacking
    if (sessionId) {
      const existing = await getSupportSession(sessionId);
      if (existing?.userId && (!authUser || authUser.id !== existing.userId)) {
        return NextResponse.json({ error: 'Forbidden session access' }, { status: 403 });
      }
    }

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
      clientDiagnostics: body?.clientDiagnostics
        ? {
            symbol: typeof body.clientDiagnostics.symbol === 'string' ? body.clientDiagnostics.symbol : undefined,
            timeframe: typeof body.clientDiagnostics.timeframe === 'string' ? body.clientDiagnostics.timeframe : undefined,
            errorCode: typeof body.clientDiagnostics.errorCode === 'string' ? body.clientDiagnostics.errorCode : undefined,
            page: typeof body.clientDiagnostics.page === 'string' ? body.clientDiagnostics.page : undefined,
          }
        : undefined,
    });

    return NextResponse.json({ ok: true, ...result });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Internal Server Error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
