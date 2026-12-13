import 'server-only';
import { MappedCoreAdapter } from '../adapters/mapped-core/adapter';
import type { BankConfig } from '../config/schema';
import {
  emit,
  getBank,
  registerBank,
  registeredBanks,
  rt,
  setActiveBank,
  unregisterBank
} from '../runtime/state';
import { registerCatalog, setIntentStatus, unregisterCatalog } from '../catalog/loader';
import { allIntents } from '../catalog/schema';
import { llmAvailable } from './compile';
import { evaluatePack } from './evaluate';
import { DEFAULT_MATERIALS, loadMaterials } from './materials';
import { buildReceipt } from './receipt';
import { buildRecord, earlierBanks, inheritApprovals, marketPack, type RunState } from './flywheel';
import { ledgerNow, ledgerPersisted, loadLedger, saveDeployment } from './ledger';
import type { DeploymentRecord } from './flywheel-types';
import { bankScenarios, generateScenarios, scenariosAsTranscripts } from './scenarios';
import type {
  BankPack,
  EvalReport,
  IntentKey,
  Materials,
  RolloutMode,
  Scenario,
  ScenarioReview,
  Signoff,
  StudioEvent,
  StudioState
} from './types';

interface Store {
  materials: Materials;
  pack: BankPack | null;
  engine: string | null;
  report: EvalReport | null;
  /** Intents the operator put in shadow (enabled=false but observed). */
  shadow: Set<string>;
  /** Bank test team reviews per intent. */
  signoffs: Record<string, Signoff>;
  /** Timestamped steps of this deployment, for the deployment receipt. */
  log: StudioEvent[];
  /** The co-evaluation set: bank-provided + generated scenarios with the bank's review. */
  scenarios: Scenario[];
}

/** Bundles the Studio ships: the main demo bank plus banks to "bring" live. */
export const SAMPLES = [
  {
    id: 'isbank',
    dir: 'samples/isbank',
    name: 'Türkiye İş Bankası',
    logo: '/banks/isbank/logo.svg',
    note: 'New bank: public documents + bank-provided sources, no transcripts',
    reviewed: true
  },
  {
    id: 'yapikredi',
    dir: 'yapikredi',
    name: 'Yapı Kredi',
    logo: '/banks/yapikredi/logo.svg',
    note: 'Live bank: how its pack was compiled',
    reviewed: true
  },
  {
    id: 'chase',
    dir: 'samples/chase',
    name: 'Chase',
    logo: '/banks/chase/logo.svg',
    note: 'US bank: public documents + bank-provided sources, no transcripts',
    reviewed: true
  },
  {
    id: 'kapadokya',
    dir: 'kapadokya',
    name: 'Kapadokya Katılım',
    note: 'Fictional bank with 18 historical call transcripts',
    reviewed: true
  },
  {
    id: 'lakeside',
    dir: 'samples/lakeside',
    name: 'Lakeside Federal Credit Union',
    note: 'US credit union, compiled live by the model',
    reviewed: false
  }
] as const;

export function loadSample(id: string): Materials {
  const s = SAMPLES.find((x) => x.id === id);
  if (!s) throw new Error(`Unknown sample ${id}`);
  const m = loadMaterials(s.dir);
  return s.reviewed ? m : { ...m, bankName: s.name, uploaded: true };
}

const g = globalThis as unknown as { __vbStudio?: Store };

export function studio(): Store {
  return (g.__vbStudio ??= {
    materials: loadMaterials(DEFAULT_MATERIALS),
    pack: null,
    engine: null,
    report: null,
    shadow: new Set(),
    signoffs: {},
    log: [],
    scenarios: []
  });
}

/** Records one step of the deployment (who triggered it and when). */
export function logEvent(type: StudioEvent['type'], data?: StudioEvent['data']) {
  studio().log.push({ type, at: Date.now(), data });
}

/** The run in the Studio now, as the flywheel measures it. */
export function runState(): RunState | null {
  const s = studio();
  if (!s.pack) return null;
  return {
    pack: s.pack,
    engine: s.engine,
    report: s.report,
    scenarios: s.scenarios,
    signoffs: s.signoffs,
    log: s.log,
    deployed: registeredBanks().has(s.pack.config.id)
  };
}

/** Writes the live deployment to the ledger; called after every step that changes it. */
export function snapshotDeployment() {
  const run = runState();
  if (!run?.deployed) return;
  const write = (l: DeploymentRecord[]) => saveDeployment(buildRecord(run, l));
  if (ledgerPersisted())
    void loadLedger()
      .then(write)
      .catch(() => write(ledgerNow()));
  else write(ledgerNow());
}

