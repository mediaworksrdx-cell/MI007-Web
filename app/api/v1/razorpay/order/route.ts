import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { getAuthenticatedUser } from '@/lib/auth/serverAuth';
import {
  BillingCycle,
  calculatePlanPricing,
  isValidBillingCycle,
  isValidPaidPlanId,
  MI007_PLANS,
  PaidPlanId,
  recordPendingOrder,
} from '@/lib/auth/serverSubscriptionStore';
import { checkRateLimit, getClientIp } from '@/lib/security/rateLimit';

export const dynamic = 'force-dynamic';

export type Mi007PlanId = PaidPlanId;

export async function POST(req: NextRequest) {
  try {
    const authUser = getAuthenticatedUser(req);
    if (!authUser) {
      return NextResponse.json(
        { ok: false, error: 'Please sign in before starting checkout.' },
        { status: 401 }
      );
    }

    const ip = getClientIp(req);
    const rate = checkRateLimit('razorpay-order', `${authUser.id}:${ip}`, 15, 15 * 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { ok: false, error: `Too many checkout attempts. Retry in ${rate.retryAfterSeconds}s.` },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const rawPlanId = body?.planId;
    if (!isValidPaidPlanId(rawPlanId)) {
      return NextResponse.json(
        { ok: false, error: 'Invalid subscription plan. Must be PULSE, PRO, or MASTER_PRO.' },
        { status: 400 }
      );
    }

    const billingCycle: BillingCycle = isValidBillingCycle(body?.billingCycle)
      ? body.billingCycle
      : 'MONTHLY';
    // Launch offer controlled server-side unless explicitly disabled via env
    const launchOfferAllowed = process.env.DISABLE_LAUNCH_OFFER !== 'true';
    const applyLaunchOffer = launchOfferAllowed && body?.applyLaunchOffer !== false;

    const plan = MI007_PLANS[rawPlanId];
    const pricing = calculatePlanPricing(rawPlanId, billingCycle, applyLaunchOffer);

    const keyId = process.env.RAZORPAY_KEY_ID?.trim() || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID?.trim() || '';
    const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || '';
    const receipt = `MI007_${rawPlanId}_${Date.now()}`;

    if (keyId && keySecret) {
      const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
      const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: pricing.amountPaise,
          currency: 'INR',
          receipt,
          notes: {
            userId: authUser.id,
            planId: rawPlanId,
            planName: plan.name,
            billingCycle,
            launchOffer10Pct: String(applyLaunchOffer),
          },
        }),
        signal: AbortSignal.timeout(8000),
      });

      if (!rzpRes.ok) {
        return NextResponse.json(
          { ok: false, error: 'Payment gateway failed to create order. Please try again.' },
          { status: 502 }
        );
      }

      const orderData = (await rzpRes.json()) as { id?: string };
      if (!orderData?.id) {
        return NextResponse.json(
          { ok: false, error: 'Invalid response from payment gateway.' },
          { status: 502 }
        );
      }

      recordPendingOrder({
        orderId: orderData.id,
        userId: authUser.id,
        planId: rawPlanId,
        billingCycle,
        amountPaise: pricing.amountPaise,
        currency: 'INR',
        receipt,
        applyLaunchOffer,
        mode: 'LIVE',
      });

      return NextResponse.json({
        ok: true,
        mode: 'LIVE',
        keyId,
        orderId: orderData.id,
        amountPaise: pricing.amountPaise,
        currency: 'INR',
        planId: rawPlanId,
        planName: plan.name,
        billingCycle,
        breakdown: {
          grossInr: pricing.grossInr,
          discountedBaseInr: pricing.discountedBaseInr,
          gstInr: pricing.gstInr,
          totalInr: pricing.totalInr,
        },
      });
    }

    // Fail closed in production; only allow explicit local dev demo checkout when opted in
    const allowDevDemo =
      process.env.NODE_ENV !== 'production' && process.env.ALLOW_DEMO_CHECKOUT === 'true';
    if (!allowDevDemo) {
      return NextResponse.json(
        { ok: false, error: 'Payment gateway is not configured on the server.' },
        { status: 503 }
      );
    }

    const fallbackOrderId = `order_demo_${crypto.randomBytes(8).toString('hex')}`;
    recordPendingOrder({
      orderId: fallbackOrderId,
      userId: authUser.id,
      planId: rawPlanId,
      billingCycle,
      amountPaise: pricing.amountPaise,
      currency: 'INR',
      receipt,
      applyLaunchOffer,
      mode: 'DEMO',
    });

    return NextResponse.json({
      ok: true,
      mode: 'DEMO_CHECKOUT',
      keyId: keyId || 'rzp_test_mi007_placeholder',
      orderId: fallbackOrderId,
      amountPaise: pricing.amountPaise,
      currency: 'INR',
      planId: rawPlanId,
      planName: plan.name,
      billingCycle,
      breakdown: {
        grossInr: pricing.grossInr,
        discountedBaseInr: pricing.discountedBaseInr,
        gstInr: pricing.gstInr,
        totalInr: pricing.totalInr,
      },
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Failed to initialize Razorpay order.' },
      { status: 500 }
    );
  }
}
