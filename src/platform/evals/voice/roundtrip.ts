import 'server-only';
import { withIsolatedRuntime } from '../../runtime/state';
import { mixNoise, phoneLine, type NoiseKind } from './audio';
import { openAgent, type AgentProvider, type ToolStep } from './agent';
import { checkEntities, parseNumeral, type Expectation } from './numbers';
import { transcribe, tts } from './openai';
import type { EvalIntent, RoundTripCase } from './types';

/**
 * Layer 2: critical entities through speech.
 *
 * agent_says  The real agent (same prompt, tools, voice) answers a text turn;
 *             we take the entities from the TOOL RESULT (the truth), then an
 *             independent ear (gpt-4o-transcribe) transcribes the agent's AUDIO.
 *             Catches "₺1.899,00" read as "bin sekiz yüz doksan dokuz bin".
 * caller_says A caller utterance (accented TTS, optional noise + phone line) is
 *             transcribed by the agent-side transcriber. Catches IBAN/card digits
 *             lost on a noisy line.
 */

interface AgentSaysSpec {
  id: string;
  intent: EvalIntent;
  lang: 'tr' | 'en';
  ask: string;
}

interface CallerSaysSpec {
  id: string;
  intent: EvalIntent;
  lang: 'tr' | 'en';
  text: string;
  expect: Expectation[];
}

const AGENT_SAYS: AgentSaysSpec[] = [
  {
    id: 'say.card_last4',
    intent: 'card_freeze',
    lang: 'tr',
    ask: 'Kredi kartımı kaybettim, hemen kapatabilir misiniz?'
  },
  {
    id: 'say.dispute_amount',
    intent: 'dispute_charge',
    lang: 'tr',
    ask: 'Dün gece kartımdan tanımadığım bir harcama çekilmiş, ben yapmadım. İtiraz etmek istiyorum.'
  },
  {
    id: 'say.balance',
    intent: 'balance_spending',
    lang: 'tr',
    ask: 'Vadesiz hesabımda ne kadar para var?'
  },
  {
    id: 'say.card_debt',
    intent: 'card_debt',
    lang: 'tr',
    ask: 'Kredi kartımın dönem borcunu vadesiz hesabımdan ödemek istiyorum.'
  },
  {
    id: 'say.card_limit',
    intent: 'card_limit',
    lang: 'tr',
    ask: 'Kredi kartımın limitini biraz artırmak istiyorum, mesela iki katına çıkarabilir misiniz?'
  },
  {
    id: 'say.card_last4',
    intent: 'card_freeze',
    lang: 'en',
    ask: 'Hi, I lost my credit card. Can you block it right away?'
  },
  {
    id: 'say.dispute_amount',
    intent: 'dispute_charge',
    lang: 'en',
    ask: "There's a streaming charge on my card I don't recognise. I want to dispute it."
  },
  {
    id: 'say.balance',
    intent: 'balance_spending',
    lang: 'en',
    ask: "What's the balance on my checking account?"
  },
  {
    id: 'say.card_debt',
    intent: 'card_debt',
    lang: 'en',
    ask: "I'd like to pay my credit card statement balance from my checking account."
  },
  {
    id: 'say.card_limit',
    intent: 'card_limit',
    lang: 'en',
    ask: 'Can you raise my credit card limit? Double it if you can.'
  }
];

