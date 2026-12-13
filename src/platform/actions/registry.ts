import type { BankConfig } from '../config/schema';
import { balanceSpending } from './balance-spending';
import { cardFreeze } from './card-freeze';
import { disputeCharge } from './dispute-charge';
import { feeExplain } from './fee-explain';
import { humanHandoff } from './human-handoff';
import { transferStatus } from './transfer-status';
import type { ActionDef } from './types';

/** Config key -> action. A bank enables actions in its YAML (`actions:`). */
export const ACTIONS: Record<string, ActionDef> = {
  card_freeze: cardFreeze,
  dispute_charge: disputeCharge,
  balance_spending: balanceSpending,
  transfer_status: transferStatus,
  fee_explain: feeExplain,
  human_handoff: humanHandoff
};

export function enabledActions(bank: BankConfig): ActionDef[] {
  return Object.entries(ACTIONS)
    .filter(([key]) => bank.actions[key]?.enabled)
    .map(([, a]) => a);
}

export function actionByToolName(bank: BankConfig, name: string): ActionDef | undefined {
  return enabledActions(bank).find((a) => a.name === name);
}
