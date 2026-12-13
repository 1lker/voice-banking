import { z } from 'zod';

/**
 * Declarative adapter mapping: canonical field <- native field rule.
 *
 * The Deployment Studio compiles this from the bank's API spec + sandbox
 * export, so a REST/JSON core needs no hand-written adapter code.
 *
 * A rule is either a dot path ("musteriNo") or an object:
 *   { from: "ad", join: ["ad", "soyad"] }          concatenate fields with a space
 *   { from: "durum", map: { AKTIF: "active" } }    enum map (also applied per element of arrays)
 *   { from: "tutarKurus", money: true }            minor units -> Money in the bank currency
 *   { from: "musteriOlmaTarihi", yearsSince: true } date -> whole years until now
 *   { from: "maskeliNo", last4: true }             last 4 digits of a masked number
 *   { from: "tarih", date: true }                  ISO date, rebased by the snapshot age
 *   { const: "retail" }                            constant
 */
export const FieldRuleSchema = z.union([
  z.string(),
  z.object({
    from: z.string().optional(),
    join: z.array(z.string()).optional(),
    map: z.record(z.string(), z.string()).optional(),
    default: z.string().optional(),
    money: z.boolean().optional(),
    yearsSince: z.boolean().optional(),
    last4: z.boolean().optional(),
    date: z.boolean().optional(),
    lowercase: z.boolean().optional(),
    const: z.union([z.string(), z.number(), z.boolean()]).optional()
  })
]);
export type FieldRule = z.infer<typeof FieldRuleSchema>;

const Entity = z.object({
  /** Top-level collection in the sandbox export (= list endpoint of the API). */
  collection: z.string(),
  /** API endpoint this entity was mapped from, for the provenance view. */
  endpoint: z.string().optional(),
  fields: z.record(z.string(), FieldRuleSchema)
});

export const AdapterMappingSchema = z.object({
  adapter: z.literal('mapped-rest-core'),
  description: z.string(),
  /** Sandbox snapshot path (relative to the repo root). */
  sandbox: z.string(),
  /** Snapshot timestamp field; all dates are shifted so the snapshot looks taken "now". */
  snapshotAtField: z.string().optional(),
  amountsInMinorUnits: z.boolean(),
  entities: z.object({
    customer: Entity,
    account: Entity,
    card: Entity,
    transaction: Entity,
    transfer: Entity
  })
});
export type AdapterMapping = z.infer<typeof AdapterMappingSchema>;

type Rec = Record<string, unknown>;

export function getPath(obj: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((o, k) => (o == null ? o : (o as Rec)[k]), obj);
}

export interface RuleCtx {
  currency: string;
  minorUnits: boolean;
  shiftMs: number;
}

export function applyRule(rec: Rec, rule: FieldRule, ctx: RuleCtx): unknown {
  if (typeof rule === 'string') return getPath(rec, rule);
  if (rule.const !== undefined) return rule.const;
  let v: unknown = rule.join
    ? rule.join
        .map((p) => getPath(rec, p))
        .filter((x) => x != null && x !== '')
        .join(' ')
    : rule.from
      ? getPath(rec, rule.from)
      : undefined;
  if (rule.map) {
    const m = rule.map;
    const one = (x: unknown) => m[String(x)] ?? rule.default ?? String(x).toLowerCase();
    v = Array.isArray(v) ? v.map(one) : v == null ? rule.default : one(v);
  }
  if (rule.money && typeof v === 'number')
    v = { amount: ctx.minorUnits ? v / 100 : v, currency: ctx.currency };
  if (rule.yearsSince && typeof v === 'string')
    v = Math.floor((Date.now() - new Date(v).getTime()) / 31557600000);
  if (rule.last4 && typeof v === 'string') v = v.replace(/\D/g, '').slice(-4);
  if (rule.date && typeof v === 'string')
    v = new Date(new Date(v).getTime() + ctx.shiftMs).toISOString();
  if (rule.lowercase && typeof v === 'string') v = v.toLowerCase();
  return v;
}

export function mapRecord<T>(rec: Rec, fields: Record<string, FieldRule>, ctx: RuleCtx): T {
  const out: Rec = {};
  for (const [k, rule] of Object.entries(fields)) {
    const v = applyRule(rec, rule, ctx);
    if (v !== undefined) out[k] = v;
  }
  return out as T;
}

/** Native field written for a canonical field (for write-back), plus the reverse enum map. */
export function reverseRule(rule: FieldRule): { field: string; toNative: (v: string) => string } {
  if (typeof rule === 'string') return { field: rule, toNative: (v) => v };
  const field = rule.from ?? '';
  const inv = Object.fromEntries(Object.entries(rule.map ?? {}).map(([n, c]) => [c, n]));
  return { field, toNative: (v) => inv[v] ?? v.toUpperCase() };
}
