import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth/serverAuth';
import {
  activatePaidOrder,
  evaluateServerSubscriptionForUser,
  findOrderById,
  verifyRazorpayPaymentSignature,
} from '@/lib/auth/serverSubscriptionStore';
import { checkRateLimit, getClientIp } from '@/lib/security/rateLimit';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const authUser = getAuthenticatedUser(req);
    if (!authUser) {
      return NextResponse.json(
        { ok: false, error: 'Authentication required to verify payment.' },
        { status: 401 }
      );
    }

    const ip = getClientIp(req);
    const rate = checkRateLimit('razorpay-verify', `${authUser.id}:${ip}`, 20, 15 * 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { ok: false, error: `Too many verification attempts. Retry in ${rate.retryAfterSeconds}s.` },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const orderId = String(body?.razorpay_order_id || '').trim();
    const paymentId = String(body?.razorpay_payment_id || '').trim();
    const signature = String(body?.razorpay_signature || '').trim();

    if (!orderId || !paymentId || !signature) {
      return NextResponse.json(
        { ok: false, error: 'Missing required Razorpay order ID, payment ID, or signature.' },
        { status: 400 }
      );
    }

    const storedOrder = findOrderById(orderId);
    if (!storedOrder) {
      return NextResponse.json(
        { ok: false, error: 'Unknown payment order. Please initiate checkout again.' },
        { status: 404 }
      );
    }

    if (storedOrder.userId !== authUser.id) {
      return NextResponse.json(
        { ok: false, error: 'Payment order does not belong to the signed-in account.' },
        { status: 403 }
      );
    }

    const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || '';
    const allowDevDemo =
      process.env.NODE_ENV !== 'production' &&
      process.env.ALLOW_DEMO_CHECKOUT === 'true' &&
      storedOrder.mode === 'DEMO';

    if (!allowDevDemo) {
      if (!keySecret) {
        return NextResponse.json(
          { ok: false, error: 'Payment verification is not configured on the server.' },
          { status: 503 }
        );
      }
      if (!verifyRazorpayPaymentSignature(orderId, paymentId, signature, keySecret)) {
        return NextResponse.json(
          { ok: false, error: 'Razorpay payment signature verification failed.' },
          { status: 400 }
        );
      }
    }

    // Activate strictly using the server-stored order's planId & billingCycle (never client-supplied)
    const activation = activatePaidOrder({
      orderId,
      paymentId,
      expectedUserId: authUser.id,
      source: 'VERIFY',
    });

    if (!activation.ok || !activation.subscription) {
      const status =
        activation.code === 'USER_MISMATCH'
          ? 403
          : activation.code === 'ORDER_NOT_FOUND'
            ? 404
            : 409;
      return NextResponse.json({ ok: false, error: activation.error || 'Could not activate subscription.' }, { status });
    }

    const accessState = evaluateServerSubscriptionForUser(authUser);

    return NextResponse.json({
      ok: true,
      idempotent: Boolean(activation.idempotent),
      subscription: accessState.subscription,
      access: accessState,
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Failed to verify Razorpay payment.' },
      { status: 500 }
    );
  }
}
