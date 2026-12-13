/**
 * Canonical banking domain.
 *
 * Every layer above the bank adapter speaks ONLY these types. Each bank's core
 * system has its own shape; its adapter maps that shape into this one. This is
 * what makes the platform portable across banks.
 */

export type Lang = 'tr' | 'en';
export type Currency = 'TRY' | 'USD' | 'EUR';

export interface Money {
  amount: number;
  currency: Currency;
}

export interface Customer {
  id: string;
  fullName: string;
  phone: string;
  preferredLanguage: Lang;
  segment: 'retail' | 'premium' | 'sme';
  tenureYears: number;
  flags: string[]; // e.g. 'vulnerable', 'fraud_watch'
}

export interface Account {
  id: string;
  customerId: string;
  label: string;
  type: 'checking' | 'savings' | 'credit';
  identifier: string; // IBAN for TR, masked account/routing for US
  balance: Money;
  available: Money;
}

export type CardStatus = 'active' | 'frozen' | 'blocked_lost' | 'blocked_stolen' | 'replaced';

export interface Card {
  id: string;
  customerId: string;
  accountId: string;
  last4: string;
  brand: 'visa' | 'mastercard' | 'troy' | 'amex';
  kind: 'debit' | 'credit';
  status: CardStatus;
}

export interface Transaction {
  id: string;
  accountId: string;
  cardId?: string;
  postedAt: string; // ISO
  merchant: string;
  category: string;
  amount: Money; // negative = debit
  status: 'posted' | 'pending' | 'reversed';
  feeCode?: string;
}

export type TransferRail = 'EFT' | 'FAST' | 'HAVALE' | 'SWIFT' | 'ACH' | 'WIRE' | 'ZELLE';

export interface Transfer {
  id: string;
  accountId: string;
  rail: TransferRail;
  direction: 'outgoing' | 'incoming';
  counterparty: string;
  counterpartyIdentifier: string;
  amount: Money;
  createdAt: string;
  status: 'completed' | 'processing' | 'held_for_review' | 'returned' | 'scheduled';
  statusDetail?: string;
  expectedAt?: string;
  reference: string;
}

export type DisputeStatus =
  | 'open'
  | 'investigating'
  | 'provisional_credit'
  | 'resolved_customer_favor'
  | 'rejected'
  | 'escalated';

export interface Dispute {
  id: string;
  customerId: string;
  transactionId: string;
  reason: 'unrecognized' | 'duplicate' | 'not_received' | 'wrong_amount' | 'other';
  amount: Money;
  status: DisputeStatus;
  createdAt: string;
  callId?: string;
  notes: string[];
}

export interface FeeExplanation {
  code: string;
  name: string;
  explanation: string;
  waivable: boolean;
}

/* ---------- Collections (outbound mode) ---------- */

/** An overdue credit product, as the bank's collections module reports it. */
export interface Delinquency {
  caseId: string;
  customerId: string;
  customerName: string;
  phone: string;
  /** IANA zone of the customer's registered address; call-hour rules use it. */
  timezone: string;
  preferredLanguage: Lang;
  accountId: string;
  product: string;
  cardLast4?: string;
  overdue: Money;
  minimumDue: Money;
  totalBalance: Money;
  daysPastDue: number;
  dueDate: string; // ISO date the missed payment was due
  /** Right-party verification answer held by the core (year of birth). */
  verification: { yearOfBirth: string };
  doNotCall: boolean;
  doNotCallReason?: string;
  /** Outbound attempts already made (ISO times). */
  attempts: string[];
  openDispute: boolean;
  /** Active promise-to-pay or plan, if any. */
  arrangement?: PaymentArrangement;
}

export interface PaymentArrangement {
  id: string;
  caseId: string;
  type: 'promise_to_pay' | 'installment_plan';
  amount: Money;
  /** First (or only) payment date, ISO yyyy-mm-dd. */
  firstPaymentDate: string;
  installments: number;
  installmentAmount: Money;
  createdAt: string;
  callId?: string;
}

