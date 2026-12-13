/**
 * Simulated US card-processor and identity (login/PIN) services next to the REST core:
 * nested JSON, cents, ISO timestamps. Wrapped into the canonical ports below.
 */
import type {
  CardPayment,
  CardStatement,
  CredentialProfile,
  CredentialReset,
  LimitRequest,
  Money
} from '../../domain/types';
import type { CardServicingPort, CredentialsPort } from '../types';
import type { DepositAccount, LedgerEntry, Party, PaymentCard } from './fiserv-like-core';

export interface CreditLine {
  cardRef: string;
  creditLimitCents: number;
  statement: {
    closingDate: string; // ISO date
    paymentDueDate: string; // ISO date
    nextClosingDate: string; // ISO date
    remainingBalanceCents: number;
    remainingMinimumCents: number;
  };
  delinquency: { pastDueCents: number; daysPastDue: number };
  pricing: { purchaseAprPct: number; penaltyAprPct: number };
  lastLimitChange?: string; // ISO
  limitRequests: {
    requestId: string;
    fromCents: number;
    toCents: number;
    state: 'APPROVED' | 'UNDER_REVIEW';
    submittedAt: string;
    callId?: string;
  }[];
}

export interface IdentityProfile {
  partyId: string;
  onlineLogin: {
    state: 'ACTIVE' | 'LOCKED_OUT' | 'NOT_ENROLLED';
    failedAttempts: number;
  };
  pins: {
    cardRef: string;
    state: 'SET' | 'LOCKED' | 'NOT_SET';
    badTries: number;
  }[];
  carrier: { lastSimChange?: string };
  resetLog: string[]; // ISO
}

const isoDay = (offset: number) =>
  new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const isoAt = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString();

export function seedUsCards() {
  const creditLines: CreditLine[] = [
    {
      // Emily's Cash Rewards Visa (C-9002 on A-55002: $1,287.44 owed, $10,000 limit).
      cardRef: 'C-9002',
      creditLimitCents: 1000000,
      statement: {
        closingDate: isoDay(-12),
        paymentDueDate: isoDay(13),
        nextClosingDate: isoDay(18),
        remainingBalanceCents: 104218,
        remainingMinimumCents: 4000
      },
      delinquency: { pastDueCents: 0, daysPastDue: 0 },
      pricing: { purchaseAprPct: 24.99, penaltyAprPct: 29.99 },
      lastLimitChange: isoAt(-300),
      limitRequests: []
    }
  ];
  const identities: IdentityProfile[] = [
    {
      // Emily: online login fine; credit card PIN locked after three bad tries.
      partyId: 'P-000318842',
      onlineLogin: { state: 'ACTIVE', failedAttempts: 1 },
      pins: [
        { cardRef: 'C-9001', state: 'SET', badTries: 0 },
        { cardRef: 'C-9002', state: 'LOCKED', badTries: 3 }
      ],
      carrier: { lastSimChange: isoAt(-400) },
      resetLog: []
    },
    {
      // Daniel: new SIM two days ago, so SMS resets wait for the SIM-swap hold.
      partyId: 'P-000774120',
      onlineLogin: { state: 'LOCKED_OUT', failedAttempts: 5 },
      pins: [{ cardRef: 'C-9101', state: 'SET', badTries: 0 }],
      carrier: { lastSimChange: isoAt(-2) },
      resetLog: []
    }
  ];
  return { creditLines, identities };
}

const cents = (c: number): Money => ({ amount: c / 100, currency: 'USD' });
const mask = (mobile: string) => `•••• ${mobile.slice(-4)}`;

interface UsDb {
  parties: Party[];
  accounts: DepositAccount[];
  cards: PaymentCard[];
  ledger: LedgerEntry[];
  creditLines: CreditLine[];
  identities: IdentityProfile[];
}

export class UsCardServicing implements CardServicingPort {
  private seq = 1;
  constructor(private db: UsDb) {}

