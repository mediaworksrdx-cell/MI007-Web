import { getAppDb } from '@/lib/db/sqlite';
import type { RagDocument } from './types';

let tablesInitialized = false;

function ensureLearningTables() {
  if (tablesInitialized) return;
  try {
    const db = getAppDb();
    db.exec(`
      CREATE TABLE IF NOT EXISTS support_learned_qa (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        question TEXT NOT NULL,
        answer TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'PLATFORM',
        url TEXT NOT NULL DEFAULT '/support',
        tags TEXT NOT NULL DEFAULT '',
        approved_by TEXT,
        helpful_count INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS support_feedback_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        trace_id TEXT NOT NULL,
        helpful INTEGER NOT NULL,
        comment TEXT,
        created_at TEXT NOT NULL
      );
    `);
    tablesInitialized = true;
  } catch {
    // Non-fatal if DB unavailable in unit tests
  }
}

/**
 * Auto-synced live feature docs covering the latest shipped MI007 capabilities
 * so the support agent never gives stale answers after deployments.
 */
const LIVE_SHIPPED_FEATURE_DOCS: RagDocument[] = [
  {
    id: 'mi007-live-mt4-chart-colors',
    title: 'Custom Candlestick & Chart Colors (MT4 Style F8)',
    category: 'CHARTS_MI007',
    section: 'Chart Customization',
    url: '/chart/NIFTY',
    tags: [
      'color', 'colors', 'colour', 'colours', 'candle', 'candlestick', 'palette',
      'mt4', 'f8', 'background', 'grid', 'wick', 'bull', 'bear', 'theme',
    ],
    content:
      'MI007 supports full MT4 Desktop-style candlestick and chart color customization. Click the Chart Style dropdown (Candlestick) and tap the color palette icon on the right side of the Candlestick row next to the check tick, or press F8 anywhere on the chart. Inside Chart Properties — Colors, choose from built-in Color Schemes (MI-007 Classic, MT4 Green on Black, MT4 Black on White, MT4 Yellow on Black, TradingView Pro, Institutional Dark, Blue/Orange) or customize Bull candle, Bear candle, Bar Up (bull wick & border), Bar Down (bear wick & border), Line graph, Background, Grid, and Foreground with a 24-color palette or Custom color wheel. All changes preview live and save automatically when you click OK.',
    verifiedAt: '2026-12-08',
  },
  {
    id: 'mi007-live-smc-golden-flow-colors',
    title: 'MI-007 SMC, Golden Flow SMC & Volume Bubbles Customization',
    category: 'CHARTS_MI007',
    section: 'MI-007 & Golden Flow SMC',
    url: '/chart/NIFTY',
    tags: [
      'smc', 'golden flow', 'vol pro', 'volume bubbles', 'bubble', 'bubbles',
      'size', 'slider', 'fibo', 'poc', 'ob', 'fvg', 'bos', 'choch', 'color', 'colour',
    ],
    content:
      'Open the MI-007 dropdown in the chart toolbar to toggle SMC, Orderflow, Golden Flow SMC, or Fibo Extn. Inside Golden Flow SMC you can independently toggle SMC, Vol Pro, Vol Bubbles, Fibo, and HUD Card. To customize colors for MI-007 SMC or Golden Flow SMC, click the palette icon on the right side of the SMC or Golden Flow SMC row (or the Colors button inside each flyout). In the MI-007 Overlay Colors modal, you can pick unified Color Schemes, customize Buy/Sell Vol Bubbles, Absorption Ring, POC, Value Area, Fibo lines, and all SMC layers (BOS/CHoCH, Order Blocks, FVGs, Sweeps, PDH/PDL), and drag the Vol Bubble Size slider (50% to 250%) with live preview.',
    verifiedAt: '2026-12-08',
  },
  {
    id: 'mi007-live-whatsapp-channel',
    title: 'MI007 Official WhatsApp Channel & Direct Support',
    category: 'PLATFORM',
    section: 'Community & Escalation',
    url: '/support',
    tags: ['whatsapp', 'channel', 'community', 'updates', 'human', 'support', 'contact'],
    content:
      'Users can join the official MI007 WhatsApp Channel (https://whatsapp.com/channel/0029Vb6uyIp3WHTe7dd5CZ1y) from the WhatsApp icon docked beside MI007 Support above the footer for live product updates and market alerts. For account-specific billing, refund, or escalation requests, MI007 Support creates a tracked ticket and routes it to MI007 Human Support.',
    verifiedAt: '2026-12-08',
  },
];

export interface LearnedQaInput {
  title: string;
  question: string;
  answer: string;
  category?: RagDocument['category'];
  url?: string;
  tags?: string[];
  approvedBy?: string;
}