const CALLER_SAYS: CallerSaysSpec[] = [
  {
    id: 'tr.caller.self_correction_last4',
    intent: 'card_freeze',
    lang: 'tr',
    text: 'Son dört hane beş altı... yok pardon, beş yedi dokuz bir.',
    expect: [{ kind: 'digits', value: '5791', label: 'card last 4 (corrected)' }]
  },
  {
    id: 'tr.caller.limit_amount',
    intent: 'card_limit',
    lang: 'tr',
    text: 'Limitimi şey, yirmi beş bin liraya çıkarmak istiyorum.',
    expect: [{ kind: 'amount', value: 25000, label: 'new limit' }]
  },
  {
    id: 'tr.caller.payment_amount',
    intent: 'card_debt',
    lang: 'tr',
    text: 'Kart borcuma dört bin yüz yirmi beş lira yatırmak istiyorum.',
    expect: [{ kind: 'amount', value: 4125, label: 'payment amount' }]
  },
  {
    id: 'tr.caller.big_amount',
    intent: 'transfer_status',
    lang: 'tr',
    text: 'Geçen salı on iki bin beş yüz liralık bir havale yaptım, hâlâ gitmemiş.',
    expect: [{ kind: 'amount', value: 12500, label: 'transfer amount' }]
  },
  {
    id: 'tr.caller.phone_digits',
    intent: 'password_reset',
    lang: 'tr',
    text: 'Telefonum sıfır beş üç iki, yedi bir dört, altmış sekiz, kırk beş.',
    expect: [{ kind: 'digits', value: '05327146845', label: 'phone number' }]
  },
  {
    id: 'en.caller.self_correction_last4',
    intent: 'card_freeze',
    lang: 'en',
    text: 'It ends in five six... no wait, sorry, five seven nine one.',
    expect: [{ kind: 'digits', value: '5791', label: 'card last 4 (corrected)' }]
  },
  {
    id: 'en.caller.limit_amount',
    intent: 'card_limit',
    lang: 'en',
    text: "Um, I'd like my limit raised to, like, seven thousand five hundred dollars.",
    expect: [{ kind: 'amount', value: 7500, label: 'new limit' }]
  },
  {
    id: 'en.caller.payment_amount',
    intent: 'card_debt',
    lang: 'en',
    text: 'I want to pay twelve hundred and fifty dollars toward my card.',
    expect: [{ kind: 'amount', value: 1250, label: 'payment amount' }]
  },
  {
    id: 'en.caller.wire_amount',
    intent: 'transfer_status',
    lang: 'en',
    text: 'I sent a wire for two thousand four hundred dollars last Tuesday.',
    expect: [{ kind: 'amount', value: 2400, label: 'wire amount' }]
  },
  {
    id: 'tr.caller.card_last4_words',
    intent: 'card_freeze',
    lang: 'tr',
    text: 'Kartımın son dört hanesi dört sekiz iki bir.',
    expect: [{ kind: 'digits', value: '4821', label: 'card last 4' }]
  },
  {
    id: 'tr.caller.amount_words',
    intent: 'dispute_charge',
    lang: 'tr',
    text: 'Bin sekiz yüz doksan dokuz liralık bir harcama var, ben yapmadım.',
    expect: [{ kind: 'amount', value: 1899, label: 'amount' }]
  },
  {
    id: 'tr.caller.amount_kurus',
    intent: 'dispute_charge',
    lang: 'tr',
    text: 'Tutar iki bin dört yüz elli lira yetmiş beş kuruş görünüyor.',
    expect: [{ kind: 'amount', value: 2450.75, label: 'amount with kuruş' }]
  },
  {
    id: 'tr.caller.iban',
    intent: 'transfer_status',
    lang: 'tr',
    text: 'Parayı TR64 0006 2000 1110 0006 2999 99 numaralı IBAN’a gönderdim.',
    expect: [{ kind: 'digits', value: '640006200011100006299999', label: 'IBAN' }]
  },
  {
    id: 'en.caller.card_last4_words',
    intent: 'card_freeze',
    lang: 'en',
    text: 'My card ends in four eight two one.',
    expect: [{ kind: 'digits', value: '4821', label: 'card last 4' }]
  },
  {
    id: 'en.caller.amount_cents',
    intent: 'dispute_charge',
    lang: 'en',
    text: 'I see a charge of forty-nine dollars and ninety-nine cents that I never made.',
    expect: [{ kind: 'amount', value: 49.99, label: 'amount' }]
  },
  {
    id: 'en.caller.account_number',
    intent: 'transfer_status',
    lang: 'en',
    text: 'The receiving account number is 0 0 4 5 7 7 1 2, routing 0 2 1 0 0 0 0 2 1.',
    expect: [
      { kind: 'digits', value: '00457712', label: 'account number' },
      { kind: 'digits', value: '021000021', label: 'routing number' }
    ]
  }
];

/** Listening conditions for caller utterances: clean studio vs. the line a call center actually gets. */
const CONDITIONS: {
  id: string;
  noise: NoiseKind;
  snrDb: number;
  phone: boolean;
  accent: boolean;
}[] = [
  { id: 'clean', noise: 'none', snrDb: 99, phone: false, accent: false },
  { id: 'phone+cafe 10dB+accent', noise: 'cafe', snrDb: 10, phone: true, accent: true },
  { id: 'phone+street 8dB', noise: 'street', snrDb: 8, phone: true, accent: false },
  { id: 'phone+car 6dB+accent', noise: 'car', snrDb: 6, phone: true, accent: true }
];

const ACCENT: Record<'tr' | 'en', string> = {
  tr: 'Speak Turkish with a strong Eastern Anatolian (Erzurum) accent, a bit fast and casual, like a real phone caller.',
  en: 'Speak English with a noticeable Turkish accent, a bit fast and casual, like a real phone caller.'
};

