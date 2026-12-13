/**
 * Simulated US card-processor and identity (login/PIN) services next to the REST core:
 * nested JSON, cents, ISO timestamps. Wrapped into the canonical ports below.
 */
import type {
  CardControl,
  CardControls,
  CardPayment,
  CardShipment,
  CardStatement,
  CredentialProfile,
  CredentialReset,
  LimitRequest,
  Money,
  RewardsBalance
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

export interface CardSettings {
  cardRef: string;
  ecommerce: 'ENABLED' | 'DISABLED';
  international: 'ENABLED' | 'DISABLED';
  contactless: 'ENABLED' | 'DISABLED';
}

export interface Shipment {
  shipmentId: string;
  partyId: string;
  cardRef?: string;
  panLast4: string;
  product: string;
  reason: 'NEW_ACCOUNT' | 'REISSUE' | 'RENEWAL';
  state: 'PROCESSING' | 'IN_TRANSIT' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'RETURNED';
  carrier: string;
  tracking: string;
  createdAt: string; // ISO
  estimatedDelivery?: string; // ISO date
  deliveredAt?: string;
  destination: { city: string; state: string };
}

export interface RewardsAccount {
  partyId: string;
  program: string;
  points: number;
  cashValueCents: number;
  expiring?: { points: number; on: string };
  redemptions: { at: string; points: number; cardRef: string; ref: string }[];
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
  const cardSettings: CardSettings[] = [
    {
      cardRef: 'C-9001',
      ecommerce: 'ENABLED',
      international: 'DISABLED',
      contactless: 'ENABLED'
    },
    {
      cardRef: 'C-9002',
      ecommerce: 'ENABLED',
      international: 'DISABLED',
      contactless: 'DISABLED'
    },
    {
      cardRef: 'C-9101',
      ecommerce: 'ENABLED',
      international: 'ENABLED',
      contactless: 'ENABLED'
    }
  ];
  const shipments: Shipment[] = [
    {
      // Renewal of Emily's Cash Rewards Visa, in transit with USPS.
      shipmentId: 'SHP-88120457',
      partyId: 'P-000318842',
      cardRef: 'C-9002',
      panLast4: '8830',
      product: 'Cash Rewards Visa',
      reason: 'RENEWAL',
      state: 'IN_TRANSIT',
      carrier: 'USPS',
      tracking: '9400111899223344556677',
      createdAt: isoAt(-4),
      estimatedDelivery: isoDay(2),
      destination: { city: 'San Francisco', state: 'CA' }
    }
  ];
  const rewards: RewardsAccount[] = [
    {
      partyId: 'P-000318842',
      program: 'Cash Rewards',
      points: 4827,
      cashValueCents: 4827,
      redemptions: []
    }
  ];
  return { creditLines, identities, cardSettings, shipments, rewards };
}

const cents = (c: number): Money => ({ amount: c / 100, currency: 'USD' });
const mask = (mobile: string) => `•••• ${mobile.slice(-4)}`;

interface UsDb {
  cardSettings: CardSettings[];
  shipments: Shipment[];
  rewards: RewardsAccount[];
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

  private settings(cardRef: string): CardSettings | null {
    if (!this.db.cards.some((c) => c.cardRef === cardRef)) return null;
    let x = this.db.cardSettings.find((s) => s.cardRef === cardRef);
    if (!x) {
      x = {
        cardRef,
        ecommerce: 'ENABLED',
        international: 'DISABLED',
        contactless: 'ENABLED'
      };
      this.db.cardSettings.push(x);
    }
    return x;
  }
  private controls(x: CardSettings): CardControls {
    return {
      cardId: x.cardRef,
      online: x.ecommerce === 'ENABLED',
      abroad: x.international === 'ENABLED',
      contactless: x.contactless === 'ENABLED'
    };
  }
  async getControls(cardId: string) {
    const x = this.settings(cardId);
    return x ? this.controls(x) : null;
  }
  async setControl(cardId: string, control: CardControl, on: boolean) {
    const x = this.settings(cardId);
    if (!x) throw new Error(`Card not found: ${cardId}`);
    const v = on ? 'ENABLED' : 'DISABLED';
    if (control === 'online') x.ecommerce = v;
    else if (control === 'abroad') x.international = v;
    else x.contactless = v;
    return this.controls(x);
  }

  async listShipments(customerId: string): Promise<CardShipment[]> {
    const st = {
      PROCESSING: 'preparing',
      IN_TRANSIT: 'shipped',
      OUT_FOR_DELIVERY: 'out_for_delivery',
      DELIVERED: 'delivered',
      RETURNED: 'returned'
    } as const;
    const why = {
      NEW_ACCOUNT: 'new',
      REISSUE: 'replacement',
      RENEWAL: 'renewal'
    } as const;
    return this.db.shipments
      .filter((x) => x.partyId === customerId)
      .map((x) => ({
        id: x.shipmentId,
        cardId: x.cardRef,
        last4: x.panLast4,
        product: x.product,
        reason: why[x.reason],
        status: st[x.state],
        carrier: x.carrier,
        trackingNo: x.tracking,
        createdAt: x.createdAt,
        etaDate: x.estimatedDelivery,
        deliveredAt: x.deliveredAt,
        area: x.destination.state
          ? `${x.destination.city}, ${x.destination.state}`
          : x.destination.city
      }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  private balance(r: RewardsAccount): RewardsBalance {
    return {
      program: r.program,
      points: r.points,
      value: cents(r.cashValueCents),
      expiringPoints: r.expiring?.points,
      expiringOn: r.expiring?.on,
      minRedeemPoints: 2500
    };
  }
  async getRewards(customerId: string) {
    const r = this.db.rewards.find((x) => x.partyId === customerId);
    return r ? this.balance(r) : null;
  }
  async redeemRewards(customerId: string, cardId: string, points: number) {
    const r = this.db.rewards.find((x) => x.partyId === customerId);
    const card = this.db.cards.find((c) => c.cardRef === cardId);
    if (!r || !card) throw new Error('Rewards or card not found');
    if (points <= 0 || points > r.points) throw new Error('Not enough points');
    const c = Math.round((points * r.cashValueCents) / r.points);
    r.points -= points;
    r.cashValueCents -= c;
    const ref = `RWD${Date.now().toString().slice(-7)}${this.seq++}`;
    r.redemptions.push({
      at: new Date().toISOString(),
      points,
      cardRef: cardId,
      ref
    });
    const cc = this.db.accounts.find((a) => a.accountRef === card.accountRef);
    if (cc) {
      cc.ledgerBalanceCents += c;
      cc.availableBalanceCents += c;
      this.db.ledger.push({
        entryId: `L-${800 + this.seq++}`,
        accountRef: cc.accountRef,
        timestamp: new Date().toISOString(),
        descriptor: 'CASH REWARDS STATEMENT CREDIT',
        mcc: '0000',
        amountCents: c,
        state: 'POSTED'
      });
    }
    const line = this.db.creditLines.find((x) => x.cardRef === cardId);
    if (line) {
      line.statement.remainingMinimumCents = Math.max(0, line.statement.remainingMinimumCents - c);
      line.statement.remainingBalanceCents = Math.max(0, line.statement.remainingBalanceCents - c);
    }
    return {
      reference: ref,
      points,
      credit: cents(c),
      balance: this.balance(r)
    };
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
