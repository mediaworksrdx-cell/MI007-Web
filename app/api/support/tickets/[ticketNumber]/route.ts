import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth/serverAuth';
import { checkRateLimit, getClientIp } from '@/lib/security/rateLimit';
import {
  appendSupportTicketMessage,
  getSupportTicketForUser,
} from '@/lib/support/ticketAgent';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/support/tickets/[ticketNumber]
 * Retrieves a single ticket and its message history for its authenticated owner.
 */
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ ticketNumber: string }> }
) {
  try {
    const ip = getClientIp(req);
    const rate = checkRateLimit('mi007-support-ticket-detail', ip, 40, 5 * 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { ok: false, error: `Rate limit exceeded. Retry in ${rate.retryAfterSeconds}s.` },
        { status: 429 }
      );
    }

    const authUser = getAuthenticatedUser(req);
    if (!authUser) {
      return NextResponse.json(
        { ok: false, code: 'AUTH_REQUIRED', error: 'Authentication required.' },
        { status: 401 }
      );
    }

    const { ticketNumber } = await context.params;
    const found = getSupportTicketForUser(ticketNumber, authUser.id);
    if (!found) {
      return NextResponse.json({ ok: false, error: 'Support ticket not found.' }, { status: 404 });
    }

    return NextResponse.json({ ok: true, ...found });
  } catch (err: unknown) {
    console.error('[api/support/tickets/[ticketNumber]] Unhandled error:', err);
    return NextResponse.json({ ok: false, error: 'Internal server error' }, { status: 500 });
  }
}

/**
 * POST /api/support/tickets/[ticketNumber]
 * Appends a customer follow-up message to an owned ticket.
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ ticketNumber: string }> }
) {
  try {
    const ip = getClientIp(req);
    const rate = checkRateLimit('mi007-support-ticket-reply', ip, 20, 5 * 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { ok: false, error: `Rate limit exceeded. Retry in ${rate.retryAfterSeconds}s.` },
        { status: 429 }
      );
    }

    const authUser = getAuthenticatedUser(req);
    if (!authUser) {
      return NextResponse.json(
        { ok: false, code: 'AUTH_REQUIRED', error: 'Authentication required.' },
        { status: 401 }
      );
    }

    const { ticketNumber } = await context.params;
    const found = getSupportTicketForUser(ticketNumber, authUser.id);
    if (!found) {
      return NextResponse.json({ ok: false, error: 'Support ticket not found.' }, { status: 404 });
    }

    const body = (await req.json().catch(() => null)) as { message?: unknown } | null;
    const message = typeof body?.message === 'string' ? body.message.trim() : '';
    if (!message) {
      return NextResponse.json({ ok: false, error: 'message is required.' }, { status: 400 });
    }

    const created = appendSupportTicketMessage({
      ticketId: found.ticket.id,
      senderType: 'CUSTOMER',
      senderId: authUser.id,
      body: message,
    });

    return NextResponse.json({ ok: true, message: created }, { status: 201 });
  } catch (err: unknown) {
    console.error('[api/support/tickets/[ticketNumber]] Unhandled error:', err);
    return NextResponse.json({ ok: false, error: 'Internal server error' }, { status: 500 });
  }
}
