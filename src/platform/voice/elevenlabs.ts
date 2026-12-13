import 'server-only';
import { createHash } from 'node:crypto';
import type { ToolSpec } from '../agent/build';
import type { BankConfig } from '../config/schema';
import { resolveTuning } from './tuning';

/**
 * ElevenLabs Agents (cascade: ASR -> LLM -> ElevenLabs TTS) as a third voice
 * provider. ElevenLabs hosts the conversation loop; every tool is a *client*
 * tool, so the browser forwards each call to our /api/calls/:id/tool and the
 * bank's policy engine still decides. One agent per bank + toolset is created
 * on demand; the per-call prompt, language and voice go in as overrides.
 *
 * API: https://elevenlabs.io/docs/eleven-agents/api-reference
 */

const API = 'https://api.elevenlabs.io';
export const elevenLabsReady = () => !!process.env.ELEVENLABS_API_KEY;

async function el<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) throw new Error('ELEVENLABS_API_KEY is not set');
  const r = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      'xi-api-key': key,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers ?? {})
    }
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`ElevenLabs ${r.status} ${path}: ${text.slice(0, 500)}`);
  return (text ? JSON.parse(text) : {}) as T;
}

export interface ElevenVoice {
  voice_id: string;
  public_owner_id?: string;
  name: string;
  gender?: string;
  age?: string;
  accent?: string;
  language?: string;
  use_case?: string;
  descriptive?: string;
  preview_url?: string;
  cloned_by_count?: number;
  live_moderation_enabled?: boolean;
}

/** Native-language voices from the public library, most used first. */
export async function sharedVoices(lang: 'tr' | 'en', gender?: string): Promise<ElevenVoice[]> {
  const q = new URLSearchParams({
    language: lang,
    page_size: '20',
    sort: 'cloned_by_count',
    use_cases: 'conversational',
    // Live-moderated voices are refused for agents.
    include_live_moderated: 'false'
  });
  if (gender) q.set('gender', gender);
  const d = await el<{ voices: ElevenVoice[] }>(`/v1/shared-voices?${q}`);
  return (d.voices ?? []).filter((v) => !v.live_moderation_enabled);
}

const g = globalThis as unknown as {
  __vbElVoices?: Map<string, string>;
  __vbElAgents?: Map<string, string>;
};
const voiceCache = () => (g.__vbElVoices ??= new Map());
const agentCache = () => (g.__vbElAgents ??= new Map());

/** Voices already in the account library (premade + added). */
async function myVoices(): Promise<ElevenVoice[]> {
  const d = await el<{ voices: ElevenVoice[] }>('/v1/voices');
  return d.voices ?? [];
}

/**
 * Voice for a bank + language: the pack's `voice.tuning.elevenlabs.voiceByLang`
 * if set, otherwise the most used native conversational library voice of the
 * persona's gender, added to the account library once.
 */
export async function ensureVoice(bank: BankConfig, lang: 'tr' | 'en'): Promise<string> {
  const t = resolveTuning(bank.voice.tuning).elevenlabs;
  const configured = t.voiceByLang[lang];
  if (configured) return configured;
  const k = `${bank.id}:${lang}`;
  const hit = voiceCache().get(k);
  if (hit) return hit;
  const gender = t.gender;
  const candidates = await sharedVoices(lang, gender);
  const pick = candidates[0];
  if (!pick) throw new Error(`No ElevenLabs ${lang} library voice found`);
  const mine = await myVoices();
  const name = `${bank.persona.name} ${lang.toUpperCase()} (${pick.name})`.slice(0, 60);
  const existing = mine.find((v) => v.name === name);
  let voiceId = existing?.voice_id;
  if (!voiceId) {
    if (!pick.public_owner_id) voiceId = pick.voice_id;
    else {
      const added = await el<{ voice_id: string }>(
        `/v1/voices/add/${pick.public_owner_id}/${pick.voice_id}`,
        { method: 'POST', body: JSON.stringify({ new_name: name }) }
      );
      voiceId = added.voice_id;
    }
  }
  voiceCache().set(k, voiceId);
  return voiceId;
}

