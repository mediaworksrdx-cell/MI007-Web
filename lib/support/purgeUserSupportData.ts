import { getAppDb, type SqliteDatabase } from '@/lib/db/sqlite';
import { purgeSupportSessionsForUser } from './sessionStore';

export interface SupportPurgeSummary {
  conversationsDeleted: number;
  userMemoryDeleted: number;
  dailyMemoryDeleted: number;
  ticketsDeleted: number;
  ticketMessagesDeleted: number;
  approvalRequestsDeleted: number;
  cachedSessionsPurged: number;
}

function tableExists(db: SqliteDatabase, tableName: string): boolean {
  const row = db
    .prepare(`SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1`)
    .get(tableName);
  return Boolean(row?.ok);
}

/**
 * Permanently deletes all AARKA AI support data belonging to a user:
 * - Persistent support conversations/chats (`support_conversations`)
 * - 3-tier external support memory (`support_user_memory`, `support_daily_memory`)
 * - Support tickets, ticket messages, and human-approval escalations
 *   (`support_tickets`, `support_ticket_messages`, `support_approval_requests`)
 * - In-memory and Redis cached support sessions
 *
 * Safe to invoke even if support tables have not yet been initialized on a fresh DB.
 */
export async function purgeUserSupportData(
  userId: string,
  email?: string
): Promise<SupportPurgeSummary> {
  const summary: SupportPurgeSummary = {
    conversationsDeleted: 0,
    userMemoryDeleted: 0,
    dailyMemoryDeleted: 0,
    ticketsDeleted: 0,
    ticketMessagesDeleted: 0,
    approvalRequestsDeleted: 0,
    cachedSessionsPurged: 0,
  };

  const cleanUserId = (userId || '').trim();
  const cleanEmail = (email || '').trim().toLowerCase();
  if (!cleanUserId && !cleanEmail) {
    return summary;
  }

  const identifiers = Array.from(new Set([cleanUserId, cleanEmail].filter(Boolean)));
  const idPlaceholders = identifiers.map(() => '?').join(', ');
  const sessionIds = new Set<string>();

  const db = getAppDb();

  db.exec('BEGIN IMMEDIATE');
  try {
    const hasConversations = tableExists(db, 'support_conversations');
    const hasUserMemory = tableExists(db, 'support_user_memory');
    const hasDailyMemory = tableExists(db, 'support_daily_memory');
    const hasTickets = tableExists(db, 'support_tickets');
    const hasTicketMessages = tableExists(db, 'support_ticket_messages');
    const hasApprovals = tableExists(db, 'support_approval_requests');

    if (hasConversations) {
      const convRows = db
        .prepare(`SELECT session_id FROM support_conversations WHERE user_id IN (${idPlaceholders})`)
        .all(...identifiers);
      for (const r of convRows) {
        if (r.session_id) sessionIds.add(String(r.session_id));
      }
      const res = db
        .prepare(`DELETE FROM support_conversations WHERE user_id IN (${idPlaceholders})`)
        .run(...identifiers);
      summary.conversationsDeleted = Number(res.changes || 0);
    }

    if (hasUserMemory) {
      const res = db
        .prepare(`DELETE FROM support_user_memory WHERE user_id IN (${idPlaceholders})`)
        .run(...identifiers);
      summary.userMemoryDeleted = Number(res.changes || 0);
    }

    if (hasDailyMemory) {
      const res = db
        .prepare(`DELETE FROM support_daily_memory WHERE user_id IN (${idPlaceholders})`)
        .run(...identifiers);
      summary.dailyMemoryDeleted = Number(res.changes || 0);
    }

    if (hasTickets) {
      const tktRows = db
        .prepare(`SELECT id, session_id FROM support_tickets WHERE user_id IN (${idPlaceholders})`)
        .all(...identifiers);
      const ticketIds: string[] = [];
      for (const r of tktRows) {
        if (r.id) ticketIds.push(String(r.id));
        if (r.session_id) sessionIds.add(String(r.session_id));
      }

      if (hasTicketMessages) {
        if (ticketIds.length > 0) {
          const tktPlaceholders = ticketIds.map(() => '?').join(', ');
          const res = db
            .prepare(
              `DELETE FROM support_ticket_messages
               WHERE ticket_id IN (${tktPlaceholders}) OR sender_id IN (${idPlaceholders})`
            )
            .run(...ticketIds, ...identifiers);
          summary.ticketMessagesDeleted = Number(res.changes || 0);
        } else {
          const res = db
            .prepare(`DELETE FROM support_ticket_messages WHERE sender_id IN (${idPlaceholders})`)
            .run(...identifiers);
          summary.ticketMessagesDeleted = Number(res.changes || 0);
        }
      }

      if (hasApprovals) {
        const aprRows = db
          .prepare(`SELECT session_id FROM support_approval_requests WHERE user_id IN (${idPlaceholders})`)
          .all(...identifiers);
        for (const r of aprRows) {
          if (r.session_id) sessionIds.add(String(r.session_id));
        }

        if (ticketIds.length > 0) {
          const tktPlaceholders = ticketIds.map(() => '?').join(', ');
          const res = db
            .prepare(
              `DELETE FROM support_approval_requests
               WHERE user_id IN (${idPlaceholders}) OR ticket_id IN (${tktPlaceholders})`
            )
            .run(...identifiers, ...ticketIds);
          summary.approvalRequestsDeleted = Number(res.changes || 0);
        } else {
          const res = db
            .prepare(`DELETE FROM support_approval_requests WHERE user_id IN (${idPlaceholders})`)
            .run(...identifiers);
          summary.approvalRequestsDeleted = Number(res.changes || 0);
        }
      }

      const res = db
        .prepare(`DELETE FROM support_tickets WHERE user_id IN (${idPlaceholders})`)
        .run(...identifiers);
      summary.ticketsDeleted = Number(res.changes || 0);
    } else {
      if (hasTicketMessages) {
        const res = db
          .prepare(`DELETE FROM support_ticket_messages WHERE sender_id IN (${idPlaceholders})`)
          .run(...identifiers);
        summary.ticketMessagesDeleted = Number(res.changes || 0);
      }
      if (hasApprovals) {
        const aprRows = db
          .prepare(`SELECT session_id FROM support_approval_requests WHERE user_id IN (${idPlaceholders})`)
          .all(...identifiers);
        for (const r of aprRows) {
          if (r.session_id) sessionIds.add(String(r.session_id));
        }
        const res = db
          .prepare(`DELETE FROM support_approval_requests WHERE user_id IN (${idPlaceholders})`)
          .run(...identifiers);
        summary.approvalRequestsDeleted = Number(res.changes || 0);
      }
    }

    db.exec('COMMIT');
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {}
    throw err;
  }

  summary.cachedSessionsPurged = await purgeSupportSessionsForUser(
    cleanUserId,
    Array.from(sessionIds)
  );

  return summary;
}
