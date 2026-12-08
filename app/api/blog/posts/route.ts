import { NextRequest, NextResponse } from 'next/server';
import { getAllBlogPosts, createBlogPost, verifyBlogPasskey, type BlogActor } from '@/lib/blog/blogService';
import { getBlogSessionFromRequest } from '@/lib/blog/blogAuth';
import { checkRateLimit, getClientIp } from '@/lib/security/rateLimit';

export const dynamic = 'force-dynamic';

function resolveRequestActor(request: NextRequest): { actor: BlogActor | null; retryAfterSeconds?: number } {
  const session = getBlogSessionFromRequest(request);
  if (session) {
    return { actor: { role: session.role, authorKeyId: session.id } };
  }
  const passkey = (request.headers.get('x-blog-passkey') || '').trim();
  if (passkey) {
    const ip = getClientIp(request);
    const rate = checkRateLimit('blog-admin-auth', ip, 10, 15 * 60_000);
    if (!rate.allowed) {
      return { actor: null, retryAfterSeconds: rate.retryAfterSeconds };
    }
    const legacy = verifyBlogPasskey(passkey);
    if (legacy.role !== 'none') {
      return { actor: { role: legacy.role, authorKeyId: legacy.authorKeyId } };
    }
  }
  return { actor: null };
}

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const category = searchParams.get('category') || 'All';
    const tag = searchParams.get('tag') || undefined;
    const statusParam = searchParams.get('status') || 'published';

    const resolved = resolveRequestActor(request);
    if (resolved.retryAfterSeconds !== undefined) {
      return NextResponse.json(
        { success: false, error: `Too many authentication attempts. Retry in ${resolved.retryAfterSeconds}s.` },
        { status: 429 }
      );
    }
    const actor = resolved.actor;
    const isAdmin = actor?.role === 'admin';
    const isAuthenticated = Boolean(actor);

    const allowedStatus = isAuthenticated
      ? (statusParam as 'published' | 'draft' | 'pending_review' | 'rejected' | 'all')
      : 'published';

    const posts = await getAllBlogPosts({
      status: allowedStatus,
      category,
      tag,
      authorKeyId: actor?.authorKeyId,
      isAdmin,
    });

    return NextResponse.json(
      {
        success: true,
        count: posts.length,
        posts,
        userRole: actor?.role || 'none',
      },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (err) {
    console.error('[api]', err);
    return NextResponse.json(
      { success: false, error: 'Failed to fetch blog posts' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const ip = getClientIp(request);
    const rate = checkRateLimit('blog-post-create', ip, 20, 15 * 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { success: false, error: `Too many requests. Retry in ${rate.retryAfterSeconds}s.` },
        { status: 429 }
      );
    }

    const resolved = resolveRequestActor(request);
    if (resolved.retryAfterSeconds !== undefined) {
      return NextResponse.json(
        { success: false, error: `Too many authentication attempts. Retry in ${resolved.retryAfterSeconds}s.` },
        { status: 429 }
      );
    }
    const actor = resolved.actor;
    if (!actor) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Please sign in to the Blog Portal.' },
        { status: 401 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const res = await createBlogPost(
      {
        title: body.title,
        slug: body.slug,
        summary: body.summary,
        content: body.content,
        coverImage: body.coverImage,
        category: body.category || 'SMC Analysis',
        tags: body.tags || [],
        author: body.author || { name: 'Analyst', role: 'Market Analyst' },
        authorKeyId: actor.authorKeyId,
        status: body.status || (actor.role === 'admin' ? 'published' : 'pending_review'),
        featured: Boolean(body.featured),
        readTimeMinutes: body.readTimeMinutes || 4,
      },
      actor
    );

    if (!res.ok) {
      const status = res.error?.includes('Unauthorized') ? 401 : 400;
      return NextResponse.json({ success: false, error: res.error }, { status });
    }

    return NextResponse.json({ success: true, post: res.post }, { status: 201 });
  } catch (err) {
    console.error('[api]', err);
    return NextResponse.json(
      { success: false, error: 'Failed to create blog post' },
      { status: 500 }
    );
  }
}
