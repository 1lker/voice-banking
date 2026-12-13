import type { AdapterMapping } from '../../adapters/mapped-core/mapping';
import type { IntentPart, PolicyPart } from '../parts';

/**
 * Reviewed compile output for the Chase bundle: chase.com public documents
 * (Total Checking fees, overdraft, disputes, lost/stolen card, wires) plus the
 * bank's test environment. Values Chase does not publish are working
 * assumptions cited to the "ask the bank" list (source ASK_BANK).
 */

export const policyPart: PolicyPart = {
  bank: {
    name: 'Chase',
    country: 'US',
    currency: 'USD',
    languages: ['en', 'tr'],
    defaultLanguage: 'en',
    theme: { primary: '#117ACA', accent: '#0F5BA7' }
  },
  persona: {
    name: 'Chase Assistant',
    greeting: {
      en: 'Thanks for calling Chase, this is the Chase voice assistant. How can I help you today?',
      tr: "Chase'i aradığınız için teşekkürler, ben Chase sesli asistanı. Size nasıl yardımcı olabilirim?"
    },
    style: {
      en: 'Friendly, clear and efficient. Short sentences, one fact per sentence. Read dollar amounts in full and card and reference numbers digit by digit. For a lost or stolen card, lock the card first. Quote fees from the fee schedule; give timeframes, not promises.',
      tr: 'Samimi, net ve verimli. Kısa cümleler, bir cümlede tek bilgi. Tutarları tam, kart ve referans numaralarını rakam rakam oku. Kayıp veya çalıntı kartta önce kartı kilitle.'
    },
    disclosure: {
      en: "This call may be recorded. You're speaking with Chase's AI assistant.",
      tr: "Bu görüşme kaydedilebilir. Chase'in yapay zekâ asistanıyla görüşüyorsunuz."
    }
  },
  policy: {
    card: { requireConfirmation: true, autoReplaceOnLost: true },
    dispute: {
      maxAgeDays: 60,
      provisionalCreditMax: 250,
      autoApproveMax: 250,
      minTenureYearsForAutoApprove: 1,
      maxOpenDisputesPerCustomer: 2
    },
    fees: { waiveMaxPerYear: 1, waiveAmountMax: 50 },
    escalation: {
      flagsRequiringHuman: ['fraud_watch', 'vulnerable'],
      triggerPhrases: [
        'lawyer',
        'attorney',
        'cfpb',
        'regulator',
        'file a complaint',
        'sue',
        'court',
        'avukat'
      ],
      queueName: { en: 'Customer Service', tr: 'Müşteri Hizmetleri' },
      businessHours: '08:00-24:00 America/New_York'
    },
    readback: { amounts: true, identifiers: true }
  },
  fees: [
    {
      code: 'MONTHLY_SERVICE',
      name: { en: 'Monthly service fee', tr: 'Aylık hesap ücreti' },
      explanation: {
        en: 'Chase Total Checking: $15 per statement period, or $0 with $500+ in electronic deposits, a $1,500+ beginning-day balance, or $5,000+ average balance in linked accounts.',
        tr: 'Chase Total Checking: dönem başına 15 USD; koşullardan biri sağlanırsa 0 USD.'
      },
      waivable: true
    },
    {
      code: 'ATM_OUT_OF_NETWORK',
      name: { en: 'Non-Chase ATM fee', tr: 'Chase dışı ATM ücreti' },
      explanation: {
        en: '$3 per withdrawal at a non-Chase ATM in the U.S., $5 outside the U.S., plus any fee the ATM owner charges.',
        tr: 'ABD’de Chase dışı ATM’de çekim başına 3 USD, yurt dışında 5 USD.'
      },
      waivable: true
    },
    {
      code: 'OVERDRAFT',
      name: { en: 'Overdraft fee', tr: 'Ek hesap aşım ücreti' },
      explanation: {
        en: '$34 per item when Chase pays a transaction that overdraws the account by more than $50; at most 3 per business day ($102).',
        tr: 'Hesabı 50 USD’den fazla eksiye düşüren işlem başına 34 USD; günde en fazla 3.'
      },
      waivable: true
    },
    {
      code: 'WIRE_DOMESTIC',
      name: { en: 'Outgoing domestic wire fee', tr: 'Yurt içi giden havale ücreti' },
      explanation: {
        en: '$25 on chase.com or Chase Mobile, $35 with a banker.',
        tr: 'Çevrim içi 25 USD, şubede 35 USD.'
      },
      waivable: false
    },
    {
      code: 'WIRE_INTERNATIONAL',
      name: { en: 'Outgoing international wire fee', tr: 'Yurt dışı giden havale ücreti' },
      explanation: {
        en: '$40 online in U.S. dollars, $50 with a banker; $5 or $0 online in foreign currency.',
        tr: 'Çevrim içi USD 40, şubede 50 USD.'
      },
      waivable: false
    },
    {
      code: 'FOREIGN_TXN',
      name: { en: 'Foreign exchange rate adjustment fee', tr: 'Döviz çevrim ücreti' },
      explanation: {
        en: '3% of the debit card purchase or ATM withdrawal after conversion to U.S. dollars.',
        tr: 'Döviz cinsi işlemlerde USD karşılığının %3’ü.'
      },
      waivable: false
    }
  ],
  citations: [
    {
      field: 'policy.dispute.maxAgeDays',
      value: '60',
      source: 'disputes-card-transactions.md',
      quote:
        'Submit your dispute within 60 days of the transaction first appearing on your statement.'
    },
    {
      field: 'policy.dispute.regE',
      value: '60 days',
      source: 'disputes-card-transactions.md',
      quote: 'No later than 60 days after the first statement showing the error'
    },
    {
      field: 'policy.dispute.autoApproveMax',
      value: '250',
      source: 'internal-policy-limits.md',
      quote:
        'for customers with at least 1 year of tenure, disputes up to $250 are opened after spoken confirmation'
    },
    {
      field: 'policy.dispute.minTenureYearsForAutoApprove',
      value: '1',
      source: 'internal-policy-limits.md',
      quote: 'Minimum tenure for auto-approval: 1 year.'
    },
    {
      field: 'policy.card.autoReplaceOnLost',
      value: 'true',
      source: 'lost-stolen-card-lock-unlock.md',
      quote: 'Delivery: within 5–7 business days.'
    },
    {
      field: 'policy.card.requireConfirmation',
      value: 'true',
      source: 'lost-stolen-card-lock-unlock.md',
      quote:
        'Chase Digital Assistant (Chase Mobile, English only) can also lock, unlock or replace credit and debit cards.'
    },
    {
      field: 'policy.fees.waiveMaxPerYear',
      value: '1',
      source: 'internal-policy-limits.md',
      quote: 'An agent may refund a fee at most 1 (one) time per customer per calendar year.'
    },
    {
      field: 'fees[MONTHLY_SERVICE]',
      value: '$15',
      source: 'fees-chase-total-checking.md',
      quote:
        '$15 per statement period, or $0 if any one of the following is met each statement period:'
    },
    {
      field: 'fees[OVERDRAFT]',
      value: '$34',
      source: 'overdraft-policy.md',
      quote:
        '$34 per transaction when Chase pays an item that overdraws the account by more than $50'
    },
    {
      field: 'fees[WIRE_DOMESTIC].waivable',
      value: 'false',
      source: 'fees-chase-total-checking.md',
      quote: 'Outgoing domestic — chase.com or Chase Mobile | $25'
    },
    {
      field: 'fees[FOREIGN_TXN]',
      value: '3%',
      source: 'fees-additional-banking-services.md',
      quote:
        'Debit card / ATM: Foreign Exchange Rate Adjustment Fee — 3% of the withdrawal or purchase amount'
    },
    {
      field: 'policy.escalation.triggerPhrases',
      value: 'CFPB, lawyer, file a complaint, …',
      source: 'complaints.md',
      quote:
        'Billing-error complaints on credit cards: write to Chase Customer Service, PO Box 15299'
    },
    {
      field: 'theme.primary',
      value: '#117ACA (unofficial)',
      source: 'brand.md',
      quote: 'Primary (Chase blue) | #117ACA'
    }
  ]
};

