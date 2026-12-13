import type { BankConfig } from '../config/schema';
import { balanceSpending } from './balance-spending';
import { accountDetails } from './account-details';
import { cardControls } from './card-controls';
import { cardDebt } from './card-debt';
import { cardDelivery } from './card-delivery';
import { cardFreeze } from './card-freeze';
import { cardLimit } from './card-limit';
import { cardReplace } from './card-replace';
import { arrangePayment, getOverdueBalance, logDisposition, verifyRightParty } from './collections';
import { disputeCharge } from './dispute-charge';
import { disputeStatus } from './dispute-status';
import { feeExplain } from './fee-explain';
import { humanHandoff } from './human-handoff';
import { passwordReset } from './password-reset';
import { rewardsPoints } from './rewards-points';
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
  card_replace: cardReplace,
  card_controls: cardControls,
  card_delivery: cardDelivery,
  account_details: accountDetails,
  dispute_status: disputeStatus,
  rewards_points: rewardsPoints,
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
