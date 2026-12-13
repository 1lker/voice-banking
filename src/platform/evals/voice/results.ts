import 'server-only';
import fs from 'node:fs';
import path from 'node:path';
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

export function recording(id: string): Buffer | null {
  const s = voiceStore();
  const mem = s.recordings.get(id);
  if (mem) return mem;
  const file = path.join(PINNED_AUDIO, `${id.replace(/[^\w-]/g, '')}.wav`);
  return fs.existsSync(file) ? fs.readFileSync(file) : null;
}

/** Latest result per scenario wins. */
function latestV2V(runs: V2VRun[]) {
  const m = new Map<string, V2VRun>();
  for (const r of runs) {
    const k = `${r.bankId}:${r.scenarioId}`;
    const prev = m.get(k);
    if (!prev || prev.startedAt < r.startedAt) m.set(k, r);
  }
  return [...m.values()];
}

export function voiceSummary(bankId: string): Partial<Record<EvalIntent, VoiceIntentSummary>> {
  const s = voiceStore();
  const out: Partial<Record<EvalIntent, VoiceIntentSummary>> = {};
  for (const c of s.roundtrip.values()) {
    if (c.bankId !== bankId || c.inconclusive) continue;
    const e = (out[c.intent] ??= {});
    const r = (e.roundtrip ??= { passed: 0, total: 0, failures: [] });
    r.total++;
    if (c.passed) r.passed++;
    else r.failures.push(c.id);
  }
  for (const run of latestV2V(s.v2v)) {
    if (run.bankId !== bankId) continue;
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
  if (!s || (!s.roundtrip && !s.v2v)) return { ok: true, note: 'voice not sampled yet' };
  const parts: string[] = [];
  let ok = true;
  if (s.roundtrip) {
    parts.push(`round-trip ${s.roundtrip.passed}/${s.roundtrip.total}`);
    if (s.roundtrip.passed < s.roundtrip.total) ok = false;
  }
  if (s.v2v) {
    parts.push(`voice-to-voice ${s.v2v.passed}/${s.v2v.total}`);
    if (s.v2v.passed / s.v2v.total < 0.8) ok = false;
  }
  return { ok, note: parts.join(', ') };
}
