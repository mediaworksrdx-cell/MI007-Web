import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth/serverAuth';
import {
  evaluateServerSubscriptionForUser,
  listOrdersForUser,
} from '@/lib/auth/serverSubscriptionStore';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const authUser = getAuthenticatedUser(req);
    const access = evaluateServerSubscriptionForUser(authUser);
    const orders = authUser
      ? listOrdersForUser(authUser.id, 20).map((o) => ({
          orderId: o.orderId,
          planId: o.planId,
          billingCycle: o.billingCycle,
          amountPaise: o.amountPaise,
          currency: o.currency,
          status: o.status,
          paymentId: o.paymentId,
          createdAt: o.createdAt,
          paidAt: o.paidAt,
        }))
      : [];

    return NextResponse.json(
      {
        ok: true,
        access,
        orders,
      },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate',
        },
      }
    );
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Failed to load subscription status.' },
      { status: 500 }
    );
  }
}
