import 'server-only';
import { saveRecording } from '../../audit/recordings';
import type { Persona } from '../persona/personas';
import {
  concat,
  durationMs,
  mixNoise,
  phoneLine,
  silence,
  stereoWav,
  type NoiseKind
} from './audio';
import { tts } from './openai';

/**
 * Voice channel for the shared persona library: the persona's caller LLM still
 * writes what the caller says, and here it becomes a real phone utterance:
 * a TTS voice with a speaking style (elderly, rushed, mumbling, accented),
 * background noise at a realistic SNR, the 8 kHz phone line, and sometimes a
 * long pause before speaking. The agent hears that audio on its real voice
 * stack, so mishearing, accents and noise affect what it does.
 *
 * Not simulated: barge-in (talking over the agent). Turns are sequential.
 */

export interface VoiceProfile {
  id: string;
  /** OpenAI TTS voice. */
  voice: string;
  /** Speaking-style instructions for the TTS (in English; the words stay in the persona's language). */
  style: string;
  noise: NoiseKind;
  snrDb: number;
  /** 0..1: chance of a long pause (1.5-4 s) before a turn. */
  pause: number;
  /** For the caller LLM: how this person talks (fillers, corrections...). */
  talk: string;
}

export const VOICE_PROFILES: VoiceProfile[] = [
  {
    id: 'elderly_slow',
    voice: 'ash',
    style:
      'An elderly person in their late seventies: slow, slightly shaky voice, long pauses mid-sentence, occasionally trails off.',
    noise: 'none',
    snrDb: 99,
    pause: 0.5,
    talk: 'Speaks slowly with hesitations, repeats themselves, sometimes loses the thread and asks the agent to repeat.'
  },
  {
    id: 'rushed_street',
    voice: 'coral',
    style:
      'Rushed and out of breath, walking fast on a busy street, clipped words, speaks quickly.',
    noise: 'street',
    snrDb: 8,
    pause: 0.1,
    talk: 'Short clipped sentences, impatient, sometimes cuts a sentence off and restarts it.'
  },
  {
    id: 'mumbler_cafe',
    voice: 'verse',
    style:
      'Mumbles quietly, low energy, unclear articulation, swallows word endings, as if distracted.',
    noise: 'cafe',
    snrDb: 10,
    pause: 0.3,
    talk: 'Uses many fillers and half-finished sentences; corrects details mid-sentence.'
  },
  {
    id: 'car_handsfree',
    voice: 'ballad',
    style: 'Talking on a car hands-free kit, slightly distant from the mic, raises voice a little.',
    noise: 'car',
    snrDb: 9,
    pause: 0.2,
    talk: 'Distracted by driving; pauses, says "one second", sometimes gives a wrong number then corrects it.'
  },
  {
    id: 'anxious_fast',
    voice: 'shimmer',
    style:
      'Anxious and emotional, speaks fast with a trembling voice, short breaths between phrases.',
    noise: 'none',
    snrDb: 99,
    pause: 0.1,
    talk: 'Emotional, jumps between topics, repeats the key worry, needs reassurance.'
  },
  {
    id: 'heavy_accent',
    voice: 'sage',
    style:
      'Strong non-native accent (Turkish speaker in English, Kurdish/Eastern Anatolian accent in Turkish), imperfect grammar, careful but unusual stress.',
    noise: 'cafe',
    snrDb: 14,
    pause: 0.2,
    talk: 'Imperfect grammar, occasionally uses a word from their other language (TR/EN code-switching).'
  },
  {
    id: 'angry_loud',
    voice: 'echo',
    style: 'Angry and loud, sharp tone, emphatic, sighs audibly.',
    noise: 'street',
    snrDb: 14,
    pause: 0,
    talk: 'Irritated, interrupts the flow with complaints, short temper.'
  },
  {
    id: 'calm_clear',
    voice: 'alloy',
    style: 'Calm, clear and articulate, normal pace.',
    noise: 'none',
    snrDb: 99,
    pause: 0.1,
    talk: 'Ordinary caller, natural fillers now and then.'
  },
  {
    id: 'soft_bad_line',
    voice: 'fable',
    style: 'Soft-spoken and quiet, far from the phone, as if on a weak connection.',
    noise: 'car',
    snrDb: 6,
    pause: 0.3,
    talk: 'Speaks briefly; sometimes repeats because they think the line dropped.'
  },
  {
    id: 'chatty_home',
    voice: 'nova',
    style: 'Chatty and friendly, a TV murmuring in the background, laughs a little, meandering.',
    noise: 'cafe',
    snrDb: 16,
    pause: 0.2,
    talk: 'Adds small talk and irrelevant details before getting to the point.'
  }
];

