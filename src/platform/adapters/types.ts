import type {
  Account,
  Card,
  CardStatus,
  Customer,
  Dispute,
  Money,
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
  orderReplacementCard(cardId: string): Promise<{ newCardLast4: string; etaBusinessDays: number }>;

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
}
