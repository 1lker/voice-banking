/**
 * Simulated US core (modern-ish REST: nested JSON, cents, ISO timestamps,
 * ACH/wire/Zelle rails). A different shape from the Turkish core on purpose.
 */

export interface Party {
  partyId: string;
  name: { first: string; last: string };
  contact: { mobile: string; email: string };
  locale: 'en-US' | 'es-US' | 'tr-TR';
  tier: 'STANDARD' | 'PRIVATE' | 'BUSINESS';
  memberSince: string; // ISO date
  riskIndicators: { code: string; since: string }[];
}

export interface DepositAccount {
  accountRef: string;
  partyId: string;
  productName: string;
  productType: 'DDA' | 'SAV' | 'CC';
  routingNumber: string;
  accountNumberMasked: string;
  ledgerBalanceCents: number;
  availableBalanceCents: number;
}

export interface PaymentCard {
  cardRef: string;
  partyId: string;
  accountRef: string;
  panLast4: string;
  network: 'VISA' | 'MASTERCARD' | 'AMEX';
  product: 'DEBIT' | 'CREDIT';
  state: 'ACTIVE' | 'LOCKED' | 'LOST' | 'STOLEN' | 'REISSUED';
}

export interface LedgerEntry {
  entryId: string;
  accountRef: string;
  cardRef?: string;
  timestamp: string;
  descriptor: string;
  mcc: string;
  amountCents: number;
  state: 'POSTED' | 'PENDING' | 'REVERSED';
  feeType?: string;
}

export interface PaymentOrder {
  paymentId: string;
  accountRef: string;
  rail: 'ACH' | 'WIRE' | 'ZELLE';
  direction: 'DEBIT' | 'CREDIT';
  beneficiary: { name: string; accountMasked: string };
  amountCents: number;
  createdAt: string;
  lifecycle: 'SETTLED' | 'IN_FLIGHT' | 'OFAC_REVIEW' | 'RETURNED' | 'SCHEDULED';
  returnCode?: string;
  expectedSettlement?: string;
  traceNumber: string;
}

const iso = (daysAgo: number, h = 12, m = 0) => {
  const x = new Date(Date.now() - daysAgo * 86400000);
  x.setHours(h, m, 0, 0);
  return x.toISOString();
};

export const MCC_CATEGORY: Record<string, string> = {
  '5411': 'Groceries',
  '5812': 'Dining',
  '5541': 'Fuel',
  '5942': 'Shopping',
  '4899': 'Digital',
  '6011': 'Cash',
  '0000': 'Fee',
  '6012': 'Income',
  '5399': 'Shopping'
};

