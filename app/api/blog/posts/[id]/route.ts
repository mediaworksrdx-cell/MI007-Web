import { NextRequest, NextResponse } from 'next/server';
import {
  getBlogPostBySlug,
  updateBlogPost,
  deleteBlogPost,
  verifyBlogPasskey,
  type BlogActor,
} from '@/lib/blog/blogService';
import { getBlogSessionFromRequest } from '@/lib/blog/blogAuth';
import { checkRateLimit, getClientIp } from '@/lib/security/rateLimit';

export const dynamic = 'force-dynamic';

function resolveRequestActor(request: NextRequest): BlogActor | null {
  const session = getBlogSessionFromRequest(request);
  if (session) {
    return { role: session.role, authorKeyId: session.id };
  }
  const passkey = (request.headers.get('x-blog-passkey') || '').trim();
  if (passkey) {
    const legacy = verifyBlogPasskey(passkey);
    if (legacy.role !== 'none') {
      return { role: legacy.role, authorKeyId: legacy.authorKeyId };
    }
  }
  return null;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const actor = resolveRequestActor(request);
    const allowDraft = Boolean(actor);
    const post = await getBlogPostBySlug(id, { allowDraft });

    if (!post) {
      return NextResponse.json({ success: false, error: 'Article not found' }, { status: 404 });
    }

    // Only Admin or the post's own author can view non-published posts
    if (post.status !== 'published' && actor?.role !== 'admin' && post.authorKeyId !== actor?.authorKeyId) {
      return NextResponse.json({ success: false, error: 'Article not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true, post }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (err) {
    console.error('[api]', err);
    return NextResponse.json({ success: false, error: 'Failed to load article' }, { status: 500 });
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ip = getClientIp(request);
    const rate = checkRateLimit('blog-post-update', ip, 30, 15 * 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { success: false, error: `Too many requests. Retry in ${rate.retryAfterSeconds}s.` },
        { status: 429 }
      );
    }

    const actor = resolveRequestActor(request);
    if (!actor) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const res = await updateBlogPost(id, body, actor);

    if (!res.ok) {
      const status = res.error?.includes('Unauthorized')
        ? 401
        : res.error?.includes('Forbidden')
        ? 403
        : 404;
      return NextResponse.json({ success: false, error: res.error }, { status });
    }

    return NextResponse.json({ success: true, post: res.post });
  } catch (err) {
    console.error('[api]', err);
    return NextResponse.json({ success: false, error: 'Failed to update article' }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ip = getClientIp(request);
    const rate = checkRateLimit('blog-post-delete', ip, 30, 15 * 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { success: false, error: `Too many requests. Retry in ${rate.retryAfterSeconds}s.` },
        { status: 429 }
      );
    }

    const actor = resolveRequestActor(request);
    if (!actor) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    const res = await deleteBlogPost(id, actor);

    if (!res.ok) {
      const status = res.error?.includes('Unauthorized')
        ? 401
        : res.error?.includes('Forbidden')
        ? 403
        : 404;
      return NextResponse.json({ success: false, error: res.error }, { status });
    }

    return NextResponse.json({ success: true, deletedId: id });
  } catch (err) {
    console.error('[api]', err);
    return NextResponse.json({ success: false, error: 'Failed to delete article' }, { status: 500 });
  }
}
