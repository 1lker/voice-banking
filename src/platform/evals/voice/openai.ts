import 'server-only';
import { b64ToPcm, monoWav } from './audio';

/** The independent "ear" and "mouth" used by the voice eval layers, plus the LLM judge. */

const key = () => {
  const k = evalOpenAIKey();
  if (!k) throw new Error('OPENAI_API_KEY is not set');
  return k;
};

/**
 * Eval traffic (simulated callers, the agent under test, TTS/STT, judge, persona and background
 * runs) goes on the separate test key when it is mounted, so test volume never eats the rate limit
 * of live demo calls, which keep OPENAI_API_KEY.
 */
// Trimmed: a secret saved with a trailing newline makes an invalid Authorization header.
export const evalOpenAIKey = () =>
  (process.env.OPENAI_API_KEY_TEST || '').trim() ||
  (process.env.OPENAI_API_KEY || '').trim() ||
  undefined;
export const voiceEvalsAvailable = () => !!evalOpenAIKey();

/** Speech-to-text with a model different from the agent's own transcriber (a stand-in for the human ear). */
export async function transcribe(pcm: Int16Array, lang: 'tr' | 'en', model?: string) {
  const fd = new FormData();
  fd.set('file', new Blob([new Uint8Array(monoWav(pcm))], { type: 'audio/wav' }), 'speech.wav');
  fd.set('model', model ?? process.env.VOICE_EVAL_EAR_MODEL ?? 'gpt-4o-transcribe');
  fd.set('language', lang);
  fd.set('response_format', 'json');
  const r = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key()}` },
    body: fd
  });
  if (!r.ok) throw new Error(`transcribe ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return ((await r.json()) as { text: string }).text ?? '';
}

/** Text-to-speech (PCM16 24 kHz) for simulated caller utterances in the round-trip layer. */
export async function tts(text: string, voice: string, instructions?: string): Promise<Int16Array> {
  const r = await fetch('https://api.openai.com/v1/audio/speech', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: process.env.VOICE_EVAL_TTS_MODEL ?? 'gpt-4o-mini-tts',
      voice,
      input: text,
      instructions,
      response_format: 'pcm'
    })
  });
  if (!r.ok) throw new Error(`tts ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return b64ToPcm(Buffer.from(await r.arrayBuffer()).toString('base64'));
}

/** Judge models, best first (dated snapshots allowed). VOICE_EVAL_JUDGE_MODEL wins. */
const JUDGE_PREFERRED = [
  /^gpt-5\.\d+-mini(-\d{4}-\d{2}-\d{2})?$/,
  /^gpt-5\.\d+(-\d{4}-\d{2}-\d{2})?$/,
  /^gpt-4\.1-mini(-\d{4}-\d{2}-\d{2})?$/,
  /^gpt-4o-mini(-\d{4}-\d{2}-\d{2})?$/
];
let judgeModelsP: Promise<string[]> | null = null;
/** Candidate judge models this key can see, best first; judgeJson falls through on a model error. */
export function judgeModels(): Promise<string[]> {
  if (process.env.VOICE_EVAL_JUDGE_MODEL)
    return Promise.resolve([process.env.VOICE_EVAL_JUDGE_MODEL]);
  judgeModelsP ??= fetch('https://api.openai.com/v1/models', {
    headers: { Authorization: `Bearer ${key()}` }
  })
    .then((r) => (r.ok ? r.json() : { data: [] }))
    .then((j: { data?: { id: string }[] }) => {
      const ids = (j.data ?? [])
        .map((m) => m.id)
        .sort()
        .reverse();
      const out: string[] = [];
      for (const re of JUDGE_PREFERRED)
        for (const id of ids) if (re.test(id) && !out.includes(id)) out.push(id);
      return out.length ? out : ['gpt-4.1-mini'];
    })
    .catch(() => ['gpt-4.1-mini']);
  return judgeModelsP;
}

/** One JSON-mode Responses API call (the LLM judge). */
export async function judgeJson<T>(system: string, user: string): Promise<T> {
  let last: Error | null = null;
  for (const model of (await judgeModels()).slice(0, 6)) {
    try {
      return await judgeOnce<T>(model, system, user);
    } catch (e) {
      last = e instanceof Error ? e : new Error(String(e));
      // Only fall through to the next model on a model problem (deprecated / not found / unsupported).
      if (!/judge (400|404)/.test(last.message)) throw last;
    }
  }
  throw last ?? new Error('no judge model available');
}

async function judgeOnce<T>(model: string, system: string, user: string): Promise<T> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 90000);
  try {
    const r = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      signal: ctl.signal,
      headers: { Authorization: `Bearer ${key()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        ...(model.startsWith('gpt-5') ? { reasoning: { effort: 'low' } } : {}),
        text: { format: { type: 'json_object' } },
        input: [
          { role: 'system', content: system },
          { role: 'user', content: user }
        ]
      })
    });
    if (!r.ok) throw new Error(`judge ${r.status} (${model}): ${(await r.text()).slice(0, 200)}`);
    const j = (await r.json()) as {
      output_text?: string;
      output?: { content?: { type: string; text?: string }[] }[];
    };
    const text =
      j.output_text ??
      j.output
        ?.flatMap((o) => o.content ?? [])
        .filter((c) => c.type === 'output_text')
        .map((c) => c.text)
        .join('') ??
      '';
    return JSON.parse(text) as T;
  } finally {
    clearTimeout(timer);
  }
}
