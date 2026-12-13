'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useVoiceSession } from '@/platform/voice/use-voice-session';
import type { CallLang, CallPhase } from '../lib/types';
import {
  haptic,
  playDtmf,
  playHangup,
  startHoldTone,
  startRingback,
  unlockAudio
} from '../lib/tones';

export type FailReason = 'mic' | 'network' | null;
export type EndReason = 'local' | 'remote' | 'dropped';

// Minimum ringing before "pickup", so the call never connects unnaturally fast.
const MIN_RING_MS = 2600;
const EARPIECE_VOLUME = 0.55;
const DTMF_FLUSH_MS = 900;

export function usePhoneCall({
  lang,
  region,
  customerId
}: {
  lang: CallLang;
  region: 'tr' | 'us';
  /** Caller ID: the demo customer the bank "recognises" from the number. */
  customerId?: string;
}) {
  const voice = useVoiceSession({ mode: 'hands-free', lang, channel: 'phone', customerId });
  const out = voice;
  // The voice hook returns a fresh object each render; effects read it via a ref.
  const outRef = useRef(out);

  const [phase, setPhase] = useState<CallPhase>('idle');
  const [failReason, setFailReason] = useState<FailReason>(null);
  const [endReason, setEndReason] = useState<EndReason>('local');
  const [connectedAt, setConnectedAt] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [speaker, setSpeaker] = useState(false);
  const [onHold, setOnHold] = useState(false);
  const [dialed, setDialed] = useState('');

  const stopRing = useRef<() => void>(() => {});
  const stopHold = useRef<() => void>(() => {});
  const dialStartedAt = useRef(0);
  const wakeLock = useRef<WakeLockSentinel | null>(null);
  const dtmfBuf = useRef('');
  const dtmfTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seenTools = useRef(new Set<string>());
  const phaseRef = useRef(phase);
  useEffect(() => {
    outRef.current = out;
    phaseRef.current = phase;
  });

  const teardown = useCallback(() => {
    stopRing.current();
    stopHold.current();
    if (dtmfTimer.current) clearTimeout(dtmfTimer.current);
    wakeLock.current?.release().catch(() => {});
    wakeLock.current = null;
  }, []);

  const dial = useCallback(async () => {
    unlockAudio(); // inside the tap gesture, required on iOS
    haptic(12);
    setFailReason(null);
    setEndReason('local');
    setElapsed(0);
    setConnectedAt(null);
    setDialed('');
    setOnHold(false);
    setSpeaker(false);
    seenTools.current.clear();
    setPhase('dialing');
    dialStartedAt.current = Date.now();
    stopRing.current = startRingback(region);
    try {
      wakeLock.current = (await navigator.wakeLock?.request('screen')) ?? null;
    } catch {}
    out.setOutputMuted(true); // nothing should leak through while it rings
    await voice.start();
  }, [region, voice, out]);

  const hangup = useCallback(
    (reason: EndReason = 'local') => {
      if (phaseRef.current !== 'dialing' && phaseRef.current !== 'connected') return;
      teardown();
      voice.stop();
      playHangup();
      haptic([20, 40, 20]);
      setEndReason(reason);
      setPhase('ended');
    },
    [teardown, voice]
  );

  // Dialing -> connected once the session is live and the ring felt natural.
  useEffect(() => {
    if (phase !== 'dialing') return;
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
    const wait = Math.max(0, MIN_RING_MS - (Date.now() - dialStartedAt.current));
    const t = setTimeout(() => {
      const o = outRef.current;
      stopRing.current();
      o.setOutputVolume(EARPIECE_VOLUME);
      o.setOutputMuted(false);
      // Agent's answering line, at pickup so it isn't lost under the ringback.
      o.greet();
      haptic(30);
      setConnectedAt(Date.now());
      setPhase('connected');
    }, wait);
    return () => clearTimeout(t);
  }, [phase, voice.state, voice.error, teardown]);

  // Line dropped by the network/server while talking.
  useEffect(() => {
    if (phase === 'connected' && (voice.state === 'ended' || voice.state === 'error'))
      hangup('dropped');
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

  // Call timer.
  useEffect(() => {
    if (phase !== 'connected' || !connectedAt) return;
    const tick = () => setElapsed(Math.floor((Date.now() - connectedAt) / 1000));
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [phase, connectedAt]);

  // Re-acquire the wake lock when the tab returns to the foreground.
  useEffect(() => {
    const onVis = async () => {
      if (
        document.visibilityState === 'visible' &&
        phaseRef.current === 'connected' &&
        !wakeLock.current
      ) {
        try {
          wakeLock.current = (await navigator.wakeLock?.request('screen')) ?? null;
        } catch {}
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  useEffect(() => () => teardown(), [teardown]);

  const toggleMute = useCallback(() => {
    haptic();
    voice.setMuted(!voice.muted);
  }, [voice]);

  const toggleSpeaker = useCallback(() => {
    haptic();
    setSpeaker((s) => {
      out.setOutputVolume(s ? EARPIECE_VOLUME : 1);
      return !s;
    });
  }, [out]);

  const toggleHold = useCallback(() => {
    haptic();
    setOnHold((h) => {
      const next = !h;
      out.setOutputMuted(next);
      if (next) {
        voice.setMuted(true);
        stopHold.current = startHoldTone();
      } else {
        stopHold.current();
        voice.setMuted(false);
      }
      return next;
    });
  }, [out, voice]);

  const pressKey = useCallback(
    (key: string) => {
      haptic(6);
      playDtmf(key);
      setDialed((d) => (d + key).slice(-24));
      dtmfBuf.current += key;
      if (dtmfTimer.current) clearTimeout(dtmfTimer.current);
      dtmfTimer.current = setTimeout(() => {
        const digits = dtmfBuf.current;
        dtmfBuf.current = '';
        if (digits) voice.sendText(`[DTMF: ${digits}]`);
      }, DTMF_FLUSH_MS);
    },
    [voice]
  );

  return {
    phase,
    failReason,
    endReason,
    elapsed,
    muted: voice.muted,
    speaker,
    onHold,
    dialed,
    remoteStream: voice.remoteStream,
    agentSpeaking: voice.agentSpeaking,
    transcript: voice.transcript,
    pendingConfirmation: voice.pendingConfirmation,
    confirm: voice.confirm,
    dial,
    hangup,
    reset: () => setPhase('idle'),
    toggleMute,
    toggleSpeaker,
    toggleHold,
    pressKey
  };
}

export type PhoneCall = ReturnType<typeof usePhoneCall>;
