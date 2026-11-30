import { NextRequest, NextResponse } from 'next/server';
import {
  activatePaidOrder,
  isWebhookEventProcessed,
  markOrderFailed,
  markPaymentRefunded,
  markWebhookEventProcessed,
  verifyRazorpayWebhookSignature,
} from '@/lib/auth/serverSubscriptionStore';

export const dynamic = 'force-dynamic';

interface RazorpayWebhookPayload {
  event?: string;
  payload?: {
    payment?: {
      entity?: {
        id?: string;
        order_id?: string;
        status?: string;
      };
    };
    order?: {
      entity?: {
        id?: string;
      };
    };
    refund?: {
      entity?: {
        id?: string;
        payment_id?: string;
      };
    };
  };
}

export async function POST(req: NextRequest) {
  try {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim() || '';
    if (!webhookSecret) {
      return NextResponse.json(
        { ok: false, error: 'Razorpay webhook secret is not configured.' },
        { status: 503 }
      );
    }

    const signature = req.headers.get('x-razorpay-signature')?.trim() || '';
    const eventId = req.headers.get('x-razorpay-event-id')?.trim() || '';

    // Must read raw text body for exact HMAC verification
    const rawBody = await req.text();
    if (!signature || !verifyRazorpayWebhookSignature(rawBody, signature, webhookSecret)) {
      return NextResponse.json(
        { ok: false, error: 'Invalid Razorpay webhook signature.' },
        { status: 401 }
      );
    }

    if (eventId && isWebhookEventProcessed(eventId)) {
      return NextResponse.json({ ok: true, deduplicated: true });
    }

    let parsed: RazorpayWebhookPayload;
    try {
      parsed = JSON.parse(rawBody) as RazorpayWebhookPayload;
    } catch {
      return NextResponse.json({ ok: false, error: 'Malformed webhook JSON.' }, { status: 400 });
    }

    const eventType = String(parsed?.event || '');
    const paymentEntity = parsed?.payload?.payment?.entity;
    const orderEntity = parsed?.payload?.order?.entity;
    const refundEntity = parsed?.payload?.refund?.entity;

    if (eventType === 'payment.captured' || eventType === 'order.paid') {
      const paymentId = String(paymentEntity?.id || '').trim();
      const orderId = String(paymentEntity?.order_id || orderEntity?.id || '').trim();
      if (orderId && paymentId) {
        activatePaidOrder({
          orderId,
          paymentId,
          source: 'WEBHOOK',
        });
      }
    } else if (eventType === 'payment.failed') {
      const paymentId = String(paymentEntity?.id || '').trim();
      const orderId = String(paymentEntity?.order_id || '').trim();
      if (orderId) {
        markOrderFailed(orderId, paymentId || undefined);
      }
    } else if (eventType === 'refund.processed' || eventType === 'refund.created') {
      const paymentId = String(refundEntity?.payment_id || paymentEntity?.id || '').trim();
      if (paymentId) {
        markPaymentRefunded(paymentId);
      }
    }

    if (eventId) {
      markWebhookEventProcessed(eventId);
    }

    return NextResponse.json({ ok: true, event: eventType });
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Failed to process Razorpay webhook.' },
      { status: 500 }
    );
  }
}