  private statement(l: CreditLine): CardStatement {
    const card = this.db.cards.find((c) => c.cardRef === l.cardRef)!;
    const acct = this.db.accounts.find((a) => a.accountRef === card.accountRef)!;
    const owed = Math.max(0, -acct.ledgerBalanceCents);
    const open = l.limitRequests.find((r) => r.state === 'UNDER_REVIEW');
    return {
      cardId: l.cardRef,
      creditLimit: cents(l.creditLimitCents),
      available: cents(Math.max(0, l.creditLimitCents - owed)),
      currentBalance: cents(owed),
      statementBalance: cents(l.statement.remainingBalanceCents),
      minimumDue: cents(l.statement.remainingMinimumCents),
      statementDate: l.statement.closingDate,
      dueDate: l.statement.paymentDueDate,
      nextStatementDate: l.statement.nextClosingDate,
      overdue: cents(l.delinquency.pastDueCents),
      daysPastDue: l.delinquency.daysPastDue,
      monthlyInterestPct: Math.round((l.pricing.purchaseAprPct / 12) * 100) / 100,
      lateInterestPct: Math.round((l.pricing.penaltyAprPct / 12) * 100) / 100,
      lastLimitChangeAt: l.lastLimitChange,
      openLimitRequest: open && {
        id: open.requestId,
        cardId: l.cardRef,
        from: cents(open.fromCents),
        to: cents(open.toCents),
        status: 'in_review',
        createdAt: open.submittedAt,
        callId: open.callId
      }
    };
  }

  async getStatement(cardId: string) {
    const l = this.db.creditLines.find((x) => x.cardRef === cardId);
    return l ? this.statement(l) : null;
  }

  async payCard(cardId: string, fromAccountId: string, amount: Money): Promise<CardPayment> {
    const l = this.db.creditLines.find((x) => x.cardRef === cardId);
    const card = this.db.cards.find((c) => c.cardRef === cardId);
    if (!l || !card) throw new Error(`Credit line not found: ${cardId}`);
    const from = this.db.accounts.find((a) => a.accountRef === fromAccountId);
    const cc = this.db.accounts.find((a) => a.accountRef === card.accountRef);
    if (!from || !cc) throw new Error('Account not found');
    if (from.partyId !== card.partyId)
      throw new Error('Account does not belong to the card holder');
    const c = Math.round(amount.amount * 100);
    if (c <= 0 || c > from.availableBalanceCents) throw new Error('Insufficient funds');
    from.ledgerBalanceCents -= c;
    from.availableBalanceCents -= c;
    cc.ledgerBalanceCents += c;
    cc.availableBalanceCents += c;
    l.delinquency.pastDueCents = Math.max(0, l.delinquency.pastDueCents - c);
    if (!l.delinquency.pastDueCents) l.delinquency.daysPastDue = 0;
    l.statement.remainingMinimumCents = Math.max(0, l.statement.remainingMinimumCents - c);
    l.statement.remainingBalanceCents = Math.max(0, l.statement.remainingBalanceCents - c);
    const now = new Date().toISOString();
    this.db.ledger.push(
      {
        entryId: `L-${700 + this.seq++}`,
        accountRef: from.accountRef,
        timestamp: now,
        descriptor: `CARD PAYMENT TO VISA ****${card.panLast4}`,
        mcc: '0000',
        amountCents: -c,
        state: 'POSTED'
      },
      {
        entryId: `L-${700 + this.seq++}`,
        accountRef: cc.accountRef,
        timestamp: now,
        descriptor: 'PAYMENT - THANK YOU',
        mcc: '0000',
        amountCents: c,
        state: 'POSTED'
      }
    );
    return {
      reference: `PMT${Date.now().toString().slice(-8)}${this.seq++}`,
      paid: cents(c),
      fromAccountId,
      statement: this.statement(l)
    };
  }

