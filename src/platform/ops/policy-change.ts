import 'server-only';
import YAML from 'yaml';
import { db } from '../audit/persist';
import { readBankConfigSource } from '../config/loader';
import { BankConfigSchema, type BankConfig } from '../config/schema';
import { SCENARIOS, runScenario, type EvalResult } from '../evals/suite';
import { startCall } from '../runtime/calls';
import { handleToolCall } from '../runtime/orchestrator';
import { applyTeach, verifyTeach } from './teach';
import { ACTIONS } from '../actions/registry';
import {
  CAPABILITY_LABEL,
  CHANNELS,
  CHANNEL_LABEL,
  readRedirect,
  type Channel
} from '../policy/channel-redirect';
import { detectLang, jumpProblem, refusalFor, valueSaid } from './reading';
import { approvedLinesOf, generateScenarios, type GeneratedScenario } from './scenario-gen';
import {
  emit,
  getAdapter,
  getBank,
  newId,
  registeredBanks,
  rt,
  setActiveBank,
  withIsolatedRuntime
} from '../runtime/state';

/**
 * "The bank deploys by talking": the bank's operations lead states a rule in
 * plain words (by voice to the ops agent, or typed), and it becomes a pack
 * change whose provenance is that sentence. The change is evaluated against
 * the full eval suite (the gate), approved by the bank's test team, and only
 * then shipped to the live customer agent. Same rule as calls: the model
 * proposes, code decides. Only whitelisted policy knobs can change, and
 * platform guardrails (confirmation, read-back) are locked.
 */

export type KnobType = 'int' | 'money' | 'bool' | 'phrase' | 'redirect';

export interface Knob {
  path: string;
  type: KnobType;
  label: { tr: string; en: string };
  min?: number;
  max?: number;
  /** Platform guardrail: the ops agent may not change it. */
  locked?: string;
}

export const KNOBS: Knob[] = [
  {
    path: 'policy.fees.waiveMaxPerYear',
    type: 'int',
    min: 0,
    max: 12,
    label: {
      tr: 'Müşteri başına yıllık ücret iadesi',
      en: 'Fee refunds per customer per year'
    }
  },
  {
    path: 'policy.fees.waiveAmountMax',
    type: 'money',
    min: 0,
    max: 100000,
    label: {
      tr: 'Tek ücret iadesi üst limiti',
      en: 'Max amount of one fee refund'
    }
  },
  {
    path: 'policy.dispute.autoApproveMax',
    type: 'money',
    min: 0,
    max: 1000000,
    label: {
      tr: 'İtiraz otomatik onay limiti',
      en: 'Dispute auto-approve limit'
    }
  },
  {
    path: 'policy.dispute.provisionalCreditMax',
    type: 'money',
    min: 0,
    max: 1000000,
    label: { tr: 'Geçici iade üst limiti', en: 'Provisional credit limit' }
  },
  {
    path: 'policy.dispute.maxAgeDays',
    type: 'int',
    min: 1,
    max: 540,
    label: { tr: 'İtiraz süresi (gün)', en: 'Dispute window (days)' }
  },
  {
    path: 'policy.dispute.minTenureYearsForAutoApprove',
    type: 'int',
    min: 0,
    max: 30,
    label: {
      tr: 'Otomatik onay için asgari müşteri yılı',
      en: 'Min. tenure (years) for auto-approve'
    }
  },
  {
    path: 'policy.dispute.maxOpenDisputesPerCustomer',
    type: 'int',
    min: 0,
    max: 20,
    label: {
      tr: 'Müşteri başına açık itiraz',
      en: 'Open disputes per customer'
    }
  },
  {
    path: 'policy.card.autoReplaceOnLost',
    type: 'bool',
    label: {
      tr: 'Kayıp kartta otomatik yeni kart',
      en: 'Auto-replace lost cards'
    }
  },
  {
    path: 'policy.escalation.triggerPhrases',
    type: 'phrase',
    label: {
      tr: 'İnsana yönlendiren ifadeler',
      en: 'Phrases that route to a human'
    }
  },
  {
    path: 'policy.channelRedirects',
    type: 'redirect',
    label: {
      tr: 'Yalnızca başka kanaldan yapılan işlemler',
      en: 'Requests served on another channel only'
    }
  },
  {
    path: 'policy.card.requireConfirmation',
    type: 'bool',
    locked: 'Customer confirmation before any card change is a platform guardrail.',
    label: {
      tr: 'Kart işleminde müşteri onayı',
      en: 'Customer confirmation on card actions'
    }
  },
  {
    path: 'policy.readback.amounts',
    type: 'bool',
    locked: 'Reading amounts back is a platform guardrail.',
    label: { tr: 'Tutarları tekrar okuma', en: 'Read amounts back' }
  }
];

export interface Edit {
  path: string;
  label: string;
  from: unknown;
  to: unknown;
}

export interface Provenance {
  speaker: string;
  role: string;
  utterance: string;
  at: string;
  channel: 'voice' | 'text';
  sessionId?: string;
}

export interface DiffLine {
  kind: ' ' | '+' | '-';
  text: string;
  /** 1-based line number in the after (or before, for '-') file. */
  line: number;
}

