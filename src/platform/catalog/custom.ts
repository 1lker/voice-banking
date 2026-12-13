import 'server-only';
import { createHash } from 'node:crypto';
import { ACTIONS } from '../actions/registry';
import { db, dbEnabled } from '../audit/persist';
import { emit, getBank } from '../runtime/state';
import {
  applyCustomLayer,
  customBanks,
  customRow,
  customRows,
  dropCustomRow,
  putCustomRow,
  type CustomRow,
  type GoLiveGate
} from './custom-layer';
import { baseCatalog, getCatalogEntry, rebuildCatalog, routeUtterance } from './loader';
import { allIntents, CAPABILITIES, IntentSchema, type Capability, type Intent } from './schema';

/**
 * Add, edit, switch and remove intents from the Intent catalog page.
 *
 * Stored in Postgres (one row per bank + intent) so an edit survives a deploy
 * and reaches every instance; applied as the last catalog layer, so the router
 * sees a new phrase as soon as the request returns.
 *
 * Going live is not a dial for an intent the bank wrote itself: its examples
 * must route to it without taking traffic from live intents (eval gate), and
 * the bank's test team signs off (four eyes: not the author).
 */

export class CatalogEditError extends Error {
  constructor(
    message: string,
    public status = 400
  ) {
    super(message);
  }
}

type L = { tr?: string; en?: string };
export interface IntentInput {
  name: string;
  nameEn?: string;
  description?: string;
  domain: string;
  capability: string;
  risk?: Intent['risk'];
  status?: Intent['status'];
  examples: string[];
  answer?: string;
  by?: string;
}

const pg = globalThis as unknown as {
  __vbCustomTable?: Promise<boolean>;
  __vbCustomLoadedAt?: number;
  __vbCustomLoading?: Promise<void>;
  __vbCustomTimer?: ReturnType<typeof setInterval>;
};

async function table(): Promise<any | null> {
  if (!dbEnabled() || process.env.VITEST) return null;
  const sql = await db().catch(() => null);
  if (!sql) return null;
  pg.__vbCustomTable ??= sql`create table if not exists catalog_custom_intents (
      bank_id text not null,
      intent_id text not null,
      data jsonb not null,
      updated_at timestamptz not null default now(),
      primary key (bank_id, intent_id)
    )`
    .then(() => true)
    .catch((e: unknown) => {
      console.warn('[catalog] table', e instanceof Error ? e.message : e);
      pg.__vbCustomTable = undefined;
      return false;
    });
  return (await pg.__vbCustomTable) ? sql : null;
}

/** Awaited by the API so the page can say whether the edit is stored or in memory only. */
async function persist(row: CustomRow | { bankId: string; intentId: string; drop: true }) {
  try {
    const sql = await table();
    if (!sql) return false;
    if ('drop' in row)
      await sql`delete from catalog_custom_intents where bank_id = ${row.bankId} and intent_id = ${row.intentId}`;
    else
      await sql`insert into catalog_custom_intents (bank_id, intent_id, data)
        values (${row.bankId}, ${row.intentId}, ${sql.json(JSON.parse(JSON.stringify(row)))})
        on conflict (bank_id, intent_id) do update set data = excluded.data, updated_at = now()`;
    return true;
  } catch (e) {
    console.warn('[catalog] persist failed', e instanceof Error ? e.message : e);
    return false;
  }
}

const signature = (bankId: string) =>
  customRows(bankId)
    .map((r) => `${r.intentId}@${r.updatedAt}`)
    .sort()
    .join('|');

/**
 * Load the stored edits (boot, catalog page, and a slow background tick so an
 * edit made on one instance reaches the others). Never on the call path.
 */
export function hydrateCustomIntents(maxAgeMs = 20_000): Promise<void> {
  if (pg.__vbCustomLoading) return pg.__vbCustomLoading;
  if (Date.now() - (pg.__vbCustomLoadedAt ?? 0) < maxAgeMs) return Promise.resolve();
  pg.__vbCustomLoading = (async () => {
    try {
      const sql = await table();
      if (!sql) return;
      const rows = (await sql`select data from catalog_custom_intents limit 5000`) as {
        data: CustomRow;
      }[];
      const banks = new Set([...customBanks(), ...rows.map((r) => r.data.bankId)]);
      const before = new Map([...banks].map((b) => [b, signature(b)]));
      const stored = new Set(rows.map((r) => `${r.data.bankId}/${r.data.intentId}`));
      // Rows another instance deleted; keep ones written here in the last minute (write may be in flight).
      for (const b of banks)
        for (const r of customRows(b))
          if (!stored.has(`${b}/${r.intentId}`) && Date.now() - Date.parse(r.updatedAt) > 60_000)
            dropCustomRow(b, r.intentId);
      for (const { data } of rows) {
        const mine = customRow(data.bankId, data.intentId);
        if (!mine || mine.updatedAt <= data.updatedAt) putCustomRow(data);
      }
      pg.__vbCustomLoadedAt = Date.now();
      for (const b of banks) if (before.get(b) !== signature(b)) rebuildCatalog(b);
    } catch (e) {
      console.warn('[catalog] hydrate failed', e instanceof Error ? e.message : e);
    } finally {
      pg.__vbCustomLoading = undefined;
    }
  })();
  return pg.__vbCustomLoading;
}

