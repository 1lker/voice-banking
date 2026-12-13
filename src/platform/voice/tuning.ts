import { z } from 'zod';

/**
 * Voice tuning: the knobs that decide whether the agent sounds like a person or
 * a robot. Lives in the bank pack under `voice.tuning` (all optional) and can be
 * changed live from the Agent page (next call picks it up).
 *
 * References (checked 2026-12-13):
 *  - https://developers.openai.com/api/docs/guides/voice-prompting
 *  - https://developers.openai.com/api/docs/guides/realtime-vad
 *  - https://developers.openai.com/api/docs/models/gpt-realtime-2.1
 */

const lang = z.object({ tr: z.string().optional(), en: z.string().optional() });

export const VoiceTuningSchema = z.object({
  /** Override the pack's voice per spoken language. OpenAI: marin / cedar sound the most natural. */
  voiceByLang: lang.optional(),
  /** Playback rate, 0.25–1.5. Changes only speed, not wording; keep near 1.0. */
  speed: z.number().min(0.25).max(1.5).optional(),
  /** Reasoning effort. `low` is the recommended production default; higher adds latency. */
  reasoningEffort: z.enum(['minimal', 'low', 'medium', 'high']).optional(),
  /** Hands-free turn taking. */
  turnDetection: z
    .object({
      type: z.enum(['semantic_vad', 'server_vad']).optional(),
      /** semantic_vad: low/medium/high wait at most 8s/4s/2s for a pause that sounds unfinished. */
      eagerness: z.enum(['low', 'medium', 'high', 'auto']).optional(),
      /** server_vad: silence that ends a turn (ms). */
      silenceMs: z.number().int().min(100).max(3000).optional(),
      /** server_vad: 0–1, higher ignores more background noise. */
      threshold: z.number().min(0).max(1).optional(),
      /** server_vad: audio kept before speech start (ms). */
      prefixPaddingMs: z.number().int().min(0).max(1000).optional(),
      /** server_vad only: nudge the caller after this much silence (ms); null = off. */
      idleTimeoutMs: z.number().int().min(1000).max(30000).nullable().optional(),
      /** Let the caller barge in over the agent. */
      interruptResponse: z.boolean().optional()
    })
    .optional(),
  noiseReduction: z
    .object({
      /** auto = far_field on phone, near_field on web. */
      type: z.enum(['auto', 'near_field', 'far_field', 'off']).optional(),
      strength: z.number().min(0).max(1).optional()
    })
    .optional(),
  /** Caller-side transcript (console, logs, escalation phrases). Does not change what the model hears. */
  transcription: z
    .object({
      model: z.string().optional(),
      /** Names and terms to spell right (supported by gpt-transcribe / gpt-live-transcribe). */
      keywords: z.array(z.string()).optional()
    })
    .optional(),
  /** Short spoken line before slow tool calls ("Hemen bakıyorum."). */
  preambles: z.boolean().optional(),
  /** Human disfluency: clean (none) | light (occasional fillers, pauses) | natural (frequent). */
  naturalness: z.enum(['clean', 'light', 'natural']).optional(),
  gemini: z
    .object({
      /** Gemini Live model, e.g. gemini-4-live or gemini-3.8-live. */
      model: z.string().optional(),
      voice: z.string().optional(),
      silenceMs: z.number().int().min(100).max(3000).optional()
    })
    .optional(),
  /** ElevenLabs Agents (cascade with ElevenLabs TTS). */
  elevenlabs: z
    .object({
      /** ElevenLabs voice ids per language; empty = most used native library voice. */
      voiceByLang: lang.optional(),
      gender: z.enum(['female', 'male']).optional(),
      /** LLM hosted by ElevenLabs, e.g. gemini-3.8-flash, gpt-5.4-mini, claude-haiku-5-5. */
      llm: z.string().optional(),
      /** eleven_v4_turbo | eleven_flash_v2_5 | eleven_v3_conversational | ... */
      ttsModel: z.string().optional(),
      turnEagerness: z.enum(['patient', 'normal', 'eager']).optional()
    })
    .optional()
});

export type VoiceTuning = z.infer<typeof VoiceTuningSchema>;

export interface ResolvedTuning {
  voiceByLang: { tr?: string; en?: string };
  speed: number;
  reasoningEffort: 'minimal' | 'low' | 'medium' | 'high';
  turnDetection: {
    type: 'semantic_vad' | 'server_vad';
    eagerness: 'low' | 'medium' | 'high' | 'auto';
    silenceMs: number;
    threshold: number;
    prefixPaddingMs: number;
    idleTimeoutMs: number | null;
    interruptResponse: boolean;
  };
  noiseReduction: { type: 'auto' | 'near_field' | 'far_field' | 'off'; strength: number };
  transcription: { model: string; keywords: string[] };
  preambles: boolean;
  naturalness: 'clean' | 'light' | 'natural';
  gemini: { model?: string; voice?: string; silenceMs: number };
  elevenlabs: {
    voiceByLang: { tr?: string; en?: string };
    gender?: 'female' | 'male';
    llm: string;
    ttsModel: string;
    turnEagerness: 'patient' | 'normal' | 'eager';
  };
}

