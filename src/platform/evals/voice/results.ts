import 'server-only';
import fs from 'node:fs';
import path from 'node:path';
import { loadRecording, saveRecording } from '../../audit/recordings';
import { PERSONA_REC_BANK } from './persona-voice';
import pinnedFixture from './fixtures/pinned.json';
import type { EvalIntent, RoundTripCase, V2VRun, VoiceIntentSummary, VoiceJob } from './types';

/**
 * In-memory results of the voice layers (one Cloud Run instance = one store),
 * seeded from pinned fixtures (a recorded run committed to the repo) so the
 * demo has evidence even right after a deploy.
 */
export interface Store {
  job: VoiceJob | null;
  roundtrip: Map<string, RoundTripCase>;
  v2v: V2VRun[];
  recordings: Map<string, Buffer>;
}

const PINNED_AUDIO = path.join(process.cwd(), 'public/voice-evals');

const g = globalThis as unknown as { __vbVoiceEvals?: Store };

function load(): Store {
  const s: Store = { job: null, roundtrip: new Map(), v2v: [], recordings: new Map() };
  const pinned = pinnedFixture as unknown as { roundtrip?: RoundTripCase[]; v2v?: V2VRun[] };
  for (const c of pinned.roundtrip ?? []) s.roundtrip.set(c.id, c);
  s.v2v = (pinned.v2v ?? []).map((r) => ({ ...r, pinned: true }));
  return s;
}

export function voiceStore(): Store {
  return (g.__vbVoiceEvals ??= load());
}

/** Recording bytes: this process, then GCS (survives redeploys), then a pinned fixture in public/. */
export async function recording(id: string): Promise<Buffer | null> {
  const s = voiceStore();
  const mem = s.recordings.get(id);
  if (mem) return mem;
  const run = s.v2v.find((r) => r.id === id);
  if (run && !run.pinned) {
    const stored = await loadRecording(`voice-evals-${run.bankId}`, id, 'audio/wav');
    if (stored) return stored.bytes;
  }
  if (id.startsWith('pst_')) {
    const stored = await loadRecording(PERSONA_REC_BANK, id, 'audio/wav');
    if (stored) return stored.bytes;
  }
  const file = path.join(PINNED_AUDIO, `${id.replace(/[^\w-]/g, '')}.wav`);
  return fs.existsSync(file) ? fs.readFileSync(file) : null;
}

/* ------------- persistence: results JSON + WAVs in GCS when GCS_BUCKET is set ------------- */

const STATE_OBJECT = 'voice-evals/state.json';
/** The service account may create but not overwrite objects, so every save is a new object. */
const STATE_PREFIX = 'voice-evals/state/';
/** Visible in GET /api/evals/voice so a failed save is not silent. */
export const persistence: {
  bucket: boolean;
  hydrated?: string;
  lastSavedAt?: string;
  lastError?: string;
} = { bucket: !!process.env.GCS_BUCKET };
const gcs = globalThis as unknown as {
  __vbVoiceGcs?: Promise<any>;
  __vbVoiceHydrated?: Promise<void>;
};

function bucket(): Promise<any> | null {
  if (!process.env.GCS_BUCKET) return null;
  gcs.__vbVoiceGcs ??= import('@google-cloud/storage').then(({ Storage }) =>
    new Storage().bucket(process.env.GCS_BUCKET!)
  );
  return gcs.__vbVoiceGcs;
}

type Saved = { roundtrip?: RoundTripCase[]; v2v?: V2VRun[] };

/** Newest saved state object (another instance may have written it during a rollout). */
async function readNewest(bk: any): Promise<Saved | null> {
  let f = bk.file(STATE_OBJECT);
  try {
    const [files] = await bk.getFiles({ prefix: STATE_PREFIX });
    const newest = (files as { name: string }[])
      .map((x) => x.name)
      .sort()
      .pop();
    if (newest) f = bk.file(newest);
  } catch {
    /* no list permission: fall back to the single state object */
  }
  const [exists] = await f.exists();
  if (!exists) return null;
  const [data] = await f.download();
  return JSON.parse(data.toString()) as Saved;
}

/** Merge saved results into memory; the newer run of the same case wins. */
function mergeSaved(saved: Saved) {
  const s = voiceStore();
  for (const c of saved.roundtrip ?? []) {
    const cur = s.roundtrip.get(c.id);
    if (!cur || (c.ranAt ?? '') > (cur.ranAt ?? '')) s.roundtrip.set(c.id, c);
  }
  const have = new Set(s.v2v.map((r) => r.id));
  s.v2v.push(...(saved.v2v ?? []).filter((r) => !have.has(r.id)));
}