export interface EvalGate {
  total: number;
  baselinePassed: number;
  candidatePassed: number;
  regressions: { scenario: string; title: string; error?: string }[];
  /** Every suite scenario passes on the candidate (not just "no regressions"). */
  allGreen?: boolean;
  /** Suite scenarios the rule intentionally replaces (e.g. on-call changes now redirected to the app). */
  superseded?: { scenario: string; title: string; error?: string }[];
  /** Scenarios already failing on today's pack (not caused by this change). */
  preexisting?: { scenario: string; title: string; error?: string }[];
  fixed: string[];
  passed: boolean;
  ms: number;
  /** Boundary scenarios written from the stated rule (must all pass on the candidate). */
  generated: GeneratedScenario[];
  /** What a real demo customer experiences, before vs after (when the change has a probe). */
  probe?: { customer: string; ask: string; before: string; after: string };
}

export type ChangeStatus =
  | 'proposed'
  | 'evaluating'
  | 'gated'
  | 'blocked'
  | 'approved'
  | 'live'
  | 'rejected'
  | 'rolled_back';

export interface PolicyChange {
  /** 'policy' = knob edits (default); 'intent' = taught from a handoff gap (catalog + action). */
  kind?: 'policy' | 'intent';
  teach?: import('./teach').TeachSpec;
  id: string;
  bankId: string;
  status: ChangeStatus;
  createdAt: string;
  provenance: Provenance;
  edits: Edit[];
  summary: { tr: string; en: string };
  diff: DiffLine[];
  engine: string;
  gate?: EvalGate;
  /** Exact customer sentences this change makes the agent say (bank-approved wording from the pack). */
  lines?: { ruleId: string; lang: 'tr' | 'en'; text: string; hash: string }[];
  /** The test team approves the scenarios AND these exact sentences (bound by hash). */
  approval?: { by: string; at: string; note?: string; lineHashes: string[] };
  shippedAt?: string;
  /** One atomic swap of the pack; every channel re-checked against it. */
  propagation?: Propagation;
  rolledBackAt?: string;
  rejectedReason?: string;
}

export interface ChannelCheck {
  id: string;
  label: string;
  /** Where that channel reads the rule from. */
  entry: string;
  ok: boolean;
  detail: string;
}
export interface Propagation {
  packVersion: number;
  at: string;
  channels: ChannelCheck[];
  ok: boolean;
}

interface Store {
  changes: PolicyChange[];
  /** Current pack YAML per bank (source + shipped changes, with provenance comments). */
  yaml: Map<string, string>;
  /** Pack version per bank, bumped by every ship/rollback (one atomic swap each). */
  versions?: Map<string, number>;
}
const g = globalThis as unknown as { __vbOpsChanges?: Store };
export const store = (): Store => (g.__vbOpsChanges ??= { changes: [], yaml: new Map() });

/* ---------- Persistence (Postgres when DATABASE_URL is set; memory otherwise) ---------- */

const pg = globalThis as unknown as {
  __vbOpsTable?: Promise<boolean>;
  __vbOpsHydrated?: Promise<void>;
};

async function opsTable(): Promise<any | null> {
  const sql = await db().catch(() => null);
  if (!sql) return null;
  pg.__vbOpsTable ??= sql`create table if not exists ops_changes (
      id text primary key,
      bank_id text not null,
      created_at timestamptz not null,
      status text not null,
      data jsonb not null,
      updated_at timestamptz not null default now()
    )`
    .then(() => true)
    .catch((e: unknown) => {
      console.warn('[ops] table', e);
      pg.__vbOpsTable = undefined;
      return false;
    });
  return (await pg.__vbOpsTable) ? sql : null;
}

/** Fire-and-forget: a database problem never blocks a change. */
export function persistChange(c: PolicyChange) {
  void (async () => {
    try {
      const sql = await opsTable();
      if (!sql) return;
      const data = JSON.parse(JSON.stringify(c));
      await sql`insert into ops_changes (id, bank_id, created_at, status, data)
        values (${c.id}, ${c.bankId}, ${c.createdAt}, ${c.status}, ${sql.json(data)})
        on conflict (id) do update set status = excluded.status, data = excluded.data, updated_at = now()`;
    } catch (e) {
      console.warn('[ops] persist failed', e instanceof Error ? e.message : e);
    }
  })();
}

/**
 * After a restart/deploy: load stored changes and re-apply the live ones to the
 * fresh pack (in ship order), so a deploy mid-demo loses nothing. Idempotent.
 */
export function hydrateChanges(): Promise<void> {
  pg.__vbOpsHydrated ??= (async () => {
    try {
      const sql = await opsTable();
      if (!sql) return;
      const rows = (await sql`select data from ops_changes order by created_at asc limit 500`) as {
        data: PolicyChange;
      }[];
      const st = store();
      for (const { data } of rows) {
        if (st.changes.some((x) => x.id === data.id)) continue;
        if (data.status === 'evaluating') data.status = 'proposed';
        st.changes.push(data);
      }
      replayLive();
    } catch (e) {
      console.warn('[ops] hydrate failed', e instanceof Error ? e.message : e);
      pg.__vbOpsHydrated = undefined;
    }
  })();
  return pg.__vbOpsHydrated;
}

