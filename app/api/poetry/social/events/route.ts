import { accountRoute, accountTransaction } from '@/lib/server/shijing-account-route';
import { ensureSocialSchema, startSocialNotifications, subscribeSocialChanges } from '@/lib/server/poetry-social';

export const runtime = 'nodejs';

export function GET(request: Request) {
  return accountRoute(async () => {
    await ensureSocialSchema();
    const id = await accountTransaction(request, {}, async (_tx, user) => user.id);
    // Snapshots remain the source of truth on all connects and after a lost notification.
    await startSocialNotifications().catch(() => {});
    const encoder = new TextEncoder();
    let cleanup: () => void = () => {};
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        let active = true;
        const invalidate = () => { if (active) controller.enqueue(encoder.encode('data: refresh\n\n')); };
        const unsubscribe = subscribeSocialChanges(audience => {
          if (audience === null || audience.includes(id)) invalidate();
        });
        const missed = setInterval(invalidate, 12000);
        const expire = setTimeout(() => cleanup(), 28000);
        cleanup = () => {
          if (!active) return;
          active = false;
          clearTimeout(expire);
          clearInterval(missed);
          unsubscribe();
          request.signal.removeEventListener('abort', cleanup);
          try { controller.close(); } catch { /* Already canceled. */ }
        };
        request.signal.addEventListener('abort', cleanup, { once: true });
        if (request.signal.aborted) cleanup();
        else invalidate();
      },
      cancel() { cleanup(); },
    });
    return new Response(body, { headers: { 'content-type': 'text/event-stream; charset=utf-8', 'x-accel-buffering': 'no' } });
  });
}
