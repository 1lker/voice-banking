import 'server-only';
import fs from 'node:fs';
import path from 'node:path';
import { ACTIONS } from '@/platform/actions/registry';
import { buildInstructions, buildTools } from '@/platform/agent/build';
import { SCENARIOS } from '@/platform/evals/suite';
import { voiceStore } from '@/platform/evals/voice/results';
import { startCall } from '@/platform/runtime/calls';
import { handleToolCall } from '@/platform/runtime/orchestrator';
import {
  getAdapter,
  registeredBanks,
  rt,
  setActiveBank,
  withIsolatedRuntime
} from '@/platform/runtime/state';
import type { CallRecord } from '@/platform/runtime/types';
import { compileBankPack } from '@/platform/studio/compile';
import { SHADOW_GATE, evaluatePack } from '@/platform/studio/evaluate';
import { adapterFactory, studio, studioState } from '@/platform/studio/store';
import type { BankPack, EvalReport } from '@/platform/studio/types';
import { LAB_CANDIDATES, voteSummary } from '@/platform/voice/lab';
import { resolveTuning } from '@/platform/voice/tuning';
import type {
  BankFact,
  CodeArea,
  CodebaseFacts,
  Decision,
  Dist,
  EvalSnapshot,
  LiveFacts,
  ScenarioRun,
  ShadowFact,
  TraceStep
} from './types';