export type DispositionCode =
  | 'PROMISE_TO_PAY'
  | 'PAYMENT_PLAN'
  | 'REFUSED'
  | 'DISPUTE'
  | 'HARDSHIP'
  | 'CEASE_CONTACT'
  | 'WRONG_PARTY'
  | 'CALLBACK_REQUESTED'
  | 'ALREADY_PAID'
  | 'VERIFICATION_FAILED'
  | 'NO_ANSWER'
  | 'NO_OUTCOME';

export interface Disposition {
  id: string;
  caseId: string;
  customerId: string;
  code: DispositionCode;
  note: string;
  at: string;
  callId?: string;
  arrangementId?: string;
}

/* ---------- Card servicing (statement, payment, limit) ---------- */

/** A credit card's statement and limit, as the bank's card system reports it. */
export interface CardStatement {
  cardId: string;
  creditLimit: Money;
  available: Money;
  /** Everything owed now, including spending since the last statement. */
  currentBalance: Money;
  /** What is still unpaid from the last statement. */
  statementBalance: Money;
  /** What is still unpaid of the last statement's minimum payment. */
  minimumDue: Money;
  statementDate: string; // ISO date of the last cut-off
  dueDate: string; // ISO date
  nextStatementDate: string; // ISO date
  overdue: Money;
  daysPastDue: number;
  /** Contractual monthly interest, percent. */
  monthlyInterestPct: number;
  /** Late (default) monthly interest, percent. */
  lateInterestPct: number;
  lastLimitChangeAt?: string;
  openLimitRequest?: LimitRequest;
}

export interface LimitRequest {
  id: string;
  cardId: string;
  from: Money;
  to: Money;
  /** applied = limit changed now; in_review = credit team decides, result by SMS. */
  status: 'applied' | 'in_review';
  createdAt: string;
  callId?: string;
}

export interface CardPayment {
  reference: string;
  paid: Money;
  fromAccountId: string;
  statement: CardStatement;
}

/* ---------- Credentials (online password, card PIN) ---------- */

export type CredentialStatus = 'active' | 'locked' | 'not_set';

/** Login and PIN state. The platform never sees or hears a password or PIN, only this state. */
export interface CredentialProfile {
  customerId: string;
  registeredPhone: string;
  online: { status: CredentialStatus; failedAttempts: number };
  pins: { cardId: string; status: CredentialStatus; failedAttempts: number }[];
  /** Last SIM card change on the registered number (SIM-swap fraud check), ISO. */
  simChangedAt?: string;
  /** Password/PIN resets done for this customer, ISO times. */
  resets: string[];
}

/** A reset sends a one-time code or PIN-setting link to the registered phone; nothing is spoken. */
export interface CredentialReset {
  reference: string;
  kind: 'online_password' | 'card_pin';
  sentTo: string; // masked registered phone
  validMinutes: number;
  unlocked: boolean;
}

/* ---------- Card settings, deliveries, rewards ---------- */

export type CardControl = 'online' | 'abroad' | 'contactless';

/** Usage permissions on a card (internet/3D Secure purchases, use abroad, contactless). */
export interface CardControls {
  cardId: string;
  online: boolean;
  abroad: boolean;
  contactless: boolean;
}

export interface CardShipment {
  id: string;
  cardId?: string;
  last4: string;
  product: string;
  reason: 'new' | 'replacement' | 'renewal';
  status: 'preparing' | 'shipped' | 'out_for_delivery' | 'delivered' | 'returned';
  carrier: string;
  trackingNo: string;
  createdAt: string; // ISO
  etaDate?: string; // ISO date
  deliveredAt?: string; // ISO
  /** Delivery city/area only (never the full address on a call). */
  area: string;
}

export interface RewardsBalance {
  program: string;
  points: number;
  /** What the points are worth as a statement credit. */
  value: Money;
  expiringPoints?: number;
  expiringOn?: string; // ISO date
  /** Smallest redemption the program allows. */
  minRedeemPoints: number;
}