  async changeLimit(cardId: string, to: Money, mode: 'apply' | 'review', callId?: string) {
    const l = this.db.creditLines.find((x) => x.cardRef === cardId);
    const card = this.db.cards.find((c) => c.cardRef === cardId);
    if (!l || !card) throw new Error(`Credit line not found: ${cardId}`);
    const toCents = Math.round(to.amount * 100);
    const req = {
      requestId: `CLI${Date.now().toString().slice(-7)}${this.seq++}`,
      fromCents: l.creditLimitCents,
      toCents,
      state: mode === 'apply' ? ('APPROVED' as const) : ('UNDER_REVIEW' as const),
      submittedAt: new Date().toISOString(),
      callId
    };
    l.limitRequests.push(req);
    if (mode === 'apply') {
      const cc = this.db.accounts.find((a) => a.accountRef === card.accountRef);
      if (cc) cc.availableBalanceCents += toCents - l.creditLimitCents;
      l.creditLimitCents = toCents;
      l.lastLimitChange = req.submittedAt;
    }
    const r: LimitRequest = {
      id: req.requestId,
      cardId,
      from: cents(req.fromCents),
      to: cents(toCents),
      status: mode === 'apply' ? 'applied' : 'in_review',
      createdAt: req.submittedAt,
      callId
    };
    return r;
  }
}

export class UsCredentials implements CredentialsPort {
  private seq = 1;
  constructor(private db: UsDb) {}

  private profile(partyId: string): IdentityProfile | null {
    let p = this.db.identities.find((x) => x.partyId === partyId);
    if (p) return p;
    if (!this.db.parties.some((x) => x.partyId === partyId)) return null;
    p = {
      partyId,
      onlineLogin: { state: 'ACTIVE', failedAttempts: 0 },
      pins: [],
      carrier: {},
      resetLog: []
    };
    this.db.identities.push(p);
    return p;
  }
  private pin(p: IdentityProfile, cardRef: string) {
    let x = p.pins.find((y) => y.cardRef === cardRef);
    if (!x) {
      x = { cardRef, state: 'SET', badTries: 0 };
      p.pins.push(x);
    }
    return x;
  }
  private mobile(partyId: string) {
    return this.db.parties.find((x) => x.partyId === partyId)?.contact.mobile ?? '';
  }

  async getProfile(customerId: string): Promise<CredentialProfile | null> {
    const p = this.profile(customerId);
    if (!p) return null;
    const login = {
      ACTIVE: 'active',
      LOCKED_OUT: 'locked',
      NOT_ENROLLED: 'not_set'
    } as const;
    const pin = {
      SET: 'active',
      LOCKED: 'locked',
      NOT_SET: 'not_set'
    } as const;
    return {
      customerId,
      registeredPhone: this.mobile(customerId),
      online: {
        status: login[p.onlineLogin.state],
        failedAttempts: p.onlineLogin.failedAttempts
      },
      pins: this.db.cards
        .filter((c) => c.partyId === customerId)
        .map((c) => {
          const x = this.pin(p, c.cardRef);
          return {
            cardId: c.cardRef,
            status: pin[x.state],
            failedAttempts: x.badTries
          };
        }),
      simChangedAt: p.carrier.lastSimChange,
      resets: [...p.resetLog]
    };
  }

  async resetOnline(customerId: string): Promise<CredentialReset> {
    const p = this.profile(customerId);
    if (!p) throw new Error(`Party not found: ${customerId}`);
    const unlocked = p.onlineLogin.state === 'LOCKED_OUT';
    p.onlineLogin = { state: 'ACTIVE', failedAttempts: 0 };
    p.resetLog.push(new Date().toISOString());
    return {
      reference: `RST${Date.now().toString().slice(-7)}${this.seq++}`,
      kind: 'online_password',
      sentTo: mask(this.mobile(customerId)),
      validMinutes: 10,
      unlocked
    };
  }

  async resetPin(customerId: string, cardId: string): Promise<CredentialReset> {
    const p = this.profile(customerId);
    if (!p) throw new Error(`Party not found: ${customerId}`);
    const x = this.pin(p, cardId);
    const unlocked = x.state === 'LOCKED';
    x.state = 'SET';
    x.badTries = 0;
    p.resetLog.push(new Date().toISOString());
    return {
      reference: `PIN${Date.now().toString().slice(-7)}${this.seq++}`,
      kind: 'card_pin',
      sentTo: mask(this.mobile(customerId)),
      validMinutes: 60,
      unlocked
    };
  }
}
