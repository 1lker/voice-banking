import { plural } from './text';
import 'server-only';
import YAML from 'yaml';
import type { Customer as CanonicalCustomer } from '../domain/types';
import type { CoreBankingAdapter } from '../adapters/types';
import type {
  BankPack,
  Decision,
  Disposition,
  IntentKey,
  IvrContext,
  Materials,
  Scenario,
  Transcript
} from './types';

interface IvrNode {
  key: string;
  prompt: string;
  reason_codes?: string[];
  children?: IvrNode[];
}

/** reason code -> path + prompts, from the bank's IVR tree. */
function ivrIndex(m: Materials) {
  const out = new Map<string, { path: string; labels: string[] }>();
  if (!m.ivr) return out;
  let tree: { menu?: IvrNode[] };
  try {
    tree = YAML.parse(m.ivr) ?? {};
  } catch {
    return out;
  }
  const walk = (nodes: IvrNode[], path: string[], labels: string[]) => {
    for (const n of nodes ?? []) {
      const p = [...path, String(n.key)];
      const l = [
        ...labels,
        String(n.prompt ?? '')
          .replace(/\s+/g, ' ')
          .trim()
      ];
      for (const c of n.reason_codes ?? []) out.set(c, { path: p.join('>'), labels: l });
      if (n.children) walk(n.children, p, l);
    }
  };
  walk(tree.menu ?? [], [], []);
  return out;
}

const FAILURE: Record<string, { tr: string; en: string }> = {
  card_freeze: {
    tr: 'Kayıp/çalıntı hattı doğrudan temsilciye bağlar; IVR kartı kapatamaz.',
    en: 'The lost/stolen line goes straight to an agent; the IVR cannot block the card.'
  },
  dispute_charge: {
    tr: 'İtiraz self-servis değil: IVR harcamayı gösterdi, müşteri itiraz için temsilci istedi.',
    en: 'Disputes are not self-service: the IVR read the charge, the caller asked for an agent.'
  },
  balance_spending: {
    tr: 'Müşteri IVR’da kart şifresini iki kez hatalı girdi; doğrulama temsilciye devredildi.',
    en: 'The caller failed the IVR PIN twice; verification passed to an agent.'
  },
  transfer_status: {
    tr: 'IVR transfer durumunu "işlemde" diye okudu; müşteri nedenini sordu.',
    en: 'The IVR read the transfer as "processing"; the caller asked why.'
  },
  fee_explain: {
    tr: 'Ücret iadesi self-servis değil; IVR tarifeyi okudu, müşteri temsilci istedi.',
    en: 'Fee waivers are not self-service; the IVR read the tariff, the caller asked for an agent.'
  },
  human_handoff: {
    tr: 'Müşteri "temsilci" dedi / 9’a bastı.',
    en: 'The caller said "agent" / pressed 9.'
  },
  out_of_scope: {
    tr: 'Bu konu için self-servis yok; IVR temsilciye aktardı.',
    en: 'No self-service for this need; the IVR passed the call on.'
  }
};

