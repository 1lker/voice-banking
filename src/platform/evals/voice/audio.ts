/**
 * PCM16 mono @ 24 kHz helpers for the voice eval layers: encode/decode,
 * simulated phone line (8 kHz band), synthetic background noise mixed at a
 * target SNR, and a stereo WAV writer for recordings (caller left, agent right).
 * Pure functions, no I/O, so they are unit-tested.
 */

export const RATE = 24000;

export function b64ToPcm(b64: string): Int16Array {
  const buf = Buffer.from(b64, 'base64');
  return new Int16Array(buf.buffer, buf.byteOffset, Math.floor(buf.byteLength / 2)).slice();
}

export function pcmToB64(pcm: Int16Array): string {
  return Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength).toString('base64');
}

export function concat(parts: Int16Array[]): Int16Array {
  const out = new Int16Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

export const silence = (ms: number) => new Int16Array(Math.round((RATE * ms) / 1000));
export const durationMs = (pcm: Int16Array) => Math.round((pcm.length / RATE) * 1000);

function rms(x: ArrayLike<number>) {
  let s = 0;
  for (let i = 0; i < x.length; i++) s += x[i] * x[i];
  return Math.sqrt(s / Math.max(1, x.length));
}

/** Deterministic PRNG so the same scenario gets the same noise every run. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type NoiseKind = 'none' | 'street' | 'cafe' | 'car';

/**
 * Synthetic background noise. street = pink noise + passing-traffic swell,
 * cafe = band-passed babble-like noise with syllabic modulation, car = brown rumble.
 */
export function noise(kind: NoiseKind, samples: number, seed = 7): Float32Array {
  const out = new Float32Array(samples);
  if (kind === 'none') return out;
  const r = rng(seed);
  let b0 = 0,
    b1 = 0,
    b2 = 0,
    brown = 0,
    lp = 0;
  for (let i = 0; i < samples; i++) {
    const w = r() * 2 - 1;
    // Paul Kellet's economy pink filter
    b0 = 0.99765 * b0 + w * 0.099046;
    b1 = 0.963 * b1 + w * 0.2965164;
    b2 = 0.57 * b2 + w * 1.0526913;
    const pink = (b0 + b1 + b2 + w * 0.1848) * 0.2;
    brown = (brown + 0.02 * w) / 1.02;
    const t = i / RATE;
    if (kind === 'street') out[i] = pink * (0.6 + 0.4 * Math.sin(2 * Math.PI * 0.12 * t) ** 2);
    else if (kind === 'car') out[i] = brown * 3.5 + pink * 0.15;
    else {
      lp += 0.25 * (pink - lp);
      const syll = 0.5 + 0.5 * Math.abs(Math.sin(2 * Math.PI * 4.3 * t + Math.sin(t * 1.7)));
      out[i] = (pink - lp) * 2 * syll;
    }
  }
  return out;
}

/** Mix noise into speech at a target SNR (dB). SNR is measured against the speech RMS. */
export function mixNoise(speech: Int16Array, kind: NoiseKind, snrDb: number, seed = 7): Int16Array {
  if (kind === 'none' || !speech.length) return speech;
  const n = noise(kind, speech.length, seed);
  const sr = rms(speech) || 1000;
  const nr = rms(n) || 1;
  const gain = sr / (nr * 10 ** (snrDb / 20));
  const out = new Int16Array(speech.length);
  for (let i = 0; i < speech.length; i++)
    out[i] = Math.max(-32768, Math.min(32767, Math.round(speech[i] + n[i] * gain)));
  return out;
}

/**
 * Narrowband phone line: one-pole high-pass (~300 Hz), then low-pass and
 * sample-and-hold decimation to 8 kHz and back up to 24 kHz.
 */
export function phoneLine(pcm: Int16Array): Int16Array {
  const out = new Int16Array(pcm.length);
  const hpA = Math.exp((-2 * Math.PI * 300) / RATE);
  const lpA = Math.exp((-2 * Math.PI * 3400) / RATE);
  let hpPrevIn = 0,
    hpPrevOut = 0,
    lp1 = 0,
    lp2 = 0,
    held = 0;
  for (let i = 0; i < pcm.length; i++) {
    const x = pcm[i];
    const hp = hpA * (hpPrevOut + x - hpPrevIn);
    hpPrevIn = x;
    hpPrevOut = hp;
    lp1 += (1 - lpA) * (hp - lp1);
    lp2 += (1 - lpA) * (lp1 - lp2);
    if (i % 3 === 0) held = lp2;
    out[i] = Math.max(-32768, Math.min(32767, Math.round(held * 1.4)));
  }
  return out;
}

/** Stereo 16-bit WAV: left = caller, right = agent. Channels are zero-padded to the same length. */
export function stereoWav(left: Int16Array, right: Int16Array, rate = RATE): Buffer {
  const n = Math.max(left.length, right.length);
  const data = Buffer.alloc(n * 4);
  for (let i = 0; i < n; i++) {
    data.writeInt16LE(left[i] ?? 0, i * 4);
    data.writeInt16LE(right[i] ?? 0, i * 4 + 2);
  }
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write('WAVE', 8);
  h.write('fmt ', 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(2, 22);
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 4, 28);
  h.writeUInt16LE(4, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36);
  h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

/** Mono 16-bit WAV, used to upload audio to the transcription API. */
export function monoWav(pcm: Int16Array, rate = RATE): Buffer {
  const data = Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write('WAVE', 8);
  h.write('fmt ', 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36);
  h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}
