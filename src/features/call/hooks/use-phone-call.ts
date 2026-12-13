'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAgentSession, type VoiceProvider } from '@/platform/voice/use-agent-session';
import type { CallLang, CallPhase } from '../lib/types';
import {
  haptic,
  playDtmf,
  playHangup,
  setAudioSession,
  startHoldTone,
  startRingback,
  startRingtone,
  unlockAudio
} from '../lib/tones';

export type FailReason = 'mic' | 'network' | null;
export type EndReason = 'local' | 'remote' | 'dropped';

// Minimum ringing before "pickup", so an outgoing call never connects unnaturally fast.
const MIN_RING_MS = 2600;
// How long "Call ended" stays on the in-call screen before the summary, as on a phone.
const ENDING_MS = 1500;
const EARPIECE_VOLUME = 0.55;
const DTMF_FLUSH_MS = 900;

export function usePhoneCall({
  lang,
  region,
  customerId,
  outboundHint,
  outboundId,
  bankId,
  provider = 'openai-realtime'
}: {
  /** The bank this call is with; sent per call so the global active bank never changes. */
  bankId?: string;
  lang: CallLang;
  region: 'tr' | 'us';
  /** Caller ID: the demo customer the bank "recognises" from the number. */
  customerId?: string;
  /** Opening-line instructions when the bank calls the customer. */
  outboundHint?: string;
  /** Outbound collections job this incoming call belongs to (placed from the console). */
  outboundId?: string;
  /** Voice provider; OpenAI Realtime unless the pack or ?provider= says otherwise. */
  provider?: VoiceProvider;
}) {
  const voice = useAgentSession({
    mode: 'hands-free',
    lang,
    channel: 'phone',
    customerId,
    outboundId,
    bankId,
    provider
  });
  // The voice hook returns a fresh object each render; effects read it via a ref.
  const voiceRef = useRef(voice);

  const [phase, setPhase] = useState<CallPhase>('idle');
  const [direction, setDirection] = useState<'outgoing' | 'incoming'>('outgoing');
  const [failReason, setFailReason] = useState<FailReason>(null);
  const [endReason, setEndReason] = useState<EndReason>('local');
  const [connectedAt, setConnectedAt] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [speaker, setSpeaker] = useState(false);
  const [onHold, setOnHold] = useState(false);
  const [dialed, setDialed] = useState('');

  const stopRing = useRef<() => void>(() => {});
  const stopHold = useRef<() => void>(() => {});
  const ringStartedAt = useRef(0);
  const wakeLock = useRef<WakeLockSentinel | null>(null);
  const dtmfBuf = useRef('');
  const dtmfTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const vibrateTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const seenTools = useRef(new Set<string>());
  const phaseRef = useRef(phase);
  const directionRef = useRef(direction);
  useEffect(() => {
    voiceRef.current = voice;
    phaseRef.current = phase;
    directionRef.current = direction;
  });

  const teardown = useCallback(() => {
    stopRing.current();
    stopHold.current();
    if (dtmfTimer.current) clearTimeout(dtmfTimer.current);
    if (vibrateTimer.current) clearInterval(vibrateTimer.current);
    wakeLock.current?.release().catch(() => {});
    wakeLock.current = null;
    setAudioSession('auto');
  }, []);

  const resetCallState = () => {
    setFailReason(null);
    setEndReason('local');
    setElapsed(0);
    setConnectedAt(null);
    setDialed('');
    setOnHold(false);
    setSpeaker(false);
    seenTools.current.clear();
  };

  /** Opens the line. Must run inside the user's tap (iOS audio + mic rules). */
  const openLine = useCallback(() => {
    unlockAudio();
    setAudioSession('play-and-record');
    // Start the session first, synchronously in the gesture; the rest can wait.
    void voiceRef.current.start();
    navigator.wakeLock
      ?.request('screen')
      .then((l) => (wakeLock.current = l))
      .catch(() => {});
  }, []);

  /** Outgoing: the tester taps the green button. */
  const dial = useCallback(() => {
    haptic(12);
    resetCallState();
    setDirection('outgoing');
    openLine();
    setPhase('dialing');
    ringStartedAt.current = Date.now();
    stopRing.current = startRingback(region);
  }, [region, openLine]);

  /** Incoming: the bank calls the tester. Rings until answered or declined. */
  const ringIncoming = useCallback(() => {
    unlockAudio(); // the tap that scheduled the call unlocks audio for the ringtone
    resetCallState();
    setDirection('incoming');
    setPhase('incoming');
    stopRing.current = startRingtone();
    haptic([400, 200, 400]);
    vibrateTimer.current = setInterval(() => haptic([400, 200, 400]), 2400);
  }, []);

  const answer = useCallback(() => {
    if (phaseRef.current !== 'incoming') return;
    teardown();
    haptic(20);
    openLine();
    ringStartedAt.current = 0;
    setPhase('answering');
  }, [teardown, openLine]);

  const decline = useCallback(
    (reason: 'declined' | 'no_answer' = 'declined') => {
      if (phaseRef.current !== 'incoming') return;
      teardown();
      haptic(10);
      setPhase('idle');
      // The bank logs it as NO_ANSWER in the core.
      if (outboundId)
        void fetch(`/api/collections/jobs/${outboundId}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: reason })
        }).catch(() => {});
    },
    [teardown, outboundId]
  );

  const hangup = useCallback(
    (reason: EndReason = 'local') => {
      const p = phaseRef.current;
      if (p !== 'dialing' && p !== 'answering' && p !== 'connected') return;
      teardown();
      voiceRef.current.stop();
      playHangup();
      haptic([20, 40, 20]);
      setEndReason(reason);
      setPhase('ending');
    },
    [teardown]
  );

  // "Call ended" lingers on the call screen, then the summary.
  useEffect(() => {
    if (phase !== 'ending') return;
    const t = setTimeout(() => setPhase('ended'), ENDING_MS);
    return () => clearTimeout(t);
  }, [phase]);

  // Ringing/answering -> connected once the session is live.
  useEffect(() => {
    if (phase !== 'dialing' && phase !== 'answering') return;
    if (voice.state === 'error') {
      // A short beat before "Call failed", like a real network rejection.
      const msg = (voice.error ?? '').toString();
      const f = setTimeout(() => {
        teardown();
        setFailReason(/NotAllowed|Permission|denied/i.test(msg) ? 'mic' : 'network');
        setPhase('failed');
      }, 900);
      return () => clearTimeout(f);
    }
    if (voice.state !== 'live') return;
    const wait =
      phase === 'dialing' ? Math.max(0, MIN_RING_MS - (Date.now() - ringStartedAt.current)) : 250;
    const t = setTimeout(() => {
      const v = voiceRef.current;
      stopRing.current();
      v.setOutputVolume(EARPIECE_VOLUME);
      v.setOutputMuted(false);
      // Opening line at pickup, so it isn't lost under the ringback.
      v.greet(directionRef.current === 'incoming' ? outboundHint : undefined);
      haptic(30);
      setConnectedAt(Date.now());
      setPhase('connected');
    }, wait);
    return () => clearTimeout(t);
  }, [phase, voice.state, voice.error, teardown, outboundHint]);

  // Line dropped by the network/server while talking.
  useEffect(() => {
    if (phase !== 'connected' || (voice.state !== 'ended' && voice.state !== 'error')) return;
    const t = setTimeout(() => hangup('dropped'), 0);
    return () => clearTimeout(t);
  }, [phase, voice.state, hangup]);

  // The agent hangs up after saying goodbye.
  useEffect(() => {
    if (phase !== 'connected') return;
    const t = voice.toolEvents.find((e) => e.name === 'end_call' && !seenTools.current.has(e.id));
    if (!t) return;
    seenTools.current.add(t.id);
    const id = setTimeout(() => hangup('remote'), 1100);
    return () => clearTimeout(id);
  }, [phase, voice.toolEvents, hangup]);

  // Handoff (or a conduct hang-up): the platform ended the AI leg; hang up once the closing line has played.
  const hangupSeen = useRef<number | null>(null);
  useEffect(() => {
    if (phase !== 'connected') {
      hangupSeen.current = null;
      return;
    }
    const h = voice.toolEvents.find(
      (e) =>
        (e.result as { hangup?: boolean } | undefined)?.hangup === true && e.name !== 'end_call'
    );
    if (!h || seenTools.current.has(h.id)) return;
    hangupSeen.current ??= Date.now();
    const since = Date.now() - hangupSeen.current;
    const wait = voice.agentSpeaking ? 10_000 - since : Math.max(0, 2500 - since);
    const id = setTimeout(
      () => {
        seenTools.current.add(h.id);
        hangup('remote');
      },
      Math.max(0, wait) + 900
    );
    return () => clearTimeout(id);
  }, [phase, voice.toolEvents, voice.agentSpeaking, hangup]);

  // Call timer.
  useEffect(() => {
    if (phase !== 'connected' || !connectedAt) return;
    const tick = () => setElapsed(Math.floor((Date.now() - connectedAt) / 1000));
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [phase, connectedAt]);

  // Re-acquire the wake lock when the tab returns to the foreground.
  useEffect(() => {
    const onVis = () => {
      if (
        document.visibilityState === 'visible' &&
        phaseRef.current === 'connected' &&
        !wakeLock.current
      ) {
        navigator.wakeLock
          ?.request('screen')
          .then((l) => (wakeLock.current = l))
          .catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  useEffect(() => () => teardown(), [teardown]);

  const toggleMute = useCallback(() => {
    haptic();
    voiceRef.current.setMuted(!voiceRef.current.muted);
  }, []);

  const toggleSpeaker = useCallback(() => {
    haptic();
    setSpeaker((s) => {
      voiceRef.current.setOutputVolume(s ? EARPIECE_VOLUME : 1);
      return !s;
    });
  }, []);

  const toggleHold = useCallback(() => {
    haptic();
    setOnHold((h) => {
      const next = !h;
      const v = voiceRef.current;
      v.setOutputMuted(next);
      if (next) {
        v.setMuted(true);
        stopHold.current = startHoldTone();
      } else {
        stopHold.current();
        v.setMuted(false);
      }
      return next;
    });
  }, []);

  const pressKey = useCallback((key: string) => {
    haptic(6);
    playDtmf(key);
    setDialed((d) => (d + key).slice(-24));
    // While an action awaits approval, 1 approves and 2 declines, IVR style.
    const v = voiceRef.current;
    if (v.pendingConfirmation && (key === '1' || key === '2')) {
      void v.confirm(key === '1');
      return;
    }
    dtmfBuf.current += key;
    if (dtmfTimer.current) clearTimeout(dtmfTimer.current);
    dtmfTimer.current = setTimeout(() => {
      const digits = dtmfBuf.current;
      dtmfBuf.current = '';
      if (digits) voiceRef.current.sendText(`[DTMF: ${digits}]`);
    }, DTMF_FLUSH_MS);
  }, []);

  return {
    phase,
    direction,
    failReason,
    endReason,
    elapsed: phase === 'connected' || phase === 'ending' || phase === 'ended' ? elapsed : 0,
    muted: voice.muted,
    speaker,
    onHold,
    dialed,
    remoteStream: voice.remoteStream,
    agentSpeaking: voice.agentSpeaking,
    userSpeaking: voice.userSpeaking,
    transcript: voice.transcript,
    pendingConfirmation: voice.pendingConfirmation,
    confirm: voice.confirm,
    dial,
    ringIncoming,
    answer,
    decline,
    hangup,
    reset: () => setPhase('idle'),
    toggleMute,
    toggleSpeaker,
    toggleHold,
    pressKey
  };
}

export type PhoneCall = ReturnType<typeof usePhoneCall>;
