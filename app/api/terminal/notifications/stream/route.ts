// ─── Real-Time Server-Sent Events (SSE) Notification Push Stream ───────────────
// Streams live per-user notifications from SQLite WAL to authenticated browsers
// without heavy client polling. Guests receive 401 cleanly.

import { NextRequest } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth/serverAuth';
import { getUserNotifications } from '@/lib/terminal/notificationStore';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const user = getAuthenticatedUser(request);
  if (!user) {
    return new Response(JSON.stringify({ success: false, error: 'Authentication required' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }

  const encoder = new TextEncoder();
  let closed = false;

  const stream = new ReadableStream({
    async start(controller) {
      let lastSignature = '';

      const pushSnapshot = async (forceSync = false) => {
        if (closed) return;
        try {
          const data = await getUserNotifications(user.id, { type: 'ALL', limit: 30, forceSync });
          const sig = `${data.unreadCount}:${data.notifications.map((n) => `${n.id}:${n.isRead ? 1 : 0}`).join(',')}`;
          if (sig !== lastSignature) {
            lastSignature = sig;
            const payload = JSON.stringify({
              authenticated: true,
              unreadCount: data.unreadCount,
              counts: data.counts,
              notifications: data.notifications,
              preferences: data.preferences,
              timestamp: new Date().toISOString(),
            });
            controller.enqueue(encoder.encode(`event: notifications\ndata: ${payload}\n\n`));
          }
        } catch {
          // Ignore transient read errors during stream
        }
      };

      // Initial snapshot immediately on connect
      await pushSnapshot(false);

      // Check SQLite WAL for new notifications every 4s (fast local read, ~0.1ms)
      const pollTimer = setInterval(() => {
        pushSnapshot(false);
      }, 4_000);

      // Keep-alive heartbeat every 25s (prevents Nginx proxy timeout)
      const heartbeatTimer = setInterval(() => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`: heartbeat ${Date.now()}\n\n`));
        } catch {}
      }, 25_000);

      const cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(pollTimer);
        clearInterval(heartbeatTimer);
        try {
          controller.close();
        } catch {}
      };

      request.signal.addEventListener('abort', cleanup);
    },
    cancel() {
      closed = true;
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
