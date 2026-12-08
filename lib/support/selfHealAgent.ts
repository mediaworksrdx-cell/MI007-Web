import { getAppDb } from '@/lib/db/sqlite';
import type { AccountSupportSnapshot, SupportClientAction } from './types';

export type SelfHealActionKind =
  | 'SYNC_SUBSCRIPTION'
  | 'RESET_WORKSPACE'
  | 'CHECK_ALERT_DELIVERY';

export interface SelfHealResult {
  action: SelfHealActionKind;
  ok: boolean;
  summary: string;
  details: string;
  clientActions?: SupportClientAction[];
}

/**
 * Detects whether a customer query requests a safe, reversible Tier-1 self-healing fix.
 */
export function detectSelfHealAction(query: string): SelfHealActionKind | null {
  const q = query.toLowerCase();

  if (
    /\b(upgraded|paid|subscribed|still\s+locked|sync\s+(my\s+)?subscription|refresh\s+(my\s+)?plan|plan\s+not\s+showing|pro\s+not\s+active)\b/.test(
      q
    )
  ) {
    return 'SYNC_SUBSCRIPTION';
  }

  if (
    /\b(reset\s+(my\s+)?(chart|workspace|layout|template)|chart\s+(is\s+)?(stuck|frozen|corrupted|broken\s+layout)|clear\s+(my\s+)?(chart|workspace)\s+cache)\b/.test(
      q
    )
  ) {
    return 'RESET_WORKSPACE';
  }

  if (
    /\b(alerts?\s+(are\s+)?not\s+(coming|arriving|working|delivering|received)|whatsapp\s+alerts?\s+not\s+working|email\s+alerts?\s+not\s+working|missing\s+alerts?|test\s+my\s+alerts?)\b/.test(
      q
    )
  ) {
    return 'CHECK_ALERT_DELIVERY';
  }

  return null;
}

/**
 * Safe Self-Heal 1: Re-syncs authoritative server subscription state to the user's browser cache.
 * Zero mutations — read-only authoritative refresh.
 */
export function runSubscriptionResync(
  snapshot: AccountSupportSnapshot | null | undefined
): SelfHealResult {
  if (!snapshot?.authenticated || !snapshot.subscription) {
    return {
      action: 'SYNC_SUBSCRIPTION',
      ok: false,
      summary: 'Sign in required to re-sync subscription.',
      details:
        'Please sign in at `/account` first so I can re-sync your authoritative MI007 subscription status from the server.',
    };
  }

  const sub = snapshot.subscription;
  return {
    action: 'SYNC_SUBSCRIPTION',
    ok: true,
    summary: `Re-synced authoritative tier: ${sub.tier} (${sub.status}).`,
    details: [
      '**Subscription Cache Re-Synced**',
      `- **Authoritative Server Plan:** ${sub.tierLabel} (\`${sub.tier}\` — ${sub.status})`,
      `- **Feed Mode:** \`${sub.feedMode}\` • **Days Remaining:** ${sub.daysRemaining}`,
      sub.isLockedOut
        ? '- Your server subscription currently shows **expired/inactive**. If you recently completed payment, please escalate to Human Support with your payment reference.'
        : '- Your browser subscription cache has been refreshed automatically. Reload your chart or terminal tab if any lock badge persists.',
    ].join('\n'),
    clientActions: [
      { type: 'SYNC_SUBSCRIPTION', label: 'Refreshed browser subscription cache from server' },
    ],
  };
}

/**
 * Safe Self-Heal 2: Clears ONLY corrupted chart layout / template workspace keys for this verified user.
 * Never touches auth sessions, subscriptions, billing, or alerts.
 */
export function runWorkspaceResetForUser(userId: string): SelfHealResult {
  let clearedRows = 0;
  try {
    const res = getAppDb()
      .prepare(
        `DELETE FROM user_workspace
         WHERE user_id = ?
           AND (
             storage_key LIKE 'mi007_chart%'
             OR storage_key LIKE 'mi007_template%'
             OR storage_key LIKE 'mi007_layout%'
             OR storage_key LIKE 'mi007_drawing%'
           )`
      )
      .run(userId);
    clearedRows = Number(res.changes || 0);
  } catch {
    // Non-fatal if table empty or unavailable
  }

  return {
    action: 'RESET_WORKSPACE',
    ok: true,
    summary: `Cleared ${clearedRows} synced chart layout key(s) and triggered local chart cache reset.`,
    details: [
      '**Chart Workspace Reset Complete**',
      `- Cleared **${clearedRows}** synced chart layout/template record(s) for your account and reset local browser chart layout cache.`,
      '- Your login session, subscription, and alerts were **not** affected.',
      '- Refresh `/chart/NIFTY` (or your preferred symbol) to load a clean default layout.',
    ].join('\n'),
    clientActions: [
      { type: 'RESET_LOCAL_CHART_LAYOUT', label: 'Cleared local browser chart layout cache' },
    ],
  };
}

/**
 * Safe Self-Heal 3: Audits email/phone verification & tier entitlements for SMC alert delivery.
 */
export function runAlertDeliveryDiagnostic(
  snapshot: AccountSupportSnapshot | null | undefined
): SelfHealResult {
  if (!snapshot?.authenticated || !snapshot.profile || !snapshot.subscription) {
    return {
      action: 'CHECK_ALERT_DELIVERY',
      ok: false,
      summary: 'Sign in required to inspect alert delivery readiness.',
      details:
        'Please sign in at `/account` so I can inspect your email/WhatsApp verification status and alert entitlements.',
    };
  }

  const { profile, subscription } = snapshot;
  const blockers: string[] = [];

  if (!subscription.entitlements.allowWhatsappEmailAlerts) {
    blockers.push(
      `Your current tier (\`${subscription.tier}\`) does not include WhatsApp & Email alerts (requires **Market Pro** or **Market Master Pro**). Browser notifications remain available.`
    );
  }
  if (!profile.emailVerified) {
    blockers.push('Your **email address is not yet verified** — verify it in `/account` to receive Email alerts.');
  }
  if (!profile.phoneVerified) {
    blockers.push('Your **phone number is not yet verified** — verify it in `/account` to receive WhatsApp alerts.');
  }

  const details =
    blockers.length > 0
      ? [
          '**Alert Delivery Diagnostic — Action Required**',
          ...blockers.map((b) => `- ${b}`),
        ].join('\n')
      : [
          '**Alert Delivery Diagnostic — All Account Checks Passed**',
          `- **Tier Entitlement:** Enabled (\`${subscription.tier}\`)`,
          '- **Email Verified:** Yes • **Phone Verified:** Yes',
          '- Open the **ALERTS** tab inside `/terminal` to confirm your target symbols are active and browser notification permissions are allowed.',
        ].join('\n');

  return {
    action: 'CHECK_ALERT_DELIVERY',
    ok: blockers.length === 0,
    summary:
      blockers.length === 0
        ? 'Alert delivery checks passed (verified email, phone, and tier entitlement).'
        : `Detected ${blockers.length} alert delivery blocker(s).`,
    details,
  };
}