/** Load results saved by an earlier process (once). Never throws. */
export function hydrateVoiceResults(): Promise<void> {
  gcs.__vbVoiceHydrated ??= (async () => {
    const b = bucket();
    if (!b) return;
    try {
      const saved = await readNewest(await b);
      if (!saved) return;
      mergeSaved(saved);
      persistence.hydrated = `${saved.roundtrip?.length ?? 0} round-trip, ${saved.v2v?.length ?? 0} v2v`;
    } catch (e) {
      persistence.lastError = `hydrate: ${e instanceof Error ? e.message : JSON.stringify(e)}`;
      console.warn('[voice-evals] GCS hydrate failed', persistence.lastError);
    }
  })();
  return gcs.__vbVoiceHydrated;
}

/** Save results (and a new recording) so they survive a redeploy. Never throws. */
export async function persistVoiceResults(newRecording?: {
  bankId: string;
  id: string;
  wav: Buffer;
}) {
  const b = bucket();
  if (!b) return;
  try {
    if (newRecording)
      await saveRecording(
        `voice-evals-${newRecording.bankId}`,
        newRecording.id,
        newRecording.wav,
        'audio/wav'
      );
    const bk = await b;
    // Merge what other instances saved meanwhile, so overlapping instances never drop results.
    const other = await readNewest(bk).catch(() => null);
    if (other) mergeSaved(other);
    const s = voiceStore();
    const body = JSON.stringify({
      roundtrip: [...s.roundtrip.values()],
      v2v: s.v2v.filter((r) => !r.pinned)
    });
    const name = `${STATE_PREFIX}${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    await bk.file(name).save(body, { contentType: 'application/json', resumable: false });
    persistence.lastSavedAt = new Date().toISOString();
  } catch (e) {
    persistence.lastError = `persist: ${e instanceof Error ? e.message : JSON.stringify(e)}`;
    console.warn('[voice-evals] GCS persist failed', persistence.lastError);
  }
}

/** Latest result per scenario wins. */
function latestV2V(runs: V2VRun[]) {
  const m = new Map<string, V2VRun>();
  for (const r of runs) {
    const k = `${r.bankId}:${r.provider ?? 'openai-realtime'}:${r.scenarioId}`;
    const prev = m.get(k);
    if (!prev || prev.startedAt < r.startedAt) m.set(k, r);
  }
  return [...m.values()];
}

/**
 * Per-intent evidence for a bank. With `provider` (the bank's configured voice
 * stack), agent-side results from another stack are ignored, so the gate tests
 * the path that actually takes calls. Caller-side round-trip is stack-independent.
 */
export function voiceSummary(
  bankId: string,
  provider?: string
): Partial<Record<EvalIntent, VoiceIntentSummary>> {
  const sameStack = (p?: string) => !provider || (p ?? 'openai-realtime') === provider;
  const s = voiceStore();
  const out: Partial<Record<EvalIntent, VoiceIntentSummary>> = {};
  for (const c of s.roundtrip.values()) {
    if (c.bankId !== bankId || c.inconclusive) continue;
    if (c.direction === 'agent_says' && !sameStack(c.provider)) continue;
    const e = (out[c.intent] ??= {});
    const noisy = c.direction === 'caller_says' && c.condition !== 'clean';
    const r = noisy
      ? (e.robustness ??= { passed: 0, total: 0, failures: [] })
      : (e.roundtrip ??= { passed: 0, total: 0, failures: [] });
    r.total++;
    if (c.passed) r.passed++;
    else r.failures.push(c.id);
  }
  for (const run of latestV2V(s.v2v)) {
    if (run.bankId !== bankId || !sameStack(run.provider)) continue;
    const e = (out[run.intent] ??= {});
    const v = (e.v2v ??= { passed: 0, total: 0, runIds: [] });
    v.total++;
    if (run.passed) v.passed++;
    v.runIds.push(run.id);
  }
  return out;
}

/** The voice part of the go-live gate. Missing evidence never blocks; failing evidence does. */
export function voiceGate(s?: VoiceIntentSummary): { ok: boolean; note: string } {
  if (!s || (!s.roundtrip && !s.v2v && !s.robustness))
    return { ok: true, note: 'voice not sampled yet' };
  const parts: string[] = [];
  let ok = true;
  if (s.roundtrip) {
    parts.push(`round-trip ${s.roundtrip.passed}/${s.roundtrip.total}`);
    if (s.roundtrip.passed < s.roundtrip.total) ok = false;
  }
  if (s.robustness) parts.push(`noisy line ${s.robustness.passed}/${s.robustness.total}`);
  if (s.v2v) {
    parts.push(`voice-to-voice ${s.v2v.passed}/${s.v2v.total}`);
    if (s.v2v.passed / s.v2v.total < 0.8) ok = false;
  }
  return { ok, note: parts.join(', ') };
}
