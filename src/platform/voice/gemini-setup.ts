import type { ToolSpec } from '../agent/build';

/**
 * Gemini Live (Gemini API / AI Studio) session helpers, used server-side.
 *
 * Docs:
 *  - https://ai.google.dev/api/live (WebSocket API reference)
 *  - https://ai.google.dev/gemini-api/docs/live-guide (capabilities)
 *  - https://ai.google.dev/gemini-api/docs/live-api/ephemeral-tokens
 *  - https://ai.google.dev/gemini-api/docs/models/gemini-4-live (default since 2026-12-13)
 *  - https://ai.google.dev/gemini-api/docs/models/gemini-3.8-live
 */

export const GEMINI_DEFAULT_MODEL = 'gemini-4-live';
export const GEMINI_DEFAULT_VOICE = 'Kore';

/** Keys of the OpenAPI-3 schema subset that Gemini's `parameters` accepts. */
const ALLOWED = new Set([
  'type',
  'description',
  'properties',
  'required',
  'enum',
  'items',
  'format',
  'nullable',
  'minimum',
  'maximum',
  'minItems',
  'maxItems',
  'minLength',
  'maxLength',
  'pattern',
  'anyOf',
  'title',
  'propertyOrdering'
]);

const STRING_FORMATS = new Set(['enum', 'date-time']);

/**
 * Convert a JSON schema (from zod.toJSONSchema / our OpenAI tool specs) into
 * Gemini's Schema object: uppercase types, `["x","null"]` -> nullable, `const`
 * -> single-value enum, and unsupported keys (additionalProperties, $schema,
 * default, exclusiveMinimum, ...) dropped.
 */
export function toGeminiSchema(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { type: 'STRING' };
  const s = input as Record<string, unknown>;
  const out: Record<string, unknown> = {};

  let type = s.type;
  if (Array.isArray(type)) {
    const nonNull = type.filter((t) => t !== 'null');
    if (nonNull.length !== type.length) out.nullable = true;
    type = nonNull[0];
  }
  if (s.const !== undefined && s.enum === undefined) {
    out.enum = [String(s.const)];
    type ??= 'string';
  }
  // anyOf [{...}, {type:null}] (zod .nullable()) collapses to the non-null branch.
  if (Array.isArray(s.anyOf)) {
    const branches = (s.anyOf as Record<string, unknown>[]).filter((b) => b?.type !== 'null');
    if (branches.length !== (s.anyOf as unknown[]).length) out.nullable = true;
    if (branches.length === 1 && !type) {
      Object.assign(out, toGeminiSchema({ ...branches[0], description: s.description }));
      return out;
    }
    if (branches.length) out.anyOf = branches.map(toGeminiSchema);
  }

  for (const [k, v] of Object.entries(s)) {
    if (!ALLOWED.has(k) || k === 'type' || k === 'anyOf') continue;
    if (k === 'properties' && v && typeof v === 'object') {
      out.properties = Object.fromEntries(
        Object.entries(v as Record<string, unknown>).map(([pk, pv]) => [pk, toGeminiSchema(pv)])
      );
    } else if (k === 'items') {
      out.items = toGeminiSchema(v);
    } else if (k === 'enum' && Array.isArray(v)) {
      out.enum = v.filter((x) => x !== null).map(String);
      type ??= 'string';
    } else if (k === 'format') {
      if (typeof v === 'string' && STRING_FORMATS.has(v)) out.format = v;
    } else {
      out[k] = v;
    }
  }
  if (out.enum && type !== 'string') type = 'string';
  if (typeof type === 'string') out.type = type.toUpperCase();
  else if (!out.anyOf) out.type = out.properties ? 'OBJECT' : 'STRING';
  if (out.type === 'OBJECT' && out.properties && Object.keys(out.properties).length === 0)
    delete out.properties;
  return out;
}

export function toFunctionDeclarations(tools: ToolSpec[]) {
  return tools.map((t) => {
    const params = toGeminiSchema(t.parameters);
    const hasProps = params.properties && Object.keys(params.properties).length > 0;
    return {
      name: t.name,
      description: t.description,
      ...(hasProps ? { parameters: params } : {}),
      // Gemini 3.8 Live defaults to NON_BLOCKING (async) calls. A bank agent must
      // wait for the policy engine's answer before speaking, so ask for BLOCKING.
      behavior: 'BLOCKING'
    };
  });
}

export interface GeminiSetupInput {
  model: string;
  instructions: string;
  tools: ToolSpec[];
  voice: string;
  mode: 'ptt' | 'hands-free';
  /** End-of-turn silence for hands-free (bank pack voice.tuning.gemini.silenceMs). */
  silenceMs?: number;
}

/**
 * The BidiGenerateContentSetup message body the browser sends as `{ setup }`
 * as the first WebSocket message (wire format: generationConfig nested).
 */
export function buildGeminiSetup(i: GeminiSetupInput) {
  return {
    model: i.model.startsWith('models/') ? i.model : `models/${i.model}`,
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: i.voice } } }
    },
    systemInstruction: { parts: [{ text: i.instructions }] },
    tools: [{ functionDeclarations: toFunctionDeclarations(i.tools) }],
    realtimeInputConfig:
      i.mode === 'ptt'
        ? { automaticActivityDetection: { disabled: true } }
        : {
            automaticActivityDetection: {
              disabled: false,
              prefixPaddingMs: 100,
              silenceDurationMs: i.silenceMs ?? 600
            }
          },
    inputAudioTranscription: {},
    outputAudioTranscription: {}
  };
}

export type GeminiSetup = ReturnType<typeof buildGeminiSetup>;