export function startCustomIntentSync() {
  void hydrateCustomIntents(0);
  if (!dbEnabled() || pg.__vbCustomTimer) return;
  pg.__vbCustomTimer = setInterval(() => void hydrateCustomIntents(0), 30_000);
  pg.__vbCustomTimer.unref?.();
}

const slug = (s: string) =>
  s
    .toLocaleLowerCase('tr-TR')
    .replace(/[çğıöşü]/g, (c) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' })[c] ?? c)
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 40);

const clean = (xs: string[]) => [
  ...new Map(
    xs
      .map((x) => x.replace(/\s+/g, ' ').trim())
      .filter((x) => x.length >= 2)
      .map((x) => [x.toLocaleLowerCase('tr-TR'), x.slice(0, 160)] as const)
  ).values()
];

function hashOf(it: Intent, domain?: string) {
  return createHash('sha1')
    .update(
      JSON.stringify([it.label, it.capability, it.examples, it.answer ?? null, it.risk, domain])
    )
    .digest('hex')
    .slice(0, 12);
}

function find(bankId: string, intentId: string) {
  const it = getCatalogEntry(bankId).byId.get(intentId);
  if (!it) throw new CatalogEditError(`Unknown intent ${intentId}`, 404);
  return it;
}

function fields(bankId: string, input: IntentInput, prev?: Intent) {
  const bank = getBank(bankId);
  const lang = bank.defaultLanguage === 'en' ? 'en' : 'tr';
  const name = input.name?.replace(/\s+/g, ' ').trim() ?? '';
  if (name.length < 3) throw new CatalogEditError('Give the intent a name (3+ characters).');
  if (!CAPABILITIES.includes(input.capability as Capability))
    throw new CatalogEditError(`Unknown capability ${input.capability}`);
  const examples = clean(input.examples ?? []);
  if (examples.length < 3)
    throw new CatalogEditError(
      'Add at least 3 different example phrases: the router learns the intent from them.'
    );
  if (examples.length > 40) throw new CatalogEditError('At most 40 example phrases.');
  const answerText = input.answer?.trim();
  if (input.capability === 'faq' && !answerText)
    throw new CatalogEditError(
      'An answer-only intent needs the approved answer the agent will give.'
    );
  const nameEn = input.nameEn?.trim();
  const label: L =
    lang === 'en'
      ? { en: name, ...(prev?.label.tr ? { tr: prev.label.tr } : {}) }
      : { tr: name, en: nameEn || prev?.label.en || name };
  const answer: L | undefined = answerText
    ? { ...(prev?.answer ?? {}), [lang]: answerText }
    : undefined;
  return {
    label,
    description: input.description?.trim().slice(0, 400) || undefined,
    capability: input.capability as Capability,
    risk: (['low', 'medium', 'high'] as const).includes(input.risk as 'low')
      ? (input.risk as Intent['risk'])
      : (prev?.risk ?? 'low'),
    examples,
    answer
  };
}

function save(row: CustomRow, event: string) {
  row.updatedAt = new Date().toISOString();
  putCustomRow(row);
  rebuildCatalog(row.bankId);
  emit({
    bankId: row.bankId,
    type: 'bank.updated',
    layer: 'agent',
    data: { catalog: event, intentId: row.intentId, by: row.by }
  });
  return persist(row);
}

export async function createIntent(bankId: string, input: IntentInput) {
  getBank(bankId);
  const entry = getCatalogEntry(bankId);
  const domainDef = entry.catalog.domains.find((d) => d.id === input.domain);
  if (!domainDef) throw new CatalogEditError(`Unknown domain ${input.domain}`);
  const f = fields(bankId, input);
  let id = `${domainDef.id}.${slug(f.label.en || f.label.tr || 'intent') || 'intent'}`;
  for (let n = 2; entry.byId.has(id) || customRow(bankId, id); n++)
    id = `${id.replace(/_\d+$/, '')}_${n}`;
  // A bank-written intent never starts live: shadow (agent drafts, human handles) or off.
  const status = input.status === 'off' ? 'off' : 'shadow';
  const intent = IntentSchema.parse({
    id,
    ...f,
    status,
    policyRefs: [],
    source: 'custom'
  });
  const now = new Date().toISOString();
  const row: CustomRow = {
    bankId,
    intentId: id,
    added: true,
    intent,
    domain: domainDef.id,
    domainLabel: domainDef.label,
    by: input.by?.trim() || 'Bank operations',
    createdAt: now,
    updatedAt: now
  };
  const persisted = await save(row, 'intent.added');
  return { id, persisted, wentShadow: input.status === 'live' };
}

