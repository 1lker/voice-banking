/** Server sideband: logs model events into the audit log, computes real cost, never executes tools. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocketServer } from 'ws';
import { endCall, startCall } from '@/platform/runtime/calls';
import { auditFor, rt } from '@/platform/runtime/state';
import { startSideband } from '@/platform/voice/sideband';

let wss: WebSocketServer;
let seenUrl = '';
let seenAuth = '';
const until = async (f: () => boolean, ms = 3000) => {
  const t = Date.now();
  while (!f() && Date.now() - t < ms) await new Promise((r) => setTimeout(r, 20));
};

beforeAll(async () => {
  wss = new WebSocketServer({ port: 0 });
  await new Promise<void>((r) => wss.on('listening', () => r()));
  const port = (wss.address() as { port: number }).port;
  process.env.OPENAI_REALTIME_SIDEBAND_URL = `ws://127.0.0.1:${port}/v1/realtime`;
  wss.on('connection', (sock, req) => {
    seenUrl = req.url ?? '';
    seenAuth = String(req.headers.authorization ?? '');
    const send = (e: object) => sock.send(JSON.stringify(e));
    send({ type: 'session.created', session: { id: 'sess_1', model: 'gpt-realtime-2' } });
    send({ type: 'input_audio_buffer.speech_stopped', item_id: 'i1' });
    send({
      type: 'conversation.item.input_audio_transcription.completed',
      item_id: 'i1',
      transcript: 'kartımı kaybettim'
    });
    setTimeout(() => {
      send({ type: 'response.output_audio_transcript.delta', response_id: 'r1', delta: 'Tamam' });
      send({
        type: 'response.output_audio_transcript.done',
        response_id: 'r1',
        transcript: 'Tamam'
      });
      send({
        type: 'response.function_call_arguments.done',
        call_id: 'fc1',
        name: 'card_freeze',
        arguments: '{}'
      });
      send({
        type: 'response.done',
        response: {
          id: 'r1',
          status: 'completed',
          output: [{ type: 'function_call', name: 'card_freeze' }],
          usage: {
            input_token_details: { audio_tokens: 1000, text_tokens: 0 },
            output_token_details: { audio_tokens: 1000, text_tokens: 0 }
          }
        }
      });
    }, 50);
  });
});
afterAll(() => {
  delete process.env.OPENAI_REALTIME_SIDEBAND_URL;
  wss.close();
});

describe('sideband', () => {
  it('logs transcripts, function calls (not executed), usage cost and turn latency', async () => {
    const { call } = await startCall({ channel: 'web', mode: 'hands-free' });
    await startSideband({
      callId: call.id,
      bankId: call.bankId,
      providerCallId: 'rtc_test',
      apiKey: 'sk-test'
    });
    await until(() => auditFor(call.id).some((e) => e.type === 'response.done'));
    expect(seenUrl).toBe('/v1/realtime?call_id=rtc_test');
    expect(seenAuth).toBe('Bearer sk-test');
    const ev = auditFor(call.id).filter((e) => e.source === 'sideband');
    const types = ev.map((e) => e.type);
    expect(types).toContain('sideband.connected');
    expect(types).toContain('conversation.item.input_audio_transcription.completed');
    expect(types).toContain('response.output_audio_transcript.done');
    expect(types).toContain('response.function_call_arguments.done');
    expect(types).not.toContain('response.output_audio_transcript.delta');
    const lat = ev.find((e) => e.type === 'turn.latency');
    expect(lat?.data.latencyMs).toBeGreaterThanOrEqual(0);
    // 1000*32 + 1000*64 per 1M
    expect(rt().calls.get(call.id)?.realCostUsd).toBeCloseTo(0.096, 5);
    // Never executed: no tool call reached the orchestrator.
    expect(call.toolCalls).toHaveLength(0);

    endCall(call.id);
    await until(
      () => ev.length < auditFor(call.id).filter((e) => e.source === 'sideband').length,
      4000
    );
    expect(auditFor(call.id).some((e) => e.type === 'sideband.closed')).toBe(true);
    expect(call.sideband).toBe('closed');
  });

  it('a failing sideband never throws', async () => {
    process.env.OPENAI_REALTIME_SIDEBAND_URL = 'ws://127.0.0.1:1/v1/realtime';
    const { call } = await startCall({ channel: 'web', mode: 'ptt' });
    await expect(
      startSideband({ callId: call.id, bankId: call.bankId, providerCallId: 'rtc_x', apiKey: 'k' })
    ).resolves.toBeUndefined();
    endCall(call.id);
  });
});
