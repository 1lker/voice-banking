/**
 * Servicing tools added to cut the human-handoff rate on the production-like mix:
 * password/PIN reset (SFR-*), card debt (KRT-BORC/EKSTRE/GECIKME) and card limit (KRT-LIMIT).
 * Policy decides (model proposes, code decides), code writes every commitment line.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { fmtMoney } from '@/platform/actions/format';
import { passwordReset } from '@/platform/actions/password-reset';
import type { ActionContext } from '@/platform/actions/types';
import { routeUtterance } from '@/platform/catalog/loader';
import { getCatalog } from '@/platform/catalog/loader';
import { allIntents } from '@/platform/catalog/schema';
import { callReasons } from '@/platform/evals/persona/routine';
import { addTranscript, startCall } from '@/platform/runtime/calls';
import { confirmGate, handleToolCall } from '@/platform/runtime/orchestrator';
import { getAdapter, getBank, setActiveBank, withIsolatedRuntime } from '@/platform/runtime/state';

beforeAll(() => {
  confirmGate.waitMs = 150;
});

async function open(bankId: string, customerIndex = 0) {
  setActiveBank(bankId);
  const bank = getBank(bankId);
  const s = await startCall({
    customerId: bank.demoCustomers[customerIndex].id,
    channel: 'phone',
    mode: 'hands-free'
  });
  return {
    ...s,
    adapter: getAdapter(bankId),
    tool: (name: string, args: unknown = {}) =>
      handleToolCall(s.call.id, name, args) as Promise<any>,
    user: (text: string) => addTranscript(s.call.id, 'user', text),
    agent: (text: string) => addTranscript(s.call.id, 'agent', text)
  };
}

describe('password reset policy', () => {
  const bank = getBank('bogazici');
  const ctx = {
    bank,
    customer: { id: 'x', flags: [], tenureYears: 5 },
    lang: 'tr'
  } as unknown as ActionContext;
  const profile = {
    customerId: 'x',
    registeredPhone: '+905321112233',
    online: { status: 'locked', failedAttempts: 3 },
    pins: [],
    resets: []
  } as never;

  it('a SIM change inside the hold window goes to a person (SIM-swap takeover)', () => {
    const v = passwordReset.policy(
      ctx,
      { target: 'online_banking' },
      {
        profile,
        simHoursAgo: 10,
        resetsToday: 0,
        lockedNow: true
      }
    );
    expect(v.decision).toBe('escalate');
    expect(v.rules.find((r) => r.id === 'password.sim_swap_hold')?.passed).toBe(false);
  });

  it('an old SIM change is fine: confirm (read-back + yes)', () => {
    const v = passwordReset.policy(
      ctx,
      { target: 'online_banking' },
      {
        profile,
        simHoursAgo: 24 * 200,
        resetsToday: 0,
        lockedNow: true
      }
    );
    expect(v.decision).toBe('confirm');
  });

  it('the tool never asks for a secret: no parameter can carry a PIN or password', () => {
    const keys = Object.keys((passwordReset.params as any).shape);
    expect(keys.sort()).toEqual(['card_kind', 'card_last4', 'target']);
  });
});

describe.each(['bogazici', 'harbor'])('voice turns: %s', (bankId) => {
  it('password reset passes the spoken confirm gate and the outcome line is code-written', () =>
    withIsolatedRuntime(async () => {
      const c = await open(bankId);
      c.user(bankId === 'bogazici' ? 'tek şifremi unuttum' : 'I forgot my online banking password');
      const r = await c.tool('reset_password', { target: 'online_banking' });
      expect(r.status).toBe('awaiting_confirmation');
      expect(r.say_mode).toBe('verbatim');
      c.agent(r.say);
      c.user(bankId === 'bogazici' ? 'evet' : 'yes');
      const done = await c.tool('confirm_pending_action', { approved: true });
      expect(done.status).toBe('done');
      expect(done.say).toMatch(bankId === 'bogazici' ? /kimseyle paylaşmayın/ : /Never share/);
    }));

  it('card payment: outcome names the paid amount from the core', () =>
    withIsolatedRuntime(async () => {
      const c = await open(bankId);
      const card = (await c.adapter.listCards(c.customer.id)).find((x) => x.kind === 'credit')!;
      const min = (await c.adapter.cardServicing!.getStatement(card.id))!.minimumDue;
      c.user(bankId === 'bogazici' ? 'asgariyi ödemek istiyorum' : 'pay the minimum please');
      const r = await c.tool('card_debt', { pay: 'minimum' });
      c.agent(r.say);
      c.user(bankId === 'bogazici' ? 'evet onaylıyorum' : 'yes go ahead');
      const done = await c.tool('confirm_pending_action', { approved: true });
      expect(done.status).toBe('done');
      expect(done.say).toContain(fmtMoney(min, bankId === 'bogazici' ? 'tr' : 'en'));
    }));

  it('fraud-watch / vulnerable customer: a PIN reset goes to a person', () =>
    withIsolatedRuntime(async () => {
      const c = await open(bankId, 1);
      const flagged = getBank(bankId).policy.escalation.flagsRequiringHuman.some((f) =>
        c.customer.flags.includes(f)
      );
      const r = await c.tool('reset_password', { target: 'online_banking' });
      // Every demo customer 1 either carries a blocking flag or a fresh SIM: never a self-service reset.
      expect(flagged || r.status === 'escalated').toBe(true);
      expect(r.status).toBe('escalated');
    }));
});

describe('intent catalog routes the new call reasons', () => {
  const cases: [string, string][] = [
    ['şifremi unuttum internet şubesine giremiyorum', 'password_reset'],
    ['kartımın şifresi bloke oldu', 'password_reset'],
    ['locked out of my banking app', 'password_reset'],
    ['kart borcum ne kadar', 'card_debt'],
    ['son ödeme tarihi ne zaman', 'card_debt'],
    ['what is my minimum payment', 'card_debt'],
    ['limitimi artırmak istiyorum', 'card_limit'],
    ['increase my credit limit', 'card_limit'],
    ['kartımı yurt dışına açın', 'card_controls'],
    ['kartım ne zaman gelecek', 'card_delivery'],
    ['iban numaram nedir', 'account_details'],
    ['itirazım ne oldu', 'dispute_status'],
    ['kaç puanım var', 'rewards_points'],
    ['kartımı duvara sürttüm ve çipi çalışmıyor ne yapmam lazım', 'card_replace'],
    ['my card got scratched and the chip does not work', 'card_replace']
  ];
  it.each(cases)('"%s" -> %s', (say, cap) => {
    const top = routeUtterance('bogazici', say, 3).hits[0];
    const it = allIntents(getCatalog('bogazici')).find((x) => x.id === top?.intentId);
    expect(it?.capability).toBe(cap);
  });
});

describe('coverage of the production-like call mix', () => {
  it('volume share with a tool rises from ~26% to ~56%', () => {
    const rs = callReasons();
    const total = rs.reduce((s, r) => s + r.monthlyVolume, 0);
    const before = new Set([
      'KRT-KAYIP',
      'KRT-CALINTI',
      'KRT-GECICI',
      'ITZ-TANINMAYAN',
      'ITZ-MUKERRER',
      'BKY-SORGU',
      'HRC-KATEGORI',
      'TRF-EFT',
      'TRF-FAST',
      'UCR-AIDAT',
      'UCR-ATM',
      'UCR-EFT'
    ]);
    const added = [
      'SFR-TEKSIFRE',
      'SFR-BLOKE',
      'SFR-KREDIKART',
      'SFR-TLCARD',
      'KRT-BORC',
      'KRT-EKSTRE',
      'KRT-GECIKME',
      'KRT-LIMIT'
    ];
    const share = (codes: Set<string>) =>
      rs.filter((r) => codes.has(r.code)).reduce((s, r) => s + r.monthlyVolume, 0) / total;
    expect(share(before)).toBeCloseTo(0.265, 2);
    expect(share(new Set([...before, ...added]))).toBeGreaterThan(0.46);
    const batch2 = [
      'KRT-3DS',
      'KRT-YURTDISI',
      'KRT-TEMASSIZ',
      'KRT-TESLIMAT',
      'HSP-IBAN',
      'ITZ-DURUM',
      'WPN-SORGU'
    ];
    expect(share(new Set([...before, ...added, ...batch2]))).toBeGreaterThan(0.555);
  });
});

describe('catalog go-live gate does not block the new tools', () => {
  it.each(['bogazici', 'harbor'])('%s: every intent routed to a new tool is live', (bankId) => {
    const caps = new Set([
      'password_reset',
      'card_debt',
      'card_limit',
      'card_controls',
      'card_delivery',
      'account_details',
      'dispute_status',
      'rewards_points'
    ]);
    const off = allIntents(getCatalog(bankId)).filter(
      (x) => caps.has(x.capability) && x.status !== 'live'
    );
    expect(off.map((x) => x.id)).toEqual([]);
  });
});

describe('Studio banks (mapped REST core): servicing ports over the sandbox', () => {
  it.each(['isbank', 'yapikredi', 'chase'])(
    '%s: statement, payment and reset resolve',
    async (id) => {
      const { loadSample } = await import('@/platform/studio/store');
      const { MappedCoreAdapter } = await import('@/platform/adapters/mapped-core/adapter');
      const caches = {
        isbank: await import('@/platform/studio/cache/isbank'),
        yapikredi: await import('@/platform/studio/cache/yapikredi'),
        chase: await import('@/platform/studio/cache/chase')
      } as const;
      const m = loadSample(id);
      const cur = id === 'chase' ? 'USD' : 'TRY';
      const a = new MappedCoreAdapter(
        caches[id as keyof typeof caches].adapterMapping,
        cur,
        m.sandbox
      );
      const customers = await a.listCustomers();
      let checked = false;
      for (const c of customers) {
        const credit = (await a.listCards(c.id)).find((x) => x.kind === 'credit');
        if (!credit) continue;
        const st = await a.cardServicing.getStatement(credit.id);
        if (!st) continue;
        expect(st.creditLimit.amount).toBeGreaterThanOrEqual(st.currentBalance.amount);
        expect(st.statementBalance.amount).toBeLessThanOrEqual(st.currentBalance.amount + 0.01);
        const from = (await a.listAccounts(c.id))
          .filter((x) => x.type === 'checking')
          .sort((x, y) => y.available.amount - x.available.amount)[0];
        if (from && st.minimumDue.amount > 0 && from.available.amount >= st.minimumDue.amount) {
          const r = await a.cardServicing.payCard(credit.id, from.id, st.minimumDue);
          expect(r.statement.minimumDue.amount).toBeLessThan(0.01);
          expect(r.statement.currentBalance.amount).toBeLessThan(st.currentBalance.amount);
        }
        const reset = await a.credentials.resetOnline(c.id);
        expect(reset.sentTo).toMatch(/•••• \d{4}/);
        checked = true;
        break;
      }
      expect(checked).toBe(true);
    }
  );
});

describe('on-air claim check covers the new tools', () => {
  it.each([
    ['tr', 'Şifrenizi gönderdim, birkaç dakikada gelir.'],
    ['tr', 'Asgari ödemeniz yapıldı.'],
    ['tr', 'Limitiniz artırıldı.'],
    ['tr', 'Kartınızı yurt dışı kullanıma açtım.'],
    ['en', "I've sent a new password to your phone."],
    ['en', 'Your payment has been paid... I mean your card has been paid.'],
    ['en', "I'm raising your limit now."]
  ] as const)('%s: "%s" before any change is corrected', async (lang, text) => {
    const { checkAgentSpeech } = await import('@/platform/runtime/speech-check');
    const call = { lang, phase: 'open', toolCalls: [], flags: [] } as never;
    expect(checkAgentSpeech(call, text)).toBeTruthy();
  });
  it('a read-back ("if you confirm, I will…") is not a claim', async () => {
    const { checkAgentSpeech } = await import('@/platform/runtime/speech-check');
    const call = { lang: 'en', phase: 'open', toolCalls: [], flags: [] } as never;
    expect(
      checkAgentSpeech(
        call,
        "If you confirm, I'll text a one-time password to your phone ending 0142. Do you confirm?"
      )
    ).toBeUndefined();
    const tr = { lang: 'tr', phase: 'open', toolCalls: [], flags: [] } as never;
    expect(
      checkAgentSpeech(
        tr,
        'Onaylarsanız kayıtlı telefonunuza tek kullanımlık bir şifre göndereceğim. Onaylıyor musunuz?'
      )
    ).toBeUndefined();
  });
});

describe('handoff says why in one sentence', () => {
  it.each(['bogazici', 'harbor'])(
    '%s: out_of_scope names the topic, customer_request says as asked',
    (bankId) =>
      withIsolatedRuntime(async () => {
        const c = await open(bankId);
        const r = await c.tool('human_handoff', {
          reason: 'out_of_scope',
          summary: 'wants a mortgage',
          topic: bankId === 'bogazici' ? 'konut kredisi başvurusu' : 'a mortgage application'
        });
        expect(r.status).toBe('transferred');
        expect(r.say).toMatch(
          bankId === 'bogazici'
            ? /^Konut kredisi başvurusu konusunda buradan işlem yapamıyorum; sizi/
            : /^I can't handle a mortgage application from here, so I'm connecting you/
        );
        const c2 = await open(bankId);
        const r2 = await c2.tool('human_handoff', {
          reason: 'customer_request',
          summary: 'asked for a person'
        });
        expect(r2.say).toMatch(
          bankId === 'bogazici' ? /^İsteğiniz üzerine sizi/ : /^As you asked, I'm connecting you/
        );
      })
  );
});