export async function updateIntent(bankId: string, intentId: string, input: IntentInput) {
  const cur = find(bankId, intentId);
  const entry = getCatalogEntry(bankId);
  const domainDef = entry.catalog.domains.find((d) => d.id === (input.domain || cur.domain));
  if (!domainDef) throw new CatalogEditError(`Unknown domain ${input.domain}`);
  const prev = customRow(bankId, intentId);
  const { domain: _d, ...curIntent } = cur;
  const f = fields(bankId, input, curIntent);
  const added = prev?.added ?? false;
  const next: Intent = IntentSchema.parse({ ...curIntent, ...f });
  let demoted = false;
  // The sign-off covers the exact definition: a changed bank-written intent goes back to shadow.
  if (added && next.status === 'live' && hashOf(next, domainDef.id) !== prev?.approval?.hash) {
    next.status = 'shadow';
    demoted = true;
  }
  const now = new Date().toISOString();
  const row: CustomRow = {
    bankId,
    intentId,
    added,
    intent: next,
    domain: domainDef.id,
    domainLabel: domainDef.label,
    by: input.by?.trim() || prev?.by || 'Bank operations',
    createdAt: prev?.createdAt ?? now,
    updatedAt: now,
    gate: prev?.gate?.hash === hashOf(next, domainDef.id) ? prev.gate : undefined,
    approval: prev?.approval?.hash === hashOf(next, domainDef.id) ? prev.approval : undefined
  };
  const persisted = await save(row, 'intent.edited');
  return { id: intentId, persisted, demoted };
}

/** Remove from this bank's catalog. A platform intent leaves a restorable marker; a bank-written one is deleted. */
export async function removeIntent(bankId: string, intentId: string, by?: string) {
  const cur = find(bankId, intentId);
  const prev = customRow(bankId, intentId);
  if (prev?.added) {
    dropCustomRow(bankId, intentId);
    rebuildCatalog(bankId);
    emit({
      bankId,
      type: 'bank.updated',
      layer: 'agent',
      data: { catalog: 'intent.deleted', intentId }
    });
    return {
      persisted: await persist({ bankId, intentId, drop: true }),
      restorable: false
    };
  }
  const now = new Date().toISOString();
  const row: CustomRow = {
    bankId,
    intentId,
    added: false,
    removed: true,
    domain: cur.domain,
    by: by?.trim() || 'Bank operations',
    createdAt: prev?.createdAt ?? now,
    updatedAt: now
  };
  return { persisted: await save(row, 'intent.removed'), restorable: true };
}

/** Undo the bank's edit or removal of a platform intent: back to the platform/compiled version. */
export async function restoreIntent(bankId: string, intentId: string) {
  const prev = customRow(bankId, intentId);
  if (!prev) throw new CatalogEditError('Nothing to restore for this intent.', 404);
  if (prev.added) throw new CatalogEditError('A bank-written intent has no platform version.');
  dropCustomRow(bankId, intentId);
  rebuildCatalog(bankId);
  emit({
    bankId,
    type: 'bank.updated',
    layer: 'agent',
    data: { catalog: 'intent.restored', intentId }
  });
  return { persisted: await persist({ bankId, intentId, drop: true }) };
}

/** The go-live dial. Persisted, so "off" survives a deploy. Bank-written intents need gate + sign-off for live. */
export async function setStatus(bankId: string, intentId: string, status: Intent['status']) {
  const cur = find(bankId, intentId);
  const prev = customRow(bankId, intentId);
  if (status === 'live' && prev?.added) {
    const h = hashOf(prev.intent!, prev.domain);
    if (prev.approval?.hash !== h)
      throw new CatalogEditError(
        prev.gate?.passed && prev.gate.hash === h
          ? 'Waiting for the bank test team to sign off before this intent goes live.'
          : 'A bank-written intent goes live through the eval gate and the test team sign-off, not the dial.',
        409
      );
  }
  const now = new Date().toISOString();
  const row: CustomRow = prev
    ? {
        ...prev,
        ...(prev.intent ? { intent: { ...prev.intent, status } } : { status })
      }
    : {
        bankId,
        intentId,
        added: false,
        status,
        domain: cur.domain,
        by: 'Bank operations',
        createdAt: now,
        updatedAt: now
      };
  return { persisted: await save(row, `intent.${status}`) };
}

/**
 * Eval gate for a bank-written intent, on the fast (in-process) router:
 * every example must route to it, and no live intent may lose its own examples to it.
 */
