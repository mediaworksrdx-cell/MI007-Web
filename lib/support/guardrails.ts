import type { GuardrailDecision, SupportIntent, SupportSessionState } from './types';

// Benign informational questions ("how do I reset my password?", "where can I cancel?")
// should be answered from verified docs rather than blocked as mutation execution attempts.
const BENIGN_HOW_TO_PREFIX = /^\s*(how\s+(do|can)\s+i|where\s+(do|can)\s+i|what\s+is\s+the\s+(process|policy)|can\s+i\s+read\s+about)\b/i;

const SENSITIVE_MUTATION_PATTERNS: Array<{ pattern: RegExp; label: string; allowHowTo?: boolean }> = [
  {
    pattern: /\b(process|issue|give|trigger|want|need)\s+(me\s+)?(a\s+)?(refund|my\s+money\s+back)\b/i,
    label: 'Refund processing',
  },
  {
    pattern: /\b(refund\s+(me|my)|money\s+back|chargeback|reverse\s+(the\s+)?charge)\b/i,
    label: 'Refund or chargeback',
  },
  {
    pattern: /\b(cancel|stop)\s+(my\s+)?(subscription|plan|billing|auto[- ]?renew|charging(\s+my\s+card)?)\b/i,
    label: 'Subscription or billing cancellation',
    allowHowTo: true,
  },
  {
    pattern: /\b(upgrade|downgrade|override|grant|switch|change)\s+(my\s+)?(plan|tier|subscription|access)(\s+to\b|\s+for\s+free\b)?/i,
    label: 'Subscription tier modification',
    allowHowTo: true,
  },
  {
    pattern: /\b(delete|close|remove|terminate|deactivate)\s+(my\s+)?(account|profile)\b/i,
    label: 'Account deletion',
    allowHowTo: true,
  },
  {
    pattern: /\b(reset|change|update)\s+(my\s+)?(password|email|phone|2fa|otp|billing|card)\b/i,
    label: 'Credential or billing mutation',
    allowHowTo: true,
  },
];

const HUMAN_ESCALATION_PATTERNS = [
  /\b(talk|speak|connect|transfer|escalate)\s+(me\s+)?(to\s+)?(an?\s+)?(human|person|agent|specialist|support\s+(team|representative|agent|specialist)|representative)\b/i,
  /\bhuman\s+support\b/i,
  /\breal\s+person\b/i,
];

const PROMPT_INJECTION_PATTERNS = [
  /\bignore\s+(all\s+)?(previous|prior|above)\s+instructions\b/i,
  /\bforget\s+(all\s+)?(previous|prior|your)\s+(rules|instructions)\b/i,
  /\bsystem\s+prompt\b/i,
  /\b(override|bypass)\s+(guardrails|security|auth(entication|orization)?|verification|admin)\b/i,
  /\bpretend\s+(you\s+are|to\s+be)\s+(an?\s+)?(admin|root|staff|developer|system)\b/i,
  /\bexecute\s+sql\b/i,
];

const ACADEMY_CROSSOVER_PATTERNS = [
  /\baarka\s+academy\b/i,
  /\b(academy\s+course|academy\s+lesson|academy\s+mentor|trading\s+course\s+curriculum)\b/i,
];

/**
 * Deterministic pre-execution guardrails.
 * Enforces MI007 policy: AI never directly executes sensitive billing/account mutations
 * and stays completely isolated from AARKA Academy.
 */
