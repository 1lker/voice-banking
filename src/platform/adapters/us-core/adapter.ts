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
import {
  MCC_CATEGORY,
  seedUsCore,
  type DepositAccount,
  type LedgerEntry,
  type Party,
  type PaymentCard,
  type PaymentOrder
} from './fiserv-like-core';
import { seedUsCollections } from './collections-system';
import { UsCollections } from './collections-adapter';
import { seedUsCards, UsCardServicing, UsCredentials } from './card-module';

const cents = (c: number): Money => ({ amount: c / 100, currency: 'USD' });

const STATE_FROM: Record<PaymentCard['state'], CardStatus> = {
  ACTIVE: 'active',
  LOCKED: 'frozen',
  LOST: 'blocked_lost',
  STOLEN: 'blocked_stolen',
  REISSUED: 'replaced'
};
const STATE_TO: Record<CardStatus, PaymentCard['state']> = {
  active: 'ACTIVE',
  frozen: 'LOCKED',
  blocked_lost: 'LOST',
  blocked_stolen: 'STOLEN',
  replaced: 'REISSUED'
};
const LIFECYCLE: Record<PaymentOrder['lifecycle'], Transfer['status']> = {
  SETTLED: 'completed',
  IN_FLIGHT: 'processing',
  OFAC_REVIEW: 'held_for_review',
  RETURNED: 'returned',
  SCHEDULED: 'scheduled'
};

/** Adapter: US REST-style core (nested JSON, cents, MCC codes) -> canonical domain. */
export class UsCoreAdapter implements CoreBankingAdapter {
  readonly id = 'us-rest-core';
  readonly description =
    'Simulated US core: nested JSON, amounts in cents, MCC codes, ACH/Wire/Zelle rails';
  private db = withCollections(seedUsCore());
  readonly collections = new UsCollections(this.db);
  readonly cardServicing = new UsCardServicing(this.db);
  readonly credentials = new UsCredentials(this.db);
  private disputes: Dispute[] = [];
  private seq = 1;

  private customer(p: Party): Customer {
    return {
      id: p.partyId,
      fullName: `${p.name.first} ${p.name.last}`,
      phone: p.contact.mobile,
      preferredLanguage: p.locale === 'tr-TR' ? 'tr' : 'en',
      segment: p.tier === 'PRIVATE' ? 'premium' : p.tier === 'BUSINESS' ? 'sme' : 'retail',
      tenureYears: Math.floor((Date.now() - new Date(p.memberSince).getTime()) / 31557600000),
      flags: p.riskIndicators.map((r) =>
        r.code === 'ELDER_CARE' ? 'vulnerable' : r.code.toLowerCase()
      )
    };
  }
  private account(a: DepositAccount): Account {
    return {
      id: a.accountRef,
      customerId: a.partyId,
      label: a.productName,
      type: a.productType === 'CC' ? 'credit' : a.productType === 'SAV' ? 'savings' : 'checking',
      identifier: `${a.routingNumber} / ${a.accountNumberMasked}`,
      balance: cents(a.ledgerBalanceCents),
      available: cents(a.availableBalanceCents)
    };
  }
  private card(c: PaymentCard): Card {
    return {
      id: c.cardRef,
      customerId: c.partyId,
      accountId: c.accountRef,
      last4: c.panLast4,
      brand: c.network.toLowerCase() as Card['brand'],
      kind: c.product === 'CREDIT' ? 'credit' : 'debit',
      status: STATE_FROM[c.state]
    };
  }
  private tx(l: LedgerEntry): Transaction {
    return {
      id: l.entryId,
      accountId: l.accountRef,
      cardId: l.cardRef,
      postedAt: l.timestamp,
      merchant: l.descriptor,
      category: MCC_CATEGORY[l.mcc] ?? 'Other',
      amount: cents(l.amountCents),
      status: l.state === 'POSTED' ? 'posted' : l.state === 'PENDING' ? 'pending' : 'reversed',
      feeCode: l.feeType
    };
  }
  private transfer(p: PaymentOrder): Transfer {
    return {
      id: p.paymentId,
      accountId: p.accountRef,
      rail: p.rail,
      direction: p.direction === 'DEBIT' ? 'outgoing' : 'incoming',
      counterparty: p.beneficiary.name,
      counterpartyIdentifier: p.beneficiary.accountMasked,
      amount: cents(p.amountCents),
      createdAt: p.createdAt,
      status: LIFECYCLE[p.lifecycle],
      statusDetail:
        p.returnCode ?? (p.lifecycle === 'OFAC_REVIEW' ? 'Sanctions screening review' : undefined),
      expectedAt: p.expectedSettlement,
      reference: p.traceNumber
    };
  }

