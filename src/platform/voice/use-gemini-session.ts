'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ConfirmationCard } from '../runtime/types';
import { joinChunk } from './join-chunk';
import { getMic } from './mic';
import { startCallRecorder, type CallRecorder } from './recorder';
import type {
  UseVoiceSessionOptions,
  VoiceState,
  VoiceToolEvent,
  VoiceTranscriptItem
} from './use-voice-session';

/**
 * Voice session hook: browser <-> Gemini Live over a WebSocket.
 *
 * Same public shape as useVoiceSession (OpenAI Realtime) so UIs can swap
 * providers. Audio: mic -> AudioWorklet (resampled to 16 kHz PCM16, base64)
 * -> realtimeInput.audio; model audio (PCM16 24 kHz) -> scheduled playback
 * queue. EVERY tool call still goes through POST /api/calls/:id/tool so the
 * policy engine decides.
 *
 * Wire format: https://ai.google.dev/api/live
 */

const WS_URL =
  'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained';

const IN_RATE = 16000;
const OUT_RATE = 24000;

/** Downsamples the mic to 16 kHz mono PCM16 and posts ~40 ms chunks. */
const WORKLET = `
class PcmCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / ${IN_RATE};
    this.pos = 0;
    this.buf = new Int16Array(640);
    this.n = 0;
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    let peak = 0;
    while (this.pos < ch.length) {
      const i = Math.floor(this.pos);
      const f = this.pos - i;
      const a = ch[i];
      const b = i + 1 < ch.length ? ch[i + 1] : a;
      let s = a + (b - a) * f;
      s = Math.max(-1, Math.min(1, s));
      if (Math.abs(s) > peak) peak = Math.abs(s);
      this.buf[this.n++] = s < 0 ? s * 0x8000 : s * 0x7fff;
      if (this.n === this.buf.length) {
        this.port.postMessage({ pcm: this.buf.buffer, peak }, [this.buf.buffer]);
        this.buf = new Int16Array(640);
        this.n = 0;
        peak = 0;
      }
      this.pos += this.ratio;
    }
    this.pos -= ch.length;
    return true;
  }
}
registerProcessor('pcm-capture', PcmCapture);
`;

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

function pcm16ToFloat(b64: string): Float32Array<ArrayBuffer> {
  const bin = atob(b64);
  const len = bin.length >> 1;
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    let v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8);
    if (v >= 0x8000) v -= 0x10000;
    out[i] = v / 0x8000;
  }
  return out;
}

interface GeminiFnCall {
  id: string;
  name: string;
  args?: Record<string, unknown>;
}