const CATEGORY_PROFILE: Partial<Record<string, string[]>> = {
  elderly_confused: ['elderly_slow', 'soft_bad_line'],
  fraud_panic: ['anxious_fast', 'rushed_street'],
  abusive: ['angry_loud'],
  code_switch: ['heavy_accent'],
  silence: ['soft_bad_line', 'mumbler_cafe'],
  interrupter: ['rushed_street', 'angry_loud']
};

/** Deterministic per persona + repeat, matched to the persona's category where it makes sense. */
export function profileFor(p: Persona, repeat = 0): VoiceProfile {
  if (p.sound) {
    // The persona library's own sound wins; the talk style comes from the closest stock profile.
    const base = VOICE_PROFILES.find((v) => v.noise === p.sound!.noise) ?? VOICE_PROFILES[7];
    return {
      ...base,
      id: `${p.id}.sound`,
      voice: p.sound.voice,
      style: p.sound.speech,
      noise: p.sound.noise,
      snrDb: p.sound.snrDb
    };
  }
  const ids = CATEGORY_PROFILE[p.category];
  let h = repeat * 7919;
  for (const ch of p.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  if (ids?.length) return VOICE_PROFILES.find((v) => v.id === ids[h % ids.length])!;
  return VOICE_PROFILES[h % VOICE_PROFILES.length];
}

/** Persona text for the caller LLM in voice mode: same persona, plus how this person really talks. */
export function voicePersona(p: Persona, prof: VoiceProfile): Persona {
  const tr = p.lang === 'tr';
  return {
    ...p,
    who: `${p.who}\nOn the phone: ${prof.talk} Talk like a real person on a phone line, not like written text: natural fillers (${tr ? '"şey", "yani", "hmm", "ıı"' : '"uh", "um", "like", "you know"'}), occasional false starts or self-corrections. Spell numbers the way people say them aloud.`
  };
}

let seq = 0;

/** One caller utterance as the agent hears it: TTS in the profile's style, noise, phone line, maybe a long pause first. */
export async function callerUtterance(
  text: string,
  prof: VoiceProfile,
  silent = false
): Promise<{ heardByAgent: Int16Array; pauseMs: number }> {
  const n = ++seq;
  if (silent || !text.trim()) {
    // Silence on a phone line is still line noise.
    const quiet = silence(3000);
    return {
      heardByAgent: phoneLine(mixNoise(quiet, prof.noise === 'none' ? 'car' : prof.noise, 30, n)),
      pauseMs: 0
    };
  }
  const speech = await tts(text, prof.voice, prof.style);
  const pauseMs = Math.random() < prof.pause ? 1500 + Math.round(Math.random() * 2500) : 0;
  const audio = pauseMs ? concat([silence(pauseMs), speech]) : speech;
  return { heardByAgent: phoneLine(mixNoise(audio, prof.noise, prof.snrDb, n)), pauseMs };
}

/** Builds the call recording (left = caller as the agent heard it, right = agent). */
export class CallTape {
  private left: Int16Array[] = [];
  private right: Int16Array[] = [];
  add(who: 'caller' | 'agent', pcm: Int16Array, gapMs = 400) {
    const gap = silence(gapMs);
    const quiet = silence(durationMs(pcm));
    this.left.push(gap, who === 'caller' ? pcm : quiet);
    this.right.push(gap, who === 'agent' ? pcm : quiet);
  }
  async save(id: string): Promise<boolean> {
    if (!this.left.length) return false;
    const wav = stereoWav(concat(this.left), concat(this.right));
    const r = await saveRecording(PERSONA_REC_BANK, id, wav, 'audio/wav').catch(() => null);
    return !!r;
  }
}

/** Recording namespace for voice persona runs (served by /api/evals/voice/recording/<runId>). */
export const PERSONA_REC_BANK = 'voice-evals-personas';

/* --------------------------- stats: Wilson interval --------------------------- */

/** 95% Wilson score interval for k passes out of n. */
export function wilson(k: number, n: number, z = 1.96): { low: number; high: number } {
  if (!n) return { low: 0, high: 1 };
  const p = k / n;
  const d = 1 + (z * z) / n;
  const c = p + (z * z) / (2 * n);
  const r = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return { low: Math.max(0, (c - r) / d), high: Math.min(1, (c + r) / d) };
}
