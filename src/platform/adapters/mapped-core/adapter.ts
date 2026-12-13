import fs from 'node:fs';
import path from 'node:path';
import type {
  Account,
  Card,
  CardStatus,
  Customer,
  Dispute,
  Money,
  Transaction,
  Transfer
} from '../../domain/types';
import type { CoreBankingAdapter } from '../types';
import { SandboxCardServicing, SandboxCredentials } from '../sandbox-servicing';
import { mapRecord, reverseRule, type AdapterMapping, type RuleCtx } from './mapping';

type Rec = Record<string, unknown>;

/**
 * Generic adapter for REST/JSON cores, driven entirely by a compiled
 * AdapterMapping. No bank-specific code: the Deployment Studio writes the
 * mapping from the bank's API spec, this class executes it.
 *
 * Here it runs against the bank's sandbox export (a snapshot of the core);
 * against a real gateway the same mapping is applied to HTTP responses.
 */
export class MappedCoreAdapter implements CoreBankingAdapter {
  readonly id = 'mapped-rest-core';
  readonly description: string;
  private db: Record<string, Rec[]>;
  private ctx: RuleCtx;
  private disputes: Dispute[] = [];
  private seq = 1;
  /** Card system + login/PIN over the mapped sandbox (see sandbox-servicing.ts for the rules). */
  readonly cardServicing: SandboxCardServicing;
  readonly credentials: SandboxCredentials;

  constructor(
    private mapping: AdapterMapping,
    currency: string,
    snapshot?: Record<string, unknown>
  ) {
    this.description = mapping.description;
    const raw =
      snapshot ??
      (JSON.parse(
        fs.readFileSync(
          path.resolve(/*turbopackIgnore: true*/ process.cwd(), mapping.sandbox),
          'utf8'
        )
      ) as Record<string, unknown>);
    // Deep copy so every adapter instance (live, evals) gets its own core state.
    this.db = structuredClone(raw) as Record<string, Rec[]>;
    const at = mapping.snapshotAtField ? (raw[mapping.snapshotAtField] as string) : undefined;
    this.ctx = {
      currency,
      minorUnits: mapping.amountsInMinorUnits,
      shiftMs: at ? Date.now() - new Date(at).getTime() : 0
    };
    this.cardServicing = new SandboxCardServicing(this, {
      country: currency === 'TRY' ? 'TR' : 'US',
      currency: currency as Money['currency']
    });
    this.credentials = new SandboxCredentials(this);
  }

  private e(name: keyof AdapterMapping['entities']) {
    const ent = this.mapping.entities[name];
    const rows = (this.db[ent.collection] ??= []);
    const f = ent.fields;
    const keyOf = (canonical: string) => reverseRule(f[canonical]).field;
    return { ent, rows, f, keyOf };
  }
  private map<T>(name: keyof AdapterMapping['entities'], r: Rec): T {
    return mapRecord<T>(r, this.mapping.entities[name].fields, this.ctx);
  }

  private customer = (r: Rec) => {
    const c = this.map<Customer>('customer', r);
    return { ...c, flags: c.flags ?? [], tenureYears: c.tenureYears ?? 0 };
  };
  private account = (r: Rec) => this.map<Account>('account', r);
  private card = (r: Rec) => this.map<Card>('card', r);
  private tx = (r: Rec) => this.map<Transaction>('transaction', r);
  private transfer = (r: Rec) => this.map<Transfer>('transfer', r);

  private find(name: keyof AdapterMapping['entities'], canonical: string, value: string) {
    const { rows, keyOf } = this.e(name);
    const k = keyOf(canonical);
    return rows.filter((r) => String(r[k]) === value);
  }

