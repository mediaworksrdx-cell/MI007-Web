import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth/serverAuth';
import { checkRateLimit, getClientIp } from '@/lib/security/rateLimit';
import { createSupportTicket, listUserSupportTickets } from '@/lib/support/ticketAgent';
import type { SupportTicketPriority } from '@/lib/support/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_PRIORITIES = new Set<SupportTicketPriority>(['LOW', 'NORMAL', 'HIGH', 'URGENT']);

/**
 * GET /api/support/tickets
 * Lists support tickets strictly scoped to the authenticated MI007 user.
 */
export async function GET(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = checkRateLimit('mi007-support-tickets-get', ip, 30, 5 * 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { ok: false, error: `Rate limit exceeded. Retry in ${rate.retryAfterSeconds}s.` },
        { status: 429 }
      );
    }

    const authUser = getAuthenticatedUser(req);
    if (!authUser) {
      return NextResponse.json(
        { ok: false, code: 'AUTH_REQUIRED', error: 'Authentication required to view support tickets.' },
        { status: 401 }
      );
    }

    const tickets = listUserSupportTickets(authUser.id, 20);
    return NextResponse.json({ ok: true, tickets });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Internal Server Error';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

/**
 * POST /api/support/tickets
 * Creates a new MI007 support ticket for the authenticated user.
 */
export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = checkRateLimit('mi007-support-tickets-post', ip, 15, 5 * 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { ok: false, error: `Rate limit exceeded. Retry in ${rate.retryAfterSeconds}s.` },
        { status: 429 }
      );
    }

    const authUser = getAuthenticatedUser(req);
    if (!authUser) {
      return NextResponse.json(
        { ok: false, code: 'AUTH_REQUIRED', error: 'Authentication required to create a support ticket.' },
        { status: 401 }
      );
    }

    const body = (await req.json().catch(() => null)) as {
      subject?: unknown;
      category?: unknown;
      priority?: unknown;
      message?: unknown;
      sessionId?: unknown;
    } | null;

    const subject = typeof body?.subject === 'string' ? body.subject.trim() : '';
    const message = typeof body?.message === 'string' ? body.message.trim() : '';
    if (!subject || !message) {
      return NextResponse.json(
        { ok: false, error: 'subject and message are required.' },
        { status: 400 }
      );
    }

    const category =
      typeof body?.category === 'string' && body.category.trim()
        ? body.category.trim().toUpperCase().slice(0, 48)
        : 'GENERAL';
    const rawPriority =
      typeof body?.priority === 'string' ? (body.priority.trim().toUpperCase() as SupportTicketPriority) : 'NORMAL';
    const priority: SupportTicketPriority = VALID_PRIORITIES.has(rawPriority) ? rawPriority : 'NORMAL';

    const ticket = createSupportTicket({
      userId: authUser.id,
      sessionId: typeof body?.sessionId === 'string' ? body.sessionId.trim() : null,
      subject,
      category,
      priority,
      status: 'OPEN',
      aiSummary: `Customer-created support ticket (${category}).`,
      initialMessage: message,
    });

    return NextResponse.json({ ok: true, ticket }, { status: 201 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Internal Server Error';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