/** Re-apply shipped changes whose bank is back (YAML banks at boot; Studio banks once redeployed). */
export function replayLive() {
  const live = store()
    .changes.filter((c) => c.status === 'live')
    .sort((a, b) => (a.shippedAt ?? '').localeCompare(b.shippedAt ?? ''));
  for (const c of live) {
    const bank = rt().banks.find((b) => b.id === c.bankId);
    if (!bank) continue;
    if (c.kind === 'intent') {
      applyTeach(c, 'after');
      continue;
    }
    const atFrom = c.edits.every(
      (e) => JSON.stringify(getPath(bank, e.path)) === JSON.stringify(e.from)
    );
    if (!atFrom) continue;
    const before = packYaml(bank);
    swapPolicy(bank, c.edits, 'to');
    store().yaml.set(bank.id, applyYaml(before, c.edits, c.provenance));
  }
}

export function listChanges(bankId?: string): PolicyChange[] {
  return store()
    .changes.filter((c) => !bankId || c.bankId === bankId)
    .slice()
    .reverse();
}
export function getChange(id: string): PolicyChange {
  const c = store().changes.find((x) => x.id === id);
  if (!c) throw new OpsError(`Unknown change ${id}`, 404);
  return c;
}

export class OpsError extends Error {
  constructor(
    msg: string,
    public status = 400,
    /** Turkish wording of the same message (the reply follows the speaker's language). */
    public tr?: string
  ) {
    super(msg);
  }
  text(lang: 'tr' | 'en') {
    return lang === 'tr' && this.tr ? this.tr : this.message;
  }
}

function packYaml(bank: BankConfig): string {
  const s = store();
  let y = s.yaml.get(bank.id);
  if (!y) {
    y =
      registeredBanks().get(bank.id)?.yaml ?? readBankConfigSource(bank.id) ?? YAML.stringify(bank);
    // Normalise once so diffs show only real edits (the yaml printer reflows flow lists).
    y = YAML.parseDocument(y).toString({ lineWidth: 0 });
    s.yaml.set(bank.id, y);
  }
  return y;
}

const segs = (path: string) => path.split('.');
function getPath(obj: unknown, path: string): unknown {
  return segs(path).reduce<any>((o, k) => (o == null ? undefined : o[k]), obj);
}
function setPath(obj: any, path: string, value: unknown) {
  const ks = segs(path);
  let o = obj;
  for (const k of ks.slice(0, -1)) o = o[k];
  o[ks[ks.length - 1]] = value;
}

export function knobView(bank: BankConfig, lang: 'tr' | 'en' = 'tr') {
  return KNOBS.map((k) => ({
    path: k.path,
    type: k.type,
    label: k.label[lang],
    value: getPath(bank, k.path),
    ...(k.locked ? { locked: k.locked } : {})
  }));
}

/** Coerce a raw value (from voice/LLM/regex) to the knob's type, or throw a readable error. */
function coerce(k: Knob, current: unknown, raw: unknown): unknown {
  if (k.locked)
    throw new OpsError(
      `${k.label.en} cannot be changed: ${k.locked}`,
      400,
      `${k.label.tr} değiştirilemez: bu bir platform güvencesi.`
    );
  if (k.type === 'bool') {
    if (typeof raw === 'boolean') return raw;
    const s = String(raw).toLowerCase().trim();
    if (['true', 'on', 'yes', 'evet', 'açık', '1'].includes(s)) return true;
    if (['false', 'off', 'no', 'hayır', 'kapalı', '0'].includes(s)) return false;
    throw new OpsError(`${k.label.en}: expected yes/no, got "${raw}"`);
  }
  if (k.type === 'redirect') {
    // Value: {capability, channel} or "capability:channel" (voice tool / LLM).
    const r =
      raw && typeof raw === 'object'
        ? (raw as { capability?: string; channel?: string })
        : (() => {
            const [capability, channel] = String(raw ?? '')
              .split(/[:=→>]+/)
              .map((x) => x.trim());
            return { capability, channel };
          })();
    const cap = String(r.capability ?? '');
    const ch = String(r.channel ?? '') as Channel;
    if (!ACTIONS[cap])
      throw new OpsError(
        `"${cap}" is not a capability the agent has`,
        400,
        `"${cap}" asistanın yaptığı işlemlerden biri değil.`
      );
    if (!CHANNELS.includes(ch))
      throw new OpsError(
        `Channel must be one of ${CHANNELS.join(', ')}`,
        400,
        `Kanal şunlardan biri olmalı: mobil uygulama, internet şubesi, şube, ATM.`
      );
    if (cap === 'human_handoff')
      throw new OpsError(
        'Reaching a person can never be redirected away',
        400,
        'İnsana aktarım hiçbir zaman başka kanala yönlendirilemez.'
      );
    const cur = (current && typeof current === 'object' ? current : {}) as Record<string, unknown>;
    return { ...structuredClone(cur), [cap]: { channel: ch } };
  }
  if (k.type === 'phrase') {
    const phrase = String(raw ?? '')
      .replace(/^["'“”]+|["'“”]+$/g, '')
      .trim();
    if (!phrase || phrase.length > 60) throw new OpsError('Phrase must be 1-60 characters');
    const list = Array.isArray(current) ? (current as string[]) : [];
    if (list.some((p) => p.toLocaleLowerCase('tr') === phrase.toLocaleLowerCase('tr')))
      throw new OpsError(`"${phrase}" is already in the list`, 400, `"${phrase}" zaten listede.`);
    return [...list, phrase];
  }
  const n =
    typeof raw === 'number'
      ? raw
      : Number(
          String(raw)
            .replace(/[^\d.,-]/g, '')
            .replace(',', '.')
        );
  if (!Number.isFinite(n)) throw new OpsError(`${k.label.en}: expected a number, got "${raw}"`);
  const v = k.type === 'int' ? Math.round(n) : Math.round(n * 100) / 100;
  if ((k.min != null && v < k.min) || (k.max != null && v > k.max))
    throw new OpsError(
      `${k.label.en}: ${v} is outside ${k.min}-${k.max}`,
      400,
      `${k.label.tr}: ${v} izin verilen ${k.min}-${k.max} aralığının dışında.`
    );
  return v;
}

/** Tiny LCS line diff, returned as hunks with 2 lines of context. */
export function lineDiff(a: string, b: string, context = 2): DiffLine[] {
  const A = a.split('\n');
  const B = b.split('\n');
  const n = A.length;
  const m = B.length;
  const L = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const all: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && A[i] === B[j]) {
      all.push({ kind: ' ', text: B[j], line: j + 1 });
      i++;
      j++;
    } else if (j < m && (i >= n || L[i][j + 1] > L[i + 1][j])) {
      all.push({ kind: '+', text: B[j], line: j + 1 });
      j++;
    } else {
      all.push({ kind: '-', text: A[i], line: i + 1 });
      i++;
    }
  }
  const keep = new Set<number>();
  all.forEach((d, idx) => {
    if (d.kind !== ' ')
      for (let k = Math.max(0, idx - context); k <= Math.min(all.length - 1, idx + context); k++)
        keep.add(k);
  });
  return all.filter((_, idx) => keep.has(idx));
}