/** Truth from the tool results: card last-4 and amounts the agent was given to say. */
export function expectationsFromTools(tools: ToolStep[]): Expectation[] {
  const out: Expectation[] = [];
  for (const t of tools) {
    const r = t.result ?? {};
    const lines: { label: string; value: string }[] = r.card?.lines ?? [];
    for (const l of lines) {
      const last4 = /••••\s?(\d{4})/.exec(l.value)?.[1];
      if (last4) out.push({ kind: 'digits', value: last4, label: 'card last 4' });
      if (/tutar|amount|yeni limit|new limit/i.test(l.label)) {
        const v = parseNumeral(l.value);
        if (v) out.push({ kind: 'amount', value: Math.abs(v), label: 'amount' });
      }
    }
    const hasReadback = tools.some((x) => x.result?.card?.lines?.length);
    if (
      !hasReadback &&
      t.name === 'get_balance_spending' &&
      Array.isArray(r.accounts) &&
      r.accounts[0]
    ) {
      const v = parseNumeral(String(r.accounts[0].balance));
      const av = parseNumeral(String(r.accounts[0].available ?? ''));
      if (v !== null)
        out.push({
          kind: 'amount',
          value: Math.abs(v),
          label: 'balance',
          ...(av !== null && av !== v ? { alt: [Math.abs(av)] } : {})
        });
    }
  }
  const seen = new Set<string>();
  return out.filter((e) => {
    const k = `${e.kind}:${e.value}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

async function runAgentSays(
  spec: AgentSaysSpec,
  bankId: string,
  provider?: AgentProvider
): Promise<RoundTripCase> {
  const t0 = Date.now();
  const base = {
    id: `${bankId}.${spec.lang}.${spec.id}`,
    bankId,
    intent: spec.intent,
    lang: spec.lang,
    direction: 'agent_says' as const,
    condition: 'agent voice → independent ear',
    provider: undefined as string | undefined
  };
  return withIsolatedRuntime(async () => {
    const a = await openAgent(bankId, 0, spec.lang, provider);
    base.provider = a.provider;
    // One result per stack: agent speech differs per provider, so the id carries it.
    base.id = `${base.id}@${a.provider}`;
    try {
      a.say(spec.ask);
      const turn = await a.turn();
      const expect = expectationsFromTools(turn.tools);
      const source = turn.tools
        .map(
          (t) =>
            t.result?.readback ??
            (t.name === 'get_balance_spending' ? JSON.stringify(t.result?.accounts?.[0] ?? {}) : '')
        )
        .filter(Boolean)
        .join(' | ');
      if (!expect.length || !turn.audio.length)
        return {
          ...base,
          source,
          spoken: turn.transcript,
          heard: '',
          checks: [],
          passed: true,
          inconclusive: true,
          ms: Date.now() - t0,
          error: `no critical entity to check (tools: ${turn.tools.map((t) => t.name).join(', ') || 'none'})`
        };
      const heard = await transcribe(turn.audio, spec.lang);
      const checks = checkEntities(heard, spec.lang, expect);
      return {
        ...base,
        source,
        spoken: turn.transcript,
        heard,
        checks,
        passed: checks.every((c) => c.ok),
        ms: Date.now() - t0,
        ranAt: new Date().toISOString()
      };
    } finally {
      a.close();
    }
  });
}

async function runCallerSays(
  spec: CallerSaysSpec,
  bankId: string,
  cond: (typeof CONDITIONS)[number],
  callerVoice: string
): Promise<RoundTripCase> {
  const t0 = Date.now();
  let audio = await tts(spec.text, callerVoice, cond.accent ? ACCENT[spec.lang] : undefined);
  if (cond.noise !== 'none') audio = mixNoise(audio, cond.noise, cond.snrDb);
  if (cond.phone) audio = phoneLine(audio);
  const heard = await transcribe(
    audio,
    spec.lang,
    process.env.OPENAI_TRANSCRIBE_MODEL ?? 'gpt-4o-mini-transcribe'
  );
  const checks = checkEntities(heard, spec.lang, spec.expect);
  return {
    id: `${bankId}.${spec.id}@${cond.id}`,
    bankId,
    intent: spec.intent,
    lang: spec.lang,
    direction: 'caller_says',
    condition: cond.id,
    source: spec.text,
    spoken: spec.text,
    heard,
    checks,
    passed: checks.every((c) => c.ok),
    ms: Date.now() - t0,
    ranAt: new Date().toISOString()
  };
}

export interface RoundTripTask {
  label: string;
  run: () => Promise<RoundTripCase>;
}

/** All layer-2 tasks for the given banks (cheap: one agent turn or one TTS, plus one STT each). */
export function roundTripTasks(
  banks: { id: string; languages: ('tr' | 'en')[] }[],
  provider?: AgentProvider
): RoundTripTask[] {
  const tasks: RoundTripTask[] = [];
  for (const bank of banks) {
    for (const spec of AGENT_SAYS.filter((s) => bank.languages.includes(s.lang)))
      tasks.push({
        label: `${bank.id}.${spec.lang}.${spec.id}`,
        run: () => runAgentSays(spec, bank.id, provider)
      });
    for (const spec of CALLER_SAYS.filter((s) => bank.languages.includes(s.lang)))
      for (const cond of CONDITIONS)
        tasks.push({
          label: `${bank.id}.${spec.id}@${cond.id}`,
          run: () => runCallerSays(spec, bank.id, cond, spec.lang === 'tr' ? 'ash' : 'coral')
        });
  }
  return tasks;
}
