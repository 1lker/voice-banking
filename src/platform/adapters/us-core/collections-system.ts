import type { DepositAccount, Party, PaymentCard } from './fiserv-like-core';

/**
 * Simulated US collections system (REST-ish: nested JSON, cents, ISO dates).
 * Different shape from the TR tahsilat modülü on purpose; the adapter maps both
 * to the same canonical Delinquency.
 */
export interface CollectionsCase {
  caseRef: string;
  partyId: string;
  accountRef: string;
  cardRef: string;
  product: string;
  delinquency: {
    pastDueCents: number;
    minimumDueCents: number;
    currentBalanceCents: number;
    missedDueDate: string; // ISO date
    daysPastDue: number;
    bucket: '1-29' | '30-59' | '60-89' | '90+';
  };
  identity: { dobYear: string };
  contactPolicy: {
    ceaseCommunication: boolean;
    ceaseReason?: string;
    timeZone: string;
    attemptLog: { at: string; channel: 'VOICE' }[];
  };
  disputeOpen: boolean;
}

export interface PaymentPromise {
  promiseRef: string;
  caseRef: string;
  kind: 'PTP' | 'PLAN';
  totalCents: number;
  firstDate: string; // ISO date
  count: number;
  eachCents: number;
  createdAt: string;
  interactionId?: string;
}

export interface ResultCode {
  resultRef: string;
  caseRef: string;
  partyId: string;
  code: string;
  memo: string;
  recordedAt: string;
  interactionId?: string;
  promiseRef?: string;
}

const isoDay = (daysAgo: number) =>
  new Date(Date.now() - daysAgo * 86400000).toISOString().slice(0, 10);
const hoursAgo = (h: number) => new Date(Date.now() - h * 3600000).toISOString();

export function seedUsCollections() {
  const parties: Party[] = [
    {
      partyId: 'P-000552907',
      name: { first: 'Jordan', last: 'Ellis' },
      contact: { mobile: '+13125550177', email: 'j.ellis@example.com' },
      locale: 'en-US',
      tier: 'STANDARD',
      memberSince: '2018-04-10',
      riskIndicators: []
    },
    {
      partyId: 'P-000610455',
      name: { first: 'Marcus', last: 'Webb' },
      contact: { mobile: '+17135550133', email: 'm.webb@example.com' },
      locale: 'en-US',
      tier: 'STANDARD',
      memberSince: '2020-09-22',
      riskIndicators: []
    }
  ];
  const accounts: DepositAccount[] = [
    {
      accountRef: 'A-77120',
      partyId: 'P-000552907',
      productName: 'Cash Rewards Visa',
      productType: 'CC',
      routingNumber: '121000248',
      accountNumberMasked: '****4410',
      ledgerBalanceCents: -284210,
      availableBalanceCents: 0
    },
    {
      accountRef: 'A-77455',
      partyId: 'P-000610455',
      productName: 'Platinum Mastercard',
      productType: 'CC',
      routingNumber: '121000248',
      accountNumberMasked: '****9023',
      ledgerBalanceCents: -451890,
      availableBalanceCents: 0
    }
  ];
  const cards: PaymentCard[] = [
    {
      cardRef: 'C-9420',
      partyId: 'P-000552907',
      accountRef: 'A-77120',
      panLast4: '2947',
      network: 'VISA',
      product: 'CREDIT',
      state: 'LOCKED'
    },
    {
      cardRef: 'C-9455',
      partyId: 'P-000610455',
      accountRef: 'A-77455',
      panLast4: '6318',
      network: 'MASTERCARD',
      product: 'CREDIT',
      state: 'LOCKED'
    }
  ];
  const cases: CollectionsCase[] = [
    {
      caseRef: 'COL-88104',
      partyId: 'P-000552907',
      accountRef: 'A-77120',
      cardRef: 'C-9420',
      product: 'Cash Rewards Visa',
      delinquency: {
        pastDueCents: 61240,
        minimumDueCents: 61240,
        currentBalanceCents: 284210,
        missedDueDate: isoDay(41),
        daysPastDue: 41,
        bucket: '30-59'
      },
      identity: { dobYear: '1986' },
      contactPolicy: {
        ceaseCommunication: false,
        timeZone: 'America/Chicago',
        attemptLog: [{ at: hoursAgo(72), channel: 'VOICE' }]
      },
      disputeOpen: false
    },
    {
      caseRef: 'COL-88162',
      partyId: 'P-000610455',
      accountRef: 'A-77455',
      cardRef: 'C-9455',
      product: 'Platinum Mastercard',
      delinquency: {
        pastDueCents: 98700,
        minimumDueCents: 98700,
        currentBalanceCents: 451890,
        missedDueDate: isoDay(63),
        daysPastDue: 63,
        bucket: '60-89'
      },
      identity: { dobYear: '1979' },
      contactPolicy: {
        ceaseCommunication: false,
        timeZone: 'America/Chicago',
        // Seven attempts in the last seven days: Reg F's call-frequency presumption is hit.
        attemptLog: [150, 126, 100, 75, 52, 30, 6].map((h) => ({
          at: hoursAgo(h),
          channel: 'VOICE' as const
        }))
      },
      disputeOpen: false
    }
  ];
  return { parties, accounts, cards, cases };
}
