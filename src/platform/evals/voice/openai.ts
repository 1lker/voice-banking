import 'server-only';
import { studioModel } from '../../studio/compile';
import { b64ToPcm, monoWav } from './audio';

/** The independent "ear" and "mouth" used by the voice eval layers, plus the LLM judge. */

const key = () => {
  const k = process.env.OPENAI_API_KEY;
  if (!k) throw new Error('OPENAI_API_KEY is not set');
  return k;
};

export const voiceEvalsAvailable = () => !!process.env.OPENAI_API_KEY;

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

/** One JSON-mode Responses API call (the LLM judge). */
export async function judgeJson<T>(system: string, user: string): Promise<T> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 90000);
  try {
    const r = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      signal: ctl.signal,
      headers: { Authorization: `Bearer ${key()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model:
          process.env.VOICE_EVAL_JUDGE_MODEL ?? process.env.OPENAI_STUDIO_MODEL ?? 'gpt-5-mini',
        reasoning: { effort: 'low' },
        text: { format: { type: 'json_object' } },
        input: [
          { role: 'system', content: system },
          { role: 'user', content: user }
        ]
      })
    });
    if (!r.ok) throw new Error(`judge ${r.status}: ${(await r.text()).slice(0, 200)}`);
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