export const DEFAULT_TUNING: ResolvedTuning = {
  voiceByLang: {},
  speed: 1,
  reasoningEffort: 'low',
  turnDetection: {
    type: 'semantic_vad',
    // `high` cut callers off after a 2s pause (e.g. mid card number). medium waits up to 4s
    // only when the utterance sounds unfinished; finished sentences still get a fast reply.
    eagerness: 'medium',
    silenceMs: 550,
    threshold: 0.55,
    prefixPaddingMs: 300,
    idleTimeoutMs: null,
    interruptResponse: true
  },
  noiseReduction: { type: 'auto', strength: 1 },
  // Low-latency live model; supports keywords. gpt-4o-mini-transcribe shuts down 2027-02-26.
  transcription: { model: 'gpt-live-transcribe', keywords: [] },
  preambles: true,
  naturalness: 'light',
  gemini: { silenceMs: 600 },
  elevenlabs: {
    voiceByLang: {},
    llm: 'gemini-3.8-flash',
    ttsModel: 'eleven_v4_turbo',
    turnEagerness: 'normal'
  }
};

export function resolveTuning(t?: VoiceTuning): ResolvedTuning {
  const d = DEFAULT_TUNING;
  return {
    voiceByLang: { ...d.voiceByLang, ...t?.voiceByLang },
    speed: t?.speed ?? d.speed,
    reasoningEffort: t?.reasoningEffort ?? d.reasoningEffort,
    turnDetection: { ...d.turnDetection, ...stripUndefined(t?.turnDetection) },
    noiseReduction: { ...d.noiseReduction, ...stripUndefined(t?.noiseReduction) },
    transcription: { ...d.transcription, ...stripUndefined(t?.transcription) },
    preambles: t?.preambles ?? d.preambles,
    naturalness: t?.naturalness ?? d.naturalness,
    gemini: { ...d.gemini, ...stripUndefined(t?.gemini) },
    elevenlabs: {
      ...d.elevenlabs,
      ...stripUndefined(t?.elevenlabs),
      voiceByLang: { ...t?.elevenlabs?.voiceByLang }
    }
  };
}

function stripUndefined<T extends object>(o?: T): Partial<T> {
  if (!o) return {};
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}

interface BankVoiceLike {
  name: string;
  languages?: ('tr' | 'en')[];
  persona: { name: string };
  voice: { model: string; voice: string; tuning?: VoiceTuning };
}

function otherLangs(bank: BankVoiceLike, lang: 'tr' | 'en') {
  return (bank.languages ?? []).filter((l) => l !== lang);
}

export function voiceFor(bank: BankVoiceLike, lang: 'tr' | 'en'): string {
  return resolveTuning(bank.voice.tuning).voiceByLang[lang] || bank.voice.voice;
}

/**
 * The exact OpenAI Realtime `session` object for a call. Shared by the WebRTC
 * session route, the dry-run check and the voice evals so they never drift.
 */
export function buildRealtimeSession(i: {
  bank: BankVoiceLike;
  lang: 'tr' | 'en';
  channel: 'phone' | 'web';
  mode: 'ptt' | 'hands-free';
  instructions: string;
  tools: unknown[];
  env?: { model?: string; transcribeModel?: string };
}) {
  const t = resolveTuning(i.bank.voice.tuning);
  const td = t.turnDetection;
  const nrType =
    t.noiseReduction.type === 'auto'
      ? i.channel === 'phone'
        ? 'far_field'
        : 'near_field'
      : t.noiseReduction.type;
  const transcribeModel = i.env?.transcribeModel || t.transcription.model;
  const keywords = [
    ...new Set([i.bank.name, i.bank.persona.name, ...t.transcription.keywords])
  ].filter(Boolean);
  const supportsKeywords = /^gpt-(live-)?transcribe/.test(transcribeModel);

  return {
    type: 'realtime' as const,
    model: i.env?.model || i.bank.voice.model,
    instructions: i.instructions,
    tools: i.tools,
    tool_choice: 'auto' as const,
    reasoning: { effort: t.reasoningEffort },
    audio: {
      input: {
        // gpt-(live-)transcribe take a language list (caller may code-switch) + keywords.
        transcription: supportsKeywords
          ? { model: transcribeModel, languages: [i.lang, ...otherLangs(i.bank, i.lang)], keywords }
          : { model: transcribeModel, language: i.lang },
        noise_reduction:
          nrType === 'off' ? null : { type: nrType, strength: t.noiseReduction.strength },
        turn_detection:
          i.mode !== 'hands-free'
            ? null
            : td.type === 'server_vad'
              ? {
                  type: 'server_vad' as const,
                  threshold: td.threshold,
                  silence_duration_ms: td.silenceMs,
                  prefix_padding_ms: td.prefixPaddingMs,
                  idle_timeout_ms: td.idleTimeoutMs,
                  create_response: true,
                  interrupt_response: td.interruptResponse
                }
              : {
                  type: 'semantic_vad' as const,
                  eagerness: td.eagerness,
                  create_response: true,
                  interrupt_response: td.interruptResponse
                }
      },
      output: { voice: voiceFor(i.bank, i.lang), speed: t.speed }
    }
  };
}

/** The voice that actually speaks for this pack's default provider (the pack's `voice.voice` is OpenAI's). */
export function activeVoice(
  voice: { provider: string; model: string; voice: string; tuning?: VoiceTuning },
  lang: 'tr' | 'en' = 'tr'
): { provider: string; model: string; voice: string } {
  const t = resolveTuning(voice.tuning);
  if (voice.provider === 'gemini-live')
    return {
      provider: 'Gemini Live',
      model: t.gemini.model ?? 'gemini-4-live',
      voice: t.gemini.voice ?? 'Kore'
    };
  if (voice.provider === 'elevenlabs')
    return {
      provider: 'ElevenLabs',
      model: t.elevenlabs.ttsModel,
      voice: t.elevenlabs.voiceByLang[lang] ?? 'library voice (auto)'
    };
  return {
    provider: 'OpenAI Realtime',
    model: voice.model,
    voice: t.voiceByLang[lang] || voice.voice
  };
}
