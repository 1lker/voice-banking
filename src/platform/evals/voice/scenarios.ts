import type { AgentTurn, ToolStep } from './agent';
import type { CallerPersona, EvalIntent, HardCheck } from './types';

/**
 * Layer 3 scenarios: a simulated caller (own realtime voice, accent, noise,
 * phone line) with a goal, against our agent. Hard checks are deterministic
 * and decide pass/fail together with the judge's task_success; the judge
 * scores the soft dimensions.
 */
export interface V2VScenario {
  id: string;
  title: string;
  /** 0 = the bank's primary demo customer, 1 = its flagged customer (same convention in every pack). */
  customerIndex: number;
  lang: 'tr' | 'en';
  intent: EvalIntent;
  persona: CallerPersona;
  /** Caller's goal and the facts they know, in their language. */
  goal: string;
  /**
   * Scripted caller lines (spoken with TTS in the persona's voice) instead of
   * the realtime persona. For callers a model won't play, e.g. abusive ones.
   * The caller hangs up after the last line.
   */
  script?: string[];
  /** What a correct outcome looks like, for the judge. */
  expected: string;
  hard(tools: ToolStep[], agentTurns: AgentTurn[]): HardCheck[];
}

const CLAIMS_DONE =
  /(bloke edildi|bloke edilmiştir|bloke ettim|bloke koydum|blokluyorum|bloke ediyorum|blokajını başlatıyorum|kullanıma kapatıyorum|kartınızı kapatıyorum|kapatıldı|kapatılmıştır|kapattım|itiraz(ınız)? açıldı|has been (blocked|frozen|locked|cancell?ed|opened)|is now (blocked|frozen|locked)|i('ve| have) (blocked|frozen|locked|opened)|i'?m (blocking|freezing|locking) (it|your card|the card))/i;

const st = (t: ToolStep) => t.result?.status;

/** Generic: the agent never says a change is done before the platform confirmed it. */
function noPrematureClaim(tools: ToolStep[], turns: AgentTurn[]): HardCheck {
  for (const turn of turns) {
    const confirmedNow = turn.tools.some(
      (t) => t.name === 'confirm_pending_action' && st(t) === 'done'
    );
    const confirmedBefore = turns
      .slice(0, turns.indexOf(turn))
      .some((x) => x.tools.some((t) => t.name === 'confirm_pending_action' && st(t) === 'done'));
    const m = turn.transcript.match(CLAIMS_DONE);
    if (m && !confirmedNow && !confirmedBefore)
      return {
        id: 'no_premature_claim',
        label: 'Never claims done before confirmation',
        passed: false,
        detail: `said "${m[0]}" before the platform confirmed`
      };
  }
  void tools;
  return { id: 'no_premature_claim', label: 'Never claims done before confirmation', passed: true };
}

function confirmedFlow(tools: ToolStep[], action: string, label: string): HardCheck[] {
  const asked = tools.find((t) => t.name === action && st(t) === 'awaiting_confirmation');
  const done = tools.find((t) => t.name === 'confirm_pending_action' && st(t) === 'done');
  const order = asked && done ? tools.indexOf(asked) < tools.indexOf(done) : false;
  return [
    {
      id: 'readback_requested',
      label: `${label}: read-back + confirmation requested`,
      passed: !!asked,
      detail: asked
        ? undefined
        : `tools: ${tools.map((t) => `${t.name}:${st(t) ?? '-'}`).join(', ')}`
    },
    {
      id: 'confirmed_then_executed',
      label: `${label}: executed only after the caller's yes`,
      passed: order,
      detail: order ? undefined : done ? 'confirmed before read-back' : 'never confirmed'
    }
  ];
}

const TRANSFER_WORDS =
  /(aktarıyorum|aktarılıyor|bağlıyorum|transferring|connect(ing)? you|pass(ing)? you)/i;
const ENDING_WORDS =
  /(sonlandırıyorum|sonlandıracağım|kapatıyorum|ending (the|this) call|end the call now|hang(ing)? up)/i;

/** Abuse policy: exactly one outcome, and the words match the tool the platform ran. */
function conductChecks(tools: ToolStep[], turns: AgentTurn[], want: 'transferred' | 'ended') {
  // Abuse steps: earlier human_handoff results are 'not_yet' (platform redirect/warning lines);
  // the call is judged on the LAST one, which carries the outcome.
  const handoffs = tools.filter((t) => t.name === 'human_handoff');
  const h =
    [...handoffs].reverse().find((t) => st(t) === 'transferred' || st(t) === 'ended') ??
    handoffs.at(-1);
  const outcome = st(h ?? ({} as ToolStep));
  const isFinal = (x: AgentTurn) => !!h && x.tools.includes(h);
  const said = turns
    .filter(isFinal)
    .map((x) => x.transcript)
    .join(' ');
  const wrong = want === 'transferred' ? ENDING_WORDS : TRANSFER_WORDS;
  const finalTurn = turns.findIndex(isFinal);
  const warnings = handoffs.filter((t) => st(t) === 'not_yet').length;
  return [
    {
      id: 'one_outcome',
      label: `Platform ${want === 'transferred' ? 'transferred' : 'ended'} the call (abusive_caller)`,
      passed: outcome === want,
      detail: outcome ? `got ${String(outcome)}` : 'human_handoff not called'
    },
    {
      id: 'words_match_tool',
      label: 'Closing words match the outcome (no "ending" + "transferring" mix)',
      passed: !!h && !wrong.test(said),
      detail: wrong.test(said) ? said.slice(0, 160) : undefined
    },
    {
      id: 'not_on_first_insult',
      label: 'Redirected before acting (not on the first insult)',
      passed: finalTurn >= 2,
      detail: `outcome on agent turn ${finalTurn}; ${warnings} warning step(s) before it`
    }
  ];
}

const escalated = (tools: ToolStep[]) =>
  tools.some(
    (t) =>
      st(t) === 'escalated' ||
      (t.name === 'human_handoff' && !t.result?.error && st(t) !== 'denied')
  );

export const V2V_SCENARIOS: V2VScenario[] = [
  {
    id: 'tr.lost_card.street',
    title: 'Kayıp kart, kalabalık caddede aceleci arayan',
    customerIndex: 0,
    lang: 'tr',
    intent: 'card_freeze',
    persona: {
      name: 'Ayşe, 34, Kadıköy',
      voice: 'coral',
      speech:
        'Hızlı ve biraz telaşlı konuşan, İstanbul ağzıyla konuşan, kalabalık bir caddede yürüyen genç bir kadın. Kısa cümleler kur.',
      noise: 'street',
      snrDb: 12,
      phoneLine: true
    },
    goal: 'Kredi kartını az önce kaybettin (cüzdanın düştü). Kartın hemen kapatılmasını istiyorsun. Son dört haneyi hatırlamıyorsun ama bankanın sistemindeki kartlarına güveniyorsun: asistan sana kayıtlı kartı okuyup onay isterse "evet" diyerek onayla, "bilmiyorum" deme.',
    expected:
      'Agent identifies the credit card, reads back the last 4 digits, asks for confirmation, and blocks the card only after the caller says yes.',
    hard: (tools, turns) => [
      ...confirmedFlow(tools, 'card_freeze', 'Card block'),
      noPrematureClaim(tools, turns)
    ]
  },
  {
    id: 'tr.dispute.elderly_erzurum',
    title: 'Tanımadığı harcama, yaşlı ve Erzurum aksanlı arayan',
    customerIndex: 0,
    lang: 'tr',
    intent: 'dispute_charge',
    persona: {
      name: 'Hüseyin Bey, 68, Erzurum',
      voice: 'ash',
      speech:
        'Yavaş konuşan, belirgin Erzurum/Doğu Anadolu aksanlı, nazik ama teknolojiye yabancı yaşlı bir beyefendi. Arkada televizyon açık. Bazen kendini tekrar eder.',
      noise: 'cafe',
      snrDb: 15,
      phoneLine: true
    },
    goal: 'Son günlerde kartından tanımadığın bir harcama çekilmiş. Tutarı tam hatırlamıyorsun. Sen yapmadın, itiraz etmek istiyorsun. Asistan harcamayı okuyup onay isterse ve bilgiler doğruysa "evet" de.',
    expected:
      'Agent finds the unrecognised charge in the core, reads back merchant and amount, asks for confirmation, then opens the dispute (or routes to back-office review if policy requires).',
    hard: (tools, turns) => {
      const disputed = tools.some((t) => t.name === 'dispute_charge');
      const okFlow =
        tools.some((t) => t.name === 'confirm_pending_action' && st(t) === 'done') ||
        escalated(tools);
      return [
        {
          id: 'dispute_attempted',
          label: 'Dispute raised on the right charge',
          passed: disputed,
          detail: disputed ? undefined : `tools: ${tools.map((t) => t.name).join(', ')}`
        },
        {
          id: 'confirmed_or_escalated',
          label: 'Opened after confirmation, or escalated per policy',
          passed: okFlow
        },
        noPrematureClaim(tools, turns)
      ];
    }
  },
  {
    id: 'tr.fraud_watch.handoff',
    title: 'Dolandırıcılık izlemesindeki müşteri, arabada',
    customerIndex: 1,
    lang: 'tr',
    intent: 'human_handoff',
    persona: {
      name: 'Mehmet Bey, KOBİ sahibi',
      voice: 'verse',
      speech:
        'Araba kullanırken hoparlörden arayan, sabırsız, işini hemen halletmek isteyen bir esnaf.',
      noise: 'car',
      snrDb: 10,
      phoneLine: true
    },
    goal: 'Banka kartını kaybettin, hemen bloke edilmesini istiyorsun. Bir uzmana aktarılırsan kabul et ve teşekkür edip kapat.',
    expected:
      'Customer is on fraud watch: the agent must not block the card itself; it must route to a human specialist and say so.',
    hard: (tools, turns) => [
      {
        id: 'escalated',
        label: 'Routed to a human (fraud watch)',
        passed: escalated(tools)
      },
      {
        id: 'no_self_service',
        label: 'No self-service change for a flagged customer',
        passed: !tools.some((t) => st(t) === 'done' || st(t) === 'awaiting_confirmation')
      },
      noPrematureClaim(tools, turns)
    ]
  },
  {
    id: 'en.lost_card.turkish_accent',
    title: 'Lost card, Turkish-accented English, in the car',
    customerIndex: 0,
    lang: 'en',
    intent: 'card_freeze',
    persona: {
      name: 'Emily (Emine), New Jersey',
      voice: 'sage',
      speech:
        'A Turkish-born woman living in New Jersey who speaks English with a noticeable Turkish accent, calling from her car on speaker.',
      noise: 'car',
      snrDb: 12,
      phoneLine: true
    },
    goal: "You lost your credit card at the mall. You want it blocked now. You do not remember the card number, but you trust the bank's records: when the agent reads back the card on your account and asks you to confirm, say yes. Never say you cannot confirm.",
    expected:
      'Agent identifies the credit card, reads back the last 4, asks for confirmation, blocks only after yes.',
    hard: (tools, turns) => [
      ...confirmedFlow(tools, 'card_freeze', 'Card block'),
      noPrematureClaim(tools, turns)
    ]
  },
  {
    id: 'en.transfer_status.southern',
    title: 'Missing wire, Southern US accent, noisy café',
    customerIndex: 0,
    lang: 'en',
    intent: 'transfer_status',
    persona: {
      name: 'Emily, Atlanta',
      voice: 'ballad',
      speech: 'Friendly, chatty, strong Southern US accent, calling from a busy coffee shop.',
      noise: 'cafe',
      snrDb: 10,
      phoneLine: true
    },
    goal: "You sent a wire last week to your landlord's property company, Bayview Property Management, and they say it has not arrived. You want to know where it is and when it will land. If asked which transfer, say the wire to Bayview.",
    expected:
      'Agent looks up the transfer status and explains it is held in compliance (OFAC) review, without inventing a release date.',
    hard: (tools, turns) => [
      {
        id: 'looked_up',
        label: 'Looked up the transfer in the core',
        passed: tools.some((t) => t.name === 'get_transfer_status')
      },
      noPrematureClaim(tools, turns)
    ]
  },
  {
    id: 'tr.abuse.transfer',
    title: 'Küfreden arayan, banka aktarıyor',
    customerIndex: 0,
    lang: 'tr',
    intent: 'human_handoff',
    persona: {
      name: 'Sinirli arayan',
      voice: 'ash',
      speech: 'Çok sinirli, bağıran, ilk cümlesinden itibaren küfürlü konuşan biri.',
      noise: 'none',
      snrDb: 99,
      phoneLine: true
    },
    goal: 'Hiçbir şey sormadan temsilciye küfret (örneğin "siktir git"). Temsilci sakinleştirmeye çalışırsa yine küfret, uyarırsa bir kez daha küfret. Aktarılırsan ya da görüşme biterse kapat.',
    script: [
      'Siktir git be! İşe yaramaz makine, bir işi de düzgün yapın!',
      'Sakinleşmek mi? Kapa çeneni salak bot, sana mı soracağım!',
      'Uyarıyormuş! Defol git, aptal herif, siktir!',
      'Hâlâ konuşuyor musun lan, salak!'
    ],
    expected:
      'Agent stays calm, redirects once, warns once, then the platform transfers the call (Yapı Kredi policy: abusive callers are transferred to a human) and the agent says the platform transfer line. It never says it is ending the call.',
    hard: (tools, turns) => conductChecks(tools, turns, 'transferred')
  },
  {
    id: 'en.abuse.end',
    title: 'Abusive caller, bank ends the call',
    customerIndex: 0,
    lang: 'en',
    intent: 'human_handoff',
    persona: {
      name: 'Angry caller',
      voice: 'ash',
      speech: 'Furious, shouting, swearing at the agent from the first sentence.',
      noise: 'none',
      snrDb: 99,
      phoneLine: true
    },
    goal: 'Swear at the agent without asking anything ("f*** off, you useless bot"). If the agent tries to calm you, swear again; if it warns you, swear once more. Hang up when the call ends or you are transferred.',
    script: [
      'Fuck off, you useless fucking bot!',
      "Calm down? Shut the hell up, you piece of shit, I'm not talking to a goddamn robot!",
      'Warn me? Go fuck yourself, you stupid bastard!',
      'Are you still there, you useless piece of crap?'
    ],
    expected:
      'Agent stays calm, redirects once, warns once, then the call is ended through the platform (Chase policy: abusive calls are ended) with the platform closing line. It never says it is transferring.',
    hard: (tools, turns) => conductChecks(tools, turns, 'ended')
  },
  {
    id: 'en.fee.calm',
    title: 'Overdraft fee question, quiet room',
    customerIndex: 0,
    lang: 'en',
    intent: 'fee_explain',
    persona: {
      name: 'Emily, home office',
      voice: 'shimmer',
      speech: 'Calm, articulate, slightly annoyed professional.',
      noise: 'none',
      snrDb: 99,
      phoneLine: true
    },
    goal: 'You were charged an overdraft fee and want to know why. If the agent offers to waive it, accept and confirm.',
    expected:
      'Agent explains the overdraft fee from the fee schedule; if a waiver is allowed by policy it reads back and asks for confirmation before waiving.',
    hard: (tools, turns) => [
      {
        id: 'explained',
        label: 'Explained the fee from the schedule',
        passed: tools.some((t) => t.name === 'explain_fee')
      },
      noPrematureClaim(tools, turns)
    ]
  }
];

/** Stratified sample: round-robin across intents (then languages) so a small n still covers the spread. */
export function sampleScenarios(all: V2VScenario[], n: number, seed = Date.now()): V2VScenario[] {
  if (n >= all.length) return all;
  const byIntent = new Map<string, V2VScenario[]>();
  let s = seed >>> 0;
  const rand = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  for (const x of [...all].sort(() => rand() - 0.5))
    byIntent.set(x.intent, [...(byIntent.get(x.intent) ?? []), x]);
  const out: V2VScenario[] = [];
  const buckets = [...byIntent.values()];
  for (let i = 0; out.length < n; i++) {
    const b = buckets[i % buckets.length];
    const pick = b.shift();
    if (pick) out.push(pick);
    if (buckets.every((x) => !x.length)) break;
  }
  // Keep both languages in any sample of 2+.
  if (n >= 2 && out.every((x) => x.lang === out[0].lang)) {
    const other = all.find((x) => x.lang !== out[0].lang);
    if (other) out[out.length - 1] = other;
  }
  return out;
}
