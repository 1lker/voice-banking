import 'server-only';
import { persistCall } from '../audit/persist';
import { appendAudit, rt } from '../runtime/state';
import { addUsage, emptyUsage, usageCostUsd, usageFromResponse } from './pricing';

/**
 * Server-side "sideband" for OpenAI Realtime WebRTC calls.
 *
 * Audio flows browser <-> OpenAI directly, so the server never sees it. OpenAI
 * lets the server attach a WebSocket to the same call
 * (wss://api.openai.com/v1/realtime?call_id=<rtc_...>) and receive every
 * server event. We use it for an audit trail that does not depend on the
 * browser: transcripts, function calls, usage (real cost), errors and
 * per-turn latency.
 *
 * LOG ONLY. Tools are executed by the browser through /api/calls/:id/tool;
 * executing them here too would double every action.
 */

interface Sideband {
  ws: { close: (code?: number) => void; readyState: number };
  closeTimer?: ReturnType<typeof setTimeout>;
}

const g = globalThis as unknown as { __vbSidebands?: Map<string, Sideband> };
const sockets = () => (g.__vbSidebands ??= new Map());

/** High-frequency events: counted and summarised, not logged one by one. */
const DELTA = /\.delta$/;

export function sidebandEnabled() {
  return process.env.REALTIME_SIDEBAND !== 'off';
}

export async function startSideband(opts: {
  callId: string;
  bankId: string;
  providerCallId: string;
  apiKey: string;
}) {
  const { callId, bankId, providerCallId, apiKey } = opts;
  const audit = (type: string, data: Record<string, unknown>) =>
    appendAudit({ callId, bankId, source: 'sideband', type, data });
  const call = () => rt().calls.get(callId);
  const c0 = call();
  if (c0) {
    c0.providerCallId = providerCallId;
    c0.sideband = 'connecting';
  }

  try {
    const { default: WebSocket } = await import('ws');
    const base = process.env.OPENAI_REALTIME_SIDEBAND_URL || 'wss://api.openai.com/v1/realtime';
    const url = `${base}?call_id=${encodeURIComponent(providerCallId)}`;
    // Turn timing: end of customer speech -> first agent output of the next response.
    let turnEndAt: number | null = null;
    let turnEndKind = '';
    let turnNo = 0;
    const deltas: Record<string, number> = {};

    const connect = (attempt: number) => {
      if (attempt > 1 && call()?.endedAt) return;
      let opened = false;
      let retry = false;
      const ws = new WebSocket(url, { headers: { Authorization: `Bearer ${apiKey}` } });
      sockets().set(callId, { ws });

      ws.on('open', () => {
        opened = true;
        const c = call();
        if (c) c.sideband = 'connected';
        audit('sideband.connected', { providerCallId });
      });

      ws.on('message', (raw: Buffer) => {
        let e: any;
        try {
          e = JSON.parse(raw.toString());
        } catch {
          return;
        }
        try {
          const type = String(e.type ?? 'unknown');
          const now = Date.now();

          // In push-to-talk there is no VAD, so the commit marks the end of the turn.
          if (type === 'input_audio_buffer.speech_stopped') {
            turnEndAt = now;
            turnEndKind = 'speech_stopped';
          } else if (type === 'input_audio_buffer.committed' && turnEndAt === null) {
            turnEndAt = now;
            turnEndKind = 'committed';
          }

          const isFirstOutput =
            type === 'response.output_audio.delta' ||
            type === 'output_audio_buffer.started' ||
            type === 'response.output_audio_transcript.delta';
          if (isFirstOutput && turnEndAt !== null) {
            turnNo += 1;
            audit('turn.latency', {
              turn: turnNo,
              latencyMs: now - turnEndAt,
              from: turnEndKind,
              to: type,
              responseId: e.response_id
            });
            turnEndAt = null;
          }

          if (DELTA.test(type)) {
            deltas[type] = (deltas[type] ?? 0) + 1;
            return;
          }

          switch (type) {
            case 'conversation.item.input_audio_transcription.completed':
              audit(type, { itemId: e.item_id, role: 'user', transcript: e.transcript ?? '' });
              return;
            case 'response.output_audio_transcript.done':
              audit(type, {
                itemId: e.item_id,
                responseId: e.response_id,
                role: 'agent',
                transcript: e.transcript ?? ''
              });
              return;
            case 'response.function_call_arguments.done':
              audit(type, {
                callId: e.call_id,
                name: e.name,
                arguments: e.arguments,
                note: 'logged only; executed by the platform via /api/calls/:id/tool'
              });
              return;
            case 'response.done': {
              const usage = e.response?.usage ? usageFromResponse(e.response.usage) : null;
              const c = call();
              if (usage && c) {
                c.usage = addUsage(c.usage ?? emptyUsage(), usage);
                c.realCostUsd = usageCostUsd(c.usage);
              }
              audit(type, {
                responseId: e.response?.id,
                status: e.response?.status,
                statusDetails: e.response?.status_details,
                output: (e.response?.output ?? []).map((o: any) => ({
                  type: o.type,
                  name: o.name,
                  role: o.role
                })),
                usage: e.response?.usage,
                costUsd: usage ? usageCostUsd(usage) : undefined,
                callCostUsd: c?.realCostUsd
              });
              return;
            }
            case 'error':
              audit(type, { error: e.error });
              return;
            case 'session.created':
            case 'session.updated': {
              // Instructions/tools are big and identical to what we sent; keep the essentials.
              const s = e.session ?? {};
              audit(type, { id: s.id, model: s.model, voice: s.audio?.output?.voice });
              return;
            }
            default: {
              const { type: _t, event_id: _id, ...rest } = e;
              audit(type, rest);
            }
          }
        } catch (err) {
          console.warn('[sideband] event handling failed', err);
        }
      });

      ws.on('error', (err: Error) => {
        console.warn(`[sideband] ${callId} (attempt ${attempt}): ${err.message}`);
        const c = call();
        // The call may not be attachable for a moment right after creation: retry a couple of times.
        retry = !opened && attempt < 3 && !!c && !c.endedAt;
        if (c && !retry && c.sideband !== 'connected') c.sideband = 'failed';
        audit('sideband.error', { message: err.message, attempt, willRetry: retry });
      });

      ws.on('close', (code: number, reason: Buffer) => {
        const entry = sockets().get(callId);
        if (entry?.closeTimer) clearTimeout(entry.closeTimer);
        sockets().delete(callId);
        if (retry) {
          setTimeout(() => connect(attempt + 1), 1000 * attempt).unref?.();
          return;
        }
        const c = call();
        if (c && c.sideband !== 'failed') c.sideband = 'closed';
        audit('sideband.closed', { code, reason: reason?.toString() || undefined, deltas });
        if (c) persistCall(c);
      });
    };
    connect(1);
  } catch (err) {
    console.warn(`[sideband] could not attach to ${providerCallId}:`, err);
    const c = call();
    if (c) c.sideband = 'failed';
    audit('sideband.error', { message: err instanceof Error ? err.message : String(err) });
  }
}

/**
 * Close the sideband when the call ends. A short grace period lets the final
 * response.done (with usage) arrive first.
 */
export function closeSideband(callId: string, graceMs = 2000) {
  const entry = sockets().get(callId);
  if (!entry || entry.closeTimer) return;
  entry.closeTimer = setTimeout(() => {
    try {
      entry.ws.close(1000);
    } catch {}
    sockets().delete(callId);
  }, graceMs);
  entry.closeTimer.unref?.();
}
