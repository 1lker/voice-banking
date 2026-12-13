'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ConfirmationCard } from '../runtime/types';
import { getMic } from './mic';
import { startCallRecorder, type CallRecorder } from './recorder';

/**
 * Voice session hook: browser <-> OpenAI Realtime over WebRTC.
 *
 * Audio goes peer-to-peer to the model (lowest latency, no media server).
 * Signalling and EVERY tool call go through our server, where the policy
 * engine decides. Channel/UI code only uses this hook, so swapping the voice
 * provider does not touch the UI.
 */

const CONNECT_TIMEOUT_MS = 15_000;

export type VoiceState = 'idle' | 'connecting' | 'live' | 'ended' | 'error';

export interface VoiceTranscriptItem {
  id: string;
  role: 'user' | 'agent' | 'system';
  text: string;
  final: boolean;
}

export interface VoiceToolEvent {
  id: string;
  name: string;
  args: unknown;
  decision?: 'allow' | 'confirm' | 'deny' | 'escalate';
  result?: unknown;
}

export interface UseVoiceSessionOptions {
  mode: 'ptt' | 'hands-free';
  lang: 'tr' | 'en';
  channel: 'phone' | 'web';
  customerId?: string;
  /** Bank for this call only. Unset: tenant host, then the global active bank. */
  bankId?: string;
  /** Web channel greets automatically; phone waits for greet() (after ringback). */
  autoGreet?: boolean;
  /** Outbound job from the console (collections mode): the server picks customer, tools and prompt. */
  outboundId?: string;
  /** Gemini only: other agents (e.g. the ops agent) on the same transport. */
  sessionUrl?: string;
  /** Gemini only: base for /:id/{tool,transcript,end}; default /api/calls. */
  apiBase?: string;
  /** Gemini only: extra fields for the session request (bankId, speaker, ...). */
  sessionBody?: Record<string, unknown>;
  /** Gemini only: false skips the call recording upload. */
  record?: boolean;
  /** Gemini only: the hint sent to make the agent speak first. */
  greetText?: string;
}

interface FnCall {
  call_id: string;
  name: string;
  arguments: string;
}