const LITERALS = new Set(['string', 'number', 'integer', 'boolean']);

/** JSON schema (zod output) -> ElevenLabs tool parameter schema (no anyOf/additionalProperties; descriptions required). */
export function toElevenSchema(input: unknown, name = 'value'): Record<string, unknown> {
  const s = (input && typeof input === 'object' ? input : {}) as Record<string, any>;
  let type = s.type;
  if (Array.isArray(type)) type = type.find((t: string) => t !== 'null');
  if (!type && Array.isArray(s.anyOf)) {
    const b = s.anyOf.find((x: any) => x?.type && x.type !== 'null');
    if (b) return toElevenSchema({ ...b, description: s.description ?? b.description }, name);
  }
  if (!type && Array.isArray(s.enum)) type = 'string';
  if (!type && s.const !== undefined) type = typeof s.const === 'number' ? 'number' : 'string';
  const description = String(s.description ?? name.replace(/_/g, ' '));
  if (type === 'object') {
    const props = (s.properties ?? {}) as Record<string, unknown>;
    return {
      type: 'object',
      description,
      properties: Object.fromEntries(
        Object.entries(props).map(([k, v]) => [k, toElevenSchema(v, k)])
      ),
      required: Array.isArray(s.required) ? s.required : []
    };
  }
  if (type === 'array')
    return {
      type: 'array',
      description,
      items: toElevenSchema(s.items ?? { type: 'string' }, name)
    };
  const lit: Record<string, unknown> = {
    type: LITERALS.has(type) ? type : 'string',
    description
  };
  const en = Array.isArray(s.enum) ? s.enum : s.const !== undefined ? [s.const] : undefined;
  if (en) lit.enum = en.filter((x: unknown) => x !== null).map(String);
  return lit;
}

function clientTools(tools: ToolSpec[]) {
  return tools.map((t) => {
    const params = toElevenSchema(t.parameters, t.name);
    const hasProps = Object.keys((params.properties as object) ?? {}).length > 0;
    return {
      type: 'client' as const,
      name: t.name,
      description: t.description.slice(0, 1000),
      expects_response: true,
      response_timeout_secs: 20,
      ...(hasProps ? { parameters: { ...params, description: undefined } } : {})
    };
  });
}

/**
 * One ElevenLabs agent per bank + toolset (+ LLM/TTS settings). Overrides for
 * prompt, first message, language and voice are enabled so each call can carry
 * the bank's generated instructions.
 */
