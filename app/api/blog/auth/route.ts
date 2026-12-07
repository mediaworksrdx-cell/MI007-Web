import { NextRequest, NextResponse } from 'next/server';
import {
  attachBlogSessionCookie,
  authenticateBlogPortal,
  clearBlogSessionCookie,
  getBlogSessionFromRequest,
  registerBlogAuthor,
} from '@/lib/blog/blogAuth';
import { checkRateLimit, getClientIp } from '@/lib/security/rateLimit';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const session = getBlogSessionFromRequest(request);
  if (!session) {
    return NextResponse.json(
      { authenticated: false, role: 'none' },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  }
  return NextResponse.json(
    {
      authenticated: true,
      role: session.role,
      id: session.id,
      username: session.username,
      displayName: session.displayName,
    },
    { headers: { 'Cache-Control': 'private, no-store' } }
  );
}

export async function POST(request: NextRequest) {
  try {
    const ip = getClientIp(request);
    const body = await request.json().catch(() => ({}));
    const action = String(body?.action || 'login').trim();

    if (action === 'register') {
      const regRate = checkRateLimit('blog-author-register', ip, 6, 15 * 60_000);
      if (!regRate.allowed) {
        return NextResponse.json(
          { success: false, error: `Too many registration attempts. Retry in ${regRate.retryAfterSeconds}s.` },
          { status: 429 }
        );
      }

      const result = await registerBlogAuthor({
        username: String(body?.username || ''),
        displayName: String(body?.displayName || body?.name || ''),
        roleTitle: String(body?.roleTitle || 'Contributing Analyst'),
        password: String(body?.password || ''),
      });

      if (!result.ok) {
        return NextResponse.json({ success: false, error: result.error }, { status: 400 });
      }

      return NextResponse.json(
        {
          success: true,
          status: 'pending',
          message: 'Author account created! Please wait for Admin approval before signing in to publish.',
          author: result.author,
        },
        { status: 201 }
      );
    }

    // Login flow (Admin or Approved Author)
    const rate = checkRateLimit('blog-auth', ip, 10, 15 * 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { success: false, error: `Too many login attempts. Retry in ${rate.retryAfterSeconds}s.` },
        { status: 429 }
      );
    }

    const username = String(body?.username || '').trim();
    const password = String(body?.password || '').trim();
    const authRes = await authenticateBlogPortal(username, password);

    if (!authRes.ok) {
      const status = authRes.code === 'PENDING' || authRes.code === 'REJECTED' ? 403 : 401;
      return NextResponse.json({ success: false, error: authRes.error, code: authRes.code }, { status });
    }

    const res = NextResponse.json({
      success: true,
      role: authRes.session.role,
      id: authRes.session.id,
      username: authRes.session.username,
      displayName: authRes.session.displayName,
      label: authRes.session.role === 'admin' ? 'Super Admin' : `Author: ${authRes.session.displayName}`,
    });
    attachBlogSessionCookie(res, authRes.session);
    return res;
  } catch (err) {
    console.error('[blog/auth]', err);
    return NextResponse.json({ success: false, error: 'Authentication failed' }, { status: 500 });
  }
}

export async function DELETE() {
  const res = NextResponse.json({ success: true });
  clearBlogSessionCookie(res);
  return res;
}