  async findCustomerByPhone(phone: string) {
    const r = this.find('customer', 'phone', phone)[0];
    return r ? this.customer(r) : null;
  }
  async getCustomer(id: string) {
    const r = this.find('customer', 'id', id)[0];
    return r ? this.customer(r) : null;
  }
  async listCustomers() {
    return this.e('customer').rows.map(this.customer);
  }
  async listAccounts(customerId: string) {
    return this.find('account', 'customerId', customerId).map(this.account);
  }
  async listCards(customerId: string) {
    return this.find('card', 'customerId', customerId).map(this.card);
  }
  async setCardStatus(cardId: string, status: CardStatus) {
    const r = this.find('card', 'id', cardId)[0];
    if (!r) throw new Error(`Card not found: ${cardId}`);
    const rev = reverseRule(this.e('card').f.status);
    r[rev.field] = rev.toNative(status);
    return this.card(r);
  }
  async orderReplacementCard(cardId: string) {
    const { keyOf, rows } = this.e('card');
    const r = this.find('card', 'id', cardId)[0];
    if (!r) throw new Error(`Card not found: ${cardId}`);
    const last4 = String(Math.floor(1000 + Math.random() * 9000));
    const copy: Rec = { ...r, [keyOf('id')]: `${String(r[keyOf('id')])}-R${this.seq++}` };
    const panKey = keyOf('last4');
    if (typeof r[panKey] === 'string')
      copy[panKey] = (r[panKey] as string).replace(/\d{4}$/, last4);
    const st = reverseRule(this.e('card').f.status);
    copy[st.field] = st.toNative('active');
    rows.push(copy);
    const old = this.card(r);
    this.cardServicing.recordShipment(old.customerId, String(copy[keyOf('id')]), last4, 3);
    return { newCardLast4: last4, etaBusinessDays: 3 };
  }
  async listTransactions(accountId: string, opts?: { days?: number }) {
    const since = Date.now() - (opts?.days ?? 30) * 86400000;
    return this.find('transaction', 'accountId', accountId)
      .map(this.tx)
      .filter((t) => new Date(t.postedAt).getTime() >= since)
      .sort((a, b) => b.postedAt.localeCompare(a.postedAt));
  }
  async getTransaction(id: string) {
    const r = this.find('transaction', 'id', id)[0];
    return r ? this.tx(r) : null;
  }
  async listTransfers(customerId: string) {
    const ids = new Set((await this.listAccounts(customerId)).map((a) => a.id));
    return this.e('transfer')
      .rows.map(this.transfer)
      .filter((t) => ids.has(t.accountId))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  async createDispute(input: Omit<Dispute, 'id' | 'createdAt' | 'status' | 'notes'>) {
    const d: Dispute = {
      ...input,
      id: `ITZ-${String(26100 + this.seq++)}`,
      createdAt: new Date().toISOString(),
      status: 'open',
      notes: []
    };
    this.disputes.unshift(d);
    return d;
  }
  async updateDispute(id: string, patch: Partial<Pick<Dispute, 'status'>> & { note?: string }) {
    const d = this.disputes.find((x) => x.id === id);
    if (!d) throw new Error(`Dispute not found: ${id}`);
    if (patch.status) d.status = patch.status;
    if (patch.note) d.notes.push(patch.note);
    return d;
  }
  async listDisputes() {
    return this.disputes;
  }
  async postCredit(accountId: string, amount: Money, memo: string) {
    const a = this.find('account', 'id', accountId)[0];
    if (!a) throw new Error('Account not found');
    const minor = this.ctx.minorUnits ? Math.round(amount.amount * 100) : amount.amount;
    const acc = this.e('account');
    for (const k of ['balance', 'available']) {
      const f = reverseRule(acc.f[k]).field;
      if (typeof a[f] === 'number') a[f] = (a[f] as number) + minor;
    }
    const t = this.e('transaction');
    const row: Rec = {
      [t.keyOf('id')]: `CR-${Date.now().toString(36)}${this.seq++}`,
      [t.keyOf('accountId')]: accountId,
      [t.keyOf('postedAt')]: new Date(Date.now() - this.ctx.shiftMs).toISOString(),
      [t.keyOf('merchant')]: memo,
      [t.keyOf('amount')]: minor
    };
    const st = reverseRule(t.f.status);
    if (st.field) row[st.field] = st.toNative('posted');
    t.rows.push(row);
  }
  async rawCustomerRecord(customerId: string) {
    const c = this.e('customer');
    const raw = this.find('customer', 'id', customerId)[0];
    const accounts = this.find('account', 'customerId', customerId);
    return {
      [c.ent.collection]: raw,
      [this.e('account').ent.collection]: accounts,
      [this.e('card').ent.collection]: this.find('card', 'customerId', customerId)
    };
  }
}