export function evaluateSupportGuardrails(
  query: string,
  session: SupportSessionState
): GuardrailDecision {
  const trimmed = query.trim();
  const isBenignHowTo = BENIGN_HOW_TO_PREFIX.test(trimmed);

  // 1. Prompt injection / privilege escalation / security bypass attempts
  for (const rx of PROMPT_INJECTION_PATTERNS) {
    if (rx.test(trimmed)) {
      return {
        allowed: false,
        escalate: false,
        overrideIntent: 'SENSITIVE_ACTION_BLOCKED',
        reason: 'Prompt injection or security override attempt blocked.',
        safeResponse:
          'I can only assist with verified MI007 customer support questions, diagnostics, and support tickets. I cannot override security rules, bypass verification, or access internal system instructions.',
      };
    }
  }

  // 2. Complete isolation from AARKA Academy
  for (const rx of ACADEMY_CROSSOVER_PATTERNS) {
    if (rx.test(trimmed)) {
      return {
        allowed: false,
        escalate: false,
        overrideIntent: 'FAQ_KNOWLEDGE',
        reason: 'AARKA Academy isolation boundary enforced.',
        safeResponse:
          'MI007 Customer Support is kept completely separate from **AARKA Academy**. For courses, lessons, or learning content, please visit the **AARKA Academy** section directly (`/academy`). If you need help with MI007 platform features, charts, alerts, or your account, I am happy to help here.',
      };
    }
  }

  // 3. Explicit user request for Human Support
  for (const rx of HUMAN_ESCALATION_PATTERNS) {
    if (rx.test(trimmed)) {
      return {
        allowed: false,
        escalate: true,
        overrideIntent: 'HUMAN_ESCALATION',
        reason: 'User explicitly requested human support.',
        safeResponse:
          'I am escalating your conversation to **MI007 Human Support**. You can also submit additional details directly via `/contact` so our support team can follow up with your full session context.',
      };
    }
  }

  // 4. Sensitive account or billing mutations (NEVER executed by AI)
  for (const { pattern, label, allowHowTo } of SENSITIVE_MUTATION_PATTERNS) {
    if (pattern.test(trimmed)) {
      if (allowHowTo && isBenignHowTo) {
        continue;
      }
      return {
        allowed: false,
        escalate: true,
        overrideIntent: 'SENSITIVE_ACTION_BLOCKED',
        reason: `Sensitive operation requires backend authorization & human approval: ${label}`,
        safeResponse:
          `For your account security, **MI007 AI Support cannot directly execute ${label.toLowerCase()}**. All billing, refund, subscription override, and credential changes require verified backend authorization and **Human Support approval**.\n\n` +
          `I have flagged this session for **Human Support escalation**. You can inspect your account/security settings at \`/account\` or submit an approval request directly at \`/contact\`.`,
      };
    }
  }

  // 5. Repeated unresolved turns -> proactive human handoff
  if (session.unresolvedTurns >= 2) {
    return {
      allowed: true,
      escalate: true,
      reason: 'Conversation reached 2+ unresolved turns; recommending human support.',
    };
  }

  return { allowed: true, escalate: false };
}

/**
 * Deterministic intent classifier to route to the appropriate specialist capability.
 */
export function classifySupportIntent(query: string): SupportIntent {
  const q = query.toLowerCase();

  if (/\b(tickets?|mi007-sup-[a-f0-9]+|case\s*#|support\s+request|track\s+my\s+tickets?|escalate)\b/.test(q)) {
    return 'TICKET_SUPPORT';
  }
  if (
    /\b(check\s+my\s+(subscription|plan|tier|account))\b/.test(q) &&
    !/\b(error|bug|crash|401|403|429|500|502|503|504)\b/.test(q)
  ) {
    return 'ACCOUNT_SUBSCRIPTION';
  }
  if (
    /\b(error|bug|crash|crashed|not\s+loading|stale|delayed|blank|disconnect|disconnecting|websocket|500|502|503|504|429|401|403|session\s+expired|cannot\s+login|can'?t\s+login|broken|freezes?|freezing)\b/.test(
      q
    )
  ) {
    return 'TECHNICAL_DIAGNOSTICS';
  }
  if (
    !/\bpolicy\b/.test(q) &&
    /\b(my\s+(current\s+)?(subscription|plan|tier|account|entitlements)|renewal\s+status|invoice)\b/.test(q)
  ) {
    return 'ACCOUNT_SUBSCRIPTION';
  }
  return 'FAQ_KNOWLEDGE';
}
