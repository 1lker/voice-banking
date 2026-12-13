import type { BankConfig } from '../config/schema';
import { balanceSpending } from './balance-spending';
import { cardDebt } from './card-debt';
import { cardFreeze } from './card-freeze';
import { cardLimit } from './card-limit';
import { arrangePayment, getOverdueBalance, logDisposition, verifyRightParty } from './collections';
import { disputeCharge } from './dispute-charge';
import { feeExplain } from './fee-explain';
import { humanHandoff } from './human-handoff';
import { passwordReset } from './password-reset';
import { transferStatus } from './transfer-status';
import type { ActionDef } from './types';

/** Config key -> action. A bank enables actions in its YAML (`actions:`). */
export const ACTIONS: Record<string, ActionDef> = {
  card_freeze: cardFreeze,
  dispute_charge: disputeCharge,
  balance_spending: balanceSpending,
  transfer_status: transferStatus,
  fee_explain: feeExplain,
  password_reset: passwordReset,
  card_debt: cardDebt,
  card_limit: cardLimit,
  human_handoff: humanHandoff
};

/** Tools of the outbound collections mode (bank pack `collections:`). */
export const COLLECTIONS_ACTIONS: ActionDef[] = [
  verifyRightParty,
  getOverdueBalance,
  arrangePayment,
  logDisposition,
  humanHandoff
];

export type CallPurpose = 'service' | 'collections';

export function enabledActions(bank: BankConfig, purpose: CallPurpose = 'service'): ActionDef[] {
  if (purpose === 'collections') return bank.collections?.enabled ? COLLECTIONS_ACTIONS : [];
  return Object.entries(ACTIONS)
    .filter(([key]) => bank.actions[key]?.enabled)
    .map(([, a]) => a);
}

export function actionByToolName(
  bank: BankConfig,
  name: string,
  purpose: CallPurpose = 'service'
): ActionDef | undefined {
  return enabledActions(bank, purpose).find((a) => a.name === name);
}
