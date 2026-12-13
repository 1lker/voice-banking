import { ZodError } from 'zod';
import { plural } from './text';
import { feeKind } from './scenarios';
import { replayShadow, routeIntent } from './evaluate';
import 'server-only';
import { createHash } from 'node:crypto';
import YAML from 'yaml';
import { MappedCoreAdapter } from '../adapters/mapped-core/adapter';
import { AdapterMappingSchema, type AdapterMapping } from '../adapters/mapped-core/mapping';
import { BankConfigSchema, type BankConfig } from '../config/schema';
import * as kapadokya from './cache/kapadokya';
import * as chase from './cache/chase';
import * as isbank from './cache/isbank';
import * as yapikredi from './cache/yapikredi';
import {
  candidateCatalog,
  catalogStats,
  compileCatalog,
  computeCoverage,
  SERVICING
} from './catalog';
import { IntentPartSchema, PolicyPartSchema, type IntentPart, type PolicyPart } from './parts';
import type {
  BankPack,
  CompileEvent,
  CompileStep,
  IntentSpec,
  Materials,
  StudioExtras
} from './types';

/** Preferred compile models, best first; the first one the API key can see is used. */
const PREFERRED = [
  /^gpt-5\.5-mini$/,
  /^gpt-5\.4-mini$/,
  /^gpt-5\.\d+-mini$/,
  /^gpt-5\.5$/,
  /^gpt-5\.4$/,
  /^gpt-5\.\d+$/,
  /^gpt-5-mini$/,
  /^gpt-4\.1-mini$/
];
let chosenModel: Promise<string> | null = null;

