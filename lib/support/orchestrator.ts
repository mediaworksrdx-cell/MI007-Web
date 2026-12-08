import { formatAccountSnapshotSummary } from './accountAgent';
import { classifySupportIntent, evaluateSupportGuardrails } from './guardrails';
import {
  formatThreeTierMemoryForPrompt,
  getThreeTierUserMemory,
  updateLongTermUserMemoryFromTurn,
} from './memoryStore';
import { retrieveSupportKnowledge, toCitations } from './rag';
import {
  detectSelfHealAction,
  runAlertDeliveryDiagnostic,
  runChartColorReset,
  runSubscriptionResync,
  runSymbolFeedRefresh,
  runWorkspaceResetForUser,
} from './selfHealAgent';
import {
  appendSessionMessage,
  createSupportSessionId,
  getSupportSession,
  saveSupportSession,
} from './sessionStore';
import { formatDiagnosticsSummary, runTechnicalDiagnostics } from './technicalAgent';
import { createTraceId, emitLangfuseSupportTrace } from './telemetry';
import {
  createHumanApprovalEscalation,
  createSupportTicket,
  extractTicketNumberFromQuery,
  formatTicketCreatedSummary,
  formatTicketListSummary,
  getSupportTicketForUser,
  listUserSupportTickets,
} from './ticketAgent';
import type {
  AccountSupportSnapshot,
  RagMatch,
  SupportAgentRole,
  SupportApprovalRequestRecord,
  SupportClientAction,
  SupportClientDiagnostics,
  SupportIntent,
  SupportOrchestratorResult,
  SupportQuickAction,
  SupportSessionState,
  SupportTicketRecord,
  SupportToolExecution,
  SupportVerifiedUserContext,
  TechnicalDiagnosticReport,
} from './types';

const AARKAAI_BASE_URL = (
  process.env.AARKAAI_BASE_URL ||
  process.env.NEXT_PUBLIC_AARKAAI_BASE_URL ||
  'https://synthetixanalytics.com'
).replace(/\/+$/, '');

function resolveAgentRole(intent: SupportIntent, escalated: boolean): SupportAgentRole {
  if (escalated || intent === 'HUMAN_ESCALATION' || intent === 'SENSITIVE_ACTION_BLOCKED') {
    return 'HUMAN_SUPPORT';
  }
  switch (intent) {
    case 'ACCOUNT_SUBSCRIPTION':
      return 'ACCOUNT_AGENT';
    case 'TECHNICAL_DIAGNOSTICS':
      return 'TECHNICAL_AGENT';
    case 'TICKET_SUPPORT':
      return 'TICKET_AGENT';
    case 'FAQ_KNOWLEDGE':
    default:
      return 'RAG_KNOWLEDGE';
  }
}

