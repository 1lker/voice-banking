import { compileBankPack } from '@/platform/studio/compile';
import { setPack, studio } from '@/platform/studio/store';
import type { CompileEvent } from '@/platform/studio/types';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

/** Streams compile steps as NDJSON, one CompileEvent per line. */
export function POST() {
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(ctl) {
      let engine = 'cached';
      const send = (e: CompileEvent) => {
        if (e.type === 'done') engine = e.engine;
        ctl.enqueue(enc.encode(`${JSON.stringify(e)}\n`));
      };
      try {
        const pack = await compileBankPack(studio().materials, send);
        setPack(pack, engine);
      } catch (e) {
        send({ type: 'error', message: e instanceof Error ? e.message : String(e) });
      } finally {
        ctl.close();
      }
    }
  });
  return new Response(stream, {
    headers: { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-cache, no-transform' }
  });
}
