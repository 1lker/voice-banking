import { describe, expect, it } from 'vitest';
import { interpret } from '@/platform/ops/interpret';
import { handleOpsTool, startOpsSession } from '@/platform/ops/ops-agent';
import {
  approveChange,
  currentPackYaml,
  evaluateChange,
  proposeChange,
  rollbackChange,
  shipChange
} from '@/platform/ops/policy-change';
import { startCall } from '@/platform/runtime/calls';
import { handleToolCall } from '@/platform/runtime/orchestrator';
import { getAdapter, getBank, setActiveBank } from '@/platform/runtime/state';

const SAID = 'Ücret iadesi yılda bir değil, iki kez olsun.';

async function customerAsksRefund(bankId: string) {
  setActiveBank(bankId);
  const bank = getBank(bankId);
  const cust = bank.demoCustomers[0];
  const s = await startCall({
    customerId: cust.id,
    channel: 'web',
    mode: 'ptt'
  });
  const a = getAdapter(bankId);
  const accts = await a.listAccounts(cust.id);
  const txs = (await Promise.all(accts.map((x) => a.listTransactions(x.id, { days: 90 })))).flat();
  const fee = txs.find((x) => x.feeCode === 'KART_AIDAT')!;
  return (await handleToolCall(s.call.id, 'explain_fee', {
    transaction_id: fee.id,
    request_waiver: true
  })) as { status: string };
}

describe('deploy by talking', () => {
  it('reads common phrasings without an LLM', async () => {
    const bank = getBank('bogazici');
    expect((await interpret(bank, SAID)).edits).toEqual([
      { path: 'policy.fees.waiveMaxPerYear', value: 2 }
    ]);
    expect((await interpret(bank, 'İtiraz süresi 180 gün olsun')).edits).toEqual([
      { path: 'policy.dispute.maxAgeDays', value: 180 }
    ]);
    expect((await interpret(bank, '"basına gideceğim" diyeni direkt insana aktar')).edits).toEqual([
      { path: 'policy.escalation.triggerPhrases', value: 'basına gideceğim' }
    ]);
  });

  it('spoken rule -> diff with provenance -> scenarios + gate -> approval -> live customer agent', async () => {
    // Today: Ayşe already had one refund this year, so the agent must refuse.
    expect((await customerAsksRefund('bogazici')).status).toBe('denied');

    const c = proposeChange({
      bankId: 'bogazici',
      edits: (await interpret(getBank('bogazici'), SAID)).edits,
      provenance: {
        speaker: 'Zeynep Arslan',
        role: 'Kart Operasyon',
        utterance: SAID,
        at: new Date().toISOString(),
        channel: 'text'
      },
      engine: 'rules'
    });
    const plus = c.diff.find((d) => d.kind === '+')!;
    expect(plus.text).toContain('waiveMaxPerYear: 2');
    expect(plus.text).toContain('Zeynep Arslan');
    expect(() => shipChange(c.id)).toThrow();

    const ev = await evaluateChange(c.id);
    expect(ev.status).toBe('gated');
    expect(ev.gate!.regressions).toEqual([]);
    expect(ev.gate!.generated.length).toBeGreaterThanOrEqual(2);
    expect(ev.gate!.generated.every((g) => g.passed)).toBe(true);
    expect(ev.gate!.generated.some((g) => g.changed)).toBe(true);
    expect(ev.gate!.probe!.before).toMatch(/refused/);
    expect(ev.gate!.probe!.after).toMatch(/offered/);

    expect(() => shipChange(c.id)).toThrow(/test team/);
    approveChange(c.id, 'Selin Kaya (Test ekibi)');
    shipChange(c.id);
    expect(getBank('bogazici').policy.fees.waiveMaxPerYear).toBe(2);
    expect(currentPackYaml('bogazici')).toContain('waiveMaxPerYear: 2 #');
    expect((await customerAsksRefund('bogazici')).status).toBe('awaiting_confirmation');

    rollbackChange(c.id);
    expect(getBank('bogazici').policy.fees.waiveMaxPerYear).toBe(1);
  });

  it('ops agent tool refuses locked guardrails and cannot ship unapproved changes', async () => {
    const s = startOpsSession({ bankId: 'bogazici', speaker: 'Zeynep' });
    const locked: any = await handleOpsTool(s.id, 'propose_policy_change', {
      path: 'policy.card.requireConfirmation',
      value: 'false',
      quote: 'onay sormasın'
    });
    expect(locked.error).toMatch(/guardrail/);
    const r = (await handleOpsTool(s.id, 'propose_policy_change', {
      path: 'policy.dispute.maxAgeDays',
      value: '180',
      quote: 'itiraz süresi 180 gün olsun'
    })) as any;
    expect(r.status).toBe('gated');
    const ship = (await handleOpsTool(s.id, 'ship_change', {})) as any;
    expect(ship.error).toMatch(/test team/);
  });
});