function buildGroundedAarkaPrompt(params: {
  query: string;
  intent: SupportIntent;
  matches: RagMatch[];
  session: SupportSessionState;
  user: SupportVerifiedUserContext;
  clientDiagnostics?: SupportClientDiagnostics;
  userMemorySummary?: string;
  accountSummary?: string;
  diagnosticsSummary?: string;
  ticketSummary?: string;
}): string {
  const { query, intent, matches, session, user, clientDiagnostics, userMemorySummary, accountSummary, diagnosticsSummary, ticketSummary } = params;
  const recentHistory = session.messages
    .slice(-6)
    .map((m) => `${m.role === 'user' ? 'Customer' : 'MI007 Support'}: ${m.content}`)
    .join('\n');

  const verifiedContext =
    matches.length > 0
      ? matches
          .map(
            (m, i) =>
              `[Source ${i + 1}: ${m.doc.title} (${m.doc.url})]\n${m.doc.content}`
          )
          .join('\n\n')
      : 'NO_VERIFIED_DOCS_FOUND';

  const pageContextLines: string[] = [];
  if (clientDiagnostics?.page) pageContextLines.push(`Current Page: ${clientDiagnostics.page}`);
  if (clientDiagnostics?.symbol) pageContextLines.push(`Active Symbol: ${clientDiagnostics.symbol}`);
  if (clientDiagnostics?.timeframe) pageContextLines.push(`Active Timeframe: ${clientDiagnostics.timeframe}`);
  if (clientDiagnostics?.activeOverlays && clientDiagnostics.activeOverlays.length > 0) {
    pageContextLines.push(`Active Overlays: ${clientDiagnostics.activeOverlays.join(', ')}`);
  }
  if (clientDiagnostics?.theme) pageContextLines.push(`UI Theme: ${clientDiagnostics.theme}`);
  if (clientDiagnostics?.language) pageContextLines.push(`UI Language: ${clientDiagnostics.language}`);
  if (clientDiagnostics?.recentError) pageContextLines.push(`Recent Browser Error: ${clientDiagnostics.recentError}`);
  if (clientDiagnostics?.attachment) {
    pageContextLines.push(
      `Attached Screenshot/File: ${clientDiagnostics.attachment.name} (${clientDiagnostics.attachment.mimeType}, ${Math.round(clientDiagnostics.attachment.sizeBytes / 1024)}KB)${clientDiagnostics.attachment.note ? ` — ${clientDiagnostics.attachment.note}` : ''}`
    );
  }

  return [
    'You are MI007 Customer Support powered by AARKA AI.',
    'STRICT RULES:',
    '1. Answer ONLY using the VERIFIED MI007 KNOWLEDGE SOURCES and VERIFIED LIVE TOOL OUTPUTS below. Never invent features, prices, policies, ticket numbers, or account details.',
    '2. Never execute or claim to execute refunds, subscription changes, password resets, or account deletions. Direct those to MI007 Human Support.',
    '3. Stay strictly within MI007 Customer Support. Do not discuss or cross over into AARKA Academy.',
    '4. Cite relevant source titles, ticket numbers, or routes (e.g. /chart, /terminal, /account, /contact) concisely.',
    '5. If the verified sources and tools do not cover the question, state clearly that you do not have verified data and recommend escalating to MI007 Human Support.',
    '6. MULTILINGUAL AUTO-MATCH: Reply in the same language the customer wrote in (English, Hindi, Hinglish, Arabic, etc.), keeping MI007 product names and routes exact.',
    '',
    `Detected Intent: ${intent}`,
    `Customer Auth Status: ${user.authenticated ? `Authenticated (${user.role || 'TRADER'})` : 'Guest (Unauthenticated)'}`,
    pageContextLines.length > 0 ? `LIVE PAGE & CHART CONTEXT:\n${pageContextLines.join('\n')}\n` : '',
    userMemorySummary ? `PERSISTENT USER MEMORY (CROSS-SESSION):\n${userMemorySummary}\n` : '',
    accountSummary ? `VERIFIED READ-ONLY ACCOUNT AGENT OUTPUT:\n${accountSummary}\n` : '',
    diagnosticsSummary ? `VERIFIED READ-ONLY TECHNICAL DIAGNOSTICS OUTPUT:\n${diagnosticsSummary}\n` : '',
    ticketSummary ? `VERIFIED TICKET AGENT OUTPUT:\n${ticketSummary}\n` : '',
    'VERIFIED MI007 KNOWLEDGE SOURCES:',
    verifiedContext,
    '',
    recentHistory ? `RECENT CONVERSATION:\n${recentHistory}\n` : '',
    `CUSTOMER QUESTION:\n${query}`,
  ].join('\n');
}