export function useVoiceSession(opts: UseVoiceSessionOptions) {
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

  const pc = useRef<RTCPeerConnection | null>(null);
  const dc = useRef<RTCDataChannel | null>(null);
  const mic = useRef<MediaStream | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const recorder = useRef<CallRecorder | null>(null);
  const callIdRef = useRef<string | undefined>(undefined);
  const responseActive = useRef(false);
  const queued = useRef<Record<string, unknown>[]>([]);
  const endRequested = useRef(false);
  const optsRef = useRef(opts);
  optsRef.current = opts;

  const ensureAudio = () => {
    if (!audio.current) {
      audio.current = document.createElement('audio');
      audio.current.autoplay = true;
    }
    return audio.current;
  };

  const send = useCallback((evt: Record<string, unknown>) => {
    if (dc.current?.readyState === 'open') dc.current.send(JSON.stringify(evt));
  }, []);

  /** response.create only when no response is running; otherwise queue it. */
  const requestResponse = useCallback(
    (extra?: Record<string, unknown>) => {
      const evt = { type: 'response.create', ...(extra ?? {}) };
      if (responseActive.current) queued.current.push(evt);
      else {
        responseActive.current = true;
        send(evt);
      }
    },
    [send]
  );

  const post = useCallback(async (path: string, body: unknown) => {
    const id = callIdRef.current;
    if (!id) return null;
    const r = await fetch(`/api/calls/${id}/${path}`, {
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
  useEffect(() => {
    correctRef.current = (note) => {
      if (endRequested.current) return;
      send({
        type: 'conversation.item.create',
        item: {
          type: 'message',
          role: 'user',
          content: [{ type: 'input_text', text: note }]
        }
      });
      requestResponse();
    };
  }, [send, requestResponse]);

  const upsertTranscript = useCallback(
    (
      id: string,
      role: VoiceTranscriptItem['role'],
      text: string,
      final: boolean,
      append = false
    ) => {
      setTranscript((prev) => {
        const i = prev.findIndex((x) => x.id === id);
        if (i === -1) return [...prev, { id, role, text, final }];
        const next = prev.slice();
        next[i] = {
          ...next[i],
          text: append ? next[i].text + text : text,
          final
        };
        return next;
      });
    },
    []
  );

  const stop = useCallback(() => {
    const id = callIdRef.current;
    try {
      const r = recorder.current;
      recorder.current = null;
      void r?.stop(id);
    } catch {}
    dc.current?.close();
    pc.current?.getSenders().forEach((s) => s.track?.stop());
    pc.current?.close();
    mic.current?.getTracks().forEach((t) => t.stop());
    pc.current = null;
    dc.current = null;
    mic.current = null;
    setAgentSpeaking(false);
    setUserSpeaking(false);
    setPending(null);
    setState((s) => (s === 'idle' ? s : 'ended'));
    // keepalive: the request survives the tab closing (see the pagehide effect below).
    if (id) void fetch(`/api/calls/${id}/end`, { method: 'POST', keepalive: true });
  }, []);

  // Closing or reloading the tab mid-call must still end the call, or it stays "live" forever.
  useEffect(() => {
    const onHide = () => stop();
    window.addEventListener('pagehide', onHide);
    return () => window.removeEventListener('pagehide', onHide);
  }, [stop]);

  const runFunctionCalls = useCallback(
    async (calls: FnCall[]) => {
      for (const fc of calls) {
        let args: unknown = {};
        try {
          args = JSON.parse(fc.arguments || '{}');
        } catch {}
        setToolEvents((p) => [...p, { id: fc.call_id, name: fc.name, args }]);
        const result = (await post('tool', {
          name: fc.name,
          args,
          toolCallId: fc.call_id
        })) as Record<string, unknown> | null;
        const decision =
          result?.status === 'awaiting_confirmation'
            ? 'confirm'
            : result?.status === 'denied'
              ? 'deny'
              : result?.status === 'escalated' || fc.name === 'human_handoff'
                ? 'escalate'
                : 'allow';
        setToolEvents((p) => p.map((e) => (e.id === fc.call_id ? { ...e, result, decision } : e)));
        if (result?.status === 'awaiting_confirmation' && result.card)
          setPending(result.card as ConfirmationCard);
        if (fc.name === 'confirm_pending_action' && result?.status !== 'awaiting_confirmation')
          setPending(null);
        if (fc.name === 'end_call' || result?.hangup === true) {
          endRequested.current = true;
          // The AI leg is closing (handoff / ended): the caller can no longer start a new model turn.
          mic.current?.getAudioTracks().forEach((t) => (t.enabled = false));
        }
        send({
          type: 'conversation.item.create',
          item: {
            type: 'function_call_output',
            call_id: fc.call_id,
            output: JSON.stringify(result ?? { error: 'no result' })
          }
        });
      }
      // end_call already said goodbye; a hangup result (handoff) still needs its closing line.
      if (!calls.some((c) => c.name === 'end_call')) requestResponse();
    },
    [post, send, requestResponse]
  );

  const onServerEvent = useCallback(
    (e: any) => {
      switch (e.type) {
        case 'input_audio_buffer.speech_started':
          setUserSpeaking(true);
          break;
        case 'input_audio_buffer.speech_stopped':
          setUserSpeaking(false);
          break;
        case 'conversation.item.input_audio_transcription.delta':
          upsertTranscript(e.item_id, 'user', e.delta ?? '', false, true);
          break;
        case 'conversation.item.input_audio_transcription.completed':
          upsertTranscript(e.item_id, 'user', e.transcript ?? '', true);
          logTranscript('user', e.transcript ?? '');
          break;
        case 'response.created':
          responseActive.current = true;
          break;
        case 'response.output_audio_transcript.delta':
          upsertTranscript(e.item_id, 'agent', e.delta ?? '', false, true);
          break;
        case 'response.output_audio_transcript.done':
          upsertTranscript(e.item_id, 'agent', e.transcript ?? '', true);
          logTranscript('agent', e.transcript ?? '');
          break;
        case 'output_audio_buffer.started':
          setAgentSpeaking(true);
          break;
        case 'output_audio_buffer.stopped':
        case 'output_audio_buffer.cleared':
          setAgentSpeaking(false);
          if (endRequested.current)
            setTimeout(() => {
              if (optsRef.current.channel === 'web') stop();
            }, 400);
          break;
        case 'response.done': {
          responseActive.current = false;
          const output = (e.response?.output ?? []) as any[];
          const calls = output.filter((o) => o.type === 'function_call') as FnCall[];
          if (calls.length) void runFunctionCalls(calls);
          else if (queued.current.length) {
            const next = queued.current.shift()!;
            responseActive.current = true;
            send(next);
          }
          break;
        }
        case 'error':
          // Cancelling when nothing is playing is harmless; ignore that one.
          if (!String(e.error?.message ?? '').includes('no active response'))
            console.warn('[realtime]', e.error);
          break;
      }
    },
    [upsertTranscript, logTranscript, runFunctionCalls, send, stop]
  );

  /** Agent speaks first. Optional hint (e.g. outbound call opener) is added as a system note, keeping persona + rules. */
  const greet = useCallback(
    (hint?: string) => {
      if (hint)
        send({
          type: 'conversation.item.create',
          item: {
            type: 'message',
            role: 'system',
            content: [{ type: 'input_text', text: hint }]
          }
        });
      requestResponse();
    },
    [send, requestResponse]
  );

  const start = useCallback(async () => {
    const o = optsRef.current;
    setError(undefined);
    setTranscript([]);
    setToolEvents([]);
    setPending(null);
    endRequested.current = false;
    responseActive.current = false;
    queued.current = [];
    setState('connecting');
    try {
      const peer = new RTCPeerConnection();
      pc.current = peer;
      const el = ensureAudio();
      peer.ontrack = (ev) => {
        el.srcObject = ev.streams[0];
        setRemoteStream(ev.streams[0]);
        try {
          recorder.current?.setAgentStream(ev.streams[0]);
        } catch {}
      };
      const { stream, notice: micMsg } = await getMic({
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      });
      setNotice(micMsg);
      mic.current = stream;
      if (stream) {
        // Whole-call stereo recording (left = customer, right = agent); never blocks the call.
        try {
          recorder.current = startCallRecorder(stream);
        } catch {
          recorder.current = null;
        }
        const track = stream.getAudioTracks()[0];
        track.enabled = o.mode === 'hands-free';
        peer.addTrack(track, stream);
      } else {
        // Text only: still receive the agent's voice.
        peer.addTransceiver('audio', { direction: 'recvonly' });
      }

      // Without this, a network that blocks WebRTC media (UDP) leaves the UI
      // on "Connecting…" forever: the SDP exchange succeeds, ICE never does.
      const fail = (message: string) => {
        if (pc.current !== peer) return;
        setError(message);
        stop();
        setState('error');
      };
      const connectTimer = setTimeout(() => {
        if (dc.current?.readyState !== 'open')
          fail('Voice connection timed out. This network may block WebRTC; try another network.');
      }, CONNECT_TIMEOUT_MS);
      peer.onconnectionstatechange = () => {
        if (peer.connectionState === 'failed') {
          clearTimeout(connectTimer);
          fail('Voice connection lost. Check the network and call again.');
        }
      };

      const channel = peer.createDataChannel('oai-events');
      dc.current = channel;
      channel.onmessage = (m) => onServerEvent(JSON.parse(m.data));
      channel.onopen = () => {
        clearTimeout(connectTimer);
        setState('live');
        if (o.autoGreet ?? o.channel === 'web') requestResponse();
      };

      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      const r = await fetch('/api/realtime/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sdp: offer.sdp,
          lang: o.lang,
          mode: o.mode,
          channel: o.channel,
          customerId: o.customerId,
          outboundId: o.outboundId,
          bankId: o.bankId
        })
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error ?? `session failed (${r.status})`);
      callIdRef.current = data.callId;
      setCallId(data.callId);
      await peer.setRemoteDescription({ type: 'answer', sdp: data.sdp });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setState('error');
      stop();
      setState('error');
    }
  }, [onServerEvent, requestResponse, stop]);

  const pttDown = useCallback(() => {
    const track = mic.current?.getAudioTracks()[0];
    if (!track) return;
    // Barge-in: stop the agent the moment the customer starts talking.
    if (responseActive.current || agentSpeaking) {
      send({ type: 'response.cancel' });
      send({ type: 'output_audio_buffer.clear' });
      queued.current = [];
    }
    send({ type: 'input_audio_buffer.clear' });
    track.enabled = true;
    setUserSpeaking(true);
  }, [send, agentSpeaking]);

  const pttUp = useCallback(() => {
    const track = mic.current?.getAudioTracks()[0];
    if (!track) return;
    setUserSpeaking(false);
    // Small tail so the last syllable isn't clipped.
    setTimeout(() => {
      track.enabled = false;
      send({ type: 'input_audio_buffer.commit' });
      responseActive.current = false;
      requestResponse();
    }, 180);
  }, [send, requestResponse]);

  const sendText = useCallback(
    (text: string) => {
      const id = `txt_${Date.now()}`;
      upsertTranscript(id, 'user', text, true);
      logTranscript('user', text);
      send({
        type: 'conversation.item.create',
        item: {
          type: 'message',
          role: 'user',
          content: [{ type: 'input_text', text }]
        }
      });
      requestResponse();
    },
    [send, requestResponse, upsertTranscript, logTranscript]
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
      send({
        type: 'conversation.item.create',
        item: {
          type: 'message',
          role: 'system',
          content: [
            {
              type: 'input_text',
              text: `[Customer ${approved ? 'CONFIRMED' : 'DECLINED'} ${optsRef.current.channel === 'phone' ? 'via keypad or app' : 'on screen'} for ${card.id}] Result: ${JSON.stringify(result)}. Tell the customer the outcome briefly.`
            }
          ]
        }
      });
      requestResponse();
    },
    [pendingConfirmation, send, requestResponse]
  );

  const setMuted = useCallback((b: boolean) => {
    const track = mic.current?.getAudioTracks()[0];
    if (track && optsRef.current.mode === 'hands-free') track.enabled = !b;
    setMutedState(b);
  }, []);
  const setOutputMuted = useCallback((b: boolean) => {
    ensureAudio().muted = b;
  }, []);
  const setOutputVolume = useCallback((v: number) => {
    ensureAudio().volume = Math.max(0, Math.min(1, v));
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

export type VoiceSession = ReturnType<typeof useVoiceSession>;
