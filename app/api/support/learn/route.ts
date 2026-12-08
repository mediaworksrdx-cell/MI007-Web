import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth/serverAuth';
import {
  getSupportLearningStats,
  listLearnedQaEntries,
  saveLearnedQaEntry,
} from '@/lib/support/learnedKnowledge';
import type { RagDocument } from '@/lib/support/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function isSupportAdmin(req: NextRequest): { allowed: boolean; actor: string } {
  const authUser = getAuthenticatedUser(req);
  if (authUser && ['ADMIN', 'SUPER_ADMIN', 'SUPPORT_ADMIN', 'OWNER'].includes((authUser.role || '').toUpperCase())) {
    return { allowed: true, actor: authUser.name || authUser.id };
  }
  const secret = process.env.SUPPORT_ADMIN_SECRET || process.env.ADMIN_API_SECRET;
  const header = req.headers.get('x-support-admin-secret');
  if (secret && header && header === secret) {
    return { allowed: true, actor: 'admin-key' };
  }
  return { allowed: false, actor: '' };
}

/**
 * GET /api/support/learn
 * Returns learned Q&A entries + local CSAT resolution stats for support admins.
 */
export async function GET(req: NextRequest) {
  const admin = isSupportAdmin(req);
  if (!admin.allowed) {
    return NextResponse.json({ ok: false, error: 'Admin authorization required' }, { status: 403 });
  }
  return NextResponse.json({
    ok: true,
    stats: getSupportLearningStats(),
    entries: listLearnedQaEntries(50),
  });
}

/**
 * POST /api/support/learn
 * Saves a human-approved Q&A resolution straight into the live Hybrid RAG knowledge base.
 */
export async function POST(req: NextRequest) {
  const admin = isSupportAdmin(req);
  if (!admin.allowed) {
    return NextResponse.json({ ok: false, error: 'Admin authorization required' }, { status: 403 });
  }

  const body = (await req.json().catch(() => null)) as {
    title?: unknown;
    question?: unknown;
    answer?: unknown;
    category?: unknown;
    url?: unknown;
    tags?: unknown;
  } | null;

  const title = typeof body?.title === 'string' ? body.title.trim() : '';
  const question = typeof body?.question === 'string' ? body.question.trim() : '';
  const answer = typeof body?.answer === 'string' ? body.answer.trim() : '';

  if (!title || !question || !answer) {
    return NextResponse.json(
      { ok: false, error: 'title, question, and answer are required' },
      { status: 400 }
    );
  }

  const tags = Array.isArray(body?.tags)
    ? body.tags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
    : [];

  const result = saveLearnedQaEntry({
    title,
    question,
    answer,
    category: typeof body?.category === 'string' ? (body.category as RagDocument['category']) : 'PLATFORM',
    url: typeof body?.url === 'string' ? body.url : '/support',
    tags,
    approvedBy: admin.actor,
  });

  return NextResponse.json({ ok: result.saved, id: result.id });
}
