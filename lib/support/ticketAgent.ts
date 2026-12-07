import crypto from 'crypto';
import { getAppDb } from '@/lib/db/sqlite';
import type {
  SupportApprovalRequestRecord,
  SupportTicketMessageRecord,
  SupportTicketPriority,
  SupportTicketRecord,
  SupportTicketStatus,
} from './types';

let tablesInitialized = false;

function ensureSupportTables(): void {
  if (tablesInitialized) return;
  const db = getAppDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS support_tickets (
      id TEXT PRIMARY KEY,
      ticket_number TEXT UNIQUE NOT NULL,
      user_id TEXT NOT NULL,
      session_id TEXT,
      subject TEXT NOT NULL,
      category TEXT NOT NULL,
      priority TEXT NOT NULL DEFAULT 'NORMAL',
      status TEXT NOT NULL DEFAULT 'OPEN',
      ai_summary TEXT NOT NULL DEFAULT '',
      diagnostics_json TEXT NOT NULL DEFAULT '{}',
      assigned_agent TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_support_tickets_uid ON support_tickets(user_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_support_tickets_num ON support_tickets(ticket_number);

    CREATE TABLE IF NOT EXISTS support_ticket_messages (
      id TEXT PRIMARY KEY,
      ticket_id TEXT NOT NULL,
      sender_type TEXT NOT NULL,
      sender_id TEXT,
      body TEXT NOT NULL,
      trace_id TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_support_tkt_msg_tid ON support_ticket_messages(ticket_id, created_at);

    CREATE TABLE IF NOT EXISTS support_approval_requests (
      id TEXT PRIMARY KEY,
      ticket_id TEXT,
      ticket_number TEXT,
      user_id TEXT NOT NULL,
      session_id TEXT NOT NULL,
      action_type TEXT NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING',
      reviewed_by TEXT,
      reviewed_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_support_approvals_uid ON support_approval_requests(user_id, created_at);
  `);
  tablesInitialized = true;
}

function generateTicketNumber(): string {
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `MI007-SUP-${suffix}`;
}

function rowToTicket(row: Record<string, unknown>): SupportTicketRecord {
  let diagnosticsJson: Record<string, unknown> = {};
  try {
    diagnosticsJson = JSON.parse(String(row.diagnostics_json || '{}'));
  } catch {
    diagnosticsJson = {};
  }
  return {
    id: String(row.id),
    ticketNumber: String(row.ticket_number),
    userId: String(row.user_id),
    sessionId: row.session_id ? String(row.session_id) : null,
    subject: String(row.subject),
    category: String(row.category),
    priority: String(row.priority) as SupportTicketPriority,
    status: String(row.status) as SupportTicketStatus,
    aiSummary: String(row.ai_summary || ''),
    diagnosticsJson,
    assignedAgent: row.assigned_agent ? String(row.assigned_agent) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function rowToMessage(row: Record<string, unknown>): SupportTicketMessageRecord {
  return {
    id: String(row.id),
    ticketId: String(row.ticket_id),
    senderType: String(row.sender_type) as SupportTicketMessageRecord['senderType'],
    senderId: row.sender_id ? String(row.sender_id) : null,
    body: String(row.body),
    traceId: row.trace_id ? String(row.trace_id) : null,
    createdAt: String(row.created_at),
  };
}

export function createSupportTicket(params: {
  userId: string;
  sessionId?: string | null;
  subject: string;
  category: string;
  priority?: SupportTicketPriority;
  status?: SupportTicketStatus;
  aiSummary: string;
  initialMessage?: string;
  diagnostics?: Record<string, unknown>;
  traceId?: string;
}): SupportTicketRecord {
  ensureSupportTables();
  const db = getAppDb();
  const id = `tkt_${crypto.randomBytes(10).toString('hex')}`;
  const ticketNumber = generateTicketNumber();
  const now = new Date().toISOString();
  const priority: SupportTicketPriority = params.priority || 'NORMAL';
  const status: SupportTicketStatus = params.status || 'OPEN';
  const subject = params.subject.trim().slice(0, 180) || 'MI007 Customer Support Request';
  const category = params.category.trim().slice(0, 48) || 'GENERAL';

  db.prepare(
    `INSERT INTO support_tickets
      (id, ticket_number, user_id, session_id, subject, category, priority, status, ai_summary, diagnostics_json, assigned_agent, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`
  ).run(
    id,
    ticketNumber,
    params.userId,
    params.sessionId || null,
    subject,
    category,
    priority,
    status,
    params.aiSummary.slice(0, 2000),
    JSON.stringify(params.diagnostics || {}),
    now,
    now
  );

  if (params.initialMessage) {
    appendSupportTicketMessage({
      ticketId: id,
      senderType: 'CUSTOMER',
      senderId: params.userId,
      body: params.initialMessage,
      traceId: params.traceId,
    });
  }

  return {
    id,
    ticketNumber,
    userId: params.userId,
    sessionId: params.sessionId || null,
    subject,
    category,
    priority,
    status,
    aiSummary: params.aiSummary.slice(0, 2000),
    diagnosticsJson: params.diagnostics || {},
    assignedAgent: null,
    createdAt: now,
    updatedAt: now,
  };
}

export function appendSupportTicketMessage(params: {
  ticketId: string;
  senderType: SupportTicketMessageRecord['senderType'];
  senderId?: string | null;
  body: string;
  traceId?: string | null;
}): SupportTicketMessageRecord {
  ensureSupportTables();
  const db = getAppDb();
  const id = `tmsg_${crypto.randomBytes(8).toString('hex')}`;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO support_ticket_messages
      (id, ticket_id, sender_type, sender_id, body, trace_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    params.ticketId,
    params.senderType,
    params.senderId || null,
    params.body.slice(0, 4000),
    params.traceId || null,
    now
  );

  db.prepare(`UPDATE support_tickets SET updated_at = ? WHERE id = ?`).run(now, params.ticketId);

  return {
    id,
    ticketId: params.ticketId,
    senderType: params.senderType,
    senderId: params.senderId || null,
    body: params.body.slice(0, 4000),
    traceId: params.traceId || null,
    createdAt: now,
  };
}

export function listUserSupportTickets(userId: string, limit = 10): SupportTicketRecord[] {
  ensureSupportTables();
  const db = getAppDb();
  const rows = db
    .prepare(
      `SELECT * FROM support_tickets WHERE user_id = ? ORDER BY created_at DESC LIMIT ?`
    )
    .all(userId, Math.min(Math.max(limit, 1), 50));
  return rows.map(rowToTicket);
}

export function getSupportTicketForUser(
  ticketNumber: string,
  userId: string
): { ticket: SupportTicketRecord; messages: SupportTicketMessageRecord[] } | null {
  ensureSupportTables();
  const db = getAppDb();
  const row = db
    .prepare(
      `SELECT * FROM support_tickets WHERE UPPER(ticket_number) = UPPER(?) AND user_id = ? LIMIT 1`
    )
    .get(ticketNumber.trim(), userId);
  if (!row) return null;

  const ticket = rowToTicket(row);
  const msgRows = db
    .prepare(
      `SELECT * FROM support_ticket_messages WHERE ticket_id = ? ORDER BY created_at ASC`
    )
    .all(ticket.id);

  return { ticket, messages: msgRows.map(rowToMessage) };
}

/**
 * Records a Human Support Approval Request for sensitive account/billing operations
 * and creates a linked ESCALATED ticket so Human Support has full context.
 */
export function createHumanApprovalEscalation(params: {
  userId: string;
  sessionId: string;
  actionType: string;
  reason: string;
  originalQuery: string;
  traceId?: string;
}): { ticket: SupportTicketRecord; approval: SupportApprovalRequestRecord } {
  ensureSupportTables();
  const db = getAppDb();

  const ticket = createSupportTicket({
    userId: params.userId,
    sessionId: params.sessionId,
    subject: `Human Approval Required: ${params.actionType}`,
    category: 'SENSITIVE_APPROVAL',
    priority: 'HIGH',
    status: 'ESCALATED',
    aiSummary: `Blocked direct AI execution (${params.actionType}). Reason: ${params.reason}`,
    initialMessage: params.originalQuery,
    traceId: params.traceId,
  });

  const id = `apr_${crypto.randomBytes(10).toString('hex')}`;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO support_approval_requests
      (id, ticket_id, ticket_number, user_id, session_id, action_type, reason, status, reviewed_by, reviewed_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING', NULL, NULL, ?)`
  ).run(
    id,
    ticket.id,
    ticket.ticketNumber,
    params.userId,
    params.sessionId,
    params.actionType.slice(0, 64),
    params.reason.slice(0, 500),
    now
  );

  return {
    ticket,
    approval: {
      id,
      ticketId: ticket.id,
      ticketNumber: ticket.ticketNumber,
      userId: params.userId,
      sessionId: params.sessionId,
      actionType: params.actionType,
      reason: params.reason,
      status: 'PENDING',
      reviewedBy: null,
      reviewedAt: null,
      createdAt: now,
    },
  };
}

export function extractTicketNumberFromQuery(query: string): string | null {
  const m = query.match(/\bMI007-SUP-[A-F0-9]{6}\b/i);
  return m ? m[0].toUpperCase() : null;
}

export function formatTicketCreatedSummary(ticket: SupportTicketRecord): string {
  return [
    `**Support Ticket Created: \`${ticket.ticketNumber}\`**`,
    `- **Subject:** ${ticket.subject}`,
    `- **Status:** \`${ticket.status}\` • **Priority:** \`${ticket.priority}\``,
    `- **Tracking:** Reference \`${ticket.ticketNumber}\` in MI007 Support Chat anytime to check status.`,
  ].join('\n');
}

export function formatTicketListSummary(tickets: SupportTicketRecord[]): string {
  if (tickets.length === 0) {
    return 'You currently have **0 support tickets** on record. Say **"create a ticket for ..."** anytime to open one.';
  }
  const lines = ['**Your Recent MI007 Support Tickets:**'];
  for (const t of tickets.slice(0, 5)) {
    lines.push(
      `- \`${t.ticketNumber}\` — **${t.subject}** (\`${t.status}\`, Priority: \`${t.priority}\`)`
    );
  }
  return lines.join('\n');
}