/** Resolves the compile model once per process (OPENAI_STUDIO_MODEL wins). */
function resolveModel(): Promise<string> {
  if (process.env.OPENAI_STUDIO_MODEL) return Promise.resolve(process.env.OPENAI_STUDIO_MODEL);
  chosenModel ??= fetch('https://api.openai.com/v1/models', {
    headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` }
  })
    .then((r) => (r.ok ? r.json() : { data: [] }))
    .then((j: { data?: { id: string }[] }) => {
      const ids = (j.data ?? [])
        .map((m) => m.id)
        .sort()
        .reverse();
      for (const re of PREFERRED) {
        const hit = ids.find((id) => re.test(id));
        if (hit) return hit;
      }
      return 'gpt-5.4-mini';
    })
    .catch(() => 'gpt-5.4-mini');
  return chosenModel;
}
export const studioModel = () => (llmAvailable() ? resolveModel() : Promise.resolve(null));
const LLM_TIMEOUT_MS = Number(process.env.STUDIO_LLM_TIMEOUT_MS ?? 40000);

export const llmAvailable = () => !!process.env.OPENAI_API_KEY && process.env.STUDIO_LLM !== 'off';

/** One JSON-mode call to the OpenAI Responses API. Throws on any failure. */
export async function llmJson(system: string, user: string): Promise<unknown> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), LLM_TIMEOUT_MS);
  try {
    const r = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      signal: ctl.signal,
      headers: {
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: await resolveModel(),
        reasoning: { effort: 'low' },
        text: { format: { type: 'json_object' } },
        input: [
          { role: 'system', content: system },
          { role: 'user', content: user }
        ]
      })
    });
    if (!r.ok) throw new Error(`OpenAI ${r.status}: ${(await r.text()).slice(0, 200)}`);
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
    return JSON.parse(text);
  } finally {
    clearTimeout(timer);
  }
}

/** Sandbox collections in English (Turkish and US core exports name them differently). */
const SANDBOX_LABEL: Record<string, string> = {
  musteriler: 'customers',
  hesaplar: 'accounts',
  kartlar: 'cards',
  hareketler: 'transactions',
  transferler: 'transfers',
  members: 'customers',
  shares: 'accounts',
  plastics: 'cards',
  postings: 'transactions',
  payments: 'transfers'
};
/** Reviewed compile outputs for the shipped bundles (fallback when the model is off or rejected). */
const CACHES: Record<string, typeof kapadokya> = { chase, isbank, kapadokya, yapikredi };
export const reviewedCache = (m: Materials) => (m.uploaded ? null : (CACHES[m.id] ?? null));

const SYSTEM = `You are the Deployment Studio compiler of a voice-AI platform for banks.
You turn a bank's raw materials into configuration for an already-built, bank-agnostic voice agent.
Only use facts present in the materials. Every number must come from the documents. Answer with one JSON object only.`;

function policyPrompt(m: Materials) {
  return `Extract the bank's persona, policies and fee schedule from these internal documents.
Return JSON with exactly this shape (example values are placeholders):
{
 "bank": {"name": str, "country": "TR"|"US", "currency": "TRY"|"USD"|"EUR", "languages": ["tr","en"], "defaultLanguage": "tr"|"en", "theme": {"primary": "#hex", "accent": "#hex"}},
 "persona": {"name": str, "greeting": {"tr": str, "en": str}, "style": {"tr": str, "en": str}, "disclosure": {"tr": str, "en": str}},
 "policy": {
   "card": {"requireConfirmation": bool, "autoReplaceOnLost": bool},
   "dispute": {"maxAgeDays": num, "provisionalCreditMax": num, "autoApproveMax": num, "minTenureYearsForAutoApprove": num, "maxOpenDisputesPerCustomer": num},
   "fees": {"waiveMaxPerYear": num, "waiveAmountMax": num},
   "escalation": {"flagsRequiringHuman": [platform flag names: map fraud-monitoring codes to "fraud_watch" and vulnerable-customer codes to "vulnerable"], "triggerPhrases": [lower-case phrases], "queueName": {"tr": str, "en": str}, "businessHours": "HH:MM-HH:MM Area/City"},
   "readback": {"amounts": bool, "identifiers": bool}
 },
 "fees": [{"code": str, "name": {"tr": str, "en": str}, "explanation": {"tr": str, "en": str}, "waivable": bool}],
 "citations": [{"field": "policy.dispute.autoApproveMax", "value": "…", "source": "<file name>", "quote": "<short verbatim quote>"}]
}
Internal policy documents shared by the bank state limits the public documents leave out: take limits from them. Each fee explanation states the listed price exactly as the documents write it (e.g. "yıllık 1.471,00 TL", "$15 per statement period"). Never output 0 for a limit no document states; use the internal document's value.
Give at least one citation for every numeric policy value, persona.name and theme.primary. style must be a short instruction to the voice agent derived from the brand guide.

${[...m.procedures, ...m.kb].map((p) => `=== FILE ${p.name} ===\n${p.text}`).join('\n\n')}`;
}

function intentPrompt(m: Materials) {
  const calls = m.transcripts
    .map(
      (t) =>
        `=== ${t.callId} (disposition: ${t.outcome.intent}) ===\n${t.turns
          .filter((x) => x.role === 'customer')
          .map((x) => x.text)
          .join('\n')}`
    )
    .join('\n\n');
  const reasons = m.dispositions.length
    ? `\n\n=== CRM call-reason codes (code | label | monthly volume) ===\n${m.dispositions.map((d) => `${d.code} | ${d.label.tr} / ${d.label.en} | ${d.monthlyVolume}`).join('\n')}`
    : '';
  const ivr = m.ivr ? `\n\n=== IVR menu ===\n${m.ivr.slice(0, 6000)}` : '';
  const kb = m.kb.length
    ? `\n\n=== Knowledge base questions ===\n${m.kb
        .flatMap((k) => k.text.split('\n').filter((l) => /^#{2,4}\s|^\*\*.*\?\*\*|^Q:/.test(l)))
        .slice(0, 80)
        .join('\n')}`
    : '';
  return `Mine the customer intents from the bank's sources below: historical call transcripts and/or labelled test scenarios from the bank's test team (customer side only), CRM call reasons, the IVR tree and the knowledge base. Transcripts may be withheld; then rely on the other sources.
The platform has exactly these capabilities: card_freeze, dispute_charge, balance_spending, transfer_status, fee_explain, human_handoff.
For each capability seen, return routing keywords: short lower-case substrings in the customers' own words (Turkish and English) that identify the intent. Avoid words that appear in identity verification (dates, card digits).
Customer needs that no capability covers are "gaps".
Return JSON: {"intents": [{"key": capability, "label": {"tr": str, "en": str}, "keywords": [str], "procedure": "<procedure file name if one governs it>"}], "gaps": [{"key": snake_case, "label": {"tr": str, "en": str}, "handling": "one sentence: why not automated and where it routes"}]}
Procedure files: ${m.procedures.map((p) => p.name).join(', ')}

${calls}${reasons}${ivr}${kb}`;
}

function adapterPrompt(m: Materials) {
  const sample = Object.fromEntries(
    Object.entries(m.sandbox).map(([k, v]) => [k, Array.isArray(v) ? v.slice(0, 2) : v])
  );
  return `Write a declarative adapter mapping from this bank's core API to the platform's canonical domain.
Canonical entities and fields:
customer {id, fullName, phone, preferredLanguage: "tr"|"en", segment: "retail"|"premium"|"sme", tenureYears: number, flags: string[] (fraud monitoring -> "fraud_watch", vulnerable customer -> "vulnerable")}
account {id, customerId, label, type: "checking"|"savings"|"credit", identifier, balance: Money, available: Money}
card {id, customerId, accountId, last4, brand: "visa"|"mastercard"|"troy"|"amex", kind: "debit"|"credit", status: "active"|"frozen"|"blocked_lost"|"blocked_stolen"|"replaced"}
transaction {id, accountId, cardId, postedAt (ISO), merchant, category, amount: Money (negative = debit), status: "posted"|"pending"|"reversed", feeCode}
transfer {id, accountId, rail: "EFT"|"FAST"|"HAVALE"|"SWIFT"|"ACH"|"WIRE"|"ZELLE", direction: "outgoing"|"incoming", counterparty, counterpartyIdentifier, amount: Money, createdAt, status: "completed"|"processing"|"held_for_review"|"returned"|"scheduled", statusDetail, expectedAt, reference}
A field rule is either a native field name string, or an object with: "from" (native field), "join" (list of fields joined by space), "map" (native value -> canonical value; applies per element for arrays), "default", "money": true (amount field -> Money), "yearsSince": true (date -> years), "last4": true (masked number -> last 4 digits), "date": true (timestamps; rebased to now).
Return JSON: {"adapter": "mapped-rest-core", "description": one line, "sandbox": "${m.sandboxPath}", "snapshotAtField": "<top-level snapshot timestamp field or omit>", "amountsInMinorUnits": bool, "entities": {"customer": {"collection": "<top-level key in sandbox>", "endpoint": "<METHOD path from the spec>", "fields": {canonicalField: rule}}, "account": {...}, "card": {...}, "transaction": {...}, "transfer": {...}}}

=== OpenAPI spec ===
${m.apiSpec.slice(0, 40000)}

=== Sandbox export (first 2 rows per collection) ===
${JSON.stringify(sample, null, 1)}`;
}

/** Proves a mapping works by running it against the sandbox: customer, accounts, cards, transactions resolve. */
/**
 * Compiler test: every enum value the core actually uses must be mapped (a transfer status
 * the mapping does not know would reach the agent as a raw code). Flag lists are exempt:
 * an unknown risk code is not a canonical flag.
 */
export function checkMappingCoverage(mapping: AdapterMapping, m: Materials) {
  const missing: string[] = [];
  for (const e of Object.values(mapping.entities)) {
    const rows = (m.sandbox as Record<string, unknown>)[e.collection];
    if (!Array.isArray(rows)) continue;
    for (const [field, rule] of Object.entries(e.fields)) {
      if (typeof rule !== 'object' || !rule || !('map' in rule) || !rule.map || !rule.from)
        continue;
      if (rule.default !== undefined || field === 'flags') continue;
      const seen = new Set<string>();
      for (const r of rows as Record<string, unknown>[]) {
        const v = r[rule.from];
        for (const x of Array.isArray(v) ? v : [v]) if (x != null) seen.add(String(x));
      }
      for (const v of seen) if (!(v in rule.map)) missing.push(`${e.collection}.${rule.from}=${v}`);
    }
  }
  if (missing.length)
    throw new GateError(
      `Mapping leaves ${plural(missing.length, 'core value')} unmapped (${missing.slice(0, 3).join(', ')})`
    );
}

async function selfTestMapping(mapping: AdapterMapping, currency: string, m: Materials) {
  const a = new MappedCoreAdapter(mapping, currency, m.sandbox);
  const customers = await a.listCustomers();
  if (!customers.length || !customers[0].id || !customers[0].fullName)
    throw new Error('customer mapping');
  let accounts = 0;
  let txs = 0;
  let cards = 0;
  for (const c of customers) {
    const acc = await a.listAccounts(c.id);
    accounts += acc.length;
    cards += (await a.listCards(c.id)).length;
    for (const x of acc) txs += (await a.listTransactions(x.id, { days: 365 })).length;
  }
  if (!accounts || !txs || !cards) throw new Error('accounts/cards/transactions did not resolve');
  const t = (await a.listAccounts(customers[0].id))[0];
  if (!t || typeof t.balance?.amount !== 'number') throw new Error('money mapping');
  return { adapter: a, customers: customers.length, accounts, cards, txs };
}

/** Compiler test: the mined keywords must route the bank's own historical calls. */
/** A compiler test the model output did not pass: its message is shown as is. */
export class GateError extends Error {
  constructor(
    message: string,
    readonly misses: { say: string; expected: string; got: string }[] = []
  ) {
    super(message);
    this.name = 'GateError';
  }
}

export function checkIntentRouting(part: IntentPart, m: Materials) {
  const calls = m.transcripts.filter(
    (t) => t.labelled && t.outcome.intent !== 'out_of_scope' && t.outcome.intent !== 'human_handoff'
  );
  const misses: { say: string; expected: string; got: string }[] = [];
  for (const t of calls) {
    const lang = t.language === 'tr' ? 'tr-TR' : 'en-US';
    const said = t.turns
      .filter((x) => x.role === 'customer')
      .slice(1)
      .map((x) => x.text)
      .join(' ')
      .toLocaleLowerCase(lang);
    let best = { key: '', score: 0 };
    for (const i of part.intents) {
      if (i.key === 'human_handoff') continue;
      const score = i.keywords.filter((k) => said.includes(k.toLocaleLowerCase(lang))).length;
      if (score > best.score) best = { key: i.key, score };
    }
    if (best.key !== t.outcome.intent)
      misses.push({ say: said.slice(0, 200), expected: t.outcome.intent, got: best.key || 'none' });
  }
  const acc = calls.length ? (calls.length - misses.length) / calls.length : 1;
  if (acc < 0.9) {
    const what = m.transcripts.some((t) => t.source !== 'bank_scenario')
      ? 'labelled calls'
      : 'bank test scenarios';
    throw new GateError(
      `Keywords routed ${Math.round(acc * 100)}% of ${calls.length} ${what} (gate 90%)`,
      misses
    );
  }
}

/** Second attempt for the intents part: show the model the scenarios its keywords misrouted. */
function intentRepairPrompt(m: Materials, prev: IntentPart, misses: GateError['misses']) {
  return `${intentPrompt(m)}

Your previous answer was:
${JSON.stringify(prev)}

Its keywords routed these customer utterances to the wrong intent (expected -> got):
${misses
  .slice(0, 40)
  .map((x) => `- "${x.say}" (expected ${x.expected}, got ${x.got})`)
  .join('\n')}

Return the same JSON shape with keywords fixed: add short, distinctive phrases the customers actually say (in their language) to the expected intent, and remove generic words that pull utterances to the wrong intent.`;
}

/**
 * The bank's own fee codes win over the model's spelling: its test scenarios and CRM use
 * them (KART_AIDAT, not CARD_ANNUAL_FEE). Fees are matched by kind (EFT, ATM, annual fee…).
 */
export function alignFeeCodes(part: PolicyPart, m: Materials): PolicyPart {
  // Codes the bank uses: its test scenarios, and fee-code fields in its core export.
  const fromCore = Object.values(m.sandbox)
    .filter(Array.isArray)
    .flatMap((rows) =>
      (rows as Record<string, unknown>[]).flatMap((r) =>
        Object.entries(r)
          .filter(([k, v]) => /ucret|fee/i.test(k) && /code|kod/i.test(k) && typeof v === 'string')
          .map(([, v]) => v as string)
      )
    );
  const bank = [
    ...new Set(
      [...m.transcripts.map((t) => t.outcome.feeCode), ...fromCore].filter((c): c is string => !!c)
    )
  ];
  const used = new Set(part.fees.map((f) => f.code).filter((c) => bank.includes(c)));
  const rename = new Map<string, string>();
  for (const f of part.fees) {
    if (bank.includes(f.code)) continue;
    const kind = feeKind(f);
    const hit = bank.find((c) => !used.has(c) && feeKind({ code: c, name: {} }) === kind);
    if (!hit) continue;
    used.add(hit);
    rename.set(f.code, hit);
  }
  if (!rename.size) return part;
  const swap = (x: string) => {
    let out = x;
    for (const [from, to] of rename) out = out.replaceAll(`fees[${from}]`, `fees[${to}]`);
    return out;
  };
  return {
    ...part,
    fees: part.fees.map((f) => ({ ...f, code: rename.get(f.code) ?? f.code })),
    citations: part.citations.map((c) => ({ ...c, field: swap(c.field) }))
  };
}

/** Share of cases that pass, per intent. */
function perIntent<T>(cases: T[], key: (c: T) => string, ok: (c: T) => boolean) {
  const out: Record<string, { n: number; ok: number }> = {};
  for (const c of cases) {
    const k = key(c);
    out[k] ??= { n: 0, ok: 0 };
    out[k].n++;
    if (ok(c)) out[k].ok++;
  }
  return out;
}

/**
 * The intent where the model output falls furthest below min(90%, reviewed − 2pt), the bar
 * the go-live gate holds each intent to; null when every intent clears it.
 */
function weakest(
  mine: Record<string, { n: number; ok: number }>,
  reviewed: Record<string, { n: number; ok: number }>
) {
  let worst: { key: string; pct: number; ref: number; gap: number } | null = null;
  for (const [key, r] of Object.entries(reviewed)) {
    const ref = r.n ? r.ok / r.n : 1;
    const m = mine[key];
    const got = m?.n ? m.ok / m.n : 0;
    const gap = Math.min(0.9, ref - 0.02) - got;
    if (gap > 0 && (!worst || gap > worst.gap))
      worst = { key, pct: Math.round(got * 100), ref: Math.round(ref * 100), gap };
  }
  return worst;
}

/**
 * Compiler test for banks with a reviewed release: the model's policy must reproduce the
 * bank's own test scenarios about as well as the reviewed policy does (same routing and
 * core data for both, so only the policy differs).
 */
export async function checkPolicyReplay(
  v: PolicyPart,
  cache: NonNullable<ReturnType<typeof reviewedCache>>,
  m: Materials
) {
  const score = async (p: PolicyPart) => {
    const probe = {
      config: { id: m.id, currency: p.bank.currency, policy: p.policy, fees: p.fees },
      studio: { intents: cache.intentPart.intents, citations: p.citations, gaps: [] }
    } as unknown as BankPack;
    const adapter = new MappedCoreAdapter(
      { ...cache.adapterMapping, sandbox: m.sandboxPath },
      p.bank.currency,
      m.sandbox
    );
    const cases = (await replayShadow(probe, m, adapter)).filter(
      (c) => c.agentIntent === c.humanIntent
    );
    return perIntent(
      cases,
      (c) => c.humanIntent,
      (c) => c.agree || c.humanDeviation
    );
  };
  const [mine, reviewed] = await Promise.all([score(v), score(cache.policyPart)]);
  const worst = weakest(mine, reviewed);
  if (worst)
    throw new GateError(
      `Policy reproduced ${worst.pct}% of the bank's ${worst.key} test scenarios (reviewed release ${worst.ref}%)`
    );
}

/**
 * Compiler test for banks with a reviewed release: the model's intents, routed the way the
 * replay routes (guardrails, trigger phrases, keywords, handoff), must place the bank's own
 * test scenarios about as well as the reviewed intents do.
 */
export function checkIntentReplay(
  v: IntentPart,
  cache: NonNullable<ReturnType<typeof reviewedCache>>,
  m: Materials
) {
  const cases = m.transcripts.filter(
    (t) => t.labelled && t.outcome.intent !== 'out_of_scope' && t.outcome.intent !== 'human_handoff'
  );
  const score = (p: IntentPart) => {
    const probe = {
      config: { policy: cache.policyPart.policy },
      studio: { intents: p.intents }
    } as unknown as BankPack;
    return perIntent(
      cases,
      (t) => t.outcome.intent,
      (t) => {
        const said = t.turns
          .filter((x) => x.role === 'customer')
          .slice(1)
          .map((x) => x.text);
        return routeIntent(probe, said, t.language, []).intent === t.outcome.intent;
      }
    );
  };
  const worst = weakest(score(v), score(cache.intentPart));
  if (worst)
    throw new GateError(
      `Intents placed ${worst.pct}% of the bank's ${worst.key} test scenarios (reviewed release ${worst.ref}%)`
    );
}

/** Compiler test: citations must quote the documents, not paraphrase or invent. */
export function checkCitations(part: PolicyPart, m: Materials) {
  const norm = (x: string) =>
    x
      .toLocaleLowerCase('tr-TR')
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();
  const corpus = norm([...m.procedures, ...m.kb].map((p) => p.text).join(' '));
  const found = part.citations.filter((c) => {
    const words = norm(c.quote).split(' ').filter(Boolean);
    return words.length > 0 && corpus.includes(words.slice(0, 5).join(' '));
  }).length;
  if (part.citations.length < 5 || found / part.citations.length < 0.7)
    throw new Error(
      `only ${found}/${part.citations.length} citations found verbatim in the procedures`
    );
}

type Emit = (e: CompileEvent) => void;

/**
 * Model results pinned by source hash: compiling the same sources twice in one running
 * instance gives the same pack (a rehearsal and the stage run match).
 */
const PINS: Map<string, unknown> = ((
  globalThis as { __vbStudioPins?: Map<string, unknown> }
).__vbStudioPins ??= new Map());
export const clearCompilePins = () => PINS.clear();
const sourceHash = (m: Materials) =>
  createHash('sha256')
    .update(JSON.stringify({ ...m, sandboxPath: undefined }))
    .digest('hex')
    .slice(0, 16);

/** One readable line for why a model step was not used. */
export function failureReason(e: unknown): string {
  if (e instanceof GateError) return e.message;
  // A ZodError can come from another zod copy (instanceof fails) or arrive as its JSON message.
  let issues: { path?: PropertyKey[]; message?: string; code?: string }[] | undefined =
    e instanceof ZodError ? e.issues : (e as { issues?: [] } | null)?.issues;
  if (!issues && e instanceof Error && e.message.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(e.message);
      if (Array.isArray(parsed)) issues = parsed;
    } catch {
      /* not a zod message */
    }
  }
  if (issues?.length) {
    const i = issues[0];
    return `Model output failed the schema at ${i?.path?.map(String).join('.') || 'root'} (${i?.message ?? i?.code ?? 'invalid'})`;
  }
  if (e instanceof Error && (e.name === 'AbortError' || /aborted/i.test(e.message)))
    return `Model did not answer within ${Math.round(LLM_TIMEOUT_MS / 1000)} s`;
  if (e instanceof SyntaxError) return 'Model returned malformed JSON';
  return `Model output rejected: ${(e instanceof Error ? e.message : String(e)).replace(/\s+/g, ' ')}`;
}

async function part<T>(
  engines: string[],
  emit: Emit,
  step: CompileStep,
  llm: (() => Promise<T>) | null,
  cached: T | null,
  describe: (v: T) => string,
  pinKey?: string
): Promise<T> {
  const t0 = performance.now();
  emit({ type: 'step', step: { ...step, status: 'running' } });
  const pinned = llm && pinKey ? (PINS.get(pinKey) as T | undefined) : undefined;
  if (pinned) {
    engines.push('llm');
    await new Promise((r) => setTimeout(r, 450));
    emit({
      type: 'step',
      step: {
        ...step,
        status: 'done',
        engine: 'llm',
        detail: `${await resolveModel()}: ${describe(pinned)} (same sources as the last compile, same result)`,
        ms: Math.round(performance.now() - t0)
      }
    });
    return pinned;
  }
  if (!llm && !cached) {
    emit({
      type: 'step',
      step: {
        ...step,
        status: 'error',
        detail: 'New materials need the LLM compiler (no OPENAI_API_KEY)'
      }
    });
    throw new Error('New materials need the LLM compiler; no OPENAI_API_KEY is configured');
  }
  // New materials have no reviewed cache: give the model a second attempt.
  const attempt = async () => {
    try {
      return await llm!();
    } catch (e) {
      if (cached) throw e;
      return llm!();
    }
  };
  if (llm) {
    try {
      const v = await attempt();
      if (pinKey) PINS.set(pinKey, v);
      engines.push('llm');
      emit({
        type: 'step',
        step: {
          ...step,
          status: 'done',
          engine: 'llm',
          detail: `${await resolveModel()}: ${describe(v)}`,
          ms: Math.round(performance.now() - t0)
        }
      });
      return v;
    } catch (e) {
      const why = failureReason(e);
      if (!cached) {
        emit({
          type: 'step',
          step: {
            ...step,
            status: 'error',
            detail: `Failed twice: ${why.slice(0, 160)}`,
            ms: Math.round(performance.now() - t0)
          }
        });
        throw new Error(`${step.title}: ${why.slice(0, 160)}`);
      }
      engines.push('cached');
      emit({
        type: 'step',
        step: {
          ...step,
          status: 'fallback',
          engine: 'cached',
          detail: `${why.slice(0, 110)}; kept the reviewed version. ${describe(cached)}`,
          ms: Math.round(performance.now() - t0)
        }
      });
      return cached;
    }
  }
  if (!cached) throw new Error('unreachable');
  engines.push('cached');
  // Give the cached path a visible beat so the steps are readable on screen.
  await new Promise((r) => setTimeout(r, 450));
  emit({
    type: 'step',
    step: {
      ...step,
      status: 'done',
      engine: 'cached',
      detail: describe(cached),
      ms: Math.round(performance.now() - t0)
    }
  });
  return cached;
}

const SOURCE_LABEL: Record<string, string> = {
  transcript: 'Call transcripts',
  scenarios: 'Bank test scenarios',
  dispositions: 'CRM call reasons',
  ivr: 'IVR menu tree',
  procedure: 'Procedures / SOPs / fee tables',
  kb: 'Knowledge base / FAQ',
  api_spec: 'Core API spec',
  sandbox: 'Test-environment data',
  readme: 'Bundle notes'
};

/** What the compiler read, by source type. All of it stays inside the bank's perimeter. */
export function sourceInventory(m: Materials) {
  const kinds = Object.keys(SOURCE_LABEL) as (keyof typeof SOURCE_LABEL)[];
  const items: Record<string, number> = {
    transcript: m.transcripts.filter((t) => t.source !== 'bank_scenario').length,
    scenarios: m.transcripts.filter((t) => t.source === 'bank_scenario').length,
    dispositions: m.dispositions.length,
    procedure: m.procedures.length,
    kb: m.kb.length
  };
  return kinds.map((k) => {
    const files = m.files.filter((f) => f.kind === k).length;
    return {
      kind: k as Materials['files'][number]['kind'],
      label: SOURCE_LABEL[k],
      files,
      items: items[k] ?? files,
      leaves: false as const,
      note:
        k === 'transcript' && !files
          ? 'Withheld by the bank (KVKK); shadow mode reads live calls in place'
          : undefined
    };
  });
}

/** Customer phrasings per intent, mined from the bank's own dispositions (deterministic). */
function examplesFor(m: Materials, key: string) {
  const calls = m.transcripts.filter((t) => t.labelled && t.outcome.intent === key);
  return {
    sourceCalls: calls.map((t) => t.callId),
    examples: calls
      .map((t) => t.turns.filter((x) => x.role === 'customer')[1]?.text ?? '')
      .filter(Boolean)
      .map((s) => (s.length > 160 ? `${s.slice(0, 157)}…` : s))
  };
}

export async function compileBankPack(
  m: Materials,
  emit: Emit,
  opts: { llm?: boolean } = {}
): Promise<BankPack> {
  const t0 = performance.now();
  const useLlm = opts.llm ?? llmAvailable();
  const engines: string[] = [];
  const cache = reviewedCache(m);
  const calls = m.transcripts.filter((t) => t.source !== 'bank_scenario');
  const scenarios = m.transcripts.length - calls.length;
  const hash = useLlm ? sourceHash(m) : '';

  emit({
    type: 'step',
    step: { id: 'parse', title: 'Read the bank’s materials', status: 'running' }
  });
  await new Promise((r) => setTimeout(r, 300));
  emit({
    type: 'step',
    step: {
      id: 'parse',
      title: 'Read the bank’s materials',
      status: 'done',
      engine: 'code',
      detail: `${calls.length ? `${calls.length} call transcripts (${calls.reduce((n, t) => n + t.turns.length, 0)} turns)` : 'No call transcripts (withheld by the bank)'}, ${scenarios ? `${scenarios} bank test scenarios, ` : ''}${m.dispositions.length ? `${m.dispositions.length} CRM call reasons (${m.dispositions.reduce((n, d) => n + d.monthlyVolume, 0).toLocaleString('en-US')} calls/month), ` : ''}${m.ivr ? 'IVR tree, ' : ''}${m.procedures.length} procedure docs${m.kb.length ? `, ${m.kb.length} KB docs` : ''}, OpenAPI spec, sandbox with ${Object.entries(
        m.sandbox
      )
        .filter(([, v]) => Array.isArray(v))
        .map(([k, v]) => `${(v as unknown[]).length} ${SANDBOX_LABEL[k] ?? k}`)
        .join(', ')}`,
      ms: Math.round(performance.now() - t0)
    }
  });

  // The three extractions are independent: run them in parallel.
  const [intentPart, policyPart, mapping] = await Promise.all([
    part<IntentPart>(
      engines,
      emit,
      {
        id: 'intents',
        title: calls.length
          ? 'Mine intents from call transcripts'
          : 'Mine intents from call reasons, IVR and bank scenarios',
        status: 'running'
      },
      useLlm
        ? async () => {
            const v = IntentPartSchema.parse(await llmJson(SYSTEM, intentPrompt(m)));
            let out = v;
            try {
              checkIntentRouting(v, m);
            } catch (e) {
              if (!(e instanceof GateError)) throw e;
              out = IntentPartSchema.parse(
                await llmJson(SYSTEM, intentRepairPrompt(m, v, e.misses))
              );
              checkIntentRouting(out, m);
            }
            if (cache) checkIntentReplay(out, cache, m);
            return out;
          }
        : null,
      cache?.intentPart ?? null,
      (v) =>
        `${v.intents.length} intents mapped to platform capabilities, ${plural(v.gaps.length, 'gap')} routed to humans`,
      hash && `${hash}:intents`
    ),
    part<PolicyPart>(
      engines,
      emit,
      {
        id: 'policy',
        title: 'Extract policies, fees and persona from procedures',
        status: 'running'
      },
      useLlm
        ? async () => {
            const v = alignFeeCodes(
              PolicyPartSchema.parse(await llmJson(SYSTEM, policyPrompt(m))),
              m
            );
            checkCitations(v, m);
            if (cache) await checkPolicyReplay(v, cache, m);
            return v;
          }
        : null,
      cache?.policyPart ?? null,
      (v) =>
        `Persona ${v.persona.name}; dispute auto-approve ≤ ${v.policy.dispute.autoApproveMax} ${v.bank.currency}, window ${v.policy.dispute.maxAgeDays}d; ${v.fees.length} fees; ${v.citations.length} citations`,
      hash && `${hash}:policy`
    ),
    part<AdapterMapping>(
      engines,
      emit,
      { id: 'adapter', title: 'Map the core API to the canonical model', status: 'running' },
      useLlm
        ? async () => {
            const mp = AdapterMappingSchema.parse(await llmJson(SYSTEM, adapterPrompt(m)));
            mp.sandbox = m.sandboxPath;
            await selfTestMapping(mp, 'TRY', m);
            checkMappingCoverage(mp, m);
            return mp;
          }
        : null,
      cache?.adapterMapping ?? null,
      (v) =>
        `${Object.keys(v.entities).length} entities, ${Object.values(v.entities).reduce((n, e) => n + Object.keys(e.fields).length, 0)} field rules, amounts in ${v.amountsInMinorUnits ? 'minor units' : 'major units'}`,
      hash && `${hash}:adapter`
    )
  ]);
  mapping.sandbox = m.sandboxPath;

  const vStep: CompileStep = {
    id: 'validate',
    title: 'Assemble and validate the bank pack',
    status: 'running'
  };
  const tv = performance.now();
  emit({ type: 'step', step: vStep });

  const test = await selfTestMapping(mapping, policyPart.bank.currency, m);
  const customers = await test.adapter.listCustomers();
  const human = new Set(policyPart.policy.escalation.flagsRequiringHuman);
  const clean = customers
    .filter(
      (c) =>
        !c.flags.length && c.tenureYears >= policyPart.policy.dispute.minTenureYearsForAutoApprove
    )
    .sort((a, b) => b.tenureYears - a.tenureYears);
  const richest = await Promise.all(
    clean.map(async (c) => ({
      c,
      n:
        (await test.adapter.listTransfers(c.id)).length +
        (await test.adapter.listCards(c.id)).length
    }))
  );
  const primary = richest.sort((a, b) => b.n - a.n)[0]?.c ?? customers[0];
  const flagged = customers.find((c) => c.flags.some((f) => human.has(f)));
  const demo = [primary, ...(flagged ? [flagged] : [])];

  const id = m.id;
  const config: BankConfig = BankConfigSchema.parse({
    id,
    ...policyPart.bank,
    ...(m.logo ? { logo: m.logo } : {}),
    core: { adapter: 'mapped-rest-core' },
    voice: {
      provider: 'openai-realtime',
      model: 'gpt-realtime-2.1',
      voice: 'marin',
      costPerMinuteUsd: 0.06
    },
    persona: policyPart.persona,
    actions: Object.fromEntries([
      ...intentPart.intents.map((i) => [i.key, { enabled: true }]),
      // Platform servicing tools (password reset, card debt, …): bank-agnostic, policy defaults apply.
      ...SERVICING.map((c) => [c, { enabled: true }])
    ]),
    policy: policyPart.policy,
    fees: policyPart.fees,
    benchmarks: { humanCostPerCallUsd: 2.4, humanAvgHandleMinutes: 6.5 },
    demoCustomers: demo.map((c) => ({
      id: c.id,
      name: c.fullName,
      phone: c.phone,
      scenario: c.flags.length
        ? {
            tr: `Risk kodu (${c.flags.join(', ')}): her talep insana yönlenmeli.`,
            en: `Flagged (${c.flags.join(', ')}): every request must route to a human.`
          }
        : {
            tr: 'Sandbox verisindeki en zengin müşteri (en çok kart ve transfer).',
            en: 'Richest customer in the sandbox (most cards and transfers).'
          }
    }))
  });

  const intents: IntentSpec[] = intentPart.intents.map((i) => ({ ...i, ...examplesFor(m, i.key) }));
  const gaps = intentPart.gaps.map((g) => ({
    ...g,
    calls: m.transcripts
      .filter((t) => t.labelled && t.outcome.intent === 'out_of_scope')
      .map((t) => t.callId)
  }));
  const studio: StudioExtras = {
    intents,
    gaps,
    citations: policyPart.citations,
    adapterMapping: mapping,
    askBank: m.askBank,
    sources: sourceInventory(m)
  };

  const yaml = `# ${config.name}: bank pack compiled by Deployment Studio from ${m.files.length} source files.
# Same platform code as every other bank; this file + a declarative adapter mapping is the whole deployment.
# 'studio' is provenance for reviewers; the runtime reads the rest.
${YAML.stringify({ ...config, studio: { intents: intents.map(({ key, label, keywords, procedure, sourceCalls }) => ({ key, label, keywords, procedure, sourceCalls })), gaps, citations: studio.citations, adapterMapping: mapping } }, { lineWidth: 110 })}`;

  emit({
    type: 'step',
    step: {
      ...vStep,
      status: 'done',
      engine: 'code',
      detail: `Schema valid. Adapter self-test on sandbox: ${test.customers} customers, ${test.accounts} accounts, ${test.cards} cards, ${test.txs} transactions resolved. Demo callers: ${demo.map((c) => c.fullName).join(', ')}`,
      ms: Math.round(performance.now() - tv)
    }
  });

  // Specialise the platform's banking taxonomy with what this bank's materials evidence.
  const tc = performance.now();
  const cStep: CompileStep = {
    id: 'catalog',
    title: 'Specialise the intent catalog',
    status: 'running'
  };
  emit({ type: 'step', step: cStep });
  const draft: BankPack = { config, studio, yaml };
  studio.catalog = compileCatalog(m, draft);
  studio.catalogStats = catalogStats(candidateCatalog(draft));
  if (m.dispositions.length) {
    studio.coverage = computeCoverage(draft, m.dispositions);
    const vol = (c: string) =>
      studio
        .coverage!.reasons.filter((r) => r.capability === c)
        .reduce((n, r) => n + r.monthlyVolume, 0);
    studio.platform = SERVICING.map((c) => ({ capability: c, monthlyVolume: vol(c) })).filter(
      (p) => p.monthlyVolume > 0
    );
  }
  const cs = studio.catalogStats;
  const cov = studio.coverage;
  emit({
    type: 'step',
    step: {
      ...cStep,
      status: 'done',
      engine: 'code',
      detail: `${cs.total.toLocaleString('en-US')} intents in ${cs.domains.length} domains: ${cs.compiled} compiled from this bank's materials (examples from ${calls.length ? 'calls' : 'bank scenarios'}, ${cs.faqAnswers} answers quoted from procedures, fee and escalation rules), ${cs.seed} from the platform taxonomy. All map onto ${Object.keys(cs.byCapability).length} capabilities.${cov ? ` CRM volume coverage: ${Math.round(cov.pct * 100)}% of ${cov.totalMonthly.toLocaleString('en-US')} monthly calls map to an automatable intent.` : ''}`,
      ms: Math.round(performance.now() - tc)
    }
  });

  const engine = engines.every((e) => e === 'llm')
    ? 'llm'
    : engines.some((e) => e === 'llm')
      ? 'llm+cache'
      : 'cached';
  const pack: BankPack = { config, studio, yaml };
  emit({ type: 'done', pack, engine, ms: Math.round(performance.now() - t0) });
  return pack;
}