function dist(xs: number[]): Dist {
  if (!xs.length) return { n: 0, p50: 0, p95: 0, max: 0 };
  const s = [...xs].sort((a, b) => a - b);
  const q = (p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  const r = (x: number) => Math.round(x * 100) / 100;
  return { n: s.length, p50: r(q(0.5)), p95: r(q(0.95)), max: r(s[s.length - 1]) };
}

const steps = (calls: Iterable<CallRecord>): TraceStep[] =>
  [...calls].flatMap((c) =>
    c.toolCalls.map((t) => ({
      tool: t.name,
      decision: (t.decision ?? 'invalid') as TraceStep['decision'],
      rules: t.rules ?? [],
      latencyMs: t.latencyMs ?? null
    }))
  );

/** Every suite scenario against every bank, each in a throw-away runtime, keeping the policy trace. */
async function runTracedSuite(): Promise<LiveFacts['suite']> {
  const t0 = performance.now();
  const runs: ScenarioRun[] = [];
  for (const b of rt().banks.map((x) => x.id)) {
    for (const s of SCENARIOS) {
      const t = performance.now();
      const run = await withIsolatedRuntime(async () => {
        let error: string | undefined;
        try {
          await s.run(b);
        } catch (e) {
          error = e instanceof Error ? e.message : String(e);
        }
        return { error, steps: steps(rt().calls.values()) };
      });
      runs.push({
        bankId: b,
        scenario: s.id,
        area: s.area,
        title: s.title,
        passed: !run.error,
        error: run.error,
        ms: Math.round(performance.now() - t),
        steps: run.steps.filter((x) => !x.tool.startsWith('confirm'))
      });
    }
  }
  return {
    ranAt: new Date().toISOString(),
    ms: Math.round(performance.now() - t0),
    scenarios: SCENARIOS.length,
    runs
  };
}

/** Times the real tool path in-process (no network, simulated core). */
async function benchToolPath(): Promise<LiveFacts['toolPath']> {
  return withIsolatedRuntime(async () => {
    const bank = rt().banks[0];
    setActiveBank(bank.id);
    const { call } = await startCall({ channel: 'web', mode: 'ptt' });
    const read: number[] = [];
    for (let i = 0; i < 45; i++) {
      const t = performance.now();
      await handleToolCall(call.id, 'get_balance_spending', {});
      read.push(performance.now() - t);
    }
    // First calls warm the JIT; keep the steady state.
    return { read: dist(read.slice(5)) };
  });
}

async function bankFacts(): Promise<BankFact[]> {
  const studioIds = new Set(registeredBanks().keys());
  return withIsolatedRuntime(async () => {
    const out: BankFact[] = [];
    for (const b of rt().banks) {
      const customer = await getAdapter(b.id).getCustomer(b.demoCustomers[0].id);
      const tools = buildTools(b, b.defaultLanguage);
      const tuning = resolveTuning(b.voice.tuning);
      out.push({
        id: b.id,
        name: b.name,
        country: b.country,
        currency: b.currency,
        languages: b.languages,
        adapter: b.core.adapter,
        persona: b.persona.name,
        voice: { provider: b.voice.provider, model: b.voice.model, voice: b.voice.voice },
        actions: Object.entries(b.actions)
          .filter(([, v]) => v.enabled)
          .map(([k]) => k),
        source: studioIds.has(b.id) ? 'studio' : 'yaml',
        policy: {
          disputeAutoApproveMax: b.policy.dispute.autoApproveMax,
          disputeMaxAgeDays: b.policy.dispute.maxAgeDays,
          feeWaiversPerYear: b.policy.fees.waiveMaxPerYear,
          flagsRequiringHuman: b.policy.escalation.flagsRequiringHuman,
          triggerPhrases: b.policy.escalation.triggerPhrases.length
        },
        context: {
          tools: tools.length,
          toolSchemaChars: JSON.stringify(tools).length,
          instructionChars: customer
            ? buildInstructions(b, customer, b.defaultLanguage, 'phone').length
            : 0
        },
        turn: {
          type: tuning.turnDetection.type,
          eagerness: tuning.turnDetection.eagerness,
          silenceMs: tuning.turnDetection.silenceMs,
          prefixPaddingMs: tuning.turnDetection.prefixPaddingMs,
          reasoningEffort: tuning.reasoningEffort,
          preambles: tuning.preambles,
          interrupt: tuning.turnDetection.interruptResponse
        }
      });
    }
    return out;
  });
}

/** Reviewed compile output, evaluated once per process (deterministic: same materials, same result). */
let reviewed: Promise<{ pack: BankPack; report: EvalReport }> | null = null;
function reviewedShadow() {
  reviewed ??= (async () => {
    const m = studio().materials;
    const pack = await compileBankPack(m, () => {}, { llm: false });
    return { pack, report: await evaluatePack(pack, m, adapterFactory(pack)) };
  })().catch((e) => {
    reviewed = null;
    throw e;
  });
  return reviewed;
}

async function shadowFacts(): Promise<ShadowFact | null> {
  const s = studio();
  const live = s.pack && s.report ? { pack: s.pack, report: s.report } : null;
  const { pack, report } = live ?? (await reviewedShadow());
  const cases = report.shadowCases;
  return {
    source: live ? 'studio' : 'reviewed-pack',
    bankId: pack.config.id,
    bankName: pack.config.name,
    ranAt: report.ranAt,
    calls: cases.length,
    agree: cases.filter((c) => c.agree).length,
    deviations: cases.filter((c) => c.humanDeviation).length,
    mismatches: cases.filter((c) => !c.agree && !c.humanDeviation).length,
    suite: report.suite,
    intents: report.intents.map((i) => ({
      key: i.key,
      label: i.label.en,
      calls: i.shadow.calls,
      intentAccuracy: i.shadow.intentAccuracy,
      agreement: i.shadow.agreement,
      policyAgreement: i.shadow.policyAgreement,
      suite: { passed: i.suite.passed, total: i.suite.total },
      recommendation: i.recommendation,
      reason: i.reason
    })),
    cases: cases.map((c) => ({
      callId: c.callId,
      language: c.language,
      humanIntent: c.humanIntent,
      agentIntent: c.agentIntent,
      humanDecision: c.humanDecision,
      agentDecision: c.agentDecision,
      agree: c.agree,
      humanDeviation: c.humanDeviation,
      explanation: c.explanation
    })),
    gaps: report.gaps.length,
    materials: {
      transcripts: s.materials.transcripts.length,
      procedures: s.materials.procedures.length,
      files: s.materials.files.length
    }
  };
}

function voiceFacts(): LiveFacts['voice'] {
  const s = voiceStore();
  const rt = [...s.roundtrip.values()].filter((c) => !c.inconclusive);
  const latest = new Map<string, (typeof s.v2v)[number]>();
  for (const r of s.v2v) {
    const k = `${r.bankId}:${r.scenarioId}`;
    if (!latest.get(k) || latest.get(k)!.startedAt < r.startedAt) latest.set(k, r);
  }
  const runs = [...latest.values()];
  const turns = runs.flatMap((r) => r.turns.filter((t) => t.speaker === 'agent'));
  const fa = turns.map((t) => t.latencyMs).filter((x): x is number => typeof x === 'number');
  const tm = turns.map((t) => t.toolMs).filter((x): x is number => typeof x === 'number');
  const maxAt = (xs: (string | undefined)[]) =>
    xs
      .filter((x): x is string => !!x)
      .sort()
      .at(-1) ?? null;
  return {
    roundtrip: {
      passed: rt.filter((c) => c.passed).length,
      total: rt.length,
      lastRunAt: maxAt(rt.map((c) => c.ranAt))
    },
    v2v: {
      passed: runs.filter((r) => r.passed).length,
      total: runs.length,
      lastRunAt: maxAt(runs.map((r) => r.startedAt)),
      pinned: runs.filter((r) => r.pinned).length
    },
    firstAudio: fa.length ? dist(fa) : null,
    toolMs: tm.length ? dist(tm) : null
  };
}

function trafficFacts(): LiveFacts['traffic'] {
  const all = [...rt().calls.values()];
  const real = all.filter((c) => !c.seeded);
  const tc = real.flatMap((c) => c.toolCalls);
  const decisions: Record<Decision, number> = { allow: 0, confirm: 0, deny: 0, escalate: 0 };
  for (const t of tc) if (t.decision) decisions[t.decision]++;
  const lat = tc.map((t) => t.latencyMs).filter((x): x is number => typeof x === 'number');
  return {
    calls: real.length,
    seededCalls: all.length - real.length,
    toolCalls: tc.length,
    decisions,
    toolLatency: lat.length ? dist(lat) : null
  };
}

async function computeLiveFacts(): Promise<LiveFacts> {
  const [suite, toolPath, banks, shadow] = await Promise.all([
    runTracedSuite(),
    benchToolPath(),
    bankFacts(),
    shadowFacts().catch(() => null)
  ]);
  const st = studioState();
  return {
    generatedAt: new Date().toISOString(),
    activeBankId: rt().activeBankId,
    banks,
    actions: Object.entries(ACTIONS).map(([key, a]) => ({
      key,
      tool: a.name,
      intent: a.intent,
      description: a.description.en
    })),
    suite,
    toolPath,
    shadow,
    voice: voiceFacts(),
    voiceLab: (() => {
      const v = voteSummary();
      return {
        total: v.total,
        candidates: LAB_CANDIDATES.map((c) => ({
          id: c.id,
          label: c.label,
          wins: v.tally[c.id]?.wins ?? 0,
          losses: v.tally[c.id]?.losses ?? 0
        }))
      };
    })(),
    gate: SHADOW_GATE,
    pipeline: {
      compiled: !!st.pack,
      engine: st.compileEngine,
      deployed: st.deployed,
      rollout: st.rollout
    },
    traffic: trafficFacts()
  };
}

/** Recomputed at most every 15 s; concurrent viewers share one run. */
const TTL_MS = 15_000;
let cached: { at: number; p: Promise<LiveFacts> } | null = null;
export function getLiveFacts(): Promise<LiveFacts> {
  if (!cached || Date.now() - cached.at > TTL_MS) {
    const p = computeLiveFacts();
    cached = { at: Date.now(), p };
    p.catch(() => (cached = null));
  }
  return cached.p;
}

// ---------------------------------------------------------------------------
// Codebase facts: read from the source tree. The route that serves these is
// prerendered at build time, so they are regenerated on every deploy.

const ROOT = () => process.cwd();

function walk(dir: string, exts = /\.(ts|tsx)$/): string[] {
  const abs = path.join(/* turbopackIgnore: true */ ROOT(), dir);
  if (!fs.existsSync(abs)) return [];
  return fs.readdirSync(abs, { withFileTypes: true }).flatMap((e) => {
    const rel = path.join(dir, e.name);
    if (e.isDirectory()) return walk(rel, exts);
    return exts.test(e.name) ? [rel] : [];
  });
}

const read = (rel: string) =>
  fs.readFileSync(path.join(/* turbopackIgnore: true */ ROOT(), rel), 'utf8');
const loc = (rel: string) =>
  read(rel)
    .split('\n')
    .filter((l) => l.trim()).length;

function area(id: string, label: string, kind: CodeArea['kind'], files: string[]): CodeArea {
  return { id, label, kind, files: files.length, lines: files.reduce((n, f) => n + loc(f), 0) };
}

export function getCodebaseFacts(): CodebaseFacts {
  const P = 'src/platform';
  const sub = (d: string) => walk(`${P}/${d}`);
  const perBankAdapters = ['tr-core/adapter.ts', 'us-core/adapter.ts'].map(
    (f) => `${P}/adapters/${f}`
  );
  const simulatedCores = walk(`${P}/adapters`).filter(
    (f) => /(tr-core|us-core)\//.test(f) && !perBankAdapters.includes(f)
  );
  const sharedAdapter = walk(`${P}/adapters`).filter(
    (f) => !perBankAdapters.includes(f) && !simulatedCores.includes(f)
  );
  const bankYaml = walk('banks', /\.ya?ml$/);
  const areas: CodeArea[] = [
    area('agent', 'Agent (prompt + tool schemas)', 'shared', sub('agent')),
    area('policy', 'Policy engine', 'shared', sub('policy')),
    area('actions', 'Actions', 'shared', sub('actions')),
    area('runtime', 'Runtime + orchestrator', 'shared', sub('runtime')),
    area('voice', 'Voice providers + tuning', 'shared', sub('voice')),
    area('adapter-shared', 'Canonical model + mapped adapter', 'shared', [
      ...sharedAdapter,
      ...sub('domain'),
      ...sub('config')
    ]),
    area('studio', 'Deployment compiler', 'shared', sub('studio')),
    area('evals', 'Eval suites', 'shared', [...sub('evals'), ...walk('evals')]),
    area('ops', 'Back-office agents', 'shared', sub('ops')),
    area(
      'per-bank',
      'Hand-written bank adapters',
      'per-bank',
      perBankAdapters.filter((f) => fs.existsSync(path.join(/* turbopackIgnore: true */ ROOT(), f)))
    ),
    area('sim', 'Simulated bank cores (demo only)', 'test', simulatedCores),
    area('config', 'Bank packs (YAML)', 'config', bankYaml),
    area('ui', 'Console UI + API routes', 'ui', [...walk('src/features'), ...walk('src/app')])
  ];
  // Any platform module added later still counts, under "Other platform".
  const counted = new Set([
    ...sub('agent'),
    ...sub('policy'),
    ...sub('actions'),
    ...sub('runtime'),
    ...sub('voice'),
    ...walk(`${P}/adapters`),
    ...sub('domain'),
    ...sub('config'),
    ...sub('studio'),
    ...sub('evals'),
    ...sub('ops')
  ]);
  const other = walk(P).filter((f) => !counted.has(f));
  if (other.length)
    areas.splice(9, 0, area('other', 'Other platform (audit, catalog, …)', 'shared', other));

  const testFiles = walk('evals').filter((f) => f.endsWith('.test.ts'));
  const cases = testFiles.reduce((n, f) => n + (read(f).match(/^\s*it\(/gm)?.length ?? 0), 0);

  const snapshots: EvalSnapshot[] = walk('evals/results', /\.json$/).flatMap((f) => {
    try {
      const j = JSON.parse(read(f)) as EvalSnapshot;
      return j && typeof j.tier === 'string' && Array.isArray(j.scenarios) ? [j] : [];
    } catch {
      return [];
    }
  });

  let env: string[] = [];
  try {
    env = read('env.example.txt')
      .split('\n')
      .map((l) => l.match(/^([A-Z][A-Z0-9_]+)=/)?.[1])
      .filter((x): x is string => !!x);
    env = [...new Set(env)];
  } catch {}

  let commit: string | null = process.env.GIT_SHA ?? process.env.COMMIT_SHA ?? null;
  if (!commit) {
    try {
      const head = read('.git/HEAD').trim();
      commit = head.startsWith('ref: ') ? read(`.git/${head.slice(5)}`).trim() : head;
    } catch {}
  }

  return {
    builtAt: new Date().toISOString(),
    commit: commit?.slice(0, 7) ?? null,
    areas,
    bankFiles: bankYaml.map((f) => ({ file: path.basename(f), lines: loc(f) })),
    tests: { files: testFiles.length, cases },
    snapshots,
    env
  };
}