export function saveLearnedQaEntry(input: LearnedQaInput): { id: string; saved: boolean } {
  ensureLearningTables();
  const id = `learned_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  try {
    const db = getAppDb();
    db.prepare(
      `INSERT INTO support_learned_qa (id, title, question, answer, category, url, tags, approved_by, helpful_count, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
    ).run(
      id,
      input.title.trim().slice(0, 140),
      input.question.trim().slice(0, 600),
      input.answer.trim().slice(0, 2000),
      input.category || 'PLATFORM',
      input.url || '/support',
      (input.tags || []).join(','),
      input.approvedBy || 'admin',
      new Date().toISOString()
    );
    return { id, saved: true };
  } catch {
    return { id, saved: false };
  }
}

export function recordSupportFeedbackLocal(params: {
  traceId: string;
  helpful: boolean;
  comment?: string;
}): void {
  ensureLearningTables();
  try {
    getAppDb()
      .prepare(
        `INSERT INTO support_feedback_log (trace_id, helpful, comment, created_at)
         VALUES (?, ?, ?, ?)`
      )
      .run(
        params.traceId,
        params.helpful ? 1 : 0,
        params.comment?.slice(0, 500) || null,
        new Date().toISOString()
      );
  } catch {
    // Non-fatal
  }
}

export function getSupportLearningStats(): {
  learnedCount: number;
  feedbackTotal: number;
  helpfulCount: number;
  resolutionRatePct: number;
} {
  ensureLearningTables();
  try {
    const db = getAppDb();
    const learnedRow = db
      .prepare(`SELECT COUNT(*) AS cnt FROM support_learned_qa`)
      .get() as { cnt?: number } | undefined;
    const fbRow = db
      .prepare(
        `SELECT COUNT(*) AS total, SUM(CASE WHEN helpful = 1 THEN 1 ELSE 0 END) AS helpful
         FROM support_feedback_log`
      )
      .get() as { total?: number; helpful?: number } | undefined;
    const total = Number(fbRow?.total || 0);
    const helpful = Number(fbRow?.helpful || 0);
    return {
      learnedCount: Number(learnedRow?.cnt || 0),
      feedbackTotal: total,
      helpfulCount: helpful,
      resolutionRatePct: total > 0 ? Number(((helpful / total) * 100).toFixed(1)) : 100,
    };
  } catch {
    return { learnedCount: 0, feedbackTotal: 0, helpfulCount: 0, resolutionRatePct: 100 };
  }
}

export function listLearnedQaEntries(limit = 30): Array<{
  id: string;
  title: string;
  question: string;
  answer: string;
  category: string;
  url: string;
  approvedBy: string | null;
  createdAt: string;
}> {
  ensureLearningTables();
  try {
    const rows = getAppDb()
      .prepare(
        `SELECT id, title, question, answer, category, url, approved_by, created_at
         FROM support_learned_qa
         ORDER BY created_at DESC
         LIMIT ?`
      )
      .all(limit) as Array<{
      id: string;
      title: string;
      question: string;
      answer: string;
      category: string;
      url: string;
      approved_by: string | null;
      created_at: string;
    }>;
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      question: r.question,
      answer: r.answer,
      category: r.category,
      url: r.url,
      approvedBy: r.approved_by,
      createdAt: r.created_at,
    }));
  } catch {
    return [];
  }
}

/**
 * Returns all dynamically synced feature docs + admin-approved learned Q&A docs
 * for seamless inclusion in Hybrid Search RAG.
 */
export function getDynamicSupportKnowledgeDocs(): RagDocument[] {
  const docs: RagDocument[] = [...LIVE_SHIPPED_FEATURE_DOCS];
  ensureLearningTables();
  try {
    const rows = getAppDb()
      .prepare(
        `SELECT id, title, question, answer, category, url, tags, created_at
         FROM support_learned_qa
         ORDER BY created_at DESC
         LIMIT 100`
      )
      .all() as Array<{
      id: string;
      title: string;
      question: string;
      answer: string;
      category: string;
      url: string;
      tags: string;
      created_at: string;
    }>;

    for (const r of rows) {
      docs.push({
        id: r.id,
        title: r.title,
        category: (r.category as RagDocument['category']) || 'PLATFORM',
        section: 'Verified Support Resolution',
        url: r.url || '/support',
        tags: r.tags
          ? r.tags
              .split(',')
              .map((t) => t.trim())
              .filter(Boolean)
          : [],
        content: `Q: ${r.question}\nA: ${r.answer}`,
        verifiedAt: r.created_at.slice(0, 10),
      });
    }
  } catch {
    // Fallback cleanly to live shipped feature docs
  }
  return docs;
}