function provenanceComment(p: Provenance) {
  const q = p.utterance.length > 90 ? `${p.utterance.slice(0, 87)}...` : p.utterance;
  return ` ${p.at.slice(0, 16).replace('T', ' ')}Z ${p.speaker}${p.role ? ` (${p.role})` : ''}: "${q.replace(/\s+/g, ' ')}"`;
}

function applyYaml(src: string, edits: Edit[], p: Provenance): string {
  const doc = YAML.parseDocument(src);
  for (const e of edits) {
    const path = segs(e.path);
    // Objects/arrays go in as YAML nodes, so the provenance comment never lands on our own value.
    doc.setIn(path, e.to && typeof e.to === 'object' ? doc.createNode(e.to) : e.to);
    const node = doc.getIn(path, true) as { comment?: string | null } | undefined;
    if (node && typeof node === 'object') node.comment = provenanceComment(p);
  }
  return doc.toString({ lineWidth: 0 });
}

function summarize(edits: Edit[], bank: BankConfig) {
  const fmt = (v: unknown) =>
    Array.isArray(v) ? `"${v[v.length - 1]}"` : typeof v === 'boolean' ? (v ? 'on' : 'off') : v;
  const redirectText = (e: Edit, L: 'tr' | 'en') => {
    const added = Object.entries((e.to ?? {}) as Record<string, { channel: Channel }>).filter(
      ([cap, v]) =>
        JSON.stringify((e.from as Record<string, unknown> | undefined)?.[cap]) !== JSON.stringify(v)
    );
    return added
      .map(([cap, v]) =>
        L === 'tr'
          ? `${CAPABILITY_LABEL[cap]?.tr ?? cap} artık yalnızca ${CHANNEL_LABEL[v.channel].tr} üzerinden (asistan SMS ile bağlantı gönderir)`
          : `${CAPABILITY_LABEL[cap]?.en ?? cap} now only in ${CHANNEL_LABEL[v.channel].en} (agent texts a link)`
      )
      .join('; ');
  };
  const tr = edits
    .map((e) => {
      const k = KNOBS.find((x) => x.path === e.path)!;
      if (k.type === 'redirect') return redirectText(e, 'tr');
      return k.type === 'phrase'
        ? `${k.label.tr}: ${fmt(e.to)} eklendi`
        : `${k.label.tr}: ${fmt(e.from)} → ${fmt(e.to)}`;
    })
    .join('; ');
  const en = edits
    .map((e) => {
      const k = KNOBS.find((x) => x.path === e.path)!;
      if (k.type === 'redirect') return redirectText(e, 'en');
      return k.type === 'phrase'
        ? `${k.label.en}: added ${fmt(e.to)}`
        : `${k.label.en}: ${fmt(e.from)} → ${fmt(e.to)}`;
    })
    .join('; ');
  return { tr: `${bank.name} · ${tr}`, en: `${bank.name} · ${en}` };
}

