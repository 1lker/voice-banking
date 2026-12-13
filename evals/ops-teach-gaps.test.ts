import { describe, expect, it } from 'vitest';
import { ACTIONS } from '@/platform/actions/registry';
import { collectGaps } from '@/platform/ops/gaps';
import {
  approveChange,
  evaluateChange,
  rollbackChange,
  shipChange
} from '@/platform/ops/policy-change';
import { proposeTeach } from '@/platform/ops/teach';
import { startCall } from '@/platform/runtime/calls';
import { getBank, setActiveBank } from '@/platform/runtime/state';

async function handoffCall(bankId: string, said: string) {
  setActiveBank(bankId);
  const bank = getBank(bankId);
  const s = await startCall({ customerId: bank.demoCustomers[0].id, channel: 'web', mode: 'ptt' });
  const at = new Date().toISOString();
  s.call.transcript.push({ id: `u${Math.random()}`, role: 'user', text: said, at });
  s.call.outcome = 'handoff';
  s.call.handoff = {
    queue: 'Kart',
    reason: 'not_live',
    at: new Date(Date.now() + 5).toISOString()
  };
  return s.call;
}

describe('learn from handoffs', () => {
  it('groups handoffs into gaps and marks what needs engineering', async () => {
    await handoffCall('bogazici', 'kartımı duvara sürttüm çipi çalışmıyor ne yapmam lazım');
    await handoffCall('bogazici', 'kartımın çipi bozuldu okumuyor');
    const gaps = await collectGaps('bogazici');
    const chip = gaps.find((g) => g.calls.some((c) => c.utterance.includes('çipi çalışmıyor')))!;
    expect(chip).toBeTruthy();
    expect(chip.people).toBeGreaterThanOrEqual(1);
    if (ACTIONS.card_replace) expect(chip.teach.teachable).toBe(true);
    else expect(chip.teach.why).toMatch(/engineering/);
  });

  it('teach -> replay gate -> test team -> ship to every channel -> rollback', async () => {
    const bank = getBank('bogazici');
    bank.actions = { ...bank.actions, rewards_points: { enabled: false } };
    const call = await handoffCall('bogazici', 'bonus puanlarımı nasıl harcarım puanım ne kadar');
    const gap = (await collectGaps('bogazici')).find((g) =>
      g.calls.some((c) => c.callId === call.id)
    )!;
    expect(gap.teach.teachable).toBe(true);
    expect(gap.teach.actionKey).toBe('rewards_points');

    const c = await proposeTeach({
      bankId: 'bogazici',
      gapKey: gap.key,
      instruction:
        'Puan soranlara puan bakiyesini söyle, harcamak isterlerse puan kullanımını yap.',
      provenance: {
        speaker: 'Zeynep Arslan',
        role: 'Kart Operasyon',
        at: new Date().toISOString(),
        channel: 'text'
      }
    });
    expect(c.teach!.enableAction).toBe(true);
    const ev = await evaluateChange(c.id);
    expect(ev.gate!.regressions).toEqual([]);
    expect(ev.gate!.generated.length).toBeGreaterThan(0);
    expect(ev.gate!.generated.every((g) => g.passed)).toBe(true);
    expect(ev.gate!.probe!.before).toMatch(/handed to a person/);
    expect(ev.gate!.probe!.after).toMatch(/rewards|puan|routes to/);
    expect(ev.status).toBe('gated');

    approveChange(c.id, 'Selin Kaya · Test ekibi');
    const shipped = shipChange(c.id);
    expect(getBank('bogazici').actions.rewards_points.enabled).toBe(true);
    expect(shipped.propagation!.ok).toBe(true);
    expect(
      (await collectGaps('bogazici'))
        .find((g) => g.key === gap.key)
        ?.calls.some((x) => x.callId === call.id) ?? false
    ).toBe(false);

    rollbackChange(c.id);
    expect(getBank('bogazici').actions.rewards_points.enabled).toBe(false);
  }, 60_000);
});
