import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth/serverAuth';
import { checkRateLimit, getClientIp } from '@/lib/security/rateLimit';
import { getReadOnlyAccountSnapshot } from '@/lib/support/accountAgent';
import {
  runAlertDeliveryDiagnostic,
  runSubscriptionResync,
  runWorkspaceResetForUser,
  type SelfHealActionKind,
} from '@/lib/support/selfHealAgent';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_ACTIONS = new Set<SelfHealActionKind>([
  'SYNC_SUBSCRIPTION',
  'RESET_WORKSPACE',
  'CHECK_ALERT_DELIVERY',
]);

/**
 * POST /api/support/tools/self-heal
 * Executes safe, reversible, strictly per-user self-healing actions for the authenticated MI007 user.
 */
export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = checkRateLimit('mi007-support-self-heal', ip, 15, 5 * 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { ok: false, error: `Rate limit exceeded. Retry in ${rate.retryAfterSeconds}s.` },
        { status: 429 }
      );
    }

    const authUser = getAuthenticatedUser(req);
    if (!authUser) {
      return NextResponse.json(
        { ok: false, code: 'AUTH_REQUIRED', error: 'Authentication required for self-healing actions.' },
        { status: 401 }
      );
    }

    const body = (await req.json().catch(() => null)) as { action?: unknown } | null;
    const action = typeof body?.action === 'string' ? (body.action.trim().toUpperCase() as SelfHealActionKind) : null;
    if (!action || !VALID_ACTIONS.has(action)) {
      return NextResponse.json(
        { ok: false, error: 'Valid action (SYNC_SUBSCRIPTION | RESET_WORKSPACE | CHECK_ALERT_DELIVERY) is required.' },
        { status: 400 }
      );
    }

    const snapshot = getReadOnlyAccountSnapshot(authUser);
    const result =
      action === 'SYNC_SUBSCRIPTION'
        ? runSubscriptionResync(snapshot)
        : action === 'RESET_WORKSPACE'
          ? runWorkspaceResetForUser(authUser.id)
          : runAlertDeliveryDiagnostic(snapshot);

    return NextResponse.json({ ok: true, result });
  } catch (err: unknown) {
    console.error('[api/support/tools/self-heal] Unhandled error:', err);
    return NextResponse.json({ ok: false, error: 'Internal server error' }, { status: 500 });
  }
}
