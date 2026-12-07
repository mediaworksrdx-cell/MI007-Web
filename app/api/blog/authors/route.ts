import { NextRequest, NextResponse } from 'next/server';
import {
  getBlogSessionFromRequest,
  listBlogAuthors,
  updateBlogAuthorStatus,
  type BlogAuthorStatus,
} from '@/lib/blog/blogAuth';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const session = getBlogSessionFromRequest(request);
  if (!session || session.role !== 'admin') {
    return NextResponse.json({ success: false, error: 'Admin authentication required.' }, { status: 403 });
  }

  const authors = listBlogAuthors();
  return NextResponse.json(
    { success: true, authors },
    { headers: { 'Cache-Control': 'private, no-store' } }
  );
}

export async function PATCH(request: NextRequest) {
  const session = getBlogSessionFromRequest(request);
  if (!session || session.role !== 'admin') {
    return NextResponse.json({ success: false, error: 'Admin authentication required.' }, { status: 403 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const id = String(body?.id || '').trim();
    const status = String(body?.status || '').trim() as BlogAuthorStatus;

    if (!id || !['approved', 'rejected', 'pending'].includes(status)) {
      return NextResponse.json({ success: false, error: 'Valid author id and status are required.' }, { status: 400 });
    }

    const res = updateBlogAuthorStatus(id, status);
    if (!res.ok) {
      return NextResponse.json({ success: false, error: res.error }, { status: 404 });
    }

    return NextResponse.json({ success: true, id, status });
  } catch (err) {
    console.error('[blog/authors]', err);
    return NextResponse.json({ success: false, error: 'Failed to update author status.' }, { status: 500 });
  }
}