export function seedUsCore() {
  const parties: Party[] = [
    {
      partyId: 'P-000318842',
      name: { first: 'Emily', last: 'Carter' },
      contact: { mobile: '+14155550142', email: 'emily.carter@example.com' },
      locale: 'en-US',
      tier: 'STANDARD',
      memberSince: '2015-06-01',
      riskIndicators: []
    },
    {
      partyId: 'P-000774120',
      name: { first: 'Daniel', last: 'Reyes' },
      contact: { mobile: '+12125550199', email: 'd.reyes@example.com' },
      locale: 'en-US',
      tier: 'BUSINESS',
      memberSince: '2023-01-15',
      riskIndicators: [{ code: 'ELDER_CARE', since: '2025-02-01' }]
    }
  ];
  const accounts: DepositAccount[] = [
    {
      accountRef: 'A-55001',
      partyId: 'P-000318842',
      productName: 'Everyday Checking',
      productType: 'DDA',
      routingNumber: '121000248',
      accountNumberMasked: '****6621',
      ledgerBalanceCents: 342518,
      availableBalanceCents: 332518
    },
    {
      accountRef: 'A-55002',
      partyId: 'P-000318842',
      productName: 'Cash Rewards Visa',
      productType: 'CC',
      routingNumber: '121000248',
      accountNumberMasked: '****7712',
      ledgerBalanceCents: -128744,
      availableBalanceCents: 871256
    },
    {
      accountRef: 'A-66010',
      partyId: 'P-000774120',
      productName: 'Business Checking',
      productType: 'DDA',
      routingNumber: '026009593',
      accountNumberMasked: '****0091',
      ledgerBalanceCents: 1849000,
      availableBalanceCents: 1849000
    }
  ];
  const cards: PaymentCard[] = [
    {
      cardRef: 'C-9001',
      partyId: 'P-000318842',
      accountRef: 'A-55001',
      panLast4: '5521',
      network: 'VISA',
      product: 'DEBIT',
      state: 'ACTIVE'
    },
    {
      cardRef: 'C-9002',
      partyId: 'P-000318842',
      accountRef: 'A-55002',
      panLast4: '8830',
      network: 'VISA',
      product: 'CREDIT',
      state: 'ACTIVE'
    },
    {
      cardRef: 'C-9101',
      partyId: 'P-000774120',
      accountRef: 'A-66010',
      panLast4: '3007',
      network: 'MASTERCARD',
      product: 'DEBIT',
      state: 'ACTIVE'
    }
  ];
  const ledger: LedgerEntry[] = [
    {
      entryId: 'L-1',
      accountRef: 'A-55002',
      cardRef: 'C-9002',
      timestamp: iso(1, 22, 3),
      descriptor: 'SQ *STREAMPLUS 8885551212',
      mcc: '4899',
      amountCents: -4999,
      state: 'POSTED'
    },
    {
      entryId: 'L-2',
      accountRef: 'A-55002',
      cardRef: 'C-9002',
      timestamp: iso(2, 18, 30),
      descriptor: 'WHOLE FOODS MKT #10234',
      mcc: '5411',
      amountCents: -8712,
      state: 'POSTED'
    },
    {
      entryId: 'L-3',
      accountRef: 'A-55002',
      cardRef: 'C-9002',
      timestamp: iso(3, 12, 10),
      descriptor: 'CHIPOTLE 2231',
      mcc: '5812',
      amountCents: -1645,
      state: 'POSTED'
    },
    {
      entryId: 'L-4',
      accountRef: 'A-55002',
      cardRef: 'C-9002',
      timestamp: iso(4, 9, 0),
      descriptor: 'SHELL OIL 57444',
      mcc: '5541',
      amountCents: -6230,
      state: 'POSTED'
    },
    {
      entryId: 'L-5',
      accountRef: 'A-55002',
      cardRef: 'C-9002',
      timestamp: iso(8, 20, 0),
      descriptor: 'AMAZON.COM*2K4',
      mcc: '5942',
      amountCents: -13499,
      state: 'POSTED'
    },
    {
      entryId: 'L-6',
      accountRef: 'A-55002',
      timestamp: iso(6, 0, 1),
      descriptor: 'LATE PAYMENT FEE',
      mcc: '0000',
      amountCents: -3900,
      state: 'POSTED',
      feeType: 'LATE_FEE'
    },
    {
      entryId: 'L-7',
      accountRef: 'A-55001',
      timestamp: iso(5, 6, 0),
      descriptor: 'ACME CORP PAYROLL',
      mcc: '6012',
      amountCents: 412000,
      state: 'POSTED'
    },
    {
      entryId: 'L-8',
      accountRef: 'A-55001',
      cardRef: 'C-9001',
      timestamp: iso(7, 16, 20),
      descriptor: 'ATM WITHDRAWAL NON-NETWORK',
      mcc: '6011',
      amountCents: -20000,
      state: 'POSTED'
    },
    {
      // Demo: this customer already had one fee refunded this year (policy allows 1/year).
      entryId: 'L-90',
      accountRef: 'A-55001',
      timestamp: iso(104, 10, 15),
      descriptor: 'FEE REFUND ATM_OON',
      mcc: '0000',
      amountCents: 350,
      state: 'POSTED'
    },
    {
      entryId: 'L-9',
      accountRef: 'A-55001',
      timestamp: iso(7, 16, 21),
      descriptor: 'OUT-OF-NETWORK ATM FEE',
      mcc: '0000',
      amountCents: -350,
      state: 'POSTED',
      feeType: 'ATM_OON'
    },
    {
      entryId: 'L-10',
      accountRef: 'A-55001',
      timestamp: iso(10, 0, 0),
      descriptor: 'MONTHLY MAINTENANCE FEE',
      mcc: '0000',
      amountCents: -1200,
      state: 'POSTED',
      feeType: 'MAINTENANCE'
    },
    {
      entryId: 'L-11',
      accountRef: 'A-55001',
      timestamp: iso(2, 0, 0),
      descriptor: 'OVERDRAFT FEE',
      mcc: '0000',
      amountCents: -3400,
      state: 'POSTED',
      feeType: 'OVERDRAFT'
    },
    {
      entryId: 'L-20',
      accountRef: 'A-66010',
      cardRef: 'C-9101',
      timestamp: iso(1, 2, 44),
      descriptor: 'INTL TXN ELECTRONICS HK',
      mcc: '5399',
      amountCents: -289900,
      state: 'POSTED'
    }
  ];
  const payments: PaymentOrder[] = [
    {
      paymentId: 'PMT-77120',
      accountRef: 'A-55001',
      rail: 'ACH',
      direction: 'DEBIT',
      beneficiary: { name: 'Jordan Lee', accountMasked: '****4410' },
      amountCents: 85000,
      createdAt: iso(1, 15, 0),
      lifecycle: 'IN_FLIGHT',
      expectedSettlement: iso(-1, 17, 0),
      traceNumber: '021000021234567'
    },
    {
      paymentId: 'PMT-77009',
      accountRef: 'A-55001',
      rail: 'ZELLE',
      direction: 'DEBIT',
      beneficiary: { name: 'Sam Patel', accountMasked: '****1188' },
      amountCents: 12000,
      createdAt: iso(4, 11, 0),
      lifecycle: 'SETTLED',
      traceNumber: 'ZL0001772'
    },
    {
      paymentId: 'PMT-76550',
      accountRef: 'A-55001',
      rail: 'WIRE',
      direction: 'DEBIT',
      beneficiary: { name: 'Bayview Property Mgmt', accountMasked: '****9902' },
      amountCents: 240000,
      // Sent last week and still held: the "my wire never arrived" call.
      createdAt: iso(5, 10, 0),
      lifecycle: 'OFAC_REVIEW',
      expectedSettlement: iso(-1, 12, 0),
      traceNumber: 'FW20261213-0042'
    },
    {
      paymentId: 'PMT-88001',
      accountRef: 'A-66010',
      rail: 'ACH',
      direction: 'DEBIT',
      beneficiary: { name: 'Northline Supply', accountMasked: '****7731' },
      amountCents: 650000,
      createdAt: iso(3, 9, 0),
      lifecycle: 'RETURNED',
      returnCode: 'R03 No account/unable to locate',
      traceNumber: '026009590001122'
    }
  ];
  return { parties, accounts, cards, ledger, payments };
}
