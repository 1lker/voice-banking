/** Recording storage (memory mode), audit log, pricing, and the recording API route. */
import { describe, expect, it } from 'vitest';
import { GET, POST } from '@/app/api/calls/[id]/recording/route';
import { GET as getDetail } from '@/app/api/calls/[id]/route';
import { handleToolCall } from '@/platform/runtime/orchestrator';
import { addTranscript, endCall, startCall } from '@/platform/runtime/calls';
import { auditFor, withIsolatedRuntime } from '@/platform/runtime/state';
import { extFor, objectPath, storageKind } from '@/platform/audit/recordings';
import {
  addUsage,
  emptyUsage,
  realtimePrices,
  usageCostUsd,
  usageFromResponse
} from '@/platform/voice/pricing';

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

describe('pricing', () => {
  it('computes real cost from response.done usage with cached tokens discounted', () => {
    const u = usageFromResponse({
      input_token_details: {
        audio_tokens: 1000,
        text_tokens: 2000,
        cached_tokens_details: { audio_tokens: 500, text_tokens: 1000 }
      },
      output_token_details: { audio_tokens: 1000, text_tokens: 100 }
    });
    const p = realtimePrices({});
    // 500*32 + 500*0.4 + 1000*4 + 1000*0.4 + 1000*64 + 100*24 = 87000 per 1M
    expect(usageCostUsd(u, p)).toBeCloseTo(0.087, 5);
    expect(addUsage(emptyUsage(), u).responses).toBe(1);
  });
  it('prices are env-configurable', () => {
    expect(realtimePrices({ OPENAI_PRICE_AUDIO_OUT_PER_M: '10' }).audioOut).toBe(10);
    expect(realtimePrices({ OPENAI_PRICE_AUDIO_OUT_PER_M: 'x' }).audioOut).toBe(64);
  });
});

describe('recording storage', () => {
  it('memory mode without GCS_BUCKET; object paths per bank', () => {
    expect(storageKind()).toBe('memory');
    expect(objectPath('bogazici', 'call_1', 'audio/webm;codecs=opus')).toBe(
      'recordings/bogazici/call_1.webm'
    );
    expect(extFor('audio/ogg;codecs=opus')).toBe('ogg');
  });

  it('upload, download (full and range), audit + call record updated', () =>
    withIsolatedRuntime(async () => {
      const { call } = await startCall({ channel: 'web', mode: 'ptt' });
      addTranscript(call.id, 'user', 'hello');
      await handleToolCall(call.id, 'end_call', {});
      endCall(call.id);

      const body = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
      const up = await POST(
        new Request('http://x/api/calls/' + call.id + '/recording', {
          method: 'POST',
          headers: { 'content-type': 'audio/webm;codecs=opus' },
          body
        }),
        ctx(call.id)
      );
      expect(up.status).toBe(200);
      expect(call.hasRecording).toBe(true);
      expect(call.recordingUrl).toBe(`/api/calls/${call.id}/recording`);

      const down = await GET(new Request('http://x'), ctx(call.id));
      expect(down.headers.get('content-type')).toBe('audio/webm;codecs=opus');
      expect(new Uint8Array(await down.arrayBuffer())).toEqual(body);

      const part = await GET(
        new Request('http://x', { headers: { range: 'bytes=2-4' } }),
        ctx(call.id)
      );
      expect(part.status).toBe(206);
      expect([...new Uint8Array(await part.arrayBuffer())]).toEqual([3, 4, 5]);

      const types = auditFor(call.id).map((e) => e.type);
      expect(types).toContain('call.started');
      expect(types).toContain('transcript');
      expect(types).toContain('tool.result');
      expect(types).toContain('call.ended');
      expect(types).toContain('recording.saved');

      const detail = await (await getDetail(new Request('http://x'), ctx(call.id))).json();
      expect(detail.call.id).toBe(call.id);
      expect(detail.events.length).toBeGreaterThan(3);
    }));

  it('unknown call: 404', async () => {
    const r = await POST(
      new Request('http://x', { method: 'POST', body: new Uint8Array([1]) }),
      ctx('call_nope')
    );
    expect(r.status).toBe(404);
    expect((await GET(new Request('http://x'), ctx('call_nope'))).status).toBe(404);
  });
});