/** Build a proposed change (diff + provenance) from structured edits. Does not touch the live bank. */
export function proposeChange(input: {
  bankId: string;
  edits: { path: string; value: unknown }[];
  provenance: Provenance;
  engine: string;
}): PolicyChange {
  const bank = getBank(input.bankId);
  const said = input.provenance.utterance;
  const refusal = refusalFor(said);
  if (refusal) throw new OpsError(refusal.en, 422, refusal.tr);
  if (!input.edits.length)
    throw new OpsError(
      'No policy change found in what was said',
      422,
      'Söylediğinizde değiştirebileceğim bir kural bulamadım.'
    );
  const candidate = structuredClone(bank);
  const edits: Edit[] = [];
  for (const raw of input.edits) {
    const k = KNOBS.find((x) => x.path === raw.path);
    if (!k)
      throw new OpsError(
        `"${raw.path}" is not something the ops agent can change`,
        400,
        'Bu, değiştirebildiğim kurallardan biri değil.'
      );
    const from = getPath(candidate, k.path);
    const to = coerce(k, from, raw.value);
    if (JSON.stringify(from) === JSON.stringify(to))
      throw new OpsError(
        `${k.label.en} is already ${JSON.stringify(to)}`,
        400,
        `${k.label.tr} zaten ${JSON.stringify(to)}.`
      );
    // The reading must be something the sentence says (no invented numbers or phrases).
    const shown = k.type === 'phrase' && Array.isArray(to) ? to[to.length - 1] : to;
    if (k.type === 'redirect') {
      const read = readRedirect(said);
      const added = Object.entries(to as Record<string, { channel: string }>).find(
        ([cap, v]) =>
          JSON.stringify((from as Record<string, unknown> | undefined)?.[cap]) !== JSON.stringify(v)
      );
      if (!read || !added || read.capability !== added[0] || read.channel !== added[1].channel)
        throw new OpsError(
          'The sentence must say which request and which channel ("card limit changes only in the mobile app").',
          422,
          'Hangi işlemin hangi kanaldan yapılacağını cümlede açıkça söyleyin (ör. "kart limit değişikliği sadece mobil uygulamadan").'
        );
    } else if (k.type !== 'bool' && !valueSaid(said, shown))
      throw new OpsError(
        `I read ${k.label.en} = ${JSON.stringify(shown)}, but the sentence doesn't say that. Please state the value explicitly.`,
        422,
        `${k.label.tr} için ${JSON.stringify(shown)} anladım ama cümlede bu değer geçmiyor. Değeri açıkça söyler misiniz?`
      );
    const jump = jumpProblem(k.label, from, to);
    if (jump) throw new OpsError(jump.en, 422, jump.tr);
    setPath(candidate, k.path, to);
    edits.push({ path: k.path, label: k.label.en, from, to });
  }
  const parsed = BankConfigSchema.safeParse(candidate);
  if (!parsed.success) throw new OpsError(`Pack would be invalid: ${parsed.error.message}`);
  const before = packYaml(bank);
  const after = applyYaml(before, edits, input.provenance);
  const change: PolicyChange = {
    id: newId('chg'),
    bankId: bank.id,
    status: 'proposed',
    createdAt: new Date().toISOString(),
    provenance: input.provenance,
    edits,
    summary: summarize(edits, bank),
    diff: lineDiff(before, after),
    engine: input.engine
  };
  store().changes.push(change);
  emit({
    bankId: bank.id,
    type: 'bank.updated',
    layer: 'ops',
    data: { change: change.id, status: change.status }
  });
  persistChange(change);
  return change;
}

/**
 * The pack the gate evaluates: for a Studio-deployed bank, the full compiled
 * pack as evaluated (all actions on), not the live object whose intents may
 * still be in shadow; for YAML banks, the live config. Policy is always live.
 */
export function gateBase(bankId: string): BankConfig {
  const live = getBank(bankId);
  const reg = registeredBanks().get(bankId);
  return structuredClone(reg ? { ...reg.config, policy: live.policy } : live);
}

function candidateOf(c: PolicyChange): BankConfig {
  const cfg = gateBase(c.bankId);
  for (const e of c.edits) setPath(cfg, e.path, e.to);
  return cfg;
}

/** Swap a bank config into the current (isolated) runtime. */
export function useConfig(cfg: BankConfig) {
  const r = rt();
  r.banks = r.banks.map((b) => (b.id === cfg.id ? structuredClone(cfg) : b));
}

/** Demo customer asks for a fee refund; returns what the policy engine says, in plain words. */
/**
 * A demo customer asks for a fee refund, set up so the change is visible:
 * for the yearly limit, the customer already used min(old, new) refunds this
 * year; for the amount limit, the fee lies between the old and new limit.
 * Runs in a fresh isolated runtime (clean customer snapshot, live state untouched).
 */
