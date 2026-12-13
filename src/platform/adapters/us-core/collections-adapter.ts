import type { Delinquency, Disposition, Money, PaymentArrangement } from '../../domain/types';
import type { CollectionsPort } from '../types';
import {
  seedUsCollections,
  type CollectionsCase,
  type PaymentPromise,
  type ResultCode
} from './collections-system';
import type { Party, PaymentCard } from './fiserv-like-core';

const cents = (c: number): Money => ({ amount: c / 100, currency: 'USD' });
const toCents = (m: Money) => Math.round(m.amount * 100);

/** Maps the US collections system to the canonical collections port. */
export class UsCollections implements CollectionsPort {
  private promises: PaymentPromise[] = [];
  private results: ResultCode[] = [];
  private seq = 1;
  constructor(private db: { cases: CollectionsCase[]; parties: Party[]; cards: PaymentCard[] }) {}

  private map(c: CollectionsCase): Delinquency {
    const p = this.db.parties.find((x) => x.partyId === c.partyId)!;
    const card = this.db.cards.find((x) => x.cardRef === c.cardRef);
    const pr = [...this.promises].reverse().find((x) => x.caseRef === c.caseRef);
    return {
      caseId: c.caseRef,
      customerId: c.partyId,
      customerName: `${p.name.first} ${p.name.last}`,
      phone: p.contact.mobile,
      timezone: c.contactPolicy.timeZone,
      preferredLanguage: p.locale === 'tr-TR' ? 'tr' : 'en',
      accountId: c.accountRef,
      product: c.product,
      cardLast4: card?.panLast4,
      overdue: cents(c.delinquency.pastDueCents),
      minimumDue: cents(c.delinquency.minimumDueCents),
      totalBalance: cents(c.delinquency.currentBalanceCents),
      daysPastDue: c.delinquency.daysPastDue,
      dueDate: c.delinquency.missedDueDate,
      verification: { yearOfBirth: c.identity.dobYear },
      doNotCall: c.contactPolicy.ceaseCommunication,
      doNotCallReason: c.contactPolicy.ceaseReason,
      attempts: c.contactPolicy.attemptLog.map((a) => a.at),
      openDispute: c.disputeOpen,
      arrangement: pr ? this.mapPromise(pr) : undefined
    };
  }
  private mapPromise(p: PaymentPromise): PaymentArrangement {
    return {
      id: p.promiseRef,
      caseId: p.caseRef,
      type: p.kind === 'PTP' ? 'promise_to_pay' : 'installment_plan',
      amount: cents(p.totalCents),
      firstPaymentDate: p.firstDate,
      installments: p.count,
      installmentAmount: cents(p.eachCents),
      createdAt: p.createdAt,
      callId: p.interactionId
    };
  }
  private mapResult(r: ResultCode): Disposition {
    return {
      id: r.resultRef,
      caseId: r.caseRef,
      customerId: r.partyId,
      code: r.code as Disposition['code'],
      note: r.memo,
      at: r.recordedAt,
      callId: r.interactionId,
      arrangementId: r.promiseRef
    };
  }
  private kase(caseRef: string) {
    const c = this.db.cases.find((x) => x.caseRef === caseRef);
    if (!c) throw new Error(`no collections case ${caseRef}`);
    return c;
  }

  async listCases() {
    return this.db.cases.map((c) => this.map(c));
  }
  async getCase(customerId: string) {
    const c = this.db.cases.find((x) => x.partyId === customerId);
    return c ? this.map(c) : null;
  }
  async recordAttempt(caseId: string, at: string) {
    this.kase(caseId).contactPolicy.attemptLog.push({ at, channel: 'VOICE' });
  }
  async recordArrangement(input: Omit<PaymentArrangement, 'id' | 'createdAt'>) {
    const p: PaymentPromise = {
      promiseRef: `PTP-${String(this.seq++).padStart(5, '0')}`,
      caseRef: input.caseId,
      kind: input.type === 'promise_to_pay' ? 'PTP' : 'PLAN',
      totalCents: toCents(input.amount),
      firstDate: input.firstPaymentDate,
      count: input.installments,
      eachCents: toCents(input.installmentAmount),
      createdAt: new Date().toISOString(),
      interactionId: input.callId
    };
    this.promises.push(p);
    return this.mapPromise(p);
  }
  async recordDisposition(input: Omit<Disposition, 'id' | 'at'>) {
    const r: ResultCode = {
      resultRef: `RC-${String(this.seq++).padStart(5, '0')}`,
      caseRef: input.caseId,
      partyId: input.customerId,
      code: input.code,
      memo: input.note,
      recordedAt: new Date().toISOString(),
      interactionId: input.callId,
      promiseRef: input.arrangementId
    };
    this.results.unshift(r);
    const c = this.kase(input.caseId);
    if (input.code === 'CEASE_CONTACT') {
      c.contactPolicy.ceaseCommunication = true;
      c.contactPolicy.ceaseReason = input.note || 'Consumer asked to stop calls during the call';
    }
    if (input.code === 'DISPUTE') c.disputeOpen = true;
    return this.mapResult(r);
  }
  async listDispositions() {
    return this.results.map((r) => this.mapResult(r));
  }
  async reset() {
    this.db.cases.splice(0, this.db.cases.length, ...seedUsCollections().cases);
    this.promises = [];
    this.results = [];
  }
  async rawCase(customerId: string) {
    const c = this.db.cases.find((x) => x.partyId === customerId);
    if (!c) return null;
    return {
      collectionsCase: c,
      promises: this.promises.filter((p) => p.caseRef === c.caseRef),
      results: this.results.filter((r) => r.caseRef === c.caseRef)
    };
  }
}
