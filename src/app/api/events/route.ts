import { rt } from '@/platform/runtime/state';
import type { PlatformEvent } from '@/platform/runtime/types';
export const dynamic = 'force-dynamic';

/** Server-Sent Events: every platform event, live. Console + call UIs subscribe here. */
export function GET(req: Request) {
  const url = new URL(req.url);
  const since = Number(url.searchParams.get('since') ?? 0);
  const enc = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream({
    start(controller) {
      const send = (e: PlatformEvent) =>
        controller.enqueue(enc.encode(`data: ${JSON.stringify(e)}\n\n`));
      for (const e of rt().events) if (e.id > since) send(e);
      const onEvent = (e: PlatformEvent) => send(e);
      rt().bus.on('event', onEvent);
      const ping = setInterval(() => controller.enqueue(enc.encode(`: ping\n\n`)), 15000);
      cleanup = () => {
        clearInterval(ping);
        rt().bus.off('event', onEvent);
      };
      req.signal.addEventListener('abort', () => {
        cleanup();
        try {
          controller.close();
        } catch {}
      });
    },
    cancel() {
      cleanup();
    }
  });
  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no'
    }
  });
}
