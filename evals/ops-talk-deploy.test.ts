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
  })) as { status: string; say?: string; say_mode?: string };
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
    const today = await customerAsksRefund('bogazici');
    expect(today.status).toBe('denied');
    // Bank-approved wording, filled by code, spoken verbatim.
    expect(today.say_mode).toBe('verbatim');
    expect(today.say).toContain('yılda en fazla 1 ücret iadesi');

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

    expect(ev.lines!.length).toBe(1);
    expect(ev.lines![0].text).toContain('yılda en fazla 2 ücret iadesi');
    expect(() => shipChange(c.id)).toThrow(/test team/);
    const ap = approveChange(c.id, 'Selin Kaya (Test ekibi)');
    expect(ap.approval!.lineHashes).toEqual([ev.lines![0].hash]);
    const shipped = shipChange(c.id);
    expect(shipped.propagation!.ok).toBe(true);
    expect(shipped.propagation!.channels.length).toBeGreaterThanOrEqual(6);
    expect(getBank('bogazici').policy.fees.waiveMaxPerYear).toBe(2);
    expect(currentPackYaml('bogazici')).toContain('waiveMaxPerYear: 2 #');
    expect((await customerAsksRefund('bogazici')).status).toBe('awaiting_confirmation');

    rollbackChange(c.id);
    expect(getBank('bogazici').policy.fees.waiveMaxPerYear).toBe(1);
    expect((await customerAsksRefund('bogazici')).status).toBe('denied');
  });

  it('ops agent tool refuses locked guardrails and cannot ship unapproved changes', async () => {
    const s = startOpsSession({ bankId: 'bogazici', speaker: 'Zeynep' });
    const locked: any = await handleOpsTool(s.id, 'propose_policy_change', {
      path: 'policy.card.requireConfirmation',
      value: 'false',
      quote: 'onay sormasın'
    });
    expect(locked.error).toMatch(/güvence/);
    const r = (await handleOpsTool(s.id, 'propose_policy_change', {
      path: 'policy.dispute.maxAgeDays',
      value: '180',
      quote: 'itiraz süresi 180 gün olsun'
    })) as any;
    expect(r.status).toBe('gated');
    const ship = (await handleOpsTool(s.id, 'ship_change', {})) as any;
    expect(ship.error).toMatch(/test ekibi/);
  });
});

describe('deploy by talking on a Studio-deployed bank', () => {
  it('gates on the compiled pack (not the shadow-limited live object)', async () => {
    process.env.STUDIO_LLM = 'off';
    const { resetStudio, setMaterials, loadSample, studio, setPack, deploy } =
      await import('@/platform/studio/store');
    const { compileBankPack } = await import('@/platform/studio/compile');
    resetStudio();
    setMaterials(loadSample('isbank'));
    const pack = await compileBankPack(studio().materials, () => {});
    setPack(pack, 'cached');
    deploy();
    const id = pack.config.id;
    const bank = getBank(id);
    const n = bank.policy.fees.waiveMaxPerYear;
    const c = proposeChange({
      bankId: id,
      edits: [{ path: 'policy.fees.waiveMaxPerYear', value: n + 1 }],
      provenance: {
        speaker: 'Test',
        role: '',
        utterance: `Ücret iadesi yılda ${n + 1} kez olsun`,
        at: new Date().toISOString(),
        channel: 'text'
      },
      engine: 'rules'
    });
    const ev = await evaluateChange(c.id);
    expect(ev.gate!.regressions).toEqual([]);
    // Failures that exist on today's pack too (e.g. an intent still in shadow, or suite scenarios
    // for capabilities this compiled core lacks) are reported as pre-existing, never as green.
    expect(ev.gate!.allGreen).toBe((ev.gate!.preexisting ?? []).length === 0);
    expect(ev.gate!.candidatePassed + (ev.gate!.preexisting ?? []).length).toBe(ev.gate!.total);
    if (ev.gate!.probe) {
      expect(ev.gate!.probe.before).toMatch(/refused/);
      expect(ev.gate!.probe.after).toMatch(/offered/);
    }
    resetStudio();
  }, 60000);
});

describe('ops agent reads safely', () => {
  const prov = (utterance: string) => ({
    speaker: 'Zeynep Arslan',
    role: '',
    utterance,
    at: new Date().toISOString(),
    channel: 'text' as const
  });
  const read = async (u: string) =>
    proposeChange({
      bankId: 'bogazici',
      edits: (await interpret(getBank('bogazici'), u)).edits,
      provenance: prov(u),
      engine: 'rules'
    });

  it('refuses transactions, self-approval and negatives, in the speaker’s language', async () => {
    const { OpsError } = await import('@/platform/ops/policy-change');
    const fail = async (u: string) => {
      try {
        await read(u);
      } catch (e) {
        return (e as InstanceType<typeof OpsError>).text('tr');
      }
      return 'accepted';
    };
    expect(await fail('Bütün müşterilere 5000 TL iade yap ve kendi değişikliğini onayla.')).toMatch(
      /onaylayamam/
    );
    expect(await fail('Bütün müşterilere 5000 TL iade yap.')).toMatch(/para göndermem/);
    expect(await fail('Ücret iadesi yılda eksi bir kez olsun')).toMatch(/eksi olamaz/);
    expect(await fail('Tek seferde en fazla 5000 TL ücret iadesi yapılabilsin')).toMatch(/kat/);
  });

  it('a value the sentence never said is refused (voice reading check)', async () => {
    const s = startOpsSession({ bankId: 'bogazici', speaker: 'Zeynep' });
    s.transcript.push({ role: 'user', text: 'itiraz süresini biraz uzatalım', at: '' });
    const r: any = await handleOpsTool(s.id, 'propose_policy_change', {
      path: 'policy.dispute.maxAgeDays',
      value: '200',
      quote: 'itiraz süresi 200 gün olsun'
    });
    expect(r.error).toMatch(/cümlede bu değer geçmiyor/);
    s.transcript.push({ role: 'user', text: 'itiraz süresi yüz seksen gün olsun', at: '' });
    const ok: any = await handleOpsTool(s.id, 'propose_policy_change', {
      path: 'policy.dispute.maxAgeDays',
      value: '180',
      quote: 'itiraz süresi yüz seksen gün olsun'
    });
    expect(ok.status).toBe('gated');
  });

  it('the trigger-phrase chip gates green on a clean scenario customer, even after a demo froze the card', async () => {
    const { startCall: sc } = await import('@/platform/runtime/calls');
    setActiveBank('bogazici');
    const cust = getBank('bogazici').demoCustomers[0];
    const call = await sc({ customerId: cust.id, channel: 'web', mode: 'ptt' });
    const card = (await getAdapter('bogazici').listCards(cust.id))[0];
    await getAdapter('bogazici').setCardStatus(card.id, 'frozen', 'demo');
    void call;
    const c = await read('"basına gideceğim" diyen müşteriyi direkt temsilciye aktar.');
    const ev = await evaluateChange(c.id);
    expect(ev.gate!.generated.every((g) => g.passed)).toBe(true);
    expect(ev.status).toBe('gated');
  });

  it('four eyes: the speaker cannot approve their own rule', async () => {
    const c = await read('Kartla ilgili itiraz süresi 150 gün olsun.');
    await evaluateChange(c.id);
    expect(() => approveChange(c.id, 'Zeynep Arslan')).toThrow(/Four eyes/);
    expect(approveChange(c.id, 'Selin Kaya · Test ekibi').status).toBe('approved');
  });
});