function buildSuggestedQuickActions(params: {
  query: string;
  intent: SupportIntent;
  escalated: boolean;
  clientDiagnostics?: SupportClientDiagnostics;
}): SupportQuickAction[] {
  const q = params.query.toLowerCase();
  const actions: SupportQuickAction[] = [];
  const sym = params.clientDiagnostics?.symbol || 'NIFTY';

  if (/\b(colou?r|candle|mt4|f8|bubble|smc|golden\s+flow|chart|fibo|vol\s+pro)\b/.test(q)) {
    actions.push({
      id: 'open-chart',
      label: `Open ${sym} Chart`,
      kind: 'LINK',
      href: `/chart/${encodeURIComponent(sym)}`,
    });
    actions.push({
      id: 'reset-colors',
      label: 'Reset Chart Colors',
      kind: 'CLIENT_ACTION',
      clientAction: 'RESET_CHART_COLORS',
    });
  }

  if (params.intent === 'ACCOUNT_SUBSCRIPTION' || /\b(plan|price|pricing|pro|trial|billing|invoice|upgrade|subscription)\b/.test(q)) {
    actions.push({
      id: 'open-pricing',
      label: 'View Plans & Pricing',
      kind: 'LINK',
      href: '/pricing',
    });
    actions.push({
      id: 'sync-sub',
      label: 'Sync Subscription',
      kind: 'CLIENT_ACTION',
      clientAction: 'SYNC_SUBSCRIPTION',
    });
  }

  if (params.intent === 'TECHNICAL_DIAGNOSTICS' || /\b(stuck|slow|error|loading|feed|blank|broken|cache)\b/.test(q)) {
    actions.push({
      id: 'reset-layout',
      label: 'Reset Chart Cache',
      kind: 'CLIENT_ACTION',
      clientAction: 'RESET_LOCAL_CHART_LAYOUT',
    });
    actions.push({
      id: 'refresh-feed',
      label: `Check ${sym} Feed`,
      kind: 'PROMPT',
      prompt: `Refresh live feed for ${sym}`,
    });
  }

  if (/\b(alert|whatsapp|notification|email)\b/.test(q)) {
    actions.push({
      id: 'open-terminal',
      label: 'Open Alerts in Terminal',
      kind: 'LINK',
      href: '/terminal',
    });
    actions.push({
      id: 'test-alerts',
      label: 'Check Alert Readiness',
      kind: 'PROMPT',
      prompt: 'Test my alerts delivery status',
    });
  }

  if (params.escalated) {
    actions.push({
      id: 'contact-human',
      label: 'Contact Human Support',
      kind: 'LINK',
      href: '/contact',
    });
  }

  // Deduplicate and cap at 3 crisp action buttons
  const seen = new Set<string>();
  return actions.filter((a) => {
    if (seen.has(a.id)) return false;
    seen.add(a.id);
    return true;
  }).slice(0, 3);
}

function extractAarkaReply(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null;
  const obj = data as Record<string, unknown>;
  const candidates = [obj.response, obj.answer, obj.reply, obj.text, obj.output, obj.message];
  for (const c of candidates) {
    if (typeof c === 'string' && c.trim().length > 0) return c.trim();
  }
  return null;
}