export async function ensureAgent(bank: BankConfig, tools: ToolSpec[]): Promise<string> {
  const t = resolveTuning(bank.voice.tuning).elevenlabs;
  const spec = {
    llm: t.llm,
    tts: t.ttsModel,
    eager: t.turnEagerness,
    tools: clientTools(tools)
  };
  const hash = createHash('sha1').update(JSON.stringify(spec)).digest('hex').slice(0, 8);
  const name = `mindra-${bank.id}-${hash}`;
  const hit = agentCache().get(name);
  if (hit) return hit;

  // `search` does not match these names reliably (it returned nothing and every restart created a
  // new agent), so page through the newest agents and match the exact name.
  let found: { agent_id: string; name: string } | undefined;
  let cursor: string | undefined;
  for (let page = 0; page < 5 && !found; page++) {
    const list = await el<{
      agents: { agent_id: string; name: string }[];
      has_more?: boolean;
      next_cursor?: string;
    }>(`/v1/convai/agents?page_size=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
    found = list.agents?.find((a) => a.name === name);
    if (!list.has_more || !list.next_cursor) break;
    cursor = list.next_cursor;
  }
  if (found) {
    agentCache().set(name, found.agent_id);
    return found.agent_id;
  }

  const body = (expressive: boolean) =>
    JSON.stringify({
      name,
      tags: ['mindra-voice', bank.id],
      conversation_config: {
        agent: {
          first_message: '',
          language: bank.defaultLanguage,
          prompt: {
            prompt: `You are ${bank.persona.name}, the voice assistant of ${bank.name}.`,
            llm: t.llm,
            temperature: 0.4,
            tools: spec.tools
          }
        },
        tts: {
          model_id: t.ttsModel,
          voice_id: voiceId,
          // Lets the voice follow audio tags ([warmly], [sighs], [short pause]) for human delivery.
          ...(expressive ? { expressive_mode: true } : {})
        },
        turn: { turn_eagerness: t.turnEagerness }
      },
      platform_settings: {
        overrides: {
          conversation_config_override: {
            agent: { first_message: true, language: true, prompt: { prompt: true } },
            tts: { voice_id: true }
          }
        }
      }
    });
  const voiceId = await ensureVoice(bank, bank.defaultLanguage);
  let created: { agent_id: string };
  try {
    created = await el('/v1/convai/agents/create', { method: 'POST', body: body(true) });
  } catch (e) {
    console.warn('[elevenlabs] expressive agent rejected, retrying plain', e);
    created = await el('/v1/convai/agents/create', { method: 'POST', body: body(false) });
  }
  agentCache().set(name, created.agent_id);
  return created.agent_id;
}

/** Per-call prompt override: the bank's generated instructions plus the greeting cue and audio-tag rules. Shared by the live session route and the voice evals. */
export const elevenCallPrompt = (instructions: string) =>
  `${instructions}\n\n# Start\nWhen you receive "[call connected]", greet the caller as described in Opening. Never read bracketed system notes aloud.\n\n# Expressive delivery (ElevenLabs voice)\nKeep the delivery calm, even and professional: warm, never sad, tearful or theatrical. You may add an audio tag in square brackets now and then (not every turn, at most one per turn), placed before the words it colours: [warmly], [reassuring], [short pause], [thoughtful]. Use [short pause] before a key amount. No sighs, no emotional tags for sympathy. Never put a tag inside an amount, digit sequence or name, and never in the disclosure.`;

/** Short-lived WebRTC conversation token for the browser SDK. */
export async function conversationToken(agentId: string): Promise<string> {
  const d = await el<{ token: string }>(
    `/v1/convai/conversation/token?agent_id=${encodeURIComponent(agentId)}`
  );
  return d.token;
}

/** ElevenLabs TTS (PCM16 24 kHz) for the voice lab. */
export async function ttsPcm(
  text: string,
  voiceId: string,
  modelId: string,
  lang: 'tr' | 'en'
): Promise<{ audio: Int16Array; firstAudioMs: number }> {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) throw new Error('ELEVENLABS_API_KEY is not set');
  const started = Date.now();
  const r = await fetch(
    `${API}/v1/text-to-speech/${encodeURIComponent(voiceId)}/stream?output_format=pcm_24000`,
    {
      method: 'POST',
      headers: { 'xi-api-key': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, model_id: modelId, language_code: lang })
    }
  );
  if (!r.ok || !r.body)
    throw new Error(`ElevenLabs TTS ${r.status}: ${(await r.text()).slice(0, 300)}`);
  const reader = r.body.getReader();
  const parts: Uint8Array[] = [];
  let firstAudioMs = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!firstAudioMs) firstAudioMs = Date.now() - started;
    parts.push(value);
  }
  const buf = Buffer.concat(parts);
  const even = buf.subarray(0, buf.length - (buf.length % 2));
  const audio = new Int16Array(even.buffer.slice(even.byteOffset, even.byteOffset + even.length));
  return { audio, firstAudioMs };
}

/**
 * The conversation's audio, once ElevenLabs has processed it (a few seconds after
 * hang-up). Mixed caller + agent, MP3. Null if it never becomes available.
 */
export async function conversationAudio(
  conversationId: string,
  tries = 12
): Promise<{ bytes: Buffer; contentType: string } | null> {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) return null;
  for (let i = 0; i < tries; i++) {
    const r = await fetch(
      `${API}/v1/convai/conversations/${encodeURIComponent(conversationId)}/audio`,
      { headers: { 'xi-api-key': key } }
    ).catch(() => null);
    if (r?.ok) {
      const bytes = Buffer.from(await r.arrayBuffer());
      if (bytes.length)
        return { bytes, contentType: r.headers.get('content-type') || 'audio/mpeg' };
    }
    await new Promise((res) => setTimeout(res, 5000));
  }
  return null;
}