export function adapterFactory(pack: BankPack) {
  return () => new MappedCoreAdapter(pack.studio.adapterMapping, pack.config.currency);
}

function liveBank(): BankConfig | null {
  const s = studio();
  return s.pack ? (rt().banks.find((b) => b.id === s.pack!.config.id) ?? null) : null;
}

export function rolloutOf(): Record<string, RolloutMode> {
  const s = studio();
  const bank = liveBank();
  if (!s.pack || !bank) return {};
  return Object.fromEntries(
    s.pack.studio.intents.map((i) => [
      i.key,
      bank.actions[i.key]?.enabled ? 'live' : s.shadow.has(i.key) ? 'shadow' : 'off'
    ])
  );
}

export function studioState(): StudioState {
  const s = studio();
  const { transcripts, procedures, apiSpec: _a, sandbox: _s, ...rest } = s.materials;
  const deployed = !!liveBank();
  return {
    materials: {
      ...rest,
      transcripts: transcripts.length,
      procedures: procedures.length
    },
    llmAvailable: llmAvailable(),
    pack: s.pack,
    compileEngine: s.engine,
    report: s.report,
    deployed,
    rollout: rolloutOf(),
    signoffs: s.signoffs,
    scenarios: s.scenarios,
    samples: SAMPLES.map(({ id, name, note, ...r }) => ({
      id,
      name,
      note,
      logo: 'logo' in r ? r.logo : undefined
    })),
    callLink:
      deployed && s.pack
        ? `/call?bank=${s.pack.config.id}&lang=${s.pack.config.defaultLanguage}`
        : null,
    receipt: deployed && s.pack ? buildReceipt(s.pack, s.report, s.log, rolloutOf()) : null
  };
}

/** Swap in uploaded materials (a new bank). Keeps any bank that is already deployed. */
export function setMaterials(m: Materials) {
  const s = studio();
  // A catalog left registered by an earlier deploy of this bank id (not live now) would show
  // its shadow statuses to the next evaluation.
  if (!registeredBanks().has(m.id)) unregisterCatalog(m.id);
  s.materials = m;
  s.pack = null;
  s.engine = null;
  s.report = null;
  s.shadow = new Set();
  s.signoffs = {};
  s.log = [];
  s.scenarios = [];
}

export function setPack(pack: BankPack, engine: string) {
  const s = studio();
  s.pack = pack;
  s.engine = engine;
  s.report = null;
  s.signoffs = {};
  s.scenarios = bankScenarios(pack, s.materials);
  logEvent('compiled', { engine });
}

/** Generate scenarios from the sources (replaces earlier generated ones, keeps the bank's). */
export async function generate() {
  const s = studio();
  if (!s.pack) throw new Error('Compile a bank pack first');
  const gen = await generateScenarios(s.pack, s.materials, adapterFactory(s.pack)());
  // Approvals already given by a test team in the same market carry over (traceable, revocable).
  const precedent = marketPack(
    earlierBanks(await loadLedger(), s.pack.config.id),
    s.pack.config.country
  );
  s.scenarios = [
    ...s.scenarios.filter((x) => x.origin === 'bank'),
    ...inheritApprovals(gen, precedent).scenarios
  ];
  s.report = null;
  snapshotDeployment();
  return s.scenarios;
}

/** The bank test team reviews one scenario (or every pending one of an intent). */
export function reviewScenario(input: {
  id?: string;
  intent?: string;
  status: ScenarioReview;
  reviewer?: string;
  comment?: string;
  expected?: Scenario['expected'];
  says?: string;
}) {
  const s = studio();
  const at = new Date().toISOString();
  const targets = input.id
    ? s.scenarios.filter((x) => x.id === input.id)
    : s.scenarios.filter(
        (x) => x.review.status === 'pending' && (!input.intent || x.intent === input.intent)
      );
  if (!targets.length) throw new Error('No matching scenario');
  for (const x of targets) {
    const edited =
      (input.expected && input.expected !== x.expected) || (input.says && input.says !== x.says);
    if (input.expected) x.expected = input.expected;
    if (input.says) x.says = input.says;
    // A review by this bank replaces an inherited approval: the decision is now its own.
    delete x.inherited;
    x.review = {
      status: edited && input.status === 'approved' ? 'edited' : input.status,
      reviewer: input.reviewer?.trim() || 'Bank QA',
      comment: input.comment?.trim() || undefined,
      at
    };
  }
  snapshotDeployment();
  return s.scenarios;
}

