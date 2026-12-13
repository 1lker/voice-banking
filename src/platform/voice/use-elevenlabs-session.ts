'use client';

import { getMic } from './mic';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ConfirmationCard } from '../runtime/types';
import type {
  UseVoiceSessionOptions,
  VoiceSession,
  VoiceState,
  VoiceToolEvent,
  VoiceTranscriptItem
} from './use-voice-session';

/**
 * Voice session hook: browser <-> ElevenLabs Agents over WebRTC
 * (@elevenlabs/client). Same public shape as useVoiceSession so UIs can swap
 * providers. ElevenLabs runs ASR -> LLM -> TTS; every tool is a client tool
 * that we forward to POST /api/calls/:id/tool, so the policy engine decides.
 */

type ElConversation = {
  endSession(): Promise<void>;
  setMicMuted(m: boolean): void;
  setVolume(o: { volume: number }): void;
  sendUserMessage(t: string): void;
  sendContextualUpdate(t: string): void;
  getId(): string;
};

const CONNECT_TIMEOUT_MS = 20_000;

export function useElevenLabsSession(opts: UseVoiceSessionOptions): VoiceSession {
  const [state, setState] = useState<VoiceState>('idle');
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [callId, setCallId] = useState<string>();
  const [muted, setMutedState] = useState(false);
  const [agentSpeaking, setAgentSpeaking] = useState(false);
  const [userSpeaking, setUserSpeaking] = useState(false);
  const [transcript, setTranscript] = useState<VoiceTranscriptItem[]>([]);
  const [toolEvents, setToolEvents] = useState<VoiceToolEvent[]>([]);
  const [pendingConfirmation, setPending] = useState<ConfirmationCard | null>(null);

  const conv = useRef<ElConversation | null>(null);
  const callIdRef = useRef<string | undefined>(undefined);
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const endRequested = useRef(false);
  const greeted = useRef(false);
  /** After a hangup result: the closing line has started playing. */
  const spokeAfterEnd = useRef(false);
  const volume = useRef(1);
  const outMuted = useRef(false);
  const seq = useRef(0);
  /** Text we pushed with sendUserMessage (typed turns, corrections, greet): ElevenLabs echoes it back as a user message. */
  const sentByUs = useRef<string[]>([]);
  const lastUser = useRef<{ text: string; at: number } | null>(null);
  const sendAsUser = useCallback((text: string) => {
    sentByUs.current = [...sentByUs.current.slice(-9), text.trim()];
    conv.current?.sendUserMessage(text);
  }, []);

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

  const addTranscript = useCallback(
    (role: VoiceTranscriptItem['role'], text: string) => {
      if (!text.trim() || /^\[call connected\]$/i.test(text.trim())) return;
      const id = `el_${++seq.current}`;
      setTranscript((p) => [...p, { id, role, text, final: true }]);
      if (role !== 'system')
        void post('transcript', { role, text })
          .then((r: { correction?: string } | null) => {
            if (role === 'agent' && r?.correction && !endRequested.current)
              sendAsUser(r.correction);
          })
          .catch(() => {});
    },
    [post, sendAsUser]
  );

  const stop = useCallback(() => {
    const c = conv.current;
    conv.current = null;
    void c?.endSession().catch(() => {});
    setAgentSpeaking(false);
    setUserSpeaking(false);
    setPending(null);
    setState((s) => (s === 'idle' ? s : 'ended'));
    const id = callIdRef.current;
    // keepalive: the request survives the tab closing (see the pagehide effect below).
    if (id) void fetch(`/api/calls/${id}/end`, { method: 'POST', keepalive: true });
    // The agent's audio lives at ElevenLabs: the server fetches it as the call recording.
    let conversationId = '';
    try {
      conversationId = c?.getId() ?? '';
    } catch {}
    if (id && conversationId)
      void fetch('/api/elevenlabs/recording', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ callId: id, conversationId }),
        keepalive: true
      }).catch(() => {});
  }, []);

  // Closing or reloading the tab mid-call must still end the call, or it stays "live" forever.
  useEffect(() => {
    const onHide = () => stop();
    window.addEventListener('pagehide', onHide);
    return () => window.removeEventListener('pagehide', onHide);
  }, [stop]);

  const runTool = useCallback(
    async (name: string, args: unknown, toolCallId: string) => {
      setToolEvents((p) => [...p, { id: toolCallId, name, args }]);
      const result = (await post('tool', { name, args, toolCallId })) as Record<
        string,
        unknown
      > | null;
      const decision =
        result?.status === 'awaiting_confirmation'
          ? 'confirm'
          : result?.status === 'denied'
            ? 'deny'
            : result?.status === 'escalated' || name === 'human_handoff'
              ? 'escalate'
              : 'allow';
      setToolEvents((p) => p.map((e) => (e.id === toolCallId ? { ...e, result, decision } : e)));
      if (result?.status === 'awaiting_confirmation' && result.card)
        setPending(result.card as ConfirmationCard);
      if (name === 'confirm_pending_action' && result?.status !== 'awaiting_confirmation')
        setPending(null);
      if (name === 'end_call' || result?.hangup === true) {
        endRequested.current = true;
        // The AI leg is closing (handoff / ended): the caller can no longer start a new model turn.
        conv.current?.setMicMuted(true);
        // Hang up once the closing line has been spoken (see onModeChange). The line is produced after
        // this result returns and takes several seconds; a fixed 2.5 s cut it off or skipped it.
        spokeAfterEnd.current = false;
        setTimeout(() => {
          if (endRequested.current && optsRef.current.channel === 'web') stop();
        }, 15_000);
      }
      return JSON.stringify(result ?? { error: 'no result' });
    },
    [post, stop]
  );

  const greet = useCallback(
    (hint?: string) => {
      const c = conv.current;
      if (!c || greeted.current) return;
      greeted.current = true;
      if (hint) c.sendContextualUpdate(hint);
      sendAsUser('[call connected]');
    },
    [sendAsUser]
  );

  const start = useCallback(async () => {
    const o = optsRef.current;
    setError(undefined);
    setTranscript([]);
    setToolEvents([]);
    setPending(null);
    endRequested.current = false;
    greeted.current = false;
    setState('connecting');
    setNotice(undefined);
    try {
      // ElevenLabs needs the mic to run a voice session: check first and explain, instead of a raw error.
      const probe = await getMic({ echoCancellation: true });
      probe.stream?.getTracks().forEach((t) => t.stop());
      if (!probe.stream)
        throw new Error(
          `${probe.notice?.split(' You can keep going')[0]} ElevenLabs needs a microphone; to type instead, switch the voice model to Gemini Live or OpenAI Realtime.`
        );
      const r = await fetch('/api/elevenlabs/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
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

      const clientTools: Record<string, (p: unknown) => Promise<string>> = {};
      for (const name of data.tools as string[])
        clientTools[name] = (params) =>
          runTool(name, params ?? {}, `el_tool_${name}_${Date.now()}`);

      const { Conversation } = await import('@elevenlabs/client');
      const timer = setTimeout(() => {
        if (!conv.current) {
          setError(
            'Voice connection timed out. This network may block WebRTC; try another network.'
          );
          setState('error');
        }
      }, CONNECT_TIMEOUT_MS);
      const c = (await Conversation.startSession({
        conversationToken: data.token,
        connectionType: 'webrtc',
        overrides: data.overrides,
        clientTools,
        onConnect: () => {},
        onDisconnect: () => {
          if (conv.current) {
            conv.current = null;
            setState('ended');
          }
          setAgentSpeaking(false);
        },
        onError: (message: string) => {
          console.warn('[elevenlabs]', message);
          setError(String(message));
        },
        onModeChange: ({ mode }: { mode: 'speaking' | 'listening' }) => {
          setAgentSpeaking(mode === 'speaking');
          if (!endRequested.current) return;
          if (mode === 'speaking') spokeAfterEnd.current = true;
          else if (spokeAfterEnd.current)
            setTimeout(() => {
              if (optsRef.current.channel === 'web') stop();
            }, 600);
        },
        onVadScore: ({ vadScore }: { vadScore: number }) => setUserSpeaking(vadScore > 0.6),
        onMessage: (m: { message: string; role?: 'user' | 'agent'; source?: 'user' | 'ai' }) => {
          const role = m.role ?? (m.source === 'ai' ? 'agent' : 'user');
          if (role !== 'agent') {
            const t = (m.message ?? '').trim();
            // Our own typed turn, correction or greet coming back: already shown (or never shown).
            const i = sentByUs.current.indexOf(t);
            if (i >= 0) {
              sentByUs.current.splice(i, 1);
              return;
            }
            // The same final transcript delivered twice.
            const now = Date.now();
            if (lastUser.current && lastUser.current.text === t && now - lastUser.current.at < 5000)
              return;
            lastUser.current = { text: t, at: now };
          }
          addTranscript(role === 'agent' ? 'agent' : 'user', m.message);
        }
      } as never)) as unknown as ElConversation;
      clearTimeout(timer);
      conv.current = c;
      c.setVolume({ volume: outMuted.current ? 0 : volume.current });
      if (o.mode === 'ptt') c.setMicMuted(true);
      setState('live');
      if (o.autoGreet ?? o.channel === 'web') greet();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      stop();
      setState('error');
    }
  }, [runTool, addTranscript, greet, stop]);

  const pttDown = useCallback(() => {
    conv.current?.setMicMuted(false);
    setUserSpeaking(true);
  }, []);
  const pttUp = useCallback(() => {
    setUserSpeaking(false);
    setTimeout(() => conv.current?.setMicMuted(true), 250);
  }, []);

  const sendText = useCallback(
    (text: string) => {
      addTranscript('user', text);
      sendAsUser(text);
    },
    [addTranscript, sendAsUser]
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
      sendAsUser(
        `[Customer ${approved ? 'CONFIRMED' : 'DECLINED'} ${optsRef.current.channel === 'phone' ? 'via keypad or app' : 'on screen'} for ${card.id}] Result: ${JSON.stringify(result)}. Tell the customer the outcome briefly.`
      );
    },
    [pendingConfirmation, sendAsUser]
  );

  const setMuted = useCallback((b: boolean) => {
    if (optsRef.current.mode === 'hands-free') conv.current?.setMicMuted(b);
    setMutedState(b);
  }, []);
  const setOutputMuted = useCallback((b: boolean) => {
    outMuted.current = b;
    conv.current?.setVolume({ volume: b ? 0 : volume.current });
  }, []);
  const setOutputVolume = useCallback((v: number) => {
    volume.current = Math.max(0, Math.min(1, v));
    if (!outMuted.current) conv.current?.setVolume({ volume: volume.current });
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
    remoteStream: null,
    agentSpeaking,
    userSpeaking,
    transcript,
    toolEvents,
    pendingConfirmation,
    confirm
  } as VoiceSession;
}
