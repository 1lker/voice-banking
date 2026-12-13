import 'server-only';
import WebSocket from 'ws';
import { b64ToPcm, concat, durationMs, monoWav } from '../evals/voice/audio';
import { transcribe } from '../evals/voice/openai';
import { RealtimeSession } from '../evals/voice/realtime';
import { db, dbEnabled } from '../audit/persist';
import { rt } from '../runtime/state';
import { ensureVoice, ttsPcm } from './elevenlabs';

/**
 * Voice lab: the same banking lines spoken by each candidate voice, through the
 * same speech-to-speech models the agent uses, so people can compare them blind.
 * Measures time to first audio and an intelligibility round trip (an independent
 * transcriber must hear the amounts and digits back).
 */

export type LabProvider = 'openai' | 'gemini' | 'eleven';

export interface LabCandidate {
  id: string;
  provider: LabProvider;
  model: string;
  voice: string;
  label: string;
}

export const LAB_CANDIDATES: LabCandidate[] = [
  {
    id: 'el-v4-turbo',
    provider: 'eleven',
    model: 'eleven_v4_turbo',
    voice: 'auto',
    label: 'ElevenLabs v4 Turbo · native voice'
  },
  {
    id: 'el-v4',
    provider: 'eleven',
    model: 'eleven_v4',
    voice: 'auto',
    label: 'ElevenLabs v4 · native voice'
  },
  {
    id: 'gm4-sulafat',
    provider: 'gemini',
    model: 'gemini-4-live',
    voice: 'Sulafat',
    label: 'Gemini 4 Live · Sulafat'
  },
  {
    id: 'gm4-achird',
    provider: 'gemini',
    model: 'gemini-4-live',
    voice: 'Achird',
    label: 'Gemini 4 Live · Achird'
  },
  {
    id: 'gm4-kore',
    provider: 'gemini',
    model: 'gemini-4-live',
    voice: 'Kore',
    label: 'Gemini 4 Live · Kore'
  },
  {
    id: 'oa-marin',
    provider: 'openai',
    model: 'gpt-realtime-2.1',
    voice: 'marin',
    label: 'OpenAI 2.1 · marin'
  },
  {
    id: 'oa-cedar',
    provider: 'openai',
    model: 'gpt-realtime-2.1',
    voice: 'cedar',
    label: 'OpenAI 2.1 · cedar'
  },
  {
    id: 'gm-sulafat',
    provider: 'gemini',
    model: 'gemini-3.8-live',
    voice: 'Sulafat',
    label: 'Gemini 3.8 Live · Sulafat'
  },
  {
    id: 'gm-achird',
    provider: 'gemini',
    model: 'gemini-3.8-live',
    voice: 'Achird',
    label: 'Gemini 3.8 Live · Achird'
  },
  {
    id: 'gm-kore',
    provider: 'gemini',
    model: 'gemini-3.8-live',
    voice: 'Kore',
    label: 'Gemini 3.8 Live · Kore'
  },
  {
    id: 'gm-aoede',
    provider: 'gemini',
    model: 'gemini-3.8-live',
    voice: 'Aoede',
    label: 'Gemini 3.8 Live · Aoede'
  }
];

export interface LabLine {
  id: string;
  lang: 'tr' | 'en';
  text: string;
  /** Phrases an independent transcriber must hear; `a|b` accepts either spelling (words or digits). */
  mustHear: string[];
}

export const LAB_LINES: LabLine[] = [
  {
    id: 'tr-empathy',
    lang: 'tr',
    text: 'Ah, çok sıkıcı bir durum, geçmiş olsun. Hemen kartınızı kontrol ediyorum.',
    mustHear: ['geçmiş olsun', 'kart']
  },
  {
    id: 'tr-readback',
    lang: 'tr',
    text: 'Dün akşam Trendyol’dan bin sekiz yüz doksan dokuz lira tutarında bir harcama görüyorum. Bu harcamaya itiraz etmek istiyorsunuz, doğru mu?',
    mustHear: ['trendyol', 'bin sekiz yüz doksan dokuz|1899', 'itiraz']
  },
  {
    id: 'tr-card',
    lang: 'tr',
    text: 'Sonu dört, iki, bir, yedi ile biten kartınızı şimdi dondurdum. Yeni kartınız üç iş günü içinde adresinize gelecek.',
    mustHear: ['dört iki bir yedi|4 2 1 7|4217', 'dondurdum']
  },
  {
    id: 'en-empathy',
    lang: 'en',
    text: "Oh no, I'm sorry to hear that. Let me pull up your card real quick.",
    mustHear: ['sorry', 'card']
  },
  {
    id: 'en-readback',
    lang: 'en',
    text: "I see a charge from Amazon last night for forty-nine dollars and ninety-nine cents. You'd like to dispute that one, right?",
    mustHear: ['amazon', 'forty nine dollars and ninety nine cents|49 99', 'dispute']
  }
];

