/**
 * Card servicing + credentials over any canonical adapter, for cores that only expose
 * customers/accounts/cards/transactions (the Studio's mapped REST cores and their sandbox
 * exports). Everything is derived from the core's own records with stated rules:
 *
 * - limit = owed + available on the card's credit account; owed = -balance
 * - statement cut-off on a fixed day of the month; statement balance = owed minus card
 *   spending posted after the cut-off; due date = cut-off + grace days
 * - minimum payment by the country's rule (TR: 20% up to 50,000 TRY limit, else 40%;
 *   US: the greater of $35 or 1% plus nothing else, capped at the balance)
 * - login/PIN state starts active (the sandbox has no credential system); resets, limit
 *   changes, card settings and shipments are kept in memory like the rest of the sandbox.
 *
 * Against a real core the FDE maps these ports to the bank's card and identity APIs instead.
 */
import type {
  CardControl,
  CardControls,
  CardShipment,
  CardStatement,
  CredentialProfile,
  CredentialReset,
  LimitRequest,
  Money
} from '../domain/types';
import type { CardServicingPort, CoreBankingAdapter, CredentialsPort } from './types';

const DAY = 86400000;
const iso = (d: Date) => d.toISOString().slice(0, 10);

export interface SandboxServicingOptions {
  country: 'TR' | 'US';
  currency: Money['currency'];
  statementDay?: number;
  graceDays?: number;
}

function cutOff(now: Date, day: number) {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), day, 12));
  if (d.getTime() > now.getTime()) d.setUTCMonth(d.getUTCMonth() - 1);
  return d;
}

export class SandboxCardServicing implements CardServicingPort {
  private limitOverride = new Map<string, number>();
  private lastChange = new Map<string, string>();
  private requests: LimitRequest[] = [];
  private paidSinceCutoff = new Map<string, number>();
  private controls = new Map<string, CardControls>();
  private shipments: (CardShipment & { customerId: string })[] = [];
  private seq = 1;
  constructor(
    private core: CoreBankingAdapter,
    private o: SandboxServicingOptions
  ) {}

  private money(amount: number): Money {
    return { amount: Math.round(amount * 100) / 100, currency: this.o.currency };
  }
  private async cardAndAccount(cardId: string) {
    const customers = await this.core.listCustomers();
    for (const c of customers) {
      const card = (await this.core.listCards(c.id)).find((x) => x.id === cardId);
      if (!card) continue;
      const acct = (await this.core.listAccounts(c.id)).find((a) => a.id === card.accountId);
      return { customerId: c.id, card, acct };
    }
    return null;
  }

  async getStatement(cardId: string): Promise<CardStatement | null> {
    const x = await this.cardAndAccount(cardId);
    if (!x || x.card.kind !== 'credit' || !x.acct) return null;
    const owed = Math.max(0, -x.acct.balance.amount);
    const limit = this.limitOverride.get(cardId) ?? owed + Math.max(0, x.acct.available.amount);
    const now = new Date();
    const cut = cutOff(now, this.o.statementDay ?? 5);
    const grace = this.o.graceDays ?? (this.o.country === 'TR' ? 10 : 25);
    const due = new Date(cut.getTime() + grace * DAY);
    const next = new Date(cut);
    next.setUTCMonth(next.getUTCMonth() + 1);
    const since = (await this.core.listTransactions(x.acct.id, { days: 62 }))
      .filter((t) => t.amount.amount < 0 && Date.parse(t.postedAt) > cut.getTime())
      .reduce((s, t) => s - t.amount.amount, 0);
    const paid = this.paidSinceCutoff.get(cardId) ?? 0;
    const statementTotal = Math.max(0, owed + paid - since);
    const statementLeft = Math.max(0, statementTotal - paid);
    const minRule =
      this.o.country === 'TR'
        ? statementTotal * (limit <= 50000 ? 0.2 : 0.4)
        : Math.min(statementTotal, Math.max(35, statementTotal * 0.01));
    const pastDue = now.getTime() > due.getTime() ? Math.max(0, minRule - paid) : 0;
    const open = this.requests.find((r) => r.cardId === cardId && r.status === 'in_review');
    return {
      cardId,
      creditLimit: this.money(limit),
      available: this.money(Math.max(0, limit - owed)),
      currentBalance: this.money(owed),
      statementBalance: this.money(statementLeft),
      minimumDue: this.money(Math.max(0, minRule - paid)),
      statementDate: iso(cut),
      dueDate: iso(due),
      nextStatementDate: iso(next),
      overdue: this.money(pastDue),
      daysPastDue: pastDue ? Math.floor((now.getTime() - due.getTime()) / DAY) : 0,
      monthlyInterestPct: this.o.country === 'TR' ? 3.25 : 2.08,
      lateInterestPct: this.o.country === 'TR' ? 3.55 : 2.5,
      lastLimitChangeAt: this.lastChange.get(cardId),
      openLimitRequest: open
    };
  }