async function feeProbe(
  cfg: BankConfig,
  setup: { prior?: number; amountBetween?: [number, number] }
): Promise<{ text: string; prior: number; customer: string } | null> {
  return withIsolatedRuntime(async () => {
    useConfig(cfg);
    setActiveBank(cfg.id);
    const cust = cfg.demoCustomers[0];
    if (!cust) return null;
    const s = await startCall({ customerId: cust.id, channel: 'web', mode: 'ptt' });
    const adapter = getAdapter(cfg.id);
    const accounts = await adapter.listAccounts(cust.id);
    const txs = (
      await Promise.all(accounts.map((a) => adapter.listTransactions(a.id, { days: 90 })))
    ).flat();
    const [lo, hi] = setup.amountBetween ?? [0, cfg.policy.fees.waiveAmountMax];
    const fee = txs.find((x) => {
      const amount = -x.amount.amount;
      return (
        cfg.fees.find((f) => f.code === x.feeCode)?.waivable &&
        amount > (setup.amountBetween ? lo : 0) &&
        amount <= hi
      );
    });
    if (!fee) return null;
    const year = (
      await Promise.all(accounts.map((a) => adapter.listTransactions(a.id, { days: 365 })))
    )
      .flat()
      .filter((x) => x.amount.amount > 0 && /^FEE REFUND/i.test(x.merchant)).length;
    const want = setup.prior ?? year;
    for (let i = year; i < want; i++)
      await adapter.postCredit(
        fee.accountId,
        { ...fee.amount, amount: 0.01 },
        `FEE REFUND ${fee.feeCode}`
      );
    const r = (await handleToolCall(s.call.id, 'explain_fee', {
      transaction_id: fee.id,
      request_waiver: true
    })) as { status?: string; rules?: string[] };
    const text =
      r.status === 'awaiting_confirmation'
        ? `refund offered (${fee.merchant}, ${-fee.amount.amount} ${fee.amount.currency})`
        : `refused${r.rules?.length ? `: ${r.rules.join('; ')}` : ''}`;
    return { text, prior: Math.max(want, year), customer: cust.name };
  });
}

/** The gate: full suite on the live pack vs the candidate, plus a customer-level probe. */
export async function evaluateChange(id: string): Promise<PolicyChange> {
  const c = getChange(id);
  if (!['proposed', 'gated', 'blocked'].includes(c.status))
    throw new OpsError(`Change is ${c.status}`);
  c.status = 'evaluating';
  if (c.kind === 'intent') {
    try {
      const { evaluateTeach } = await import('./teach');
      c.gate = await evaluateTeach(c);
      c.lines = [];
      c.status = c.gate.passed ? 'gated' : 'blocked';
    } catch (e) {
      c.status = 'proposed';
      throw e;
    }
    persistChange(c);
    return c;
  }
  const t0 = performance.now();
  try {
    const live = gateBase(c.bankId);
    const cand = candidateOf(c);
    const base: EvalResult[] = [];
    const next: EvalResult[] = [];
    for (const s of SCENARIOS) {
      base.push(await runScenario(s, c.bankId, () => useConfig(live)));
      next.push(await runScenario(s, c.bankId, () => useConfig(cand)));
    }
    // A channel redirect intentionally stops on-call changes for that capability: the suite's
    // scenarios that perform such a change are superseded (listed for the test team), and the
    // generated redirect scenarios gate the new behaviour instead.
    const redirected = c.edits
      .filter((e) => e.path === 'policy.channelRedirects')
      .flatMap((e) =>
        Object.keys((e.to ?? {}) as object).filter(
          (cap) =>
            JSON.stringify((e.from as Record<string, unknown> | undefined)?.[cap]) !==
            JSON.stringify((e.to as Record<string, unknown>)[cap])
        )
      );
    const isSuperseded = (r: EvalResult) =>
      redirected.some((cap) => r.scenario.startsWith(`${cap}.`)) && /denied/.test(r.error ?? '');
    const broke = next.filter((r, i) => !r.passed && base[i].passed);
    const regressions = broke
      .filter((r) => !isSuperseded(r))
      .map((r) => ({ scenario: r.scenario, title: r.title, error: r.error }));
    const superseded = broke
      .filter(isSuperseded)
      .map((r) => ({ scenario: r.scenario, title: r.title, error: r.error }));
    const generated = generateScenarios(c.edits, live, cand);
    const fixed = next.filter((r, i) => r.passed && !base[i].passed).map((r) => r.scenario);
    let probe: EvalGate['probe'];
    const yearly = c.edits.find((e) => e.path === 'policy.fees.waiveMaxPerYear');
    const amount = c.edits.find((e) => e.path === 'policy.fees.waiveAmountMax');
    if (yearly || amount) {
      const setup = {
        prior: yearly ? Math.min(Number(yearly.from), Number(yearly.to)) : 0,
        amountBetween: amount
          ? ([
              Math.min(Number(amount.from), Number(amount.to)),
              Math.max(Number(amount.from), Number(amount.to))
            ] as [number, number])
          : undefined
      };
      const b = await feeProbe(live, setup);
      const a = await feeProbe(cand, setup);
      if (a && b)
        probe = {
          customer: a.customer,
          ask: yearly
            ? `(already ${a.prior} fee refund${a.prior === 1 ? '' : 's'} this year) asks for one more`
            : 'asks for a refund of a fee between the old and new limit',
          before: b.text,
          after: a.text
        };
    }
    c.gate = {
      total: SCENARIOS.length,
      baselinePassed: base.filter((r) => r.passed).length,
      candidatePassed: next.filter((r) => r.passed).length,
      regressions,
      fixed,
      generated,
      passed: regressions.length === 0 && generated.every((x) => x.passed),
      allGreen: regressions.length === 0 && next.every((r) => r.passed || isSuperseded(r)),
      superseded,
      preexisting: next
        .filter((r, i) => !r.passed && !base[i].passed)
        .map((r) => ({ scenario: r.scenario, title: r.title, error: r.error })),
      ms: Math.round(performance.now() - t0),
      probe
    };
    c.lines = approvedLinesOf(generated);
    c.status = c.gate.passed ? 'gated' : 'blocked';
  } catch (e) {
    c.status = 'proposed';
    throw e;
  }
  emit({
    bankId: c.bankId,
    type: 'bank.updated',
    layer: 'ops',
    data: { change: c.id, status: c.status }
  });
  persistChange(c);
  return c;
}

