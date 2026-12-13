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

/**
 * Original incoming-call ringtone: a soft rising four-note figure, repeated.
 * Returns a stop function.
 */
export function startRingtone(): () => void {
  if (!ctx) return () => {};
  const c = ctx;
  const notes = [659.25, 783.99, 987.77, 1318.51]; // E5 G5 B5 E6
  const oscs: OscillatorNode[] = [];
  const t0 = c.currentTime + 0.1;
  for (let rep = 0; rep < 20; rep++) {
    notes.forEach((f, i) => {
      const start = t0 + rep * 2.4 + i * 0.16;
      const g = c.createGain();
      g.connect(c.destination);
      g.gain.setValueAtTime(0, start);
      g.gain.linearRampToValueAtTime(0.16, start + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.9);
      // Sine plus a quiet octave gives a soft, bell-like timbre.
      [f, f * 2].forEach((freq, k) => {
        const o = c.createOscillator();
        o.frequency.value = freq;
        const og = c.createGain();
        og.gain.value = k === 0 ? 1 : 0.18;
        o.connect(og).connect(g);
        o.start(start);
        o.stop(start + 0.95);
        oscs.push(o);
      });
    });
  }
  return () =>
    oscs.forEach((o) => {
      try {
        o.stop();
      } catch {}
    });
}

/**
 * iOS Safari: tell the OS this page records and plays, so call audio uses the
 * voice-call route and isn't ducked like media. No-op elsewhere.
 */
export function setAudioSession(type: 'play-and-record' | 'playback' | 'auto') {
  const nav = navigator as Navigator & { audioSession?: { type: string } };
  if (nav.audioSession) nav.audioSession.type = type;
}

let hapticLabel: HTMLLabelElement | null = null;

/**
 * Haptic tick. Android uses the Vibration API. iOS Safari has none, but since
 * iOS 18 toggling a native switch control gives a system haptic, so we click a
 * hidden one.
 */
export function haptic(pattern: number | number[] = 8) {
  if (typeof navigator === 'undefined') return;
  if ('vibrate' in navigator && typeof navigator.vibrate === 'function') {
    navigator.vibrate(pattern);
    return;
  }
  if (!hapticLabel) {
    hapticLabel = document.createElement('label');
    hapticLabel.ariaHidden = 'true';
    hapticLabel.style.cssText =
      'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    input.tabIndex = -1;
    hapticLabel.append(input);
    document.body.append(hapticLabel);
  }
  const pulses = Array.isArray(pattern) ? Math.ceil(pattern.length / 2) : 1;
  for (let i = 0; i < pulses; i++) setTimeout(() => hapticLabel?.click(), i * 120);
}

export function isIOS() {
  if (typeof navigator === 'undefined') return false;
  return (
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

export function isStandalone() {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}