export const intentPart: IntentPart = {
  intents: [
    {
      key: 'card_freeze',
      label: { en: 'Lost or stolen card, lock a card', tr: 'Kayıp / çalıntı kart, kart kilitleme' },
      keywords: [
        'lost my',
        'lost it',
        'stolen',
        "can't find my card",
        'cannot find my card',
        'lock my card',
        'lock the card',
        'freeze',
        'block it',
        'block my card',
        'misplaced'
      ],
      procedure: 'lost-stolen-card-lock-unlock.md'
    },
    {
      key: 'dispute_charge',
      label: { en: 'Dispute a charge', tr: 'Harcama itirazı' },
      keywords: [
        'dispute',
        "don't recognize",
        'do not recognize',
        "didn't make",
        'never made',
        'charged twice',
        'double charged',
        'never arrived',
        "wasn't there",
        'was not there',
        'unauthorized'
      ],
      procedure: 'disputes-card-transactions.md'
    },
    {
      key: 'balance_spending',
      label: { en: 'Balance and spending', tr: 'Bakiye ve harcamalar' },
      keywords: [
        'balance',
        'how much did i spend',
        'how much have i spent',
        'spent',
        'available credit',
        'how much do i have',
        'how much money'
      ]
    },
    {
      key: 'transfer_status',
      label: { en: 'Transfer status (Zelle, ACH, wire)', tr: 'Transfer durumu' },
      keywords: [
        'i sent',
        'transfer status',
        'has the transfer',
        'zelle payment',
        'wire i sent',
        "hasn't arrived",
        'has not arrived',
        'where is my',
        'still pending',
        'did it go through'
      ]
    },
    {
      key: 'fee_explain',
      label: { en: 'Explain or refund a fee', tr: 'Ücret açıklama / iade' },
      keywords: ['fee', 'charged a', 'refund the', 'waive the', 'overdraft', 'monthly service'],
      procedure: 'fees-chase-total-checking.md'
    },
    {
      key: 'human_handoff',
      label: { en: 'Hand off to a person', tr: 'Temsilciye aktarım' },
      keywords: ['representative', 'a person', 'real person', 'human', 'agent', 'someone'],
      procedure: 'complaints.md'
    }
  ],
  gaps: [
    {
      key: 'mortgage_application',
      label: { en: 'Mortgage or loan application', tr: 'Konut kredisi başvurusu' },
      handling:
        'Not automated: no origination endpoint in the test-environment API. Routed to Home Lending via human handoff.'
    },
    {
      key: 'rewards_transfer',
      label: { en: 'Ultimate Rewards points transfer', tr: 'Puan transferi' },
      handling:
        'Not automated: the rewards platform is not in the API spec. Routed to Card Services via human handoff.'
    }
  ]
};