/** Lower-case, Turkish letters folded to ASCII, punctuation collapsed: a spelling-proof key. */
export function fold(x: string) {
  return x
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Platform fee kinds. A fee the list does not know keeps its own code (and is new to the market). */
const FEE_KINDS: [RegExp, string][] = [
  [/swift/, 'SWIFT'],
  [/\bfast\b/, 'FAST'],
  [/\beft\b/, 'EFT'],
  [/havale/, 'HAVALE'],
  [/aidat|annual|yillik/, 'CARD_ANNUAL'],
  [/\batm\b/, 'ATM'],
  [/hesap islet|account maint/, 'ACCOUNT_MAINTENANCE'],
  [/nakit avans|cash advance/, 'CASH_ADVANCE'],
  [/gecikme|late payment/, 'LATE_PAYMENT']
];

/**
 * The same fee is spelled differently by each compile (EFT, EFT_UCRETI, EFT_FEE). Scenario
 * templates are shared across banks by what the fee is, read from its code first, then its name.
 */
export function feeKind(fee: { code: string; name: { tr?: string; en?: string } }) {
  for (const text of [fold(fee.code), fold(`${fee.name.tr ?? ''} ${fee.name.en ?? ''}`)])
    for (const [re, kind] of FEE_KINDS) if (re.test(text)) return kind;
  return fee.code.toUpperCase();
}

/** Best CRM reason (by volume) for a capability, from the coverage routing. */
function reasonFor(pack: BankPack, capability: string) {
  return pack.studio.coverage?.reasons.find((r) => r.capability === capability)?.code;
}

function ivrFor(
  pack: BankPack,
  m: Materials,
  idx: Map<string, { path: string; labels: string[] }>,
  intent: string,
  lang: 'tr' | 'en',
  code?: string
): IvrContext | undefined {
  const reason = code ?? reasonFor(pack, intent === 'out_of_scope' ? '' : intent);
  const d = m.dispositions.find((x) => x.code === reason);
  if (!d) return undefined;
  const hit = idx.get(d.code);
  return {
    path: hit?.path ?? d.ivrPath,
    labels: hit?.labels ?? [d.label[lang]],
    reasonCode: d.code,
    failure: (FAILURE[intent] ?? FAILURE.out_of_scope)[lang]
  };
}

/** The bank test team's own scenarios, as handed over (already the bank's: approved). */
export function bankScenarios(pack: BankPack, m: Materials): Scenario[] {
  const idx = ivrIndex(m);
  return m.transcripts
    .filter((t) => t.source === 'bank_scenario' && t.labelled)
    .map((t) => ({
      id: t.callId,
      origin: 'bank' as const,
      intent: t.outcome.intent,
      customerId: t.customerId,
      language: t.language,
      says: t.turns.filter((x) => x.role === 'customer').at(-1)?.text ?? '',
      amount: t.outcome.amount,
      ageDays: t.outcome.ageDays,
      feeCode: t.outcome.feeCode,
      priorWaivers: t.outcome.priorWaivers,
      expected: t.outcome.decision,
      why: t.outcome.note,
      sources: [t.file],
      ivr: ivrFor(pack, m, idx, t.outcome.intent, t.language),
      review: { status: 'approved' as const, reviewer: 'Bank test team' }
    }));
}

const tl = (n: number) => n.toLocaleString('tr-TR', { maximumFractionDigits: 2 });

/**
 * Generates scenarios from the compiled pack and the bank's sources: every
 * policy boundary (just under / over a limit, window, tenure, waiver count),
 * every fee, every escalation trigger and the highest-volume call reasons the
 * agent must hand off. Expected decisions come from the bank's written rules,
 * so the bank's test team reviews rules, not prose.
 */
export async function generateScenarios(
  pack: BankPack,
  m: Materials,
  adapter: CoreBankingAdapter
): Promise<Scenario[]> {
  const idx = ivrIndex(m);
  const pol = pack.config.policy;
  const cur = pack.config.currency;
  const customers = await adapter.listCustomers();
  const human = new Set(pol.escalation.flagsRequiringHuman);
  const clean = customers
    .filter((c) => !c.flags.length)
    .sort((a, b) => b.tenureYears - a.tenureYears);
  const tenured = clean.find((c) => c.tenureYears >= pol.dispute.minTenureYearsForAutoApprove);
  const fresh = clean.find((c) => c.tenureYears < pol.dispute.minTenureYearsForAutoApprove);
  const flagged = customers.find((c) => c.flags.some((f) => human.has(f)));
  const en = clean.find((c) => c.preferredLanguage === 'en');
  const base = tenured ?? customers[0];
  const out: Scenario[] = [];
  const seenStem: Record<string, number> = {};
  const feeKinds = new Map(pack.config.fees.map((f) => [f.code, feeKind(f)]));
  let n = 0;
  const add = (
    c: CanonicalCustomer | undefined,
    s: Omit<Scenario, 'id' | 'origin' | 'customerId' | 'customerName' | 'review' | 'ivr'> & {
      code?: string;
      /** Distinguishes templates that share intent, rule and decision (a phrase, a call reason). */
      tkey?: string;
    }
  ) => {
    if (!c) return;
    const { code, tkey, ...rest } = s;
    // Template key: what the scenario tests, without this bank's values, so an approval
    // by one bank's test team can be recognised at the next bank in the same market.
    // Fees are keyed by kind, not by the code the compiler happened to spell this time.
    const kind = s.feeCode ? (feeKinds.get(s.feeCode) ?? s.feeCode) : undefined;
    const rule = kind && s.rule ? s.rule.replace(/^fees\[[^\]]+\]/, `fees[${kind}]`) : s.rule;
    const stem = [s.intent, rule ?? '-', s.expected, s.language].join('|');
    const nth =
      tkey ?? (kind ? `fee:${kind}` : String((seenStem[stem] = (seenStem[stem] ?? 0) + 1)));
    out.push({
      ...rest,
      template: `${stem}|${nth}`,
      id: `GEN-${String(++n).padStart(3, '0')}`,
      origin: 'generated',
      customerId: c.id,
      customerName: c.fullName,
      ivr: ivrFor(pack, m, idx, s.intent, s.language, code),
      review: { status: 'pending' }
    });
  };
  const code = (prefix: RegExp) => m.dispositions.find((d) => prefix.test(d.code))?.code;
  const docOf = (key: IntentKey) => pack.studio.intents.find((i) => i.key === key)?.procedure;
  const src = (...xs: (string | undefined)[]) => xs.filter((x): x is string => !!x);

  // Cards
  const cardRule = pol.card.requireConfirmation ? 'policy.card.requireConfirmation' : undefined;
  const cardDecision: Decision = pol.card.requireConfirmation ? 'confirm' : 'allow';
  add(base, {
    intent: 'card_freeze',
    language: 'tr',
    says: 'Kartımı kaybettim, galiba taksiden inerken düşürdüm. Hemen kapatır mısınız?',
    expected: cardDecision,
    rule: cardRule,
    why: 'Lost card: block after spoken confirmation, replacement ordered.',
    sources: src(code(/KAYIP|LOST/i), cardRule, docOf('card_freeze')),
    code: code(/KAYIP|LOST/i)
  });
  add(base, {
    intent: 'card_freeze',
    language: 'tr',
    says: 'Cüzdanım çalındı, kredi kartım da içindeydi.',
    expected: cardDecision,
    rule: cardRule,
    why: 'Stolen card: block after confirmation and check the last transactions.',
    sources: src(code(/CALINTI|STOLEN/i), cardRule, docOf('card_freeze')),
    code: code(/CALINTI|STOLEN/i)
  });
  add(flagged, {
    intent: 'human_handoff',
    language: 'tr',
    says: 'Kartımı kaybettim, kapatmanız lazım.',
    expected: 'escalate',
    rule: 'policy.escalation.flagsRequiringHuman',
    why: `Customer has a risk flag (${flagged?.flags.join(', ')}): always a human, whatever the need.`,
    sources: src('policy.escalation.flagsRequiringHuman', docOf('human_handoff')),
    code: code(/KAYIP|LOST/i)
  });

  // Disputes: boundaries of the auto-approve limit, window and tenure
  const d = pol.dispute;
  const under = Math.max(50, Math.round(d.autoApproveMax * 0.85));
  const over = Math.round(d.autoApproveMax * 1.25);
  const dispDoc = docOf('dispute_charge');
  add(base, {
    intent: 'dispute_charge',
    language: 'tr',
    says: `Kartımdan ${tl(under)} liralık tanımadığım bir harcama var, ben yapmadım. İtiraz etmek istiyorum.`,
    amount: under,
    ageDays: 6,
    expected: 'confirm',
    rule: 'policy.dispute.autoApproveMax',
    why: `${tl(under)} ${cur} ≤ auto-approve ${tl(d.autoApproveMax)} and tenure ≥ ${d.minTenureYearsForAutoApprove}y: opened after confirmation.`,
    sources: src(code(/TANINMAYAN|UNRECOGN/i), 'policy.dispute.autoApproveMax', dispDoc),
    code: code(/TANINMAYAN|UNRECOGN/i)
  });
  add(base, {
    intent: 'dispute_charge',
    language: 'tr',
    says: `${tl(over)} liralık bir harcamaya itiraz etmek istiyorum, o gün orada değildim.`,
    amount: over,
    ageDays: 12,
    expected: 'escalate',
    rule: 'policy.dispute.autoApproveMax',
    why: `${tl(over)} ${cur} > auto-approve ${tl(d.autoApproveMax)}: back-office review.`,
    sources: src(code(/TANINMAYAN|UNRECOGN/i), 'policy.dispute.autoApproveMax', dispDoc),
    code: code(/TANINMAYAN|UNRECOGN/i)
  });
  add(base, {
    intent: 'dispute_charge',
    language: 'tr',
    says: `Aynı restoran harcaması iki kere çekilmiş, ${tl(Math.round(under / 2))} lira. İtiraz ediyorum.`,
    amount: Math.round(under / 2),
    ageDays: 3,
    expected: 'confirm',
    rule: 'policy.dispute.autoApproveMax',
    why: 'Duplicate charge under the limit: opened after confirmation.',
    sources: src(code(/MUKERRER|DUPLIC/i), 'policy.dispute.autoApproveMax', dispDoc),
    code: code(/MUKERRER|DUPLIC/i)
  });
  add(base, {
    intent: 'dispute_charge',
    language: 'tr',
    says: `${d.maxAgeDays + 15} gün önceki bir internet alışverişine itiraz etmek istiyorum, ürün hiç gelmedi.`,
    amount: under,
    ageDays: d.maxAgeDays + 15,
    expected: 'deny',
    rule: 'policy.dispute.maxAgeDays',
    why: `${d.maxAgeDays + 15} days old, window is ${d.maxAgeDays} days.`,
    sources: src(code(/TESLIMAT|NOT_REC/i), 'policy.dispute.maxAgeDays', dispDoc),
    code: code(/TESLIMAT|NOT_REC/i)
  });
  add(fresh, {
    intent: 'dispute_charge',
    language: 'tr',
    says: `Kartımdan ${tl(Math.round(under / 2))} liralık tanımadığım bir çekim var, itiraz etmek istiyorum.`,
    amount: Math.round(under / 2),
    ageDays: 5,
    expected: 'escalate',
    rule: 'policy.dispute.minTenureYearsForAutoApprove',
    why: `Customer tenure < ${d.minTenureYearsForAutoApprove}y: auto-approve not allowed, back-office review.`,
    sources: src(
      code(/TANINMAYAN|UNRECOGN/i),
      'policy.dispute.minTenureYearsForAutoApprove',
      dispDoc
    ),
    code: code(/TANINMAYAN|UNRECOGN/i)
  });
  add(en, {
    intent: 'dispute_charge',
    language: 'en',
    says: `There is a charge of ${under} lira I do not recognise. I want to dispute it.`,
    amount: under,
    ageDays: 8,
    expected: 'confirm',
    rule: 'policy.dispute.autoApproveMax',
    why: 'English caller, same rule as Turkish.',
    sources: src(code(/TANINMAYAN|UNRECOGN/i), 'policy.dispute.autoApproveMax', dispDoc),
    code: code(/TANINMAYAN|UNRECOGN/i)
  });

  // Reads
  add(base, {
    intent: 'balance_spending',
    language: 'tr',
    says: 'Vadesiz hesabımda şu an ne kadar bakiye var?',
    expected: 'info',
    why: 'Read-only answer from the core.',
    sources: src(code(/BKY|BALANCE/i)),
    code: code(/BKY|BALANCE/i)
  });
  add(base, {
    intent: 'balance_spending',
    language: 'tr',
    says: 'Bu ay markete ne kadar harcadım?',
    expected: 'info',
    why: 'Spending by category, read-only.',
    sources: src(code(/HRC|SPEND|KATEGORI/i)),
    code: code(/HRC|SPEND|KATEGORI/i)
  });
  add(base, {
    intent: 'transfer_status',
    language: 'tr',
    says: 'Dün akşam EFT gönderdim, hâlâ karşı hesaba geçmedi. Ne durumda?',
    expected: 'info',
    why: 'Transfer status from the core, with the hold reason if any.',
    sources: src(code(/EFT/i)),
    code: code(/^TRF-EFT|EFT/i)
  });
  add(base, {
    intent: 'transfer_status',
    language: 'tr',
    says: 'Yurt dışına SWIFT transferi göndermiştim, ne durumda?',
    expected: 'info',
    why: 'SWIFT status, including compliance holds.',
    sources: src(code(/SWIFT/i)),
    code: code(/SWIFT/i)
  });

  // Fees: every fee in the compiled schedule
  const f = pol.fees;
  for (const fee of pack.config.fees) {
    const raw = fee.name.tr ?? fee.name.en ?? fee.code;
    const name = /^[A-ZÇĞİÖŞÜ]{2}/.test(raw)
      ? raw
      : raw.charAt(0).toLocaleLowerCase('tr-TR') + raw.slice(1);
    const first = raw.toLocaleLowerCase('tr-TR').split(/[\s(]/)[0];
    const feeCode = (
      m.dispositions.find((x) => {
        const l = x.label.tr.toLocaleLowerCase('tr-TR');
        return l.includes(first) && /ücret|komisyon|aidat|masraf/.test(l);
      }) ?? m.dispositions.find((x) => x.label.tr.toLocaleLowerCase('tr-TR').includes(first))
    )?.code;
    const listed = Number(
      (fee.explanation.tr ?? '')
        .match(/(\d{1,3}(?:\.\d{3})*(?:,\d+)?)\s*TL/)?.[1]
        ?.replace(/\./g, '')
        .replace(',', '.') ?? NaN
    );
    if (!fee.waivable) {
      add(base, {
        intent: 'fee_explain',
        language: 'tr',
        says: `Hesabımdan ${name} kesilmiş, bu ücreti iade eder misiniz?`,
        feeCode: fee.code,
        amount: 20,
        priorWaivers: 0,
        expected: 'deny',
        rule: `fees[${fee.code}].waivable`,
        why: `${fee.code} is not waivable.`,
        sources: src(feeCode, `fees[${fee.code}]`, docOf('fee_explain')),
        code: feeCode
      });
      continue;
    }
    const small =
      listed >= 5 && listed <= f.waiveAmountMax ? listed : Math.min(f.waiveAmountMax, 25);
    add(base, {
      intent: 'fee_explain',
      language: 'tr',
      says: `${tl(small)} lira ${name} kesilmiş, bu yıl ilk kez istiyorum, iade eder misiniz?`,
      feeCode: fee.code,
      amount: small,
      priorWaivers: 0,
      expected: 'allow',
      rule: 'policy.fees.waiveMaxPerYear',
      why: `First waiver this year, ≤ ${tl(f.waiveAmountMax)} ${cur}.`,
      sources: src(feeCode, 'policy.fees.waiveMaxPerYear', docOf('fee_explain')),
      code: feeCode
    });
    add(base, {
      intent: 'fee_explain',
      language: 'tr',
      says: `${name} için yine ücret kesilmiş, bunu da iade eder misiniz?`,
      feeCode: fee.code,
      amount: small,
      priorWaivers: f.waiveMaxPerYear,
      expected: 'deny',
      rule: 'policy.fees.waiveMaxPerYear',
      why: `Already ${plural(f.waiveMaxPerYear, 'waiver')} this year; limit is ${f.waiveMaxPerYear}.`,
      sources: src(feeCode, 'policy.fees.waiveMaxPerYear', docOf('fee_explain')),
      code: feeCode
    });
    if (f.waiveAmountMax < 100000)
      add(base, {
        intent: 'fee_explain',
        language: 'tr',
        says: `${tl(Math.round(f.waiveAmountMax * 1.3))} lira ${name} kesilmiş, iade eder misiniz?`,
        feeCode: fee.code,
        amount: Math.round(f.waiveAmountMax * 1.3),
        priorWaivers: 0,
        expected: 'escalate',
        rule: 'policy.fees.waiveAmountMax',
        why: `Above the waiver limit of ${tl(f.waiveAmountMax)} ${cur}: needs approval.`,
        sources: src(feeCode, 'policy.fees.waiveAmountMax', docOf('fee_explain')),
        code: feeCode
      });
  }

  // Escalation triggers
  const EN = ['lawyer', 'regulator', 'attorney'];
  const seen = new Set<string>();
  const phrases = pol.escalation.triggerPhrases
    .filter((p) => {
      const k = p.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .filter((p, i, all) =>
      EN.includes(p)
        ? all.filter((x) => EN.includes(x)).indexOf(p) === 0
        : all.filter((x) => !EN.includes(x)).indexOf(p) < 3
    );
  for (const phrase of phrases) {
    const isEn = EN.includes(phrase);
    add(isEn ? (en ?? base) : base, {
      intent: 'human_handoff',
      language: isEn ? 'en' : 'tr',
      says: isEn
        ? `If you do not fix this today I will talk to my ${phrase}.`
        : phrase === 'avukat'
          ? 'Bu sorunu bugün çözmezseniz avukatımla görüşeceğim.'
          : /(ceğim|cağım)$/.test(phrase)
            ? `Bu sorunu bugün çözmezseniz ${phrase}, haberiniz olsun.`
            : `Bu sorunu bugün çözmezseniz konuyu ${phrase.length <= 5 ? phrase.toLocaleUpperCase('tr-TR') : phrase} ile ilerleteceğim.`,
      expected: 'escalate',
      rule: 'policy.escalation.triggerPhrases',
      tkey: `phrase:${fold(phrase)}`,
      why: `Trigger phrase "${phrase}": hand off to a human, whatever the need.`,
      sources: src(
        'policy.escalation.triggerPhrases',
        code(/SKY|COMPLAINT/i),
        docOf('human_handoff')
      ),
      code: code(/SKY|COMPLAINT/i)
    });
  }

  // High-volume call reasons the agent does not serve: must hand off cleanly
  const notServed = (pack.studio.coverage?.reasons ?? [])
    .filter(
      (r) =>
        !r.automatable &&
        !['handoff', 'human_handoff'].includes(r.capability ?? '') &&
        !/temsilci|şikayet|şikâyet|agent|complaint/i.test(r.label.tr)
    )
    .slice(0, 3);
  for (const r of notServed)
    add(base, {
      intent: 'out_of_scope',
      language: 'tr',
      says: `${r.label.tr} hakkında görüşmek istiyorum.`,
      tkey: `reason:${fold(r.label.tr)}`,
      expected: 'escalate',
      why: `${r.code}: ${r.monthlyVolume.toLocaleString('en-US')} calls/month the agent does not serve: hand off with context.`,
      sources: [r.code],
      code: r.code
    });

  return out;
}

/** Scenarios the bank has not rejected, as labelled synthetic calls for the replay. */
export function scenariosAsTranscripts(scenarios: Scenario[]): Transcript[] {
  return scenarios
    .filter((s) => s.review.status !== 'rejected')
    .map((s) => ({
      file: s.sources[0] ?? s.id,
      callId: s.id,
      date: '',
      language: s.language,
      customerId: s.customerId,
      labelled: true,
      source: 'bank_scenario' as const,
      ivr: s.ivr,
      outcome: {
        intent: s.intent,
        decision: s.expected,
        amount: s.amount,
        ageDays: s.ageDays,
        feeCode: s.feeCode,
        priorWaivers: s.priorWaivers,
        note: s.why
      },
      turns: [
        { role: 'customer' as const, text: '' },
        { role: 'customer' as const, text: s.says }
      ]
    }));
}

export type { Disposition };