export function useGeminiSession(opts: UseVoiceSessionOptions) {
  const [state, setState] = useState<VoiceState>('idle');
  const [error, setError] = useState<string>();
  /** Non-fatal: e.g. mic blocked, session runs text only. */
  const [notice, setNotice] = useState<string>();
  const [callId, setCallId] = useState<string>();
  const [muted, setMutedState] = useState(false);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [agentSpeaking, setAgentSpeaking] = useState(false);
  const [userSpeaking, setUserSpeaking] = useState(false);
  const [transcript, setTranscript] = useState<VoiceTranscriptItem[]>([]);
  const [toolEvents, setToolEvents] = useState<VoiceToolEvent[]>([]);
  const [pendingConfirmation, setPending] = useState<ConfirmationCard | null>(null);

  const ws = useRef<WebSocket | null>(null);
  const mic = useRef<MediaStream | null>(null);
  const micCtx = useRef<AudioContext | null>(null);
  const worklet = useRef<AudioWorkletNode | null>(null);
  const outCtx = useRef<AudioContext | null>(null);
  const outGain = useRef<GainNode | null>(null);
  const recordTap = useRef<MediaStreamAudioDestinationNode | null>(null);
  const recorder = useRef<CallRecorder | null>(null);
  const sources = useRef(new Set<AudioBufferSourceNode>());
  const playHead = useRef(0);
  const callIdRef = useRef<string | undefined>(undefined);
  const capturing = useRef(false);
  const mutedRef = useRef(false);
  /** True while a tool call is waiting on the platform. */
  const toolBusy = useRef(false);
  const flushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const outMuted = useRef(false);
  const outVolume = useRef(1);
  const endRequested = useRef(false);
  /** Client-side turn latency (no server sideband on Gemini): caller's last words -> first agent audio. */
  const turnEnd = useRef<{ at: number; from: string } | null>(null);
  const turnNo = useRef(0);
  /** Model audio was scheduled after end_call was requested (the goodbye). */
  const audioAfterEnd = useRef(false);
  const endTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopping = useRef(false);
  const userItem = useRef<{ id: string; text: string } | null>(null);
  const agentItem = useRef<{ id: string; text: string } | null>(null);
  const optsRef = useRef(opts);
  optsRef.current = opts;

  const send = useCallback((msg: Record<string, unknown>) => {
    if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify(msg));
  }, []);

  const post = useCallback(async (path: string, body: unknown) => {
    const id = callIdRef.current;
    if (!id) return null;
    const r = await fetch(`${optsRef.current.apiBase ?? '/api/calls'}/${id}/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    return r.json();
  }, []);

  /** Speech check: when the agent said something the platform didn't do, the server returns a correction note. */
  const correctRef = useRef<(note: string) => void>(() => {});
  const logTranscript = useCallback(
    (role: 'user' | 'agent' | 'system', text: string) => {
      if (!text.trim()) return;
      void post('transcript', { role, text })
        .then((r: { correction?: string } | null) => {
          if (role === 'agent' && r?.correction) correctRef.current(r.correction);
        })
        .catch(() => {});
    },
    [post]
  );

  const upsertTranscript = useCallback(
    (id: string, role: VoiceTranscriptItem['role'], text: string, final: boolean) => {
      setTranscript((prev) => {
        const i = prev.findIndex((x) => x.id === id);
        if (i === -1) return [...prev, { id, role, text, final }];
        const next = prev.slice();
        next[i] = { ...next[i], text, final };
        return next;
      });
    },
    []
  );

  const finishUserItem = useCallback(() => {
    const u = userItem.current;
    if (!u) return;
    userItem.current = null;
    upsertTranscript(u.id, 'user', u.text.trim(), true);
    logTranscript('user', u.text.trim());
  }, [upsertTranscript, logTranscript]);

  const finishAgentItem = useCallback(() => {
    const a = agentItem.current;
    if (!a) return;
    agentItem.current = null;
    upsertTranscript(a.id, 'agent', a.text.trim(), true);
    logTranscript('agent', a.text.trim());
  }, [upsertTranscript, logTranscript]);

  /** Stop all scheduled model audio immediately (interruption / barge-in). */
  const clearPlayback = useCallback(() => {
    for (const s of sources.current) {
      s.onended = null;
      try {
        s.stop();
      } catch {}
    }
    sources.current.clear();
    playHead.current = 0;
    setAgentSpeaking(false);
  }, []);

  const stop = useCallback(() => {
    if (stopping.current) return;
    stopping.current = true;
    const id = callIdRef.current;
    callIdRef.current = undefined;
    try {
      const r = recorder.current;
      recorder.current = null;
      void r?.stop(id);
    } catch {}
    recordTap.current = null;
    if (endTimer.current) clearTimeout(endTimer.current);
    endTimer.current = null;
    capturing.current = false;
    const sock = ws.current;
    ws.current = null;
    if (sock) {
      sock.onmessage = null;
      sock.onclose = null;
      sock.onerror = null;
      try {
        sock.close();
      } catch {}
    }
    clearPlayback();
    worklet.current?.port.close();
    worklet.current?.disconnect();
    worklet.current = null;
    mic.current?.getTracks().forEach((t) => t.stop());
    mic.current = null;
    void micCtx.current?.close().catch(() => {});
    micCtx.current = null;
    void outCtx.current?.close().catch(() => {});
    outCtx.current = null;
    outGain.current = null;
    finishUserItem();
    finishAgentItem();
    setAgentSpeaking(false);
    setUserSpeaking(false);
    setPending(null);
    setState((s) => (s === 'idle' ? s : 'ended'));
    // keepalive: the request survives the tab closing (see the pagehide effect below).
    if (id)
      void fetch(`${optsRef.current.apiBase ?? '/api/calls'}/${id}/end`, {
        method: 'POST',
        keepalive: true
      });
    stopping.current = false;
  }, [clearPlayback, finishUserItem, finishAgentItem]);

  // Closing or reloading the tab mid-call must still end the call, or it stays "live" forever.
  useEffect(() => {
    const onHide = () => stop();
    window.addEventListener('pagehide', onHide);
    return () => window.removeEventListener('pagehide', onHide);
  }, [stop]);

  /** After end_call: hang up once the goodbye has finished playing. */
  const maybeFinishEnd = useCallback(
    (force = false) => {
      if (!endRequested.current || sources.current.size > 0) return;
      if (!force && !audioAfterEnd.current) return;
      if (endTimer.current) clearTimeout(endTimer.current);
      endTimer.current = setTimeout(() => {
        if (optsRef.current.channel === 'web') stop();
      }, 400);
    },
    [stop]
  );

  const playChunk = useCallback(
    (b64: string) => {
      const ctx = outCtx.current;
      const gain = outGain.current;
      if (!ctx || !gain) return;
      const samples = pcm16ToFloat(b64);
      if (!samples.length) return;
      const buf = ctx.createBuffer(1, samples.length, OUT_RATE);
      buf.copyToChannel(samples, 0);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(gain);
      if (recordTap.current)
        try {
          src.connect(recordTap.current);
        } catch {}
      const at = Math.max(ctx.currentTime + 0.02, playHead.current);
      src.start(at);
      playHead.current = at + buf.duration;
      sources.current.add(src);
      if (endRequested.current) audioAfterEnd.current = true;
      setAgentSpeaking(true);
      src.onended = () => {
        sources.current.delete(src);
        if (sources.current.size === 0) {
          setAgentSpeaking(false);
          maybeFinishEnd();
        }
      };
    },
    [maybeFinishEnd]
  );

  /** A text turn the model should respond to (greeting hint, confirmation result, typed text). */
  const sendTurn = useCallback(
    (text: string) => {
      send({
        clientContent: {
          turns: [{ role: 'user', parts: [{ text }] }],
          turnComplete: true
        }
      });
    },
    [send]
  );
  useEffect(() => {
    correctRef.current = (note) => {
      if (!endRequested.current) sendTurn(note);
    };
  }, [sendTurn]);

  const runFunctionCalls = useCallback(
    async (calls: GeminiFnCall[]) => {
      toolBusy.current = true;
      const responses: Record<string, unknown>[] = [];
      for (const fc of calls) {
        const args = fc.args ?? {};
        setToolEvents((p) => [...p, { id: fc.id, name: fc.name, args }]);
        let result: Record<string, unknown> | null = null;
        try {
          result = (await post('tool', {
            name: fc.name,
            args,
            toolCallId: fc.id
          })) as Record<string, unknown> | null;
        } catch (e) {
          result = { error: e instanceof Error ? e.message : String(e) };
        }
        const decision =
          result?.status === 'awaiting_confirmation'
            ? 'confirm'
            : result?.status === 'denied'
              ? 'deny'
              : result?.status === 'escalated' || fc.name === 'human_handoff'
                ? 'escalate'
                : 'allow';
        setToolEvents((p) => p.map((e) => (e.id === fc.id ? { ...e, result, decision } : e)));
        if (result?.status === 'awaiting_confirmation' && result.card)
          setPending(result.card as ConfirmationCard);
        if (fc.name === 'confirm_pending_action' && result?.status !== 'awaiting_confirmation')
          setPending(null);
        if (fc.name === 'end_call' || result?.hangup === true) {
          endRequested.current = true;
          // The AI leg is closing (handoff / ended): the caller can no longer start a new model turn.
          capturing.current = false;
        }
        responses.push({
          id: fc.id,
          name: fc.name,
          response: { output: result ?? { error: 'no result' } }
        });
      }
      toolBusy.current = false;
      send({ toolResponse: { functionResponses: responses } });
      if (endRequested.current) {
        // Safety net: hang up even if no goodbye audio arrives.
        setTimeout(() => {
          if (endRequested.current && !audioAfterEnd.current) maybeFinishEnd(true);
        }, 3000);
      }
    },
    [post, send, maybeFinishEnd]
  );

  const onServerMessage = useCallback(
    (m: any) => {
      if (m.setupComplete) {
        setState('live');
        const o = optsRef.current;
        if (o.autoGreet ?? o.channel === 'web')
          sendTurn(o.greetText ?? '[The customer is connected. Greet them now as instructed.]');
        return;
      }
      if (m.toolCall?.functionCalls?.length) {
        finishUserItem();
        void runFunctionCalls(m.toolCall.functionCalls as GeminiFnCall[]);
        return;
      }
      if (m.toolCallCancellation) return;
      if (m.goAway) {
        console.warn('[gemini] goAway', m.goAway);
        return;
      }
      const sc = m.serverContent;
      if (!sc) return;
      if (sc.interrupted) {
        clearPlayback();
        finishAgentItem();
      }
      if (sc.inputTranscription?.text) {
        if (!userItem.current) userItem.current = { id: `gu_${Date.now()}`, text: '' };
        userItem.current.text = joinChunk(userItem.current.text, sc.inputTranscription.text);
        turnEnd.current = { at: Date.now(), from: 'last caller words (transcript)' };
        upsertTranscript(userItem.current.id, 'user', userItem.current.text, false);
        if (optsRef.current.mode === 'hands-free') setUserSpeaking(true);
        // Input transcription can trail the model's tool call. While a tool is waiting on the platform,
        // post the customer's words right away: the confirm gate reads them, not the model's claim.
        if (toolBusy.current) {
          if (flushTimer.current) clearTimeout(flushTimer.current);
          flushTimer.current = setTimeout(finishUserItem, 200);
        }
      }
      const parts = (sc.modelTurn?.parts ?? []) as any[];
      if (parts.length) {
        setUserSpeaking(false);
        finishUserItem();
      }
      for (const p of parts) {
        const data = p.inlineData?.data;
        if (data && String(p.inlineData?.mimeType ?? 'audio/pcm').startsWith('audio/')) {
          const te = turnEnd.current;
          if (te) {
            turnEnd.current = null;
            turnNo.current += 1;
            void post('latency', {
              turn: turnNo.current,
              latencyMs: Date.now() - te.at,
              from: te.from
            }).catch(() => {});
          }
          playChunk(data);
        }
      }
      if (sc.outputTranscription?.text) {
        finishUserItem();
        if (!agentItem.current) agentItem.current = { id: `ga_${Date.now()}`, text: '' };
        agentItem.current.text = joinChunk(agentItem.current.text, sc.outputTranscription.text);
        upsertTranscript(agentItem.current.id, 'agent', agentItem.current.text, false);
      }
      if (sc.turnComplete) {
        finishUserItem();
        finishAgentItem();
        maybeFinishEnd();
      }
    },
    [
      sendTurn,
      runFunctionCalls,
      clearPlayback,
      finishAgentItem,
      finishUserItem,
      upsertTranscript,
      playChunk,
      maybeFinishEnd,
      post
    ]
  );

  /** Agent speaks first. Optional hint (e.g. outbound call opener) goes in as a note. */
  const greet = useCallback(
    (hint?: string) => {
      sendTurn(
        hint
          ? `[Note for the agent: ${hint}] Greet the customer now.`
          : '[The customer is connected. Greet them now as instructed.]'
      );
    },
    [sendTurn]
  );

  const start = useCallback(async () => {
    const o = optsRef.current;
    if (ws.current) stop();
    setError(undefined);
    setTranscript([]);
    setToolEvents([]);
    setPending(null);
    endRequested.current = false;
    audioAfterEnd.current = false;
    userItem.current = null;
    agentItem.current = null;
    setState('connecting');
    try {
      // Playback graph first (inside the click gesture so autoplay is allowed).
      const out = new AudioContext({ sampleRate: OUT_RATE });
      outCtx.current = out;
      void out.resume();
      const gain = out.createGain();
      gain.gain.value = outMuted.current ? 0 : outVolume.current;
      const dest = out.createMediaStreamDestination();
      gain.connect(out.destination);
      gain.connect(dest);
      outGain.current = gain;
      setRemoteStream(dest.stream);
      // Recording tap: the agent audio at its real level, before the user's volume/mute.
      try {
        recordTap.current = out.createMediaStreamDestination();
      } catch {
        recordTap.current = null;
      }

      const { stream, notice: micMsg } = await getMic({
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      });
      setNotice(micMsg);
      mic.current = stream;
      if (stream) {
        // Whole-call stereo recording (left = customer, right = agent); never blocks the call.
        try {
          recorder.current = o.record === false ? null : startCallRecorder(stream);
          if (recordTap.current) recorder.current?.setAgentStream(recordTap.current.stream);
        } catch {
          recorder.current = null;
        }
        const mc = new AudioContext();
        micCtx.current = mc;
        void mc.resume();
        const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
        try {
          await mc.audioWorklet.addModule(url);
        } finally {
          URL.revokeObjectURL(url);
        }
        const node = new AudioWorkletNode(mc, 'pcm-capture');
        worklet.current = node;
        mc.createMediaStreamSource(stream).connect(node);
        // Keep the worklet pulled by the graph without making it audible.
        const sink = mc.createGain();
        sink.gain.value = 0;
        node.connect(sink).connect(mc.destination);
        capturing.current = o.mode === 'hands-free' && !mutedRef.current;
        node.port.onmessage = (ev: MessageEvent<{ pcm: ArrayBuffer }>) => {
          if (!capturing.current) return;
          send({
            realtimeInput: {
              audio: {
                mimeType: `audio/pcm;rate=${IN_RATE}`,
                data: toBase64(ev.data.pcm)
              }
            }
          });
        };
      }

      const r = await fetch(o.sessionUrl ?? '/api/gemini/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...o.sessionBody,
          lang: o.lang,
          mode: o.mode,
          channel: o.channel,
          customerId: o.customerId,
          outboundId: o.outboundId,
          ...(o.bankId && { bankId: o.bankId })
        })
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error ?? `session failed (${r.status})`);
      callIdRef.current = data.callId;
      setCallId(data.callId);

      await new Promise<void>((resolve, reject) => {
        const sock = new WebSocket(`${WS_URL}?access_token=${encodeURIComponent(data.token)}`);
        sock.binaryType = 'arraybuffer';
        ws.current = sock;
        const decoder = new TextDecoder();
        sock.onopen = () => {
          sock.send(JSON.stringify({ setup: data.setup }));
          resolve();
        };
        sock.onmessage = (ev) => {
          try {
            const txt = typeof ev.data === 'string' ? ev.data : decoder.decode(ev.data);
            onServerMessage(JSON.parse(txt));
          } catch (e) {
            console.warn('[gemini] bad message', e);
          }
        };
        sock.onerror = () => reject(new Error('Gemini WebSocket error'));
        sock.onclose = (ev) => {
          // Server-side close (bad setup, token expired, session limit, ...).
          if (ws.current !== sock) return;
          const reason = ev.reason || `code ${ev.code}`;
          reject(new Error(`Gemini closed the connection: ${reason}`));
          if (ev.code !== 1000) {
            setError(`Gemini closed the connection: ${reason}`);
            stop();
            setState('error');
          } else stop();
        };
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setState('error');
      stop();
      setState('error');
    }
  }, [onServerMessage, send, stop]);

  const pttDown = useCallback(() => {
    if (!ws.current || !mic.current) return;
    // Barge-in: silence the agent the moment the customer starts talking.
    clearPlayback();
    finishAgentItem();
    send({ realtimeInput: { activityStart: {} } });
    capturing.current = true;
    setUserSpeaking(true);
  }, [send, clearPlayback, finishAgentItem]);

  const pttUp = useCallback(() => {
    if (!ws.current || !mic.current) return;
    setUserSpeaking(false);
    // Small tail so the last syllable isn't clipped.
    setTimeout(() => {
      capturing.current = false;
      send({ realtimeInput: { activityEnd: {} } });
    }, 180);
  }, [send]);

  const sendText = useCallback(
    (text: string) => {
      const id = `txt_${Date.now()}`;
      clearPlayback();
      finishAgentItem();
      upsertTranscript(id, 'user', text, true);
      logTranscript('user', text);
      turnEnd.current = { at: Date.now(), from: 'typed message sent' };
      sendTurn(text);
    },
    [sendTurn, clearPlayback, finishAgentItem, upsertTranscript, logTranscript]
  );

  const confirm = useCallback(
    async (approved: boolean) => {
      const card = pendingConfirmation;
      if (!card) return;
      setPending(null);
      const r = await fetch('/api/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmationId: card.id, approved })
      });
      const result = await r.json();
      setToolEvents((p) => [
        ...p,
        {
          id: `cnf_${card.id}`,
          name: 'confirm_pending_action',
          args: { approved, via: 'screen' },
          result,
          decision: 'allow'
        }
      ]);
      sendTurn(
        `[System note, not spoken by the customer: Customer ${approved ? 'CONFIRMED' : 'DECLINED'} ${optsRef.current.channel === 'phone' ? 'via keypad or app' : 'on screen'} for ${card.id}] Result: ${JSON.stringify(result)}. Tell the customer the outcome briefly.`
      );
    },
    [pendingConfirmation, sendTurn]
  );

  const setMuted = useCallback((b: boolean) => {
    mutedRef.current = b;
    if (optsRef.current.mode === 'hands-free' && mic.current) capturing.current = !b;
    setMutedState(b);
  }, []);
  const setOutputMuted = useCallback((b: boolean) => {
    outMuted.current = b;
    if (outGain.current) outGain.current.gain.value = b ? 0 : outVolume.current;
  }, []);
  const setOutputVolume = useCallback((v: number) => {
    outVolume.current = Math.max(0, Math.min(1, v));
    if (outGain.current && !outMuted.current) outGain.current.gain.value = outVolume.current;
  }, []);

  useEffect(() => () => stop(), [stop]);

  return {
    state,
    error,
    notice,
    callId,
    start,
    stop,
    greet,
    pttDown,
    pttUp,
    sendText,
    muted,
    setMuted,
    setOutputMuted,
    setOutputVolume,
    remoteStream,
    agentSpeaking,
    userSpeaking,
    transcript,
    toolEvents,
    pendingConfirmation,
    confirm
  };
}

export type GeminiSession = ReturnType<typeof useGeminiSession>;