async function queryAarkaAiEngine(prompt: string, sessionId: string): Promise<string | null> {
  if (process.env.MI007_SUPPORT_DISABLE_UPSTREAM === '1') {
    return null;
  }
  try {
    const res = await fetch(`${AARKAAI_BASE_URL}/prompt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: prompt,
        session_id: `mi007-support-${sessionId}`,
        mode: 'production',
        max_tokens: 1024,
        max_new_tokens: 1024,
      }),
      signal: AbortSignal.timeout(25_000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return extractAarkaReply(data);
  } catch {
    return null;
  }
}

function buildVerifiedFallback(params: {
  matches: RagMatch[];
  accountSummary?: string;
  diagnosticsSummary?: string;
  ticketSummary?: string;
}): string {
  const sections: string[] = [];

  if (params.ticketSummary) {
    sections.push(params.ticketSummary);
  }
  if (params.accountSummary) {
    sections.push(params.accountSummary);
  }
  if (params.diagnosticsSummary) {
    sections.push(params.diagnosticsSummary);
  }
  if (params.matches.length > 0 && !params.ticketSummary) {
    const primary = params.matches[0].doc;
    sections.push(`**${primary.title}**\n\n${primary.content}`);
  }

  if (sections.length === 0) {
    return (
      'I could not find a verified MI007 support document covering this exact request. ' +
      'To avoid giving inaccurate information, I recommend escalating this to **MI007 Human Support** via `/contact` or typing **"talk to a human"**.'
    );
  }

  return sections.join('\n\n');
}

export async function runSupportOrchestrator(params: {
  query: string;
  sessionId?: string;
  user: SupportVerifiedUserContext;
  clientDiagnostics?: SupportClientDiagnostics;
  onStatus?: (step: string) => void;
}): Promise<SupportOrchestratorResult> {
  const startedAt = Date.now();
  const traceId = createTraceId();
  const cleanQuery = params.query.trim();
  params.onStatus?.('Understanding your question & page context…');

  // 1. Load or initialize stateful session in Redis (or memory fallback)
  let session: SupportSessionState | null = params.sessionId
    ? await getSupportSession(params.sessionId)
    : null;

  if (!session) {
    const now = new Date().toISOString();
    session = {
      sessionId:
        params.sessionId && /^sup_[a-f0-9]{12,48}$/i.test(params.sessionId)
          ? params.sessionId
          : createSupportSessionId(),
      userId: params.user.userId,
      createdAt: now,
      updatedAt: now,
      messages: [],
      unresolvedTurns: 0,
      escalated: false,
    };
  } else if (params.user.userId && !session.userId) {
    session.userId = params.user.userId;
  }

  appendSessionMessage(session, { role: 'user', content: cleanQuery });

  // 2. Evaluate deterministic guardrails first
  const guardrail = evaluateSupportGuardrails(cleanQuery, session);
  if (!guardrail.allowed && guardrail.safeResponse) {
    const intent = guardrail.overrideIntent || 'SENSITIVE_ACTION_BLOCKED';
    const handledBy = resolveAgentRole(intent, guardrail.escalate);
    session.escalated = session.escalated || guardrail.escalate;
    session.lastIntent = intent;

    let createdTicket: SupportTicketRecord | null = null;
    let createdApproval: SupportApprovalRequestRecord | null = null;
    const guardrailTools: SupportToolExecution[] = [];
    let responseText = guardrail.safeResponse;

    // Phase 3: Auto-create Escalated Ticket / Approval Request for authenticated users
    if (guardrail.escalate && params.user.authenticated && params.user.userId) {
      if (intent === 'SENSITIVE_ACTION_BLOCKED') {
        const res = createHumanApprovalEscalation({
          userId: params.user.userId,
          sessionId: session.sessionId,
          actionType: guardrail.reason || 'SENSITIVE_ACCOUNT_OR_BILLING_ACTION',
          reason: guardrail.reason || 'Sensitive operation requires human approval.',
          originalQuery: cleanQuery,
          traceId,
        });
        createdTicket = res.ticket;
        createdApproval = res.approval;
        guardrailTools.push({
          tool: 'create_approval_escalation',
          status: 'OK',
          summary: `Queued approval ticket ${res.ticket.ticketNumber} (${res.approval.status}).`,
        });
        responseText += `\n\n${formatTicketCreatedSummary(res.ticket)}`;
      } else if (intent === 'HUMAN_ESCALATION') {
        createdTicket = createSupportTicket({
          userId: params.user.userId,
          sessionId: session.sessionId,
          subject: 'Human Support Escalation Request',
          category: 'HUMAN_ESCALATION',
          priority: 'HIGH',
          status: 'ESCALATED',
          aiSummary: `Customer requested human support escalation in session ${session.sessionId}.`,
          initialMessage: cleanQuery,
          traceId,
        });
        guardrailTools.push({
          tool: 'create_support_ticket',
          status: 'OK',
          summary: `Opened escalated ticket ${createdTicket.ticketNumber}.`,
        });
        responseText += `\n\n${formatTicketCreatedSummary(createdTicket)}`;
      }
    }

    appendSessionMessage(session, {
      role: 'assistant',
      content: responseText,
      intent,
      handledBy,
      escalated: guardrail.escalate,
      escalationReason: guardrail.reason,
    });
    await saveSupportSession(session);
    updateLongTermUserMemoryFromTurn({
      userId: params.user.userId,
      query: cleanQuery,
      intent,
      ticketNumber: createdTicket?.ticketNumber,
      toolsUsed: guardrailTools.map((t) => t.tool),
      escalated: guardrail.escalate,
    });

    void emitLangfuseSupportTrace({
      traceId,
      sessionId: session.sessionId,
      userId: params.user.userId,
      query: cleanQuery,
      reply: responseText,
      intent,
      handledBy,
      engine: 'GUARDRAIL_POLICY',
      confidence: 1,
      escalated: guardrail.escalate,
      escalationReason: guardrail.reason,
      citationIds: [],
      latencyMs: Date.now() - startedAt,
    });

    return {
      sessionId: session.sessionId,
      reply: responseText,
      intent,
      handledBy,
      citations: [],
      confidence: 1,
      escalated: guardrail.escalate,
      escalationReason: guardrail.reason,
      engine: 'GUARDRAIL_POLICY',
      traceId,
      toolsUsed: guardrailTools.length > 0 ? guardrailTools : undefined,
      ticket: createdTicket,
      approvalRequest: createdApproval,
    };
  }

  // 3. Intent classification & Hybrid RAG retrieval
  const intent = classifySupportIntent(cleanQuery);
  const ragMatches = retrieveSupportKnowledge(cleanQuery, { topK: 3, minScore: 0.12 });
  const citations = toCitations(ragMatches);
  let topConfidence = ragMatches[0]?.hybridScore ?? 0;

  // 4. Phase 2 & Phase 3 Specialist Tool Execution
  const toolsUsed: SupportToolExecution[] = [];
  let accountSnapshot: AccountSupportSnapshot | null | undefined;
  let accountSummary: string | undefined;
  let diagnosticsReport: TechnicalDiagnosticReport | undefined;
  let diagnosticsSummary: string | undefined;
  let ticketRecord: SupportTicketRecord | null | undefined;
  let ticketList: SupportTicketRecord[] | undefined;
  let ticketSummary: string | undefined;
  const clientActions: SupportClientAction[] = [];

  // Tier-1 Safe Self-Healing Detection (Subscription Re-Sync, Workspace Reset, Alert Delivery Check)
  const selfHealKind = detectSelfHealAction(cleanQuery);
  if (selfHealKind) {
    if (selfHealKind === 'SYNC_SUBSCRIPTION') {
      const res = runSubscriptionResync(params.user.accountSnapshot);
      accountSummary = res.details;
      if (res.clientActions) clientActions.push(...res.clientActions);
      toolsUsed.push({
        tool: 'sync_subscription_state',
        status: params.user.authenticated ? 'OK' : 'AUTH_REQUIRED',
        summary: res.summary,
      });
      topConfidence = Math.max(topConfidence, 0.9);
    } else if (selfHealKind === 'RESET_WORKSPACE') {
      if (params.user.authenticated && params.user.userId) {
        const res = runWorkspaceResetForUser(params.user.userId);
        diagnosticsSummary = res.details;
        if (res.clientActions) clientActions.push(...res.clientActions);
        toolsUsed.push({
          tool: 'reset_user_workspace',
          status: 'OK',
          summary: res.summary,
        });
      } else {
        diagnosticsSummary =
          'Please sign in at `/account` so I can safely reset your synced chart workspace, or clear your browser chart layout locally.';
        toolsUsed.push({
          tool: 'reset_user_workspace',
          status: 'AUTH_REQUIRED',
          summary: 'Authentication required to reset synced workspace.',
        });
      }
      topConfidence = Math.max(topConfidence, 0.9);
    } else if (selfHealKind === 'CHECK_ALERT_DELIVERY') {
      params.onStatus?.('Auditing email & WhatsApp alert delivery…');
      const res = runAlertDeliveryDiagnostic(params.user.accountSnapshot);
      diagnosticsSummary = res.details;
      toolsUsed.push({
        tool: 'check_alert_delivery',
        status: params.user.authenticated ? 'OK' : 'AUTH_REQUIRED',
        summary: res.summary,
      });
      topConfidence = Math.max(topConfidence, 0.9);
    } else if (selfHealKind === 'RESET_CHART_COLORS') {
      params.onStatus?.('Restoring default MI-007 chart colors…');
      const res = runChartColorReset();
      diagnosticsSummary = res.details;
      if (res.clientActions) clientActions.push(...res.clientActions);
      toolsUsed.push({
        tool: 'reset_chart_colors',
        status: 'OK',
        summary: res.summary,
      });
      topConfidence = Math.max(topConfidence, 0.92);
    } else if (selfHealKind === 'REFRESH_SYMBOL_FEED') {
      params.onStatus?.(`Probing live trade-engine feed for ${params.clientDiagnostics?.symbol || 'NIFTY'}…`);
      const res = await runSymbolFeedRefresh(params.clientDiagnostics?.symbol);
      diagnosticsSummary = res.details;
      toolsUsed.push({
        tool: 'refresh_symbol_feed',
        status: 'OK',
        summary: res.summary,
      });
      topConfidence = Math.max(topConfidence, 0.88);
    }
  }

  if (intent === 'ACCOUNT_SUBSCRIPTION' && !accountSummary) {
    accountSnapshot = params.user.accountSnapshot ?? {
      authenticated: false,
      profile: null,
      subscription: null,
    };
    accountSummary = formatAccountSnapshotSummary(accountSnapshot);
    toolsUsed.push({
      tool: 'get_account_subscription',
      status: accountSnapshot.authenticated ? 'OK' : 'AUTH_REQUIRED',
      summary: accountSnapshot.authenticated
        ? `Verified tier: ${accountSnapshot.subscription?.tier || 'UNKNOWN'}`
        : 'User not signed in; prompted to authenticate.',
    });
    topConfidence = Math.max(topConfidence, 0.85);
  }

  if (intent === 'TECHNICAL_DIAGNOSTICS' && !diagnosticsSummary) {
    diagnosticsReport = await runTechnicalDiagnostics({
      query: cleanQuery,
      symbol: params.clientDiagnostics?.symbol,
      timeframe: params.clientDiagnostics?.timeframe,
      errorCode: params.clientDiagnostics?.errorCode,
      page: params.clientDiagnostics?.page,
    });
    diagnosticsSummary = formatDiagnosticsSummary(diagnosticsReport);
    toolsUsed.push({
      tool: 'run_technical_diagnostics',
      status: 'OK',
      summary: `Matched ${diagnosticsReport.matchedErrors.length} error signature(s); checked ${diagnosticsReport.serviceHealth.length} services.`,
    });
    if (diagnosticsReport.matchedErrors.length > 0) {
      topConfidence = Math.max(topConfidence, 0.8);
    }

    // Phase 4 Multi-Step Workflow: Technical Agent -> Ticket Agent auto-handoff on critical 5xx / outage
    if (
      diagnosticsReport.escalationRecommended &&
      params.user.authenticated &&
      params.user.userId
    ) {
      const autoTicket = createSupportTicket({
        userId: params.user.userId,
        sessionId: session.sessionId,
        subject: `Auto-Escalated Technical Incident: ${diagnosticsReport.matchedErrors[0]?.code || 'SERVICE_OUTAGE'}`,
        category: 'TECHNICAL_INCIDENT',
        priority: 'HIGH',
        status: 'ESCALATED',
        aiSummary: `Multi-step handoff from Technical Diagnostics Agent. Detected ${diagnosticsReport.matchedErrors.length} error signature(s).`,
        initialMessage: cleanQuery,
        diagnostics: diagnosticsReport as unknown as Record<string, unknown>,
        traceId,
      });
      ticketRecord = autoTicket;
      ticketSummary = formatTicketCreatedSummary(autoTicket);
      toolsUsed.push({
        tool: 'create_support_ticket',
        status: 'OK',
        summary: `Auto-opened HIGH-priority incident ticket ${autoTicket.ticketNumber} with diagnostics attached.`,
      });
    }
  }

  if (intent === 'TICKET_SUPPORT') {
    if (!params.user.authenticated || !params.user.userId) {
      ticketSummary =
        'Please sign in to your MI007 account (`/account`) to create or track support tickets, or submit a general inquiry via `/contact`.';
      toolsUsed.push({
        tool: 'list_user_tickets',
        status: 'AUTH_REQUIRED',
        summary: 'Authentication required to create or view support tickets.',
      });
      topConfidence = Math.max(topConfidence, 0.85);
    } else {
      const explicitTicketNum = extractTicketNumberFromQuery(cleanQuery);
      const isListQuery = /\b(list|show|view|my\s+tickets|track\s+my\s+tickets|status\s+of\s+my\s+tickets)\b/i.test(
        cleanQuery
      );

      if (explicitTicketNum) {
        const found = getSupportTicketForUser(explicitTicketNum, params.user.userId);
        if (found) {
          ticketRecord = found.ticket;
          ticketSummary = [
            `**Ticket Status: \`${found.ticket.ticketNumber}\`**`,
            `- **Subject:** ${found.ticket.subject}`,
            `- **Status:** \`${found.ticket.status}\` • **Priority:** \`${found.ticket.priority}\``,
            `- **Last Updated:** ${new Date(found.ticket.updatedAt).toUTCString()}`,
            `- **Messages Recorded:** ${found.messages.length}`,
          ].join('\n');
        } else {
          ticketSummary = `I could not find ticket \`${explicitTicketNum}\` under your signed-in account. Please verify the ticket number or say **"show my tickets"**.`;
        }
        toolsUsed.push({
          tool: 'get_ticket_status',
          status: 'OK',
          summary: found ? `Found ticket ${explicitTicketNum} (${found.ticket.status}).` : `Ticket ${explicitTicketNum} not found.`,
        });
      } else if (isListQuery) {
        ticketList = listUserSupportTickets(params.user.userId, 5);
        ticketSummary = formatTicketListSummary(ticketList);
        toolsUsed.push({
          tool: 'list_user_tickets',
          status: 'OK',
          summary: `Loaded ${ticketList.length} ticket(s) for user.`,
        });
      } else {
        const created = createSupportTicket({
          userId: params.user.userId,
          sessionId: session.sessionId,
          subject: cleanQuery.slice(0, 120),
          category: 'CUSTOMER_SUPPORT',
          priority: 'NORMAL',
          status: 'OPEN',
          aiSummary: `Created via MI007 Ticket Agent in session ${session.sessionId}.`,
          initialMessage: cleanQuery,
          traceId,
        });
        ticketRecord = created;
        ticketSummary = formatTicketCreatedSummary(created);
        toolsUsed.push({
          tool: 'create_support_ticket',
          status: 'OK',
          summary: `Created ticket ${created.ticketNumber}.`,
        });
      }
      topConfidence = Math.max(topConfidence, 0.9);
    }
  }

  // Track unresolved turns when retrieval & tool confidence are low
  if (topConfidence < 0.18) {
    session.unresolvedTurns += 1;
  } else {
    session.unresolvedTurns = 0;
  }

  const shouldEscalate =
    guardrail.escalate ||
    session.unresolvedTurns >= 2 ||
    Boolean(diagnosticsReport?.escalationRecommended);

  const escalationReason =
    guardrail.reason ||
    (diagnosticsReport?.escalationRecommended
      ? 'Technical diagnostics detected a critical backend or feed outage signature.'
      : session.unresolvedTurns >= 2
        ? 'Low retrieval confidence across multiple turns; human support recommended.'
        : undefined);

  // 5. Query AARKA AI with strictly grounded RAG + verified tool context + 3-tier external user memory
  const threeTierMemory = params.user.userId ? getThreeTierUserMemory(params.user.userId) : null;
  const userMemorySummary = threeTierMemory ? formatThreeTierMemoryForPrompt(threeTierMemory) : '';

  params.onStatus?.('Synthesizing grounded answer with AARKA AI…');
  const groundedPrompt = buildGroundedAarkaPrompt({
    query: cleanQuery,
    intent,
    matches: ragMatches,
    session,
    user: params.user,
    clientDiagnostics: params.clientDiagnostics,
    userMemorySummary,
    accountSummary,
    diagnosticsSummary,
    ticketSummary,
  });
  const aarkaReply = await queryAarkaAiEngine(groundedPrompt, session.sessionId);

  const engine: SupportOrchestratorResult['engine'] = aarkaReply
    ? 'AARKA_AI'
    : 'VERIFIED_RAG_FALLBACK';
  let finalReply =
    aarkaReply ||
    buildVerifiedFallback({
      matches: ragMatches,
      accountSummary,
      diagnosticsSummary,
      ticketSummary,
    });

  if (shouldEscalate && !finalReply.toLowerCase().includes('/contact')) {
    finalReply +=
      '\n\n---\n**Need a human specialist?** This conversation has been flagged for **MI007 Human Support**. You can escalate directly via `/contact`.';
  }

  const handledBy = resolveAgentRole(intent, shouldEscalate);
  session.escalated = session.escalated || shouldEscalate;
  session.lastIntent = intent;

  appendSessionMessage(session, {
    role: 'assistant',
    content: finalReply,
    intent,
    handledBy,
    citations,
    escalated: shouldEscalate,
    escalationReason,
  });
  await saveSupportSession(session);
  updateLongTermUserMemoryFromTurn({
    userId: params.user.userId,
    query: cleanQuery,
    intent,
    ticketNumber: ticketRecord?.ticketNumber,
    toolsUsed: toolsUsed.map((t) => t.tool),
    escalated: shouldEscalate,
  });

  void emitLangfuseSupportTrace({
    traceId,
    sessionId: session.sessionId,
    userId: params.user.userId,
    query: cleanQuery,
    reply: finalReply,
    intent,
    handledBy,
    engine,
    confidence: topConfidence,
    escalated: shouldEscalate,
    escalationReason,
    citationIds: citations.map((c) => c.id),
    toolsUsed: toolsUsed.map((t) => t.tool),
    latencyMs: Date.now() - startedAt,
  });

  const quickActions = buildSuggestedQuickActions({
    query: cleanQuery,
    intent,
    escalated: shouldEscalate,
    clientDiagnostics: params.clientDiagnostics,
  });

  return {
    sessionId: session.sessionId,
    reply: finalReply,
    intent,
    handledBy,
    citations,
    confidence: topConfidence,
    escalated: shouldEscalate,
    escalationReason,
    engine,
    traceId,
    toolsUsed: toolsUsed.length > 0 ? toolsUsed : undefined,
    diagnostics: diagnosticsReport,
    accountSnapshot,
    ticket: ticketRecord,
    tickets: ticketList,
    clientActions: clientActions.length > 0 ? clientActions : undefined,
    quickActions: quickActions.length > 0 ? quickActions : undefined,
  };
}