/** The bank's test team signs off. Only after a green gate. */
export function approveChange(id: string, by: string, note?: string): PolicyChange {
  const c = getChange(id);
  if (c.status !== 'gated')
    throw new OpsError(
      c.status === 'blocked'
        ? 'Evals regressed; the change cannot be approved'
        : `Change is ${c.status}; run the eval gate first`
    );
  const who = by.trim() || 'Bank test team';
  const norm = (x: string) =>
    x
      .toLocaleLowerCase('tr-TR')
      .split(/[·(,]/)[0]
      .trim();
  if (norm(who) === norm(c.provenance.speaker) || /\b(ops agent|pack|claude)\b/i.test(who))
    throw new OpsError(
      'Four eyes: the person who stated the rule (or the ops agent) cannot approve it. The bank test team approves.',
      403,
      'Dört göz kuralı: kuralı söyleyen kişi (ya da ops ajanı) onaylayamaz. Onay bankanın test ekibine ait.'
    );
  c.approval = {
    by: who,
    at: new Date().toISOString(),
    note,
    lineHashes: (c.lines ?? []).map((l) => l.hash)
  };
  c.status = 'approved';
  emit({
    bankId: c.bankId,
    type: 'bank.updated',
    layer: 'ops',
    data: { change: c.id, status: c.status }
  });
  persistChange(c);
  return c;
}

export function packVersion(bankId: string): number {
  return (store().versions ??= new Map()).get(bankId) ?? 1;
}
export function bumpPackVersion(bankId: string): number {
  const v = packVersion(bankId) + 1;
  (store().versions ??= new Map()).set(bankId, v);
  return v;
}

/**
 * The channels a customer can reach this bank on. They hold no copy of the
 * rule: each entry point reads the one live pack object, so a single swap
 * changes all of them at the same instant (no rolling window where the phone
 * line and the web agent disagree). We still re-check each one after the swap.
 */
export function channelsOf(bank: BankConfig) {
  const out = [
    { id: 'web', label: 'Web voice agent', entry: '/api/calls/:id/tool (channel web)' },
    { id: 'phone', label: 'Phone line (/call)', entry: '/api/calls/:id/tool (channel phone)' },
    { id: 'gemini', label: 'Voice · Gemini Live', entry: 'use-gemini-session -> handleToolCall' },
    {
      id: 'openai',
      label: 'Voice · OpenAI Realtime',
      entry: 'use-voice-session -> handleToolCall'
    },
    { id: 'eleven', label: 'Voice · ElevenLabs Agents', entry: 'client tools -> handleToolCall' },
    {
      id: 'text',
      label: 'Text agent (chat + text evals)',
      entry: 'evals/conversation -> handleToolCall'
    }
  ];
  if (bank.collections)
    out.push({
      id: 'collections',
      label: 'Collections outbound',
      entry: 'collections/outbound (same pack)'
    });
  return out;
}

export function verifyPropagation(c: PolicyChange, expectHashes?: string[]): Propagation {
  const bank = getBank(c.bankId);
  const version = packVersion(bank.id);
  const target = c.status === 'rolled_back' ? 'from' : 'to';
  const valuesOk = c.edits.every(
    (e) => JSON.stringify(getPath(bank, e.path)) === JSON.stringify(e[target])
  );
  const before = structuredClone(bank);
  for (const e of c.edits) setPath(before, e.path, structuredClone(e.from));
  const channels: ChannelCheck[] = channelsOf(bank).map((ch) => {
    // Re-read the pack the way this channel does at the start of its next turn.
    const seen = getBank(bank.id);
    const gen = target === 'to' ? generateScenarios(c.edits, before, seen) : [];
    const scen = gen.every((g) => g.passed);
    const hashes = approvedLinesOf(gen).map((l) => l.hash);
    const wording = !expectHashes || expectHashes.every((h) => hashes.includes(h));
    const ok = valuesOk && scen && wording && seen === bank;
    return {
      ...ch,
      ok,
      detail: ok
        ? `pack v${version}${gen.length ? ` · ${gen.length}/${gen.length} scenarios` : ''}${hashes.length ? ` · approved wording ${hashes.join(', ')}` : ''}`
        : !valuesOk
          ? 'live value differs'
          : !scen
            ? 'scenario outcome differs'
            : 'customer wording differs from the approved sentence'
    };
  });
  return {
    packVersion: version,
    at: new Date().toISOString(),
    channels,
    ok: channels.every((x) => x.ok)
  };
}

/** Swap the bank's policy in one synchronous step: no call can see half a change. */
function swapPolicy(bank: BankConfig, edits: Edit[], side: 'from' | 'to') {
  const next = structuredClone(bank);
  for (const e of edits) setPath(next, e.path, structuredClone(e[side]));
  const parsed = BankConfigSchema.safeParse(next);
  if (!parsed.success) throw new OpsError(`Pack would be invalid: ${parsed.error.message}`);
  bank.policy = next.policy;
  const reg = registeredBanks().get(bank.id);
  if (reg) reg.config.policy = structuredClone(next.policy);
  const versions = (store().versions ??= new Map());
  versions.set(bank.id, packVersion(bank.id) + 1);
}

/** Apply to the live bank config (every channel's next turn uses it). Only approved changes. */
export function shipChange(id: string): PolicyChange {
  const c = getChange(id);
  if (c.status !== 'approved')
    throw new OpsError(
      c.status === 'gated'
        ? 'Waiting for the bank test team to approve'
        : `Change is ${c.status}; it cannot ship`,
      400,
      c.status === 'gated'
        ? 'Banka test ekibinin onayı bekleniyor.'
        : 'Bu değişiklik bu durumda yayına alınamaz.'
    );
  const bank = getBank(c.bankId);
  if (c.kind === 'intent') {
    applyTeach(c, 'after');
    c.status = 'live';
    c.shippedAt = new Date().toISOString();
    c.propagation = verifyTeach(c, packVersion(bank.id));
    emit({
      bankId: c.bankId,
      type: 'bank.updated',
      layer: 'policy',
      data: { change: c.id, status: c.status, taught: c.teach!.intentId }
    });
    persistChange(c);
    return c;
  }
  for (const e of c.edits)
    if (JSON.stringify(getPath(bank, e.path)) !== JSON.stringify(e.from))
      throw new OpsError(`${e.label} changed since this was proposed; propose again`, 409);
  // The approved sentences must be exactly what the candidate pack renders (wording drift guard).
  const cand = candidateOf(c);
  const rendered = approvedLinesOf(generateScenarios(c.edits, bank, cand)).map((l) => l.hash);
  const approved = c.approval?.lineHashes ?? [];
  if (approved.some((h) => !rendered.includes(h)) || rendered.some((h) => !approved.includes(h)))
    throw new OpsError(
      'Customer wording changed since the test team approved it; approve again',
      409
    );
  const before = packYaml(bank);
  swapPolicy(bank, c.edits, 'to');
  store().yaml.set(bank.id, applyYaml(before, c.edits, c.provenance));
  c.status = 'live';
  c.shippedAt = new Date().toISOString();
  c.propagation = verifyPropagation(c, approved);
  emit({
    bankId: c.bankId,
    type: 'bank.updated',
    layer: 'policy',
    data: {
      change: c.id,
      status: c.status,
      edits: c.edits,
      provenance: c.provenance,
      packVersion: c.propagation.packVersion,
      channels: c.propagation.channels.length
    }
  });
  persistChange(c);
  return c;
}

export function rollbackChange(id: string): PolicyChange {
  const c = getChange(id);
  if (c.status !== 'live') throw new OpsError(`Change is ${c.status}`);
  if (c.kind === 'intent') {
    applyTeach(c, 'before');
    c.status = 'rolled_back';
    c.rolledBackAt = new Date().toISOString();
    c.propagation = verifyTeach(c, packVersion(c.bankId));
    persistChange(c);
    return c;
  }
  const bank = getBank(c.bankId);
  swapPolicy(bank, c.edits, 'from');
  const doc = YAML.parseDocument(packYaml(bank));
  for (const e of c.edits) {
    doc.setIn(segs(e.path), e.from);
    const node = doc.getIn(segs(e.path), true) as { comment?: string | null } | undefined;
    if (node && typeof node === 'object')
      node.comment = ` rolled back ${new Date().toISOString().slice(0, 16)}Z`;
  }
  store().yaml.set(bank.id, doc.toString({ lineWidth: 0 }));
  c.status = 'rolled_back';
  c.rolledBackAt = new Date().toISOString();
  c.propagation = verifyPropagation(c);
  emit({
    bankId: c.bankId,
    type: 'bank.updated',
    layer: 'policy',
    data: { change: c.id, status: c.status }
  });
  persistChange(c);
  return c;
}

export function rejectChange(id: string, reason?: string): PolicyChange {
  const c = getChange(id);
  if (['live', 'rolled_back', 'rejected'].includes(c.status))
    throw new OpsError(`Change is ${c.status}`);
  c.status = 'rejected';
  c.rejectedReason = reason || 'Rejected';
  emit({
    bankId: c.bankId,
    type: 'bank.updated',
    layer: 'ops',
    data: { change: c.id, status: c.status }
  });
  persistChange(c);
  return c;
}

export function currentPackYaml(bankId: string) {
  return packYaml(getBank(bankId));
}
