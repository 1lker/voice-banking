import type { BankConfig } from '../config/schema';
import type { CallRecord } from '../runtime/types';

/** A few past calls so the scoreboard isn't empty on a fresh start. Marked `seeded`. */
export function seedHistory(banks: BankConfig[]): CallRecord[] {
  const intents = [
    'card_freeze',
    'balance_spending',
    'transfer_status',
    'fee_explain',
    'dispute_charge'
  ];
  const out: CallRecord[] = [];
  for (const bank of banks) {
    for (let i = 0; i < 24; i++) {
      const minutes = 1.2 + ((i * 37) % 30) / 10;
      const handoff = i % 7 === 3;
      const started = new Date(Date.now() - (i + 1) * 3600_000 * 1.7);
      out.push({
        id: `seed_${bank.id}_${i}`,
        bankId: bank.id,
        customerId: bank.demoCustomers[i % bank.demoCustomers.length].id,
        customerName: bank.demoCustomers[i % bank.demoCustomers.length].name,
        channel: i % 3 === 0 ? 'web' : 'phone',
        mode: i % 3 === 0 ? 'ptt' : 'hands-free',
        lang: bank.defaultLanguage,
        provider: bank.voice.provider,
        model: bank.voice.model,
        startedAt: started.toISOString(),
        endedAt: new Date(started.getTime() + minutes * 60_000).toISOString(),
        transcript: [],
        toolCalls: [],
        outcome: handoff ? 'handoff' : 'resolved',
        resolvedIntents: handoff ? [] : [intents[i % intents.length]],
        costUsd: +(minutes * bank.voice.costPerMinuteUsd).toFixed(3),
        seeded: true
      });
    }
  }
  return out;
}
