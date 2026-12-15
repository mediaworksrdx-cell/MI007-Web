import { NextRequest, NextResponse } from 'next/server';
import nodemailer from 'nodemailer';
import { checkRateLimit, getClientIp } from '@/lib/security/rateLimit';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CONTACT_RECIPIENT = (process.env.CONTACT_TO_EMAIL || 'support@marketintelligence-007.com').trim();

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function sendContactEmail(payload: {
  inquiryId: string;
  name: string;
  email: string;
  phone: string;
  org: string;
  marketFocus: string;
  message: string;
}): Promise<{ delivered: boolean; via?: string; error?: string }> {
  const subject = `[Contact ${payload.inquiryId}] New inquiry from ${payload.name}`;
  const text = [
    `Inquiry ID: ${payload.inquiryId}`,
    `Name: ${payload.name}`,
    `Email: ${payload.email}`,
    `Company: ${payload.org || '—'}`,
    `Phone: ${payload.phone || '—'}`,
    `Market Focus: ${payload.marketFocus}`,
    '',
    'Message:',
    payload.message,
  ].join('\n');

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #0b0f19; color: #f8fafc; border-radius: 12px; border: 1px solid #1e293b; padding: 24px;">
      <div style="font-size: 11px; font-weight: 800; letter-spacing: 0.12em; color: #10b981; text-transform: uppercase;">Market Intelligence - 007 • Contact Inquiry</div>
      <h2 style="margin: 8px 0 16px; color: #ffffff; font-size: 18px;">${escapeHtml(payload.inquiryId)} — ${escapeHtml(payload.name)}</h2>
      <table style="width: 100%; border-collapse: collapse; font-size: 13px; margin-bottom: 16px;">
        <tr><td style="padding: 6px 0; color: #94a3b8; width: 120px;">Email</td><td style="padding: 6px 0; color: #f8fafc;">${escapeHtml(payload.email)}</td></tr>
        <tr><td style="padding: 6px 0; color: #94a3b8;">Company</td><td style="padding: 6px 0; color: #f8fafc;">${escapeHtml(payload.org || '—')}</td></tr>
        <tr><td style="padding: 6px 0; color: #94a3b8;">Phone</td><td style="padding: 6px 0; color: #f8fafc;">${escapeHtml(payload.phone || '—')}</td></tr>
        <tr><td style="padding: 6px 0; color: #94a3b8;">Market Focus</td><td style="padding: 6px 0; color: #f8fafc;">${escapeHtml(payload.marketFocus)}</td></tr>
      </table>
      <div style="background: #111827; border: 1px solid #1f2937; border-radius: 8px; padding: 14px; font-size: 13px; line-height: 1.6; white-space: pre-wrap; color: #e2e8f0;">${escapeHtml(payload.message)}</div>
    </div>
  `;

  // 1. Primary: Resend HTTP API
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  if (resendKey) {
    const fromHeader =
      (process.env.RESEND_FROM || '').trim() ||
      'Market Intelligence - 007 Contact <onboarding@resend.dev>';
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromHeader,
          to: [CONTACT_RECIPIENT],
          reply_to: payload.email,
          subject,
          text,
          html,
        }),
        signal: AbortSignal.timeout(8000),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.id) {
        return { delivered: true, via: 'resend' };
      }
      return { delivered: false, error: data?.message || `Resend HTTP ${res.status}` };
    } catch (err: unknown) {
      return { delivered: false, error: err instanceof Error ? err.message : 'Resend request failed' };
    }
  }

  // 2. Fallback: SMTP (Gmail / Custom)
  const host = process.env.SMTP_HOST || 'smtp.gmail.com';
  const port = parseInt(process.env.SMTP_PORT || '587', 10);
  const user = (process.env.SMTP_USER || process.env.GMAIL_USER || '').trim();
  const pass = (process.env.SMTP_PASS || process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '');

  if (!user || !pass) {
    return { delivered: false, error: 'Email delivery not configured on server' };
  }

  try {
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass },
    });
    const fromAddress = process.env.SMTP_FROM || user;
    await transporter.sendMail({
      from: `"Market Intelligence - 007 Contact" <${fromAddress}>`,
      to: CONTACT_RECIPIENT,
      replyTo: payload.email,
      subject,
      text,
      html,
    });
    return { delivered: true, via: 'smtp' };
  } catch (err: unknown) {
    return { delivered: false, error: err instanceof Error ? err.message : 'SMTP send failed' };
  }
}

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
    const delivery = await sendContactEmail({
      inquiryId,
      name,
      email,
      phone,
      org,
      marketFocus,
      message,
    });

    console.info('[Contact API] Inquiry received', {
      inquiryId,
      to: CONTACT_RECIPIENT,
      delivered: delivery.delivered,
      via: delivery.via,
      deliveryError: delivery.error,
      name,
      email,
      phone,
      org,
      marketFocus,
      messageLength: message.length,
    });

    return NextResponse.json({ ok: true, id: inquiryId, delivered: delivery.delivered }, { status: 201 });
  } catch (err) {
    console.error('[Contact API] Failed to process inquiry:', err);
    return NextResponse.json(
      { ok: false, error: 'Unable to submit inquiry right now.' },
      { status: 500 }
    );
  }
}
