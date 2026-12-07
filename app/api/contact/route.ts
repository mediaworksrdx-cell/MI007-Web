import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, getClientIp } from '@/lib/security/rateLimit';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = checkRateLimit('contact', ip, 5, 15 * 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { ok: false, error: `Too many inquiries submitted. Please retry in ${rate.retryAfterSeconds}s.` },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
      );
    }
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ ok: false, error: 'Invalid JSON payload' }, { status: 400 });
    }

    const name = String(body.name ?? '').trim();
    const email = String(body.email ?? '').trim();
    const phone = String(body.phone ?? '').trim().slice(0, 32);
    const org = String(body.org ?? '').trim();
    const marketFocus = String(body.marketFocus ?? 'INDIA').trim();
    const message = String(body.message ?? '').trim();

    if (!name || !email || !message) {
      return NextResponse.json(
        { ok: false, error: 'Name, email, and message are required.' },
        { status: 400 }
      );
    }

    if (!EMAIL_RE.test(email)) {
      return NextResponse.json(
        { ok: false, error: 'Please provide a valid email address.' },
        { status: 400 }
      );
    }

    const inquiryId = `INQ-${Date.now().toString(36).toUpperCase()}`;
    console.info('[Contact API] Inquiry received', {
      inquiryId,
      name,
      email,
      phone,
      org,
      marketFocus,
      messageLength: message.length,
    });

    return NextResponse.json({ ok: true, id: inquiryId }, { status: 201 });
  } catch (err) {
    console.error('[Contact API] Failed to process inquiry:', err);
    return NextResponse.json(
      { ok: false, error: 'Unable to submit inquiry right now.' },
      { status: 500 }
    );
  }
}
