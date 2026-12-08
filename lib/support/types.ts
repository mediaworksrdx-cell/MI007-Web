/**
 * MI007 Agentic Customer Support — Shared Domain Types
 * Strictly isolated from AARKA Academy (lib/academy/*).
 */

export type SupportIntent =
  | 'FAQ_KNOWLEDGE'
  | 'ACCOUNT_SUBSCRIPTION'
  | 'TECHNICAL_DIAGNOSTICS'
  | 'TICKET_SUPPORT'
  | 'SENSITIVE_ACTION_BLOCKED'
  | 'HUMAN_ESCALATION';

export type SupportAgentRole =
  | 'ORCHESTRATOR'
  | 'RAG_KNOWLEDGE'
  | 'ACCOUNT_AGENT'
  | 'TECHNICAL_AGENT'
  | 'TICKET_AGENT'
  | 'HUMAN_SUPPORT';

export interface SupportCitation {
  id: string;
  title: string;
  category: string;
  section: string;
  url: string;
  score: number;
}

export interface RagDocument {
  id: string;
  title: string;
  category:
    | 'PLATFORM'
    | 'CHARTS_MI007'
    | 'ALERTS'
    | 'SCREENER_FNO'
    | 'ACCOUNT_BILLING'
    | 'TECHNICAL'
    | 'SECURITY';
  section: string;
  url: string;
  tags: string[];
  content: string;
  verifiedAt: string;
}

export interface RagMatch {
  doc: RagDocument;
  bm25Score: number;
  vectorScore: number;
  hybridScore: number;
}

export interface SupportMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  intent?: SupportIntent;
  handledBy?: SupportAgentRole;
  citations?: SupportCitation[];
  escalated?: boolean;
  escalationReason?: string;
}

export interface SupportSessionState {
  sessionId: string;
  userId: string | null;
  createdAt: string;
  updatedAt: string;
  messages: SupportMessage[];
  unresolvedTurns: number;
  escalated: boolean;
  lastIntent?: SupportIntent;
}

export interface GuardrailDecision {
  allowed: boolean;
  escalate: boolean;
  overrideIntent?: SupportIntent;
  reason?: string;
  safeResponse?: string;
}

export interface SupportVerifiedUserContext {
  authenticated: boolean;
  userId: string | null;
  name?: string;
  role?: string;
  deskId?: string;
  accountSnapshot?: AccountSupportSnapshot | null;
}

export interface AccountSupportSnapshot {
  authenticated: boolean;
  profile: {
    name: string;
    role: string;
    deskId: string;
    emailVerified: boolean;
    phoneVerified: boolean;
    memberSince: string;
  } | null;
  subscription: {
    tier: string;
    tierLabel: string;
    status: 'ACTIVE' | 'EXPIRED' | 'NONE';
    billingCycle?: string;
    validUntil?: string;
    daysRemaining: number;
    isTrialActive: boolean;
    isTrialExpired: boolean;
    isLockedOut: boolean;
    feedMode: 'LIVE' | 'DELAYED_15M';
    entitlements: {
      maxPortfolioTrades: number;
      allowUnlimitedBacktest: boolean;
      allowOptionsAlgorithm: boolean;
      allowFullStrategyBuilder: boolean;
      allowLiveHistoricalToi: boolean;
      allowWhatsappEmailAlerts: boolean;
    };
  } | null;
}

export interface ErrorDiagnosticMatch {
  code: string;
  title: string;
  severity: 'INFO' | 'WARNING' | 'ERROR';
  rootCause: string;
  recommendedSteps: string[];
  route?: string;
}

export interface ServiceHealthItem {
  service: 'trade-engine' | 'aarka-ai' | 'session-store' | 'observability';
  status: 'OPERATIONAL' | 'DEGRADED' | 'LOCAL_FALLBACK' | 'UNREACHABLE';
  detail: string;
  latencyMs?: number;
}

export interface TechnicalDiagnosticReport {
  checkedAt: string;
  matchedErrors: ErrorDiagnosticMatch[];
  serviceHealth: ServiceHealthItem[];
  clientContext?: {
    symbol?: string;
    timeframe?: string;
    errorCode?: string;
    page?: string;
  };
  escalationRecommended: boolean;
}

export type SupportTicketPriority = 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
export type SupportTicketStatus =
  | 'OPEN'
  | 'IN_PROGRESS'
  | 'WAITING_CUSTOMER'
  | 'ESCALATED'
  | 'RESOLVED'
  | 'CLOSED';

export interface SupportTicketRecord {
  id: string;
  ticketNumber: string;
  userId: string;
  sessionId: string | null;
  subject: string;
  category: string;
  priority: SupportTicketPriority;
  status: SupportTicketStatus;
  aiSummary: string;
  diagnosticsJson?: Record<string, unknown>;
  assignedAgent?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SupportTicketMessageRecord {
  id: string;
  ticketId: string;
  senderType: 'CUSTOMER' | 'AARKA_SUPPORT' | 'HUMAN_AGENT' | 'SYSTEM';
  senderId: string | null;
  body: string;
  traceId?: string | null;
  createdAt: string;
}

export interface SupportApprovalRequestRecord {
  id: string;
  ticketId: string | null;
  ticketNumber?: string | null;
  userId: string;
  sessionId: string;
  actionType: string;
  reason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
}

export interface SupportClientAction {
  type: 'SYNC_SUBSCRIPTION' | 'RESET_LOCAL_CHART_LAYOUT' | 'RESET_CHART_COLORS';
  label: string;
}

export interface SupportQuickAction {
  id: string;
  label: string;
  kind: 'LINK' | 'PROMPT' | 'CLIENT_ACTION';
  href?: string;
  prompt?: string;
  clientAction?: SupportClientAction['type'];
}

export interface SupportAttachmentMeta {
  name: string;
  mimeType: string;
  sizeBytes: number;
  note?: string;
}

export interface SupportClientDiagnostics {
  symbol?: string;
  timeframe?: string;
  errorCode?: string;
  page?: string;
  activeOverlays?: string[];
  theme?: string;
  language?: string;
  recentError?: string;
  attachment?: SupportAttachmentMeta;
}

export interface SupportToolExecution {
  tool:
    | 'get_account_subscription'
    | 'run_technical_diagnostics'
    | 'create_support_ticket'
    | 'list_user_tickets'
    | 'get_ticket_status'
    | 'create_approval_escalation'
    | 'sync_subscription_state'
    | 'reset_user_workspace'
    | 'check_alert_delivery'
    | 'reset_chart_colors'
    | 'refresh_symbol_feed';
  status: 'OK' | 'AUTH_REQUIRED';
  summary: string;
}

export interface SupportOrchestratorResult {
  sessionId: string;
  reply: string;
  intent: SupportIntent;
  handledBy: SupportAgentRole;
  citations: SupportCitation[];
  confidence: number;
  escalated: boolean;
  escalationReason?: string;
  engine: 'AARKA_AI' | 'GUARDRAIL_POLICY' | 'VERIFIED_RAG_FALLBACK';
  traceId: string;
  toolsUsed?: SupportToolExecution[];
  diagnostics?: TechnicalDiagnosticReport;
  accountSnapshot?: AccountSupportSnapshot | null;
  ticket?: SupportTicketRecord | null;
  tickets?: SupportTicketRecord[];
  approvalRequest?: SupportApprovalRequestRecord | null;
  clientActions?: SupportClientAction[];
  quickActions?: SupportQuickAction[];
}
