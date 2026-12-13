/**
 * Telephony tones synthesised with WebAudio, so the call sounds like a real
 * network call: ringback while dialing, DTMF on the keypad, end-of-call beeps.
 * Cadences follow the national standards of each demo market.
 */
type Region = 'tr' | 'us';

const RINGBACK: Record<Region, { freqs: number[]; on: number; off: number }> = {
  // Türkiye: 450 Hz, 2 s on / 4 s off
  tr: { freqs: [450], on: 2, off: 4 },
  // North America: 440 + 480 Hz, 2 s on / 4 s off
  us: { freqs: [440, 480], on: 2, off: 4 }
};

const DTMF: Record<string, [number, number]> = {
  '1': [697, 1209],
  '2': [697, 1336],
  '3': [697, 1477],
  '4': [770, 1209],
  '5': [770, 1336],
  '6': [770, 1477],
  '7': [852, 1209],
  '8': [852, 1336],
  '9': [852, 1477],
  '*': [941, 1209],
  '0': [941, 1336],
  '#': [941, 1477]
};

let ctx: AudioContext | null = null;

/** Must be called from a user gesture (the call button) on iOS. */
export function unlockAudio() {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const AC =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

export function getAudioContext() {
  return ctx;
}

function tone(freqs: number[], start: number, dur: number, gain = 0.12) {
  if (!ctx) return [];
  const g = ctx.createGain();
  g.connect(ctx.destination);
  // Short ramps avoid clicks.
  g.gain.setValueAtTime(0, start);
  g.gain.linearRampToValueAtTime(gain, start + 0.015);
  g.gain.setValueAtTime(gain, start + dur - 0.015);
  g.gain.linearRampToValueAtTime(0, start + dur);
  return freqs.map((f) => {
    const o = ctx!.createOscillator();
    o.frequency.value = f;
    o.connect(g);
    o.start(start);
    o.stop(start + dur);
    return o;
  });
}

/** Starts ringback; returns a stop function. */
export function startRingback(region: Region): () => void {
  if (!ctx) return () => {};
  const { freqs, on, off } = RINGBACK[region];
  const oscs: OscillatorNode[] = [];
  const t0 = ctx.currentTime + 0.35; // small "network" delay before first ring
  for (let i = 0; i < 10; i++) oscs.push(...tone(freqs, t0 + i * (on + off), on, 0.09));
  return () =>
    oscs.forEach((o) => {
      try {
        o.stop();
      } catch {}
    });
}

export function playDtmf(key: string) {
  const f = DTMF[key];
  if (!f || !ctx) return;
  tone(f, ctx.currentTime, 0.14, 0.1);
}

/** Three short descending beeps when the line drops. */
export function playHangup() {
  if (!ctx) return;
  const t = ctx.currentTime + 0.05;
  [480, 420, 360].forEach((f, i) => tone([f], t + i * 0.22, 0.16, 0.08));
}

/** Soft double-beep every few seconds while on hold. */
export function startHoldTone(): () => void {
  if (!ctx) return () => {};
  const oscs: OscillatorNode[] = [];
  const t0 = ctx.currentTime + 0.2;
  for (let i = 0; i < 40; i++) {
    oscs.push(
      ...tone([620], t0 + i * 4, 0.12, 0.04),
      ...tone([620], t0 + i * 4 + 0.25, 0.12, 0.04)
    );
  }
  return () =>
    oscs.forEach((o) => {
      try {
        o.stop();
      } catch {}
    });
}

export function haptic(pattern: number | number[] = 8) {
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate?.(pattern);
}