/** Bank test team review of one intent (lightweight: reviewer, comment, approve / request changes). */
export function signoff(input: Omit<Signoff, 'at'>) {
  const s = studio();
  if (!s.pack) throw new Error('Compile a bank pack first');
  if (!s.pack.studio.intents.some((i) => i.key === input.intent))
    throw new Error(`Unknown intent ${input.intent}`);
  s.signoffs[input.intent] = { ...input, at: new Date().toISOString() };
  // Requesting changes on a live intent takes it back to shadow.
  if (input.status === 'changes_requested' && rolloutOf()[input.intent] === 'live')
    setRollout(input.intent as IntentKey, 'shadow');
  snapshotDeployment();
  return s.signoffs;
}

export async function runEvaluation() {
  const s = studio();
  if (!s.pack) throw new Error('Compile a bank pack first');
  logEvent('evaluate_started');
  // Replay = historical calls + every scenario the bank has not rejected.
  const m = {
    ...s.materials,
    transcripts: [
      ...s.materials.transcripts.filter((t) => t.source !== 'bank_scenario'),
      ...scenariosAsTranscripts(s.scenarios)
    ]
  };
  s.report = await evaluatePack(s.pack, m, adapterFactory(s.pack));
  logEvent('evaluated');
  snapshotDeployment();
  return s.report;
}

/**
 * Deploy: register the pack in the running platform. Every intent starts in
 * shadow (humans handle, agent is scored); human handoff is always live.
 */
export function deploy() {
  const s = studio();
  if (!s.pack) throw new Error('Compile a bank pack first');
  const live = structuredClone(s.pack.config);
  s.shadow = new Set();
  for (const i of s.pack.studio.intents) {
    const on = i.key === 'human_handoff';
    live.actions[i.key] = { enabled: on };
    if (!on) s.shadow.add(i.key);
  }
  // Platform servicing tools start in shadow too: no bank scenarios or sign-off for them yet.
  for (const p of s.pack.studio.platform ?? []) live.actions[p.capability] = { enabled: false };
  registerBank(
    {
      config: s.pack.config,
      makeAdapter: adapterFactory(s.pack),
      yaml: s.pack.yaml
    },
    live
  );
  if (s.pack.studio.catalog) registerCatalog(live.id, s.pack.studio.catalog);
  setActiveBank(live.id);
  logEvent('deployed');
  snapshotDeployment();
  return { ok: true, bankId: live.id, callLink: studioState().callLink };
}

export function setRollout(intent: IntentKey, mode: RolloutMode) {
  const s = studio();
  const bank = liveBank();
  if (!bank) throw new Error('Deploy the bank first');
  if (intent === 'human_handoff') return rolloutOf();
  if (mode === 'live' && s.signoffs[intent]?.status !== 'approved')
    throw new Error(`${intent}: the bank's test team has not signed off this intent yet`);
  logEvent('rollout', { intent, mode });
  bank.actions[intent] = { enabled: mode === 'live' };
  if (mode === 'shadow') s.shadow.add(intent);
  else s.shadow.delete(intent);
  // Keep the compiled catalog intents of this capability in step with the rollout.
  for (const it of allIntents(s.pack?.studio.catalog ?? { bankId: '', version: 1, domains: [] }))
    if (it.capability === intent) {
      try {
        setIntentStatus(bank.id, it.id, mode);
      } catch {
        /* intent not in the live catalog */
      }
    }
  emit({
    bankId: bank.id,
    type: 'bank.updated',
    layer: 'agent',
    data: { key: intent, enabled: mode === 'live', mode }
  });
  snapshotDeployment();
  return rolloutOf();
}

export function resetStudio() {
  const s = studio();
  if (s.pack && registeredBanks().has(s.pack.config.id)) unregisterBank(s.pack.config.id);
  // Deploy registered the compiled catalog and rollout set its intents to shadow; a reset
  // bank must evaluate like a first run, not see last rehearsal's shadow statuses.
  if (s.pack) unregisterCatalog(s.pack.config.id);
  g.__vbStudio = undefined;
  studio();
}

/** Pipeline status for any bank, used by the pipeline nav and other pages. */
export function pipelineStatus(bankId: string) {
  const s = studio();
  const bank = getBank(bankId);
  const isStudio = s.pack?.config.id === bankId && registeredBanks().has(bankId);
  const live = Object.fromEntries(
    Object.keys(bank.actions).map((k) => [k, !!bank.actions[k]?.enabled])
  );
  if (!isStudio)
    return {
      bankId,
      source: 'shipped' as const,
      sources: true,
      compiled: true,
      evals: null,
      shadow: null,
      live
    };
  return {
    bankId,
    source: 'studio' as const,
    sources: true,
    compiled: true,
    evals: s.report ? s.report.suite : null,
    shadow: s.report
      ? Object.fromEntries(s.report.intents.map((i) => [i.key, i.shadow.policyAgreement]))
      : null,
    live,
    rollout: rolloutOf()
  };
}
