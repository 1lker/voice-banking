/**
 * Fits the router's confidence calibration on the 'dev' half of the
 * out-of-distribution set and writes the lexical-only snapshot for 'test'.
 *
 *   bun scripts/router-calibrate.ts                 lexical stage (runs anywhere)
 *   bun scripts/router-calibrate.ts dev-raw.json    also the semantic stage, from a live dev run
 *                                                   (POST /api/catalog/router-eval {split:'dev', raw:true})
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  CALIBRATION,
  fitLogistic,
  lexConfidence,
  lexFeatureVector,
  semConfidence,
  semFeatureVector,
  thresholdFor,
  type Calibration,
  type LexFeatures,
  type SemFeatures
} from '../src/platform/catalog/calibration';
import { decideFast, lexFeatures } from '../src/platform/catalog/cascade';
import { matchesExpect, OOD_SET } from '../src/platform/catalog/eval/ood-set';
import { runOodEval, summarize } from '../src/platform/catalog/eval/run';
import { buildIndex, lexicalRoute } from '../src/platform/catalog/router';
import { allIntents } from '../src/platform/catalog/schema';
import { seedCatalog } from '../src/platform/catalog/seed';

const dir = path.join(import.meta.dirname, '../src/platform/catalog');
const catalog = seedCatalog({ id: 'bogazici', name: 'Boğaziçi Bank' });
const index = buildIndex(catalog);
const byId = new Map(allIntents(catalog).map((i) => [i.id, i]));
const dev = OOD_SET.filter((c) => c.split === 'dev');
const TARGET_PRECISION = 0.95;

const cal: Calibration = structuredClone(CALIBRATION);

// Lexical: P(top-1 is right) from score, coverage, margin, single-token, fuzzy.
{
  const xs: number[][] = [];
  const ys: number[] = [];
  const fs_: LexFeatures[] = [];
  for (const c of dev) {
    const r = lexicalRoute(index, c.say, 10);
    if (!r.contentTokens || !r.hits.length) continue;
    const f = lexFeatures(r);
    fs_.push(f);
    xs.push(lexFeatureVector(f));
    ys.push(matchesExpect(r.hits[0].intentId, c.expect) ? 1 : 0);
  }
  cal.lexical.weights = fitLogistic(xs, ys);
  const conf = fs_.map((f) => lexConfidence(f, cal));
  // The dev half is small, so the fitted threshold is noisy: never accept below 0.9 at the stage nobody double-checks.
  cal.lexical.accept = Math.max(0.9, thresholdFor(conf, ys.map(Boolean), TARGET_PRECISION));
  console.log(`lexical: n=${xs.length} weights=${cal.lexical.weights} accept>=${cal.lexical.accept}`);
}

// Semantic: from a live dev run with raw stage traces.
const rawFile = process.argv[2];
if (rawFile) {
  const j = JSON.parse(fs.readFileSync(rawFile, 'utf8')) as {
    raw: { say: string; stages: { stage: string; top?: { intentId: string }; features?: SemFeatures }[] }[];
  };
  const xs: number[][] = [];
  const ys: number[] = [];
  const fs_: SemFeatures[] = [];
  const cos: { c: number; inScope: boolean }[] = [];
  for (const r of j.raw) {
    const c = dev.find((d) => d.say === r.say);
    const st = r.stages.find((s) => s.stage === 'semantic');
    if (!c || !st?.features || !st.top) continue;
    fs_.push(st.features);
    xs.push(semFeatureVector(st.features));
    ys.push(matchesExpect(st.top.intentId, c.expect) ? 1 : 0);
    cos.push({ c: st.features.cosine, inScope: c.expect.length > 0 });
  }
  if (xs.length >= 30) {
    cal.semantic.weights = fitLogistic(xs, ys);
    const conf = fs_.map((f) => semConfidence(f, cal));
    cal.semantic.accept = thresholdFor(conf, ys.map(Boolean), TARGET_PRECISION);
    // Off-domain floor: the highest cosine below which no in-scope dev utterance falls (minus a small guard).
    const minIn = Math.min(...cos.filter((x) => x.inScope).map((x) => x.c));
    cal.semantic.floor = +Math.max(0, minIn - 0.02).toFixed(3);
    cal.semantic.provisional = false;
    console.log(
      `semantic: n=${xs.length} weights=${cal.semantic.weights} accept>=${cal.semantic.accept} floor=${cal.semantic.floor}`
    );
  } else console.log(`semantic: only ${xs.length} usable rows, left unchanged`);
}

cal.fittedAt = new Date().toISOString().slice(0, 10);
fs.writeFileSync(path.join(dir, 'calibration.json'), JSON.stringify(cal, null, 2) + '\n');

// Lexical-only snapshot on the held-out half, with the calibration just fitted.
const rows = await runOodEval((t) => decideFast({ index, byId, calibration: cal }, t), {
  split: 'test'
});
const report = summarize(rows, {
  mode: 'gate + lexical only (no model reachable)',
  models: { embed: null, judge: null },
  split: 'test'
});
// The committed snapshot is the live full-cascade run; overwrite it only on request.
if (process.argv.includes('--write-snapshot'))
  fs.writeFileSync(path.join(dir, 'eval/snapshot.json'), JSON.stringify(report, null, 1) + '\n');
const { rows: _rows, ...head } = report;
console.log(JSON.stringify(head, null, 1));
