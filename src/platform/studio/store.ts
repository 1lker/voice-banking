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
import { registerCatalog, setIntentStatus } from '../catalog/loader';
import { allIntents } from '../catalog/schema';
import { llmAvailable } from './compile';
import { evaluatePack } from './evaluate';
import { loadMaterials } from './materials';
import { buildReceipt } from './receipt';
import type {
  BankPack,
  EvalReport,
  IntentKey,
  Materials,
  RolloutMode,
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
  /** Timestamped steps of this deployment, for the deployment receipt. */
  log: StudioEvent[];
}

const g = globalThis as unknown as { __vbStudio?: Store };

export function studio(): Store {
  return (g.__vbStudio ??= {
    materials: loadMaterials(),
    pack: null,
    engine: null,
    report: null,
    shadow: new Set(),
    log: []
  });
}

/** Records one step of the deployment (who triggered it and when). */
export function logEvent(type: StudioEvent['type'], data?: StudioEvent['data']) {
  studio().log.push({ type, at: Date.now(), data });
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
  s.materials = m;
  s.pack = null;
  s.engine = null;
  s.report = null;
  s.shadow = new Set();
  s.log = [];
}

export function setPack(pack: BankPack, engine: string) {
  const s = studio();
  s.pack = pack;
  s.engine = engine;
  s.report = null;
  logEvent('compiled', { engine });
}

export async function runEvaluation() {
  const s = studio();
  if (!s.pack) throw new Error('Compile a bank pack first');
  logEvent('evaluate_started');
  s.report = await evaluatePack(s.pack, s.materials, adapterFactory(s.pack));
  logEvent('evaluated');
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
  return { ok: true, bankId: live.id, callLink: studioState().callLink };
}

export function setRollout(intent: IntentKey, mode: RolloutMode) {
  const s = studio();
  const bank = liveBank();
  if (!bank) throw new Error('Deploy the bank first');
  if (intent === 'human_handoff') return rolloutOf();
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
  return rolloutOf();
}

export function resetStudio() {
  const s = studio();
  if (s.pack && registeredBanks().has(s.pack.config.id)) unregisterBank(s.pack.config.id);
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