  async payCard(cardId: string, fromAccountId: string, amount: Money) {
    const x = await this.cardAndAccount(cardId);
    if (!x?.acct) throw new Error(`Card account not found: ${cardId}`);
    const from = (await this.core.listAccounts(x.customerId)).find((a) => a.id === fromAccountId);
    if (!from) throw new Error('Account does not belong to the card holder');
    if (amount.amount <= 0 || amount.amount > from.available.amount)
      throw new Error('Insufficient funds');
    await this.core.postCredit(
      from.id,
      { ...amount, amount: -amount.amount },
      `CARD PAYMENT ****${x.card.last4}`
    );
    await this.core.postCredit(x.acct.id, amount, 'PAYMENT - THANK YOU');
    this.paidSinceCutoff.set(cardId, (this.paidSinceCutoff.get(cardId) ?? 0) + amount.amount);
    return {
      reference: `PAY${Date.now().toString().slice(-8)}${this.seq++}`,
      paid: this.money(amount.amount),
      fromAccountId,
      statement: (await this.getStatement(cardId))!
    };
  }

  async changeLimit(cardId: string, to: Money, mode: 'apply' | 'review', callId?: string) {
    const st = await this.getStatement(cardId);
    if (!st) throw new Error(`Credit line not found: ${cardId}`);
    const r: LimitRequest = {
      id: `LMT${Date.now().toString().slice(-7)}${this.seq++}`,
      cardId,
      from: st.creditLimit,
      to,
      status: mode === 'apply' ? 'applied' : 'in_review',
      createdAt: new Date().toISOString(),
      callId
    };
    this.requests.push(r);
    if (mode === 'apply') {
      this.limitOverride.set(cardId, to.amount);
      this.lastChange.set(cardId, r.createdAt);
    }
    return r;
  }

  async getControls(cardId: string) {
    if (!(await this.cardAndAccount(cardId))) return null;
    if (!this.controls.has(cardId))
      this.controls.set(cardId, { cardId, online: true, abroad: false, contactless: true });
    return { ...this.controls.get(cardId)! };
  }
  async setControl(cardId: string, control: CardControl, on: boolean) {
    const c = await this.getControls(cardId);
    if (!c) throw new Error(`Card not found: ${cardId}`);
    c[control] = on;
    this.controls.set(cardId, c);
    return { ...c };
  }

  async listShipments(customerId: string) {
    return this.shipments
      .filter((s) => s.customerId === customerId)
      .map(({ customerId: _c, ...s }) => s)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  /** Called when the core orders a replacement, so the new card can be tracked. */
  recordShipment(customerId: string, cardId: string, last4: string, etaBusinessDays: number) {
    this.shipments.push({
      customerId,
      id: `SHP-${Date.now().toString().slice(-8)}${this.seq++}`,
      cardId,
      last4,
      product: 'Card',
      reason: 'replacement',
      status: 'preparing',
      carrier: this.o.country === 'TR' ? 'Kurye' : 'USPS',
      trackingNo: `${Date.now()}`.slice(-12),
      createdAt: new Date().toISOString(),
      etaDate: iso(new Date(Date.now() + etaBusinessDays * DAY)),
      area: this.o.country === 'TR' ? 'Kayıtlı adres' : 'Address on file'
    });
  }

  /** The sandbox has no rewards ledger: the tool escalates cleanly. */
  async getRewards() {
    return null;
  }
  async redeemRewards(): Promise<never> {
    throw new Error('No rewards ledger on this core');
  }
}

export class SandboxCredentials implements CredentialsPort {
  private state = new Map<string, CredentialProfile>();
  private seq = 1;
  constructor(private core: CoreBankingAdapter) {}

  async getProfile(customerId: string) {
    const c = await this.core.getCustomer(customerId);
    if (!c) return null;
    let p = this.state.get(customerId);
    if (!p) {
      p = {
        customerId,
        registeredPhone: c.phone,
        online: { status: 'active', failedAttempts: 0 },
        pins: [],
        resets: []
      };
      this.state.set(customerId, p);
    }
    const cards = await this.core.listCards(customerId);
    for (const card of cards)
      if (!p.pins.some((x) => x.cardId === card.id))
        p.pins.push({ cardId: card.id, status: 'active', failedAttempts: 0 });
    return structuredClone(p);
  }
  private async reset(customerId: string, kind: CredentialReset['kind'], cardId?: string) {
    await this.getProfile(customerId);
    const p = this.state.get(customerId);
    if (!p) throw new Error(`Customer not found: ${customerId}`);
    let unlocked = false;
    if (kind === 'online_password') {
      unlocked = p.online.status === 'locked';
      p.online = { status: 'active', failedAttempts: 0 };
    } else {
      const pin = p.pins.find((x) => x.cardId === cardId);
      unlocked = pin?.status === 'locked';
      if (pin) Object.assign(pin, { status: 'active', failedAttempts: 0 });
    }
    p.resets.push(new Date().toISOString());
    const reset: CredentialReset = {
      reference: `RST${Date.now().toString().slice(-7)}${this.seq++}`,
      kind,
      sentTo: `•••• ${p.registeredPhone.slice(-4)}`,
      validMinutes: kind === 'online_password' ? 5 : 60,
      unlocked
    };
    return reset;
  }
  resetOnline(customerId: string) {
    return this.reset(customerId, 'online_password');
  }
  resetPin(customerId: string, cardId: string) {
    return this.reset(customerId, 'card_pin', cardId);
  }
}