export async function evaluateGoLive(bankId: string, intentId: string) {
  const row = customRow(bankId, intentId);
  if (!row?.added || !row.intent)
    throw new CatalogEditError('The go-live gate applies to intents the bank added.', 400);
  const bank = getBank(bankId);
  const it = row.intent;
  const problems: string[] = [];
  const examples = it.examples.map((say) => {
    const got = routeUtterance(bankId, say, 1).hits[0]?.intentId ?? null;
    return { say, got, ok: got === intentId };
  });
  const missed = examples.filter((e) => !e.ok).length;
  if (missed)
    problems.push(
      `${missed} of ${examples.length} example phrases route to another intent. Reword them or add more specific ones.`
    );
  // Same catalog without this intent: whatever routed correctly there must still route there.
  const without = applyCustomLayer(baseCatalog(bankId), [
    ...customRows(bankId).filter((r) => r.intentId !== intentId),
    { ...row, intent: undefined, removed: true }
  ]);
  const stolen: GoLiveGate['stolen'] = [];
  for (const other of allIntents(getCatalogEntry(bankId).catalog)) {
    if (other.id === intentId || other.status !== 'live') continue;
    for (const say of other.examples.slice(0, 4)) {
      if (routeUtterance(bankId, say, 1).hits[0]?.intentId !== intentId) continue;
      if (routeUtterance(without, say, 1).hits[0]?.intentId === other.id)
        stolen.push({ say, from: other.id });
    }
  }
  if (stolen.length)
    problems.push(
      `${stolen.length} phrase${stolen.length > 1 ? 's' : ''} of live intents would start routing here.`
    );
  const action = ACTIONS[it.capability];
  if (action && !bank.actions[it.capability]?.enabled)
    problems.push(
      `The tool ${action.name} is switched off in ${bank.name}'s pack, so callers would still be handed to a person.`
    );
  if (it.capability === 'faq' && !(it.answer?.tr || it.answer?.en))
    problems.push('No approved answer for the agent to give.');
  row.gate = {
    at: new Date().toISOString(),
    passed: problems.length === 0,
    examples,
    stolen: stolen.slice(0, 20),
    problems,
    hash: hashOf(it, row.domain)
  };
  const persisted = await save(row, row.gate.passed ? 'intent.gate_passed' : 'intent.gate_failed');
  return { gate: row.gate, persisted };
}

/** Test-team sign-off: only after a passing gate on this exact definition, and never by the author. */
export async function approveGoLive(bankId: string, intentId: string, by: string, note?: string) {
  const row = customRow(bankId, intentId);
  if (!row?.added || !row.intent)
    throw new CatalogEditError('The go-live gate applies to intents the bank added.', 400);
  const h = hashOf(row.intent, row.domain);
  if (!row.gate || row.gate.hash !== h)
    throw new CatalogEditError('Run the eval gate on the current definition first.', 409);
  if (!row.gate.passed)
    throw new CatalogEditError('The eval gate failed; this intent cannot go live yet.', 409);
  const who = by.replace(/\s+/g, ' ').trim();
  if (who.length < 2) throw new CatalogEditError('Who on the test team is signing off?');
  const norm = (x: string) =>
    x
      .toLocaleLowerCase('tr-TR')
      .split(/[·(,]/)[0]
      .trim();
  if (norm(who) === norm(row.by) || /\b(ops agent|agent|pack|claude)\b/i.test(who))
    throw new CatalogEditError(
      'Four eyes: the person who wrote the intent (or an agent) cannot sign it off. The bank test team approves.',
      403
    );
  row.approval = {
    by: who,
    at: new Date().toISOString(),
    note: note?.trim() || undefined,
    hash: h
  };
  row.intent = { ...row.intent, status: 'live' };
  const persisted = await save(row, 'intent.live');
  return { persisted, approval: row.approval };
}

/** What the page needs about the bank's own layer. */
export function customSummary(bankId: string) {
  const rows = customRows(bankId);
  const base = new Map(allIntents(baseCatalog(bankId)).map((i) => [i.id, i]));
  return {
    stored: dbEnabled(),
    added: rows.filter((r) => r.added).length,
    edited: rows.filter((r) => !r.added && r.intent).length,
    removed: rows
      .filter((r) => r.removed)
      .map((r) => ({
        id: r.intentId,
        label: base.get(r.intentId)?.label ?? { en: r.intentId },
        by: r.by,
        at: r.updatedAt
      }))
  };
}

export function customState(bankId: string, intentId: string) {
  const r = customRow(bankId, intentId);
  if (!r) return null;
  const h = r.intent ? hashOf(r.intent, r.domain) : '';
  return {
    added: r.added,
    edited: !r.added && !!r.intent,
    by: r.by,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    gate: r.gate && r.gate.hash === h ? r.gate : null,
    approval: r.approval && r.approval.hash === h ? r.approval : null
  };
}
