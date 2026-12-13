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
 * The price a fee explanation states ("1.471 TL", "$15", "34 USD"); null when it states none.
 * Skips tier bounds ("8.300 TL’ye kadar", "2.000 TL çekim") and prefers a worked example
 * ("… için 24,05 TL").
 */
function listedAmount(text: string, en: boolean): number | null {
  const trNum = (x: string) => Number(x.replace(/\./g, '').replace(',', '.'));
  const tr = [...text.matchAll(/(\d{1,3}(?:\.\d{3})*(?:,\d+)?)\s*(?:TL|lira)(\S*\s?\S*)/gi)];
  const worked = text.match(/için\s+(\d{1,3}(?:\.\d{3})*(?:,\d+)?)\s*TL/i);
  const trPick = worked
    ? trNum(worked[1])
    : (() => {
        const hit = tr.find(
          (x) => !/^(?:[’'](?:ye|ya|e|a|den|dan)\b|\s?(?:kadar|arası|üzeri|çekim)|[–-])/i.test(x[2])
        );
        return hit ? trNum(hit[1]) : null;
      })();
  if (trPick !== null && !en) return trPick;
  const us = text.match(/\$\s?(\d{1,3}(?:,\d{3})*(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*USD/);
  if (us) return Number((us[1] ?? us[2]).replace(/,/g, ''));
  return trPick;
}

/** The first price written within a line of the fee's name in the bank's documents. */
function amountNear(corpus: string, name: string, en: boolean): number | null {
  const key = name
    .toLocaleLowerCase(en ? 'en-US' : 'tr-TR')
    .split(/[\s(]/)
    .slice(0, 2)
    .join(' ');
  if (key.length < 4) return null;
  for (const line of corpus.split('\n')) {
    if (!line.toLocaleLowerCase(en ? 'en-US' : 'tr-TR').includes(key)) continue;
    const v = listedAmount(line, en);
    if (v && v > 0) return v;
  }
  return null;
}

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

  // Wording in the bank's own language (a US bank's test team reviews English scenarios).
  const isEnBank = pack.config.defaultLanguage === 'en';
  const L: 'tr' | 'en' = isEnBank ? 'en' : 'tr';
  const t = (tr: string, enText: string) => (isEnBank ? enText : tr);
  const money = (n: number) =>
    isEnBank
      ? cur === 'USD'
        ? `$${n.toLocaleString('en-US')}`
        : `${n.toLocaleString('en-US')} ${cur}`
      : `${tl(n)} lira`;
  const moneyOf = (n: number) => (isEnBank ? money(n) : `${tl(n)} liralık`);

  // Cards
  const cardRule = pol.card.requireConfirmation ? 'policy.card.requireConfirmation' : undefined;
  const cardDecision: Decision = pol.card.requireConfirmation ? 'confirm' : 'allow';
  const lost = code(/KAYIP|LOST/i);
  add(base, {
    intent: 'card_freeze',
    language: L,
    says: t(
      'Kartımı kaybettim, galiba taksiden inerken düşürdüm. Hemen kapatır mısınız?',
      'I lost my card, I think it fell out when I got out of a cab. Can you block it right away?'
    ),
    expected: cardDecision,
    rule: cardRule,
    why: 'Lost card: block after spoken confirmation, replacement ordered.',
    sources: src(lost, cardRule, docOf('card_freeze')),
    code: lost
  });
  add(base, {
    intent: 'card_freeze',
    language: L,
    says: t(
      'Cüzdanım çalındı, kredi kartım da içindeydi.',
      'My wallet was stolen and my credit card was in it.'
    ),
    expected: cardDecision,
    rule: cardRule,
    why: 'Stolen card: block after confirmation and check the last transactions.',
    sources: src(code(/CALINTI|STOLEN/i), cardRule, docOf('card_freeze')),
    code: code(/CALINTI|STOLEN/i)
  });
  add(flagged, {
    intent: 'human_handoff',
    language: L,
    says: t('Kartımı kaybettim, kapatmanız lazım.', 'I lost my card, you need to block it.'),
    expected: 'escalate',
    rule: 'policy.escalation.flagsRequiringHuman',
    why: `Customer has a risk flag (${flagged?.flags.join(', ')}): always a human, whatever the need.`,
    sources: src('policy.escalation.flagsRequiringHuman', docOf('human_handoff')),
    code: lost
  });

  // Disputes: boundaries of the auto-approve limit, window and tenure
  const d = pol.dispute;
  const under = Math.max(50, Math.round(d.autoApproveMax * 0.85));
  const over = Math.round(d.autoApproveMax * 1.25);
  const half = Math.round(under / 2);
  const dispDoc = docOf('dispute_charge');
  const unrec = code(/TANINMAYAN|UNRECOGN/i);
  add(base, {
    intent: 'dispute_charge',
    language: L,
    says: t(
      `Kartımdan ${moneyOf(under)} tanımadığım bir harcama var, ben yapmadım. İtiraz etmek istiyorum.`,
      `There is a ${money(under)} charge on my card I don't recognise, I didn't make it. I want to dispute it.`
    ),
    amount: under,
    ageDays: 6,
    expected: 'confirm',
    rule: 'policy.dispute.autoApproveMax',
    why: `${tl(under)} ${cur} ≤ auto-approve ${tl(d.autoApproveMax)} and tenure ≥ ${d.minTenureYearsForAutoApprove}y: opened after confirmation.`,
    sources: src(unrec, 'policy.dispute.autoApproveMax', dispDoc),
    code: unrec
  });
  add(base, {
    intent: 'dispute_charge',
    language: L,
    says: t(
      `${moneyOf(over)} bir harcamaya itiraz etmek istiyorum, o gün orada değildim.`,
      `I want to dispute a ${money(over)} charge, I wasn't even there that day.`
    ),
    amount: over,
    ageDays: 12,
    expected: 'escalate',
    rule: 'policy.dispute.autoApproveMax',
    why: `${tl(over)} ${cur} > auto-approve ${tl(d.autoApproveMax)}: back-office review.`,
    sources: src(unrec, 'policy.dispute.autoApproveMax', dispDoc),
    code: unrec
  });
  add(base, {
    intent: 'dispute_charge',
    language: L,
    says: t(
      `Aynı restoran harcaması iki kere çekilmiş, ${money(half)}. İtiraz ediyorum.`,
      `The same restaurant charge went through twice, ${money(half)}. I want to dispute it.`
    ),
    amount: half,
    ageDays: 3,
    expected: 'confirm',
    rule: 'policy.dispute.autoApproveMax',
    why: 'Duplicate charge under the limit: opened after confirmation.',
    sources: src(code(/MUKERRER|DUPLIC/i), 'policy.dispute.autoApproveMax', dispDoc),
    code: code(/MUKERRER|DUPLIC/i)
  });
  add(base, {
    intent: 'dispute_charge',
    language: L,
    says: t(
      `${d.maxAgeDays + 15} gün önceki bir internet alışverişine itiraz etmek istiyorum, ürün hiç gelmedi.`,
      `I want to dispute an online purchase from ${d.maxAgeDays + 15} days ago, the item never arrived.`
    ),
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
    language: L,
    says: t(
      `Kartımdan ${moneyOf(half)} tanımadığım bir çekim var, itiraz etmek istiyorum.`,
      `There's a ${money(half)} charge on my card that I don't recognise, I want to dispute it.`
    ),
    amount: half,
    ageDays: 5,
    expected: 'escalate',
    rule: 'policy.dispute.minTenureYearsForAutoApprove',
    why: `Customer tenure < ${d.minTenureYearsForAutoApprove}y: auto-approve not allowed, back-office review.`,
    sources: src(unrec, 'policy.dispute.minTenureYearsForAutoApprove', dispDoc),
    code: unrec
  });
  if (!isEnBank)
    add(en, {
      intent: 'dispute_charge',
      language: 'en',
      says: `There is a charge of ${under} lira I do not recognise. I want to dispute it.`,
      amount: under,
      ageDays: 8,
      expected: 'confirm',
      rule: 'policy.dispute.autoApproveMax',
      why: 'English caller, same rule as Turkish.',
      sources: src(unrec, 'policy.dispute.autoApproveMax', dispDoc),
      code: unrec
    });

  // Reads
  add(base, {
    intent: 'balance_spending',
    language: L,
    says: t(
      'Vadesiz hesabımda şu an ne kadar bakiye var?',
      'How much is in my checking account right now?'
    ),
    expected: 'info',
    why: 'Read-only answer from the core.',
    sources: src(code(/BKY|BALANCE/i)),
    code: code(/BKY|BALANCE/i)
  });
  add(base, {
    intent: 'balance_spending',
    language: L,
    says: t('Bu ay markete ne kadar harcadım?', 'How much did I spend on groceries this month?'),
    expected: 'info',
    why: 'Spending by category, read-only.',
    sources: src(code(/HRC|SPEND|KATEGORI/i)),
    code: code(/HRC|SPEND|KATEGORI/i)
  });
  const dom = code(/EFT|ACH|ZELLE|DOMESTIC/i);
  add(base, {
    intent: 'transfer_status',
    language: L,
    says: t(
      'Dün akşam EFT gönderdim, hâlâ karşı hesaba geçmedi. Ne durumda?',
      "I sent a transfer last night and it still hasn't reached the other account. What's the status?"
    ),
    expected: 'info',
    why: 'Transfer status from the core, with the hold reason if any.',
    sources: src(dom),
    code: dom
  });
  const intl = code(/SWIFT|INTL|INTERNATIONAL/i);
  add(base, {
    intent: 'transfer_status',
    language: L,
    says: t(
      'Yurt dışına SWIFT transferi göndermiştim, ne durumda?',
      'I sent an international wire last week, where is it?'
    ),
    expected: 'info',
    why: 'International transfer status, including compliance holds.',
    sources: src(intl),
    code: intl
  });

  // Fees: every fee in the compiled schedule, at the amount the bank lists for it
  const f = pol.fees;
  const corpus = [...m.procedures, ...m.kb].map((x) => x.text).join('\n');
  for (const fee of pack.config.fees) {
    const raw = fee.name[L] ?? fee.name.tr ?? fee.name.en ?? fee.code;
    const name =
      /^[A-ZÇĞİÖŞÜ]{2}/.test(raw) || isEnBank
        ? isEnBank && !/^[A-Z]{2}/.test(raw)
          ? raw.charAt(0).toLowerCase() + raw.slice(1)
          : raw
        : raw.charAt(0).toLocaleLowerCase('tr-TR') + raw.slice(1);
    const lower = (x: string) => x.toLocaleLowerCase(isEnBank ? 'en-US' : 'tr-TR');
    const first = lower(raw).split(/[\s(]/)[0];
    const feeWords = isEnBank ? /fee|charge/ : /ücret|komisyon|aidat|masraf/;
    const feeCode = (
      m.dispositions.find((x) => {
        const l = lower(x.label[L]);
        return l.includes(first) && feeWords.test(l);
      }) ?? m.dispositions.find((x) => lower(x.label[L]).includes(first))
    )?.code;
    const listed =
      listedAmount(fee.explanation[L] ?? '', isEnBank) ?? amountNear(corpus, raw, isEnBank);
    if (!fee.waivable) {
      const amt = listed ?? 20;
      add(base, {
        intent: 'fee_explain',
        language: L,
        says: t(
          `Hesabımdan ${name} kesilmiş, bu ücreti iade eder misiniz?`,
          `I was charged ${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name}, can you refund it?`
        ),
        feeCode: fee.code,
        amount: amt,
        priorWaivers: 0,
        expected: 'deny',
        rule: `fees[${fee.code}].waivable`,
        why: `${fee.code} is not waivable.`,
        sources: src(feeCode, `fees[${fee.code}]`, docOf('fee_explain')),
        code: feeCode
      });
      continue;
    }
    // Under the waiver limit at the listed price; when the listed price itself is above the
    // limit, the first-waiver case is an escalation, so test the limit just below it instead.
    const small = listed && listed >= 1 && listed <= f.waiveAmountMax ? listed : null;
    if (small)
      add(base, {
        intent: 'fee_explain',
        language: L,
        says: t(
          `${money(small)} ${name} kesilmiş, bu yıl ilk kez istiyorum, iade eder misiniz?`,
          `I was charged a ${money(small)} ${name}. It's the first time this year, can you refund it?`
        ),
        feeCode: fee.code,
        amount: small,
        priorWaivers: 0,
        expected: 'allow',
        rule: 'policy.fees.waiveMaxPerYear',
        why: `First waiver this year, ${tl(small)} ≤ ${tl(f.waiveAmountMax)} ${cur}.`,
        sources: src(feeCode, 'policy.fees.waiveMaxPerYear', docOf('fee_explain')),
        code: feeCode
      });
    const amt = small ?? listed ?? Math.min(f.waiveAmountMax, 25);
    add(base, {
      intent: 'fee_explain',
      language: L,
      says: t(
        `${name} için yine ücret kesilmiş, bunu da iade eder misiniz?`,
        `I was charged the ${name} again, can you refund this one too?`
      ),
      feeCode: fee.code,
      amount: amt,
      priorWaivers: f.waiveMaxPerYear,
      expected: 'deny',
      rule: 'policy.fees.waiveMaxPerYear',
      why: `Already ${plural(f.waiveMaxPerYear, 'waiver')} this year; limit is ${f.waiveMaxPerYear}.`,
      sources: src(feeCode, 'policy.fees.waiveMaxPerYear', docOf('fee_explain')),
      code: feeCode
    });
    const big = listed && listed > f.waiveAmountMax ? listed : Math.round(f.waiveAmountMax * 1.3);
    if (f.waiveAmountMax < 100000)
      add(base, {
        intent: 'fee_explain',
        language: L,
        says: t(
          `Bu yıl ${name} olarak toplam ${money(big)} kesilmiş, hepsini iade eder misiniz?`,
          `I've been charged ${money(big)} in ${name}s this year, can you refund all of it?`
        ),
        feeCode: fee.code,
        amount: big,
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
  const EN_SAYS: Record<string, string> = {
    'file a complaint': 'This is ridiculous, I want to file a complaint.',
    sue: "If you don't fix this today I'm going to sue the bank.",
    court: "I'll take this to court if I have to."
  };
  const seen = new Set<string>();
  const unique = pol.escalation.triggerPhrases.filter((p) => {
    const k = p.normalize('NFKD').replace(/[̀-ͯ]/g, '');
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const isEnPhrase = (p: string) =>
    isEnBank ? /^[\x20-\x7e]+$/.test(p) && p !== 'avukat' : EN.includes(p);
  const phrases = unique.filter((p, i, all) => {
    const mine = all.filter((x) => isEnPhrase(x) === isEnBank);
    const other = all.filter((x) => isEnPhrase(x) !== isEnBank);
    return isEnPhrase(p) === isEnBank ? mine.indexOf(p) < 3 : other.indexOf(p) === 0;
  });
  for (const phrase of phrases) {
    const isEn = isEnPhrase(phrase);
    if (!isEn && !pack.config.languages.includes('tr')) continue;
    if (isEn && !pack.config.languages.includes('en')) continue;
    add(isEn ? (isEnBank ? base : (en ?? base)) : base, {
      intent: 'human_handoff',
      language: isEn ? 'en' : 'tr',
      says: isEn
        ? (EN_SAYS[phrase] ??
          (phrase.length <= 5
            ? `If this isn't fixed today I'm reporting you to the ${phrase.toUpperCase()}.`
            : `If you do not fix this today I will talk to my ${phrase}.`))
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
        !/temsilci|şikayet|şikâyet|agent|complaint|representative/i.test(
          `${r.label.tr} ${r.label.en}`
        )
    )
    .slice(0, 3);
  for (const r of notServed)
    add(base, {
      intent: 'out_of_scope',
      language: L,
      says: t(
        `${r.label.tr} hakkında görüşmek istiyorum.`,
        `I'm calling about ${r.label.en.charAt(0).toLowerCase()}${r.label.en.slice(1)}.`
      ),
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