export interface LabSample {
  candidateId: string;
  lineId: string;
  ok: boolean;
  error?: string;
  wav?: Buffer;
  firstAudioMs?: number;
  durationMs?: number;
  heard?: string;
  intelligibility?: number;
}

const PERSONA = (lang: 'tr' | 'en') =>
  lang === 'tr'
    ? 'Sen Yapı Kredi müşteri temsilcisi Deniz’sin, telefonda konuşuyorsun. Sıcak, sakin, samimi ve doğal konuş; resmi yazı dili kullanma. Rakamları ve tutarları net ve yavaşça söyle.'
    : 'You are Riley, a Chase agent on a phone call. Warm, calm, friendly and natural; plain spoken. Say amounts and digits clearly and a little slower.';

const SAY = (line: LabLine) =>
  line.lang === 'tr'
    ? `Şu cümleyi telefondaki müşteriye kendi doğal sesinle, kelimesi kelimesine söyle; hiçbir şey ekleme: «${line.text}»`
    : `Say this to the caller on the phone in your natural voice, word for word, adding nothing: "${line.text}"`;

async function speakOpenAI(c: LabCandidate, line: LabLine) {
  const s = new RealtimeSession(c.model);
  try {
    await s.ready;
    s.configure({ instructions: PERSONA(line.lang), voice: c.voice, language: line.lang });
    s.addText('user', SAY(line));
    const out = await s.respond();
    return { audio: out.audio, firstAudioMs: out.firstAudioMs };
  } finally {
    s.close();
  }
}

async function speakEleven(c: LabCandidate, line: LabLine) {
  // Same persona voice the ElevenLabs agent would use: TR -> Boğaziçi (Deniz), EN -> Harbor (Riley).
  const bank = rt().banks.find((b) =>
    line.lang === 'tr' ? b.country === 'TR' : b.country === 'US'
  );
  if (!bank) throw new Error('no bank for language');
  const voiceId = c.voice === 'auto' ? await ensureVoice(bank, line.lang) : c.voice;
  return ttsPcm(line.text, voiceId, c.model, line.lang);
}

const GEMINI_WS =
  'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';

function speakGemini(c: LabCandidate, line: LabLine) {
  const key = process.env.GOOGLE_AI_API_KEY || process.env.GEMINI_API_KEY;
  if (!key) return Promise.reject(new Error('GOOGLE_AI_API_KEY is not set'));
  return new Promise<{ audio: Int16Array; firstAudioMs?: number }>((resolve, reject) => {
    const ws = new WebSocket(`${GEMINI_WS}?key=${encodeURIComponent(key)}`);
    const chunks: Int16Array[] = [];
    let sentAt = 0;
    let firstAudioMs: number | undefined;
    const timer = setTimeout(() => finish(new Error('gemini timed out')), 45000);
    const finish = (err?: Error) => {
      clearTimeout(timer);
      try {
        ws.close();
      } catch {}
      if (err && !chunks.length) reject(err);
      else resolve({ audio: concat(chunks), firstAudioMs });
    };
    ws.on('open', () =>
      ws.send(
        JSON.stringify({
          setup: {
            model: `models/${c.model}`,
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: c.voice } } }
            },
            systemInstruction: {
              parts: [
                {
                  text: `${PERSONA(line.lang)}\n\n${line.lang === 'tr' ? 'RESPOND IN TURKISH.' : 'RESPOND IN ENGLISH.'}`
                }
              ]
            }
          }
        })
      )
    );
    ws.on('message', (raw) => {
      let m: any;
      try {
        m = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (m.setupComplete) {
        sentAt = Date.now();
        ws.send(
          JSON.stringify({
            clientContent: {
              turns: [{ role: 'user', parts: [{ text: SAY(line) }] }],
              turnComplete: true
            }
          })
        );
        return;
      }
      const sc = m.serverContent;
      if (!sc) return;
      for (const p of sc.modelTurn?.parts ?? []) {
        const d = p.inlineData?.data;
        if (d && String(p.inlineData?.mimeType ?? 'audio/pcm').startsWith('audio/')) {
          firstAudioMs ??= Date.now() - sentAt;
          chunks.push(b64ToPcm(d));
        }
      }
      if (sc.turnComplete) finish();
    });
    ws.on('close', (code, reason) => {
      if (code !== 1000 && !chunks.length)
        finish(new Error(`gemini closed ${code} ${reason.toString().slice(0, 200)}`));
      else finish();
    });
    ws.on('error', (e) => finish(e instanceof Error ? e : new Error(String(e))));
  });
}

