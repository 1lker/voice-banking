import type {
  Account,
  Card,
  CardControl,
  CardControls,
  CardPayment,
  CardShipment,
  CardStatement,
  CardStatus,
  CredentialProfile,
  CredentialReset,
  Customer,
  Delinquency,
  Disposition,
  Dispute,
  LimitRequest,
  Money,
  PaymentArrangement,
  RewardsBalance,
  Transaction,
  Transfer
} from '../domain/types';

/**
 * The ONLY contract between the platform and a bank's core systems.
 *
 * FDE work per bank = implement this interface against the bank's real core
 * (SOAP, ISO 8583/20022, mainframe gateway, REST...). Nothing above this layer
 * changes. In the prototype each adapter wraps a simulated core with its own
 * native data shape to make the mapping visible.
 */
export interface CoreBankingAdapter {
  readonly id: string;
  readonly description: string;

  findCustomerByPhone(phone: string): Promise<Customer | null>;
  getCustomer(customerId: string): Promise<Customer | null>;
  listCustomers(): Promise<Customer[]>;

  listAccounts(customerId: string): Promise<Account[]>;
  listCards(customerId: string): Promise<Card[]>;
  setCardStatus(cardId: string, status: CardStatus, reason: string): Promise<Card>;
  orderReplacementCard(
    cardId: string,
    reason?: 'lost' | 'stolen' | 'damaged'
  ): Promise<{ newCardLast4: string; etaBusinessDays: number }>;

  listTransactions(accountId: string, opts?: { days?: number }): Promise<Transaction[]>;
  getTransaction(transactionId: string): Promise<Transaction | null>;

  listTransfers(customerId: string): Promise<Transfer[]>;

  createDispute(input: Omit<Dispute, 'id' | 'createdAt' | 'status' | 'notes'>): Promise<Dispute>;
  updateDispute(
    id: string,
    patch: Partial<Pick<Dispute, 'status'>> & { note?: string }
  ): Promise<Dispute>;
  listDisputes(): Promise<Dispute[]>;
  postCredit(accountId: string, amount: Money, memo: string): Promise<void>;

  /** Raw native record, shown in the console to make the mapping visible. */
  rawCustomerRecord(customerId: string): Promise<unknown>;

  /** Collections module, when the core has one (outbound collections mode). */
  readonly collections?: CollectionsPort;
  /** Card system: statement, payment and limit (card_debt / card_limit actions). */
  readonly cardServicing?: CardServicingPort;
  /** Login/PIN system (password_reset action). */
  readonly credentials?: CredentialsPort;
}

/** Credit card statement, payment and limit, when the core exposes them. */
export interface CardServicingPort {
  getStatement(cardId: string): Promise<CardStatement | null>;
  /** Pay the card from one of the customer's own accounts. */
  payCard(cardId: string, fromAccountId: string, amount: Money): Promise<CardPayment>;
  /** applied: change the limit now; review: file a request for the credit team. */
  changeLimit(
    cardId: string,
    to: Money,
    mode: 'apply' | 'review',
    callId?: string
  ): Promise<LimitRequest>;
  getControls(cardId: string): Promise<CardControls | null>;
  setControl(cardId: string, control: CardControl, on: boolean): Promise<CardControls>;
  /** Card shipments (new, replacement, renewal) for a customer, newest first. */
  listShipments(customerId: string): Promise<CardShipment[]>;
  getRewards(customerId: string): Promise<RewardsBalance | null>;
  /** Turn points into a statement credit on the card. */
  redeemRewards(
    customerId: string,
    cardId: string,
    points: number
  ): Promise<{
    reference: string;
    points: number;
    credit: Money;
    balance: RewardsBalance;
  }>;
}

/**
 * Login and PIN servicing. A reset never takes a secret over the phone: the core sends a
 * one-time code or a PIN-setting link to the registered phone and clears a failed-attempt lock.
 */
export interface CredentialsPort {
  getProfile(customerId: string): Promise<CredentialProfile | null>;
  resetOnline(customerId: string): Promise<CredentialReset>;
  resetPin(customerId: string, cardId: string): Promise<CredentialReset>;
}

/**
 * Optional collections module of a core (overdue cases, arrangements,
 * dispositions). A bank without one simply can't enable the collections mode.
 */
export interface CollectionsPort {
  listCases(): Promise<Delinquency[]>;
  getCase(customerId: string): Promise<Delinquency | null>;
  recordAttempt(caseId: string, at: string): Promise<void>;
  recordArrangement(
    input: Omit<PaymentArrangement, 'id' | 'createdAt'>
  ): Promise<PaymentArrangement>;
  recordDisposition(input: Omit<Disposition, 'id' | 'at'>): Promise<Disposition>;
  listDispositions(): Promise<Disposition[]>;
  /** Native record, shown in the console to make the mapping visible. */
  rawCase(customerId: string): Promise<unknown>;
  /** Demo only: back to the seeded cases (rehearsals use up the attempt cap). */
  reset?(): Promise<void>;
}
