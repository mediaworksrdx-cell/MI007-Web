import type { StoredUserRecord } from '@/lib/auth/serverAuth';
import { evaluateServerSubscriptionForUser } from '@/lib/auth/serverSubscriptionStore';
import type { AccountSupportSnapshot } from './types';

/**
 * MI007 Account Agent — STRICTLY READ-ONLY.
 * Uses server-verified StoredUserRecord and evaluateServerSubscriptionForUser().
 * Never exposes password hashes, payment secrets, or allows mutations.
 */
export function getReadOnlyAccountSnapshot(
  user: StoredUserRecord | null
): AccountSupportSnapshot {
  if (!user) {
    return {
      authenticated: false,
      profile: null,
      subscription: null,
    };
  }

  const access = evaluateServerSubscriptionForUser(user);
  const subStatus: 'ACTIVE' | 'EXPIRED' | 'NONE' = !access.subscription
    ? 'NONE'
    : access.isLockedOut || access.subscription.status === 'EXPIRED'
      ? 'EXPIRED'
      : 'ACTIVE';

  return {
    authenticated: true,
    profile: {
      name: user.name,
      role: user.role,
      deskId: user.deskId || 'STANDARD',
      emailVerified: Boolean(user.emailVerified),
      phoneVerified: Boolean(user.phoneVerified),
      memberSince: user.createdAt,
    },
    subscription: {
      tier: access.tier,
      tierLabel: access.tierLabel,
      status: subStatus,
      billingCycle: access.subscription?.billingCycle,
      validUntil: access.subscription?.validUntil,
      daysRemaining: access.daysRemaining,
      isTrialActive: access.isTrialActive,
      isTrialExpired: access.isTrialExpired,
      isLockedOut: access.isLockedOut,
      feedMode: access.limits.feedMode,
      entitlements: {
        maxPortfolioTrades: access.limits.maxPortfolioTrades,
        allowUnlimitedBacktest: access.limits.allowUnlimitedBacktest,
        allowOptionsAlgorithm: access.limits.allowOptionsAlgorithm,
        allowFullStrategyBuilder: access.limits.allowFullStrategyBuilder,
        allowLiveHistoricalToi: access.limits.allowLiveHistoricalToi,
        allowWhatsappEmailAlerts: access.limits.allowWhatsappEmailAlerts,
      },
    },
  };
}

/**
 * Formats verified account & subscription state for AARKA AI prompt grounding
 * or deterministic fallback replies.
 */
export function formatAccountSnapshotSummary(snapshot: AccountSupportSnapshot): string {
  if (!snapshot.authenticated || !snapshot.profile || !snapshot.subscription) {
    return (
      'You are currently not signed in to an MI007 account. ' +
      'Please sign in first so the Account Agent can inspect your verified plan tier, renewal date, and feature entitlements, ' +
      'or visit `/pricing` to compare MI-007 Market Pulse, Market Pro, and Market Master Pro plans.'
    );
  }

  const { profile, subscription } = snapshot;
  const ent = subscription.entitlements;
  const enabledFeatures = [
    `Feed Mode: ${subscription.feedMode}`,
    `Max Portfolio Trades: ${ent.maxPortfolioTrades >= 999 ? 'Unlimited' : ent.maxPortfolioTrades}`,
    `WhatsApp & Email Alerts: ${ent.allowWhatsappEmailAlerts ? 'Enabled' : 'Locked (Requires PRO or higher)'}`,
    `Full Strategy Builder: ${ent.allowFullStrategyBuilder ? 'Enabled' : 'Locked (Requires PRO or higher)'}`,
    `Options Algorithm & Unlimited Backtest: ${ent.allowOptionsAlgorithm ? 'Enabled' : 'Locked (Requires MASTER PRO)'}`,
  ];

  return [
    `**Verified Account Summary (${profile.name})**`,
    `- **Role / Desk:** ${profile.role} (${profile.deskId})`,
    `- **Verification:** Email ${profile.emailVerified ? 'Verified' : 'Unverified'} • Phone ${profile.phoneVerified ? 'Verified' : 'Unverified'}`,
    `- **Current Plan:** ${subscription.tierLabel} (\`${subscription.tier}\` — ${subscription.status})`,
    subscription.validUntil
      ? `- **Valid Until:** ${new Date(subscription.validUntil).toUTCString()} (${subscription.daysRemaining} day(s) remaining)`
      : `- **Renewal:** No active paid/trial expiry date`,
    `- **Entitlements:** ${enabledFeatures.join(' | ')}`,
  ].join('\n');
}