const norm = (s: string) =>
  s
    .toLocaleLowerCase('tr')
    .normalize('NFC')
    .replace(/(\d)[.,](\d{3})\b/g, '$1$2')
    .replace(/[^\p{L}\p{N} ]+/gu, ' ')
    .replace(/\s+/g, ' ');

export async function generateSample(candidateId: string, lineId: string): Promise<LabSample> {
  const c = LAB_CANDIDATES.find((x) => x.id === candidateId);
  const line = LAB_LINES.find((x) => x.id === lineId);
  if (!c || !line) return { candidateId, lineId, ok: false, error: 'unknown candidate or line' };
  try {
    const out =
      c.provider === 'openai'
        ? await speakOpenAI(c, line)
        : c.provider === 'eleven'
          ? await speakEleven(c, line)
          : await speakGemini(c, line);
    if (!out.audio.length) throw new Error('no audio returned');
    let heard: string | undefined;
    let intelligibility: number | undefined;
    try {
      heard = await transcribe(out.audio, line.lang);
      const h = norm(heard);
      intelligibility =
        line.mustHear.filter((w) => w.split('|').some((alt) => h.includes(norm(alt).trim())))
          .length / line.mustHear.length;
    } catch {}
    return {
      candidateId,
      lineId,
      ok: true,
      wav: monoWav(out.audio),
      firstAudioMs: out.firstAudioMs,
      durationMs: durationMs(out.audio),
      heard,
      intelligibility
    };
  } catch (e) {
    return { candidateId, lineId, ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/** In-memory cache so a page of 30 players doesn't regenerate on every play. */
const g = globalThis as unknown as { __vbLab?: Map<string, Promise<LabSample>> };
export function getSample(candidateId: string, lineId: string, fresh = false) {
  const cache = (g.__vbLab ??= new Map());
  const k = `${candidateId}:${lineId}`;
  if (fresh || !cache.has(k)) {
    const p = generateSample(candidateId, lineId);
    cache.set(k, p);
    // Do not cache failures.
    void p.then((s) => {
      if (!s.ok) cache.delete(k);
      else saveStat(s);
    });
  }
  return cache.get(k)!;
}

export interface LabVote {
  lineId: string;
  winner: string;
  loser: string;
  at: string;
}
const gv = globalThis as unknown as {
  __vbLabVotes?: LabVote[];
  __vbLabVotesLoaded?: Promise<void>;
};
const votes = () => (gv.__vbLabVotes ??= []);

/** Votes are people's blind choices: kept in Postgres so a deploy doesn't wipe them. */
export function loadVotes(): Promise<void> {
  if (!dbEnabled() || process.env.VITEST) return Promise.resolve();
  return (gv.__vbLabVotesLoaded ??= (async () => {
    const sql = await db();
    if (!sql) return;
    await sql`create table if not exists voice_lab_votes (
      id bigserial primary key, line_id text not null, winner text not null, loser text not null,
      at timestamptz not null default now())`;
    const rows = await sql`select line_id, winner, loser, at from voice_lab_votes order by id`;
    const mem = votes();
    const stored: LabVote[] = rows.map(
      (r: { line_id: string; winner: string; loser: string; at: Date }) => ({
        lineId: r.line_id,
        winner: r.winner,
        loser: r.loser,
        at: new Date(r.at).toISOString()
      })
    );
    // Votes cast before the load finished are already in memory and in the table.
    const seen = new Set(mem.map((v) => `${v.at}|${v.lineId}|${v.winner}`));
    mem.unshift(...stored.filter((v) => !seen.has(`${v.at}|${v.lineId}|${v.winner}`)));
  })().catch((e) => {
    gv.__vbLabVotesLoaded = undefined;
    console.warn('[voice-lab] votes not loaded:', e instanceof Error ? e.message : e);
  }));
}

export function addVote(v: Omit<LabVote, 'at'>) {
  const vote = { ...v, at: new Date().toISOString() };
  votes().push(vote);
  if (dbEnabled() && !process.env.VITEST)
    void loadVotes()
      .then(() => db())
      .then((sql) =>
        sql
          ? sql`insert into voice_lab_votes (line_id, winner, loser, at)
              values (${vote.lineId}, ${vote.winner}, ${vote.loser}, ${vote.at})`
          : null
      )
      .catch((e) =>
        console.warn('[voice-lab] vote not persisted:', e instanceof Error ? e.message : e)
      );
}
export function voteSummary() {
  const tally: Record<string, { wins: number; losses: number }> = {};
  for (const v of votes()) {
    (tally[v.winner] ??= { wins: 0, losses: 0 }).wins++;
    (tally[v.loser] ??= { wins: 0, losses: 0 }).losses++;
  }
  return { total: votes().length, tally };
}

/** Measured stats (no audio), kept in Postgres so the scoreboard survives deploys. */
export interface LabStat {
  candidateId: string;
  lineId: string;
  ok: boolean;
  firstAudioMs?: number;
  durationMs?: number;
  heard?: string;
  intelligibility?: number;
  at: string;
}
const gs = globalThis as unknown as {
  __vbLabStats?: Map<string, LabStat>;
  __vbLabStatsLoaded?: Promise<void>;
};
const stats = () => (gs.__vbLabStats ??= new Map());

export function loadStats(): Promise<void> {
  if (!dbEnabled() || process.env.VITEST) return Promise.resolve();
  return (gs.__vbLabStatsLoaded ??= (async () => {
    const sql = await db();
    if (!sql) return;
    await sql`create table if not exists voice_lab_stats (
      candidate_id text not null, line_id text not null, first_audio_ms int, duration_ms int,
      intelligibility real, heard text, at timestamptz not null default now(),
      primary key (candidate_id, line_id))`;
    const rows = await sql`select * from voice_lab_stats`;
    for (const r of rows as any[]) {
      const k = `${r.candidate_id}:${r.line_id}`;
      if (!stats().has(k))
        stats().set(k, {
          candidateId: r.candidate_id,
          lineId: r.line_id,
          ok: true,
          firstAudioMs: r.first_audio_ms ?? undefined,
          durationMs: r.duration_ms ?? undefined,
          intelligibility: r.intelligibility ?? undefined,
          heard: r.heard ?? undefined,
          at: new Date(r.at).toISOString()
        });
    }
  })().catch((e) => {
    gs.__vbLabStatsLoaded = undefined;
    console.warn('[voice-lab] stats not loaded:', e instanceof Error ? e.message : e);
  }));
}

function saveStat(x: LabSample) {
  const st: LabStat = {
    candidateId: x.candidateId,
    lineId: x.lineId,
    ok: true,
    firstAudioMs: x.firstAudioMs,
    durationMs: x.durationMs,
    heard: x.heard,
    intelligibility: x.intelligibility,
    at: new Date().toISOString()
  };
  stats().set(`${x.candidateId}:${x.lineId}`, st);
  if (dbEnabled() && !process.env.VITEST)
    void loadStats()
      .then(() => db())
      .then((sql) =>
        sql
          ? sql`insert into voice_lab_stats (candidate_id, line_id, first_audio_ms, duration_ms, intelligibility, heard, at)
              values (${st.candidateId}, ${st.lineId}, ${st.firstAudioMs ?? null}, ${st.durationMs ?? null},
                ${st.intelligibility ?? null}, ${st.heard ?? null}, ${st.at})
              on conflict (candidate_id, line_id) do update set first_audio_ms = excluded.first_audio_ms,
                duration_ms = excluded.duration_ms, intelligibility = excluded.intelligibility,
                heard = excluded.heard, at = excluded.at`
          : null
      )
      .catch((e) =>
        console.warn('[voice-lab] stat not persisted:', e instanceof Error ? e.message : e)
      );
}

export function statList(): LabStat[] {
  return [...stats().values()];
}

/** Measure every candidate x line on the server (3 at a time). Returns immediately. */
let measuring: Promise<void> | null = null;
export function measureAll(fresh = false) {
  if (measuring) return { started: false };
  const jobs = LAB_CANDIDATES.flatMap((c) => LAB_LINES.map((l) => [c.id, l.id] as const));
  let i = 0;
  const worker = async () => {
    while (i < jobs.length) {
      const [c, l] = jobs[i++];
      await getSample(c, l, fresh).catch(() => null);
    }
  };
  measuring = Promise.all([worker(), worker(), worker()])
    .then(() => undefined)
    .finally(() => {
      measuring = null;
    });
  return { started: true, jobs: jobs.length };
}
export const measuringNow = () => !!measuring;
