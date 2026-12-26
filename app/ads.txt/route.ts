import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * Dynamic /ads.txt endpoint for Google AdSense publisher verification.
 * Reads NEXT_PUBLIC_ADSENSE_CLIENT_ID (e.g. "ca-pub-1234567890123456") and emits:
 *   google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0
 */
export async function GET() {
  const raw = (process.env.NEXT_PUBLIC_ADSENSE_CLIENT_ID || '').trim();
  const pubId = raw.replace(/^ca-/i, '');

  if (!pubId || !pubId.startsWith('pub-')) {
    return new NextResponse('# Google AdSense publisher ID not yet configured\n', {
      status: 200,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'public, max-age=300',
      },
    });
  }

  const body = `google.com, ${pubId}, DIRECT, f08c47fec0942fa0\n`;
  return new NextResponse(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