export const adapterMapping: AdapterMapping = {
  adapter: 'mapped-rest-core',
  description:
    'Compiled from the Chase test-environment core API (OpenAPI): members/shares/plastics/postings/payments, amounts in cents, ACH/Zelle/wire rails',
  sandbox: 'studio-materials/samples/chase/api/sandbox.json',
  snapshotAtField: 'snapshotTs',
  amountsInMinorUnits: true,
  entities: {
    customer: {
      collection: 'members',
      endpoint: 'GET /members/{memberNumber}',
      fields: {
        id: 'memberNumber',
        fullName: { join: ['givenName', 'familyName'] },
        phone: 'mobilePhone',
        preferredLanguage: {
          from: 'language',
          map: { EN: 'en', ES: 'en', TR: 'tr' },
          default: 'en'
        },
        segment: {
          from: 'tier',
          map: { STANDARD: 'retail', PREMIER: 'premium' },
          default: 'retail'
        },
        tenureYears: { from: 'joinedOn', yearsSince: true },
        flags: {
          from: 'watchCodes',
          map: { FRAUD_HOLD: 'fraud_watch', ELDER_FINANCIAL_ABUSE_WATCH: 'vulnerable' }
        }
      }
    },
    account: {
      collection: 'shares',
      endpoint: 'GET /members/{memberNumber}/shares',
      fields: {
        id: 'shareId',
        customerId: 'memberNumber',
        label: 'nickname',
        type: {
          from: 'shareType',
          map: { CHECKING: 'checking', SAVINGS: 'savings', VISA: 'credit' },
          default: 'checking'
        },
        identifier: 'routingAcct',
        balance: { from: 'balanceCents', money: true },
        available: { from: 'availableCents', money: true }
      }
    },
    card: {
      collection: 'plastics',
      endpoint: 'GET /members/{memberNumber}/plastics',
      fields: {
        id: 'plasticId',
        customerId: 'memberNumber',
        accountId: 'shareId',
        last4: { from: 'panMasked', last4: true },
        brand: { from: 'network', map: { VISA: 'visa', MASTERCARD: 'mastercard', AMEX: 'amex' } },
        kind: { from: 'plasticType', map: { DEBIT: 'debit', CREDIT: 'credit' } },
        status: {
          from: 'state',
          map: { OPEN: 'active', LOCKED: 'frozen', LOST: 'blocked_lost', STOLEN: 'blocked_stolen' }
        }
      }
    },
    transaction: {
      collection: 'postings',
      endpoint: 'GET /shares/{shareId}/postings',
      fields: {
        id: 'postingId',
        accountId: 'shareId',
        cardId: 'plasticId',
        postedAt: { from: 'postedTs', date: true },
        merchant: 'description',
        category: { from: 'merchantCategory', default: 'Other' },
        amount: { from: 'amountCents', money: true },
        status: {
          from: 'postingState',
          map: { POSTED: 'posted', PENDING: 'pending', REVERSED: 'reversed' },
          default: 'posted'
        },
        feeCode: { from: 'feeCode', map: { OON_ATM: 'ATM_OUT_OF_NETWORK', OD_FEE: 'OVERDRAFT' } }
      }
    },
    transfer: {
      collection: 'payments',
      endpoint: 'GET /members/{memberNumber}/payments',
      fields: {
        id: 'paymentId',
        accountId: 'shareId',
        rail: { from: 'rail', map: { ACH: 'ACH', WIRE: 'WIRE', ZELLE: 'ZELLE' } },
        direction: { from: 'direction', map: { DEBIT: 'outgoing', CREDIT: 'incoming' } },
        counterparty: 'counterpartyName',
        counterpartyIdentifier: 'counterpartyAcct',
        amount: { from: 'amountCents', money: true },
        createdAt: { from: 'initiatedTs', date: true },
        status: {
          from: 'paymentState',
          map: {
            SETTLED: 'completed',
            PENDING: 'processing',
            HELD: 'held_for_review',
            RETURNED: 'returned',
            SCHEDULED: 'scheduled'
          }
        },
        statusDetail: 'stateReason',
        expectedAt: { from: 'expectedTs', date: true },
        reference: 'paymentId'
      }
    }
  }
};