  async findCustomerByPhone(phone: string) {
    const p = this.db.parties.find((x) => x.contact.mobile === phone);
    return p ? this.customer(p) : null;
  }
  async getCustomer(id: string) {
    const p = this.db.parties.find((x) => x.partyId === id);
    return p ? this.customer(p) : null;
  }
  async listCustomers() {
    return this.db.parties.map((p) => this.customer(p));
  }
  async listAccounts(customerId: string) {
    return this.db.accounts.filter((a) => a.partyId === customerId).map((a) => this.account(a));
  }
  async listCards(customerId: string) {
    return this.db.cards.filter((c) => c.partyId === customerId).map((c) => this.card(c));
  }
  async setCardStatus(cardId: string, status: CardStatus) {
    const c = this.db.cards.find((x) => x.cardRef === cardId);
    if (!c) throw new Error(`Card not found: ${cardId}`);
    c.state = STATE_TO[status];
    return this.card(c);
  }
  async orderReplacementCard(cardId: string) {
    const c = this.db.cards.find((x) => x.cardRef === cardId);
    if (!c) throw new Error(`Card not found: ${cardId}`);
    const last4 = String(Math.floor(1000 + Math.random() * 9000));
    const cardRef = `C-${9500 + this.seq++}`;
    this.db.cards.push({ ...c, cardRef, panLast4: last4, state: 'ACTIVE' });
    // The card processor ships it: the customer can track it (card_delivery).
    this.db.shipments.push({
      shipmentId: `SHP-${Date.now().toString().slice(-8)}`,
      partyId: c.partyId,
      cardRef,
      panLast4: last4,
      product: c.product === 'CREDIT' ? 'Credit card' : 'Debit card',
      reason: 'REISSUE',
      state: 'PROCESSING',
      carrier: 'USPS',
      tracking: `9400${Date.now().toString().slice(-12)}`,
      createdAt: new Date().toISOString(),
      estimatedDelivery: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10),
      destination: { city: 'Address on file', state: '' }
    });
    return { newCardLast4: last4, etaBusinessDays: 5 };
  }
  async listTransactions(accountId: string, opts?: { days?: number }) {
    const since = Date.now() - (opts?.days ?? 30) * 86400000;
    return this.db.ledger
      .filter((l) => l.accountRef === accountId && new Date(l.timestamp).getTime() >= since)
      .map((l) => this.tx(l))
      .sort((a, b) => b.postedAt.localeCompare(a.postedAt));
  }
  async getTransaction(id: string) {
    const l = this.db.ledger.find((x) => x.entryId === id);
    return l ? this.tx(l) : null;
  }
  async listTransfers(customerId: string) {
    const refs = new Set(
      this.db.accounts.filter((a) => a.partyId === customerId).map((a) => a.accountRef)
    );
    return this.db.payments.filter((p) => refs.has(p.accountRef)).map((p) => this.transfer(p));
  }
  async createDispute(input: Omit<Dispute, 'id' | 'createdAt' | 'status' | 'notes'>) {
    const d: Dispute = {
      ...input,
      id: `DSP-${String(40000 + this.seq++)}`,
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
    const a = this.db.accounts.find((x) => x.accountRef === accountId);
    if (!a) throw new Error('Account not found');
    const c = Math.round(amount.amount * 100);
    a.ledgerBalanceCents += c;
    a.availableBalanceCents += c;
    this.db.ledger.push({
      entryId: `L-${100 + this.seq++}`,
      accountRef: accountId,
      timestamp: new Date().toISOString(),
      descriptor: memo,
      mcc: '0000',
      amountCents: c,
      state: 'POSTED'
    });
  }
  async rawCustomerRecord(customerId: string) {
    return {
      party: this.db.parties.find((p) => p.partyId === customerId),
      accounts: this.db.accounts.filter((a) => a.partyId === customerId),
      cards: this.db.cards.filter((c) => c.partyId === customerId),
      creditLines: this.db.creditLines.filter((l) =>
        this.db.cards.some((c) => c.cardRef === l.cardRef && c.partyId === customerId)
      ),
      identity: this.db.identities.find((x) => x.partyId === customerId),
      shipments: this.db.shipments.filter((x) => x.partyId === customerId),
      rewards: this.db.rewards.find((x) => x.partyId === customerId)
    };
  }
}

/** Core seed plus the collections system's parties, credit lines and cases. */
function withCollections(db: ReturnType<typeof seedUsCore>) {
  const c = seedUsCollections();
  db.parties.push(...c.parties);
  db.accounts.push(...c.accounts);
  db.cards.push(...c.cards);
  return { ...db, cases: c.cases, ...seedUsCards() };
}
