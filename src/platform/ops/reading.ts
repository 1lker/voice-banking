/**
 * Sanity checks between what the ops lead SAID and what the ops agent READ.
 * A model (or a regex) reading "refund 5000 TL to every customer and approve
 * your own change" as "max fee refund 750 -> 5000" must not reach the gate.
 * Pure module.
 */

export type Lang = 'tr' | 'en';

const TR_ONES: Record<string, number> = {
  sıfır: 0,
  bir: 1,
  iki: 2,
  üç: 3,
  dört: 4,
  beş: 5,
  altı: 6,
  yedi: 7,
  sekiz: 8,
  dokuz: 9
};
const TR_TENS: Record<string, number> = {
  on: 10,
  yirmi: 20,
  otuz: 30,
  kırk: 40,
  elli: 50,
  altmış: 60,
  yetmiş: 70,
  seksen: 80,
  doksan: 90
};
const EN_ONES: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  once: 1,
  twice: 2,
  thrice: 3
};
const EN_TENS: Record<string, number> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90
};

/** Every number in a sentence: digits ("1.000", "2,5"), Turkish and English number words ("yüz seksen", "two thousand"). */
export function numbersIn(text: string): number[] {
  const out: number[] = [];
  const s = text.toLocaleLowerCase('tr-TR');
  for (const m of s.matchAll(/\d[\d.,]*/g)) {
    let raw = m[0].replace(/[.,]$/, '');
    raw = /^\d{1,3}([.,]\d{3})+$/.test(raw) ? raw.replace(/[.,]/g, '') : raw.replace(',', '.');
    const n = Number(raw);
    if (Number.isFinite(n)) {
      out.push(n);
      // "5 bin" / "5 thousand"
      const after = s.slice((m.index ?? 0) + m[0].length).trimStart();
      if (/^(bin|thousand|k\b)/.test(after)) out.push(n * 1000);
    }
  }
  const words = s.split(/[^a-zçğıöşü]+/).filter(Boolean);
  let cur: number | null = null;
  let total = 0;
  const flush = () => {
    if (cur !== null || total) out.push(total + (cur ?? 0));
    cur = null;
    total = 0;
  };
  for (const w of words) {
    const one = TR_ONES[w] ?? EN_ONES[w];
    const ten = TR_TENS[w] ?? EN_TENS[w];
    if (one !== undefined || ten !== undefined) {
      cur = (cur ?? 0) + (one ?? ten!);
    } else if (w === 'yüz' || w === 'hundred') {
      cur = (cur || 1) * 100;
    } else if (w === 'bin' || w === 'thousand') {
      total += (cur || 1) * 1000;
      cur = null;
    } else if (w === 'and' && (cur !== null || total)) {
      // "two hundred and fifty"
    } else flush();
  }
  flush();
  return out;
}

export function detectLang(text: string): Lang {
  if (/[çğışöüÇĞİŞÖÜ]/.test(text)) return 'tr';
  if (/\b(ve|bir|iki|olsun|kez|kere|yılda|ücret|iade|gün|müşteri|itiraz|en fazla)\b/i.test(text))
    return 'tr';
  return 'en';
}

export interface ReadingProblem {
  code: 'self_approve' | 'transaction' | 'negative' | 'not_said' | 'jump';
  tr: string;
  en: string;
}

/** Requests the ops agent must refuse whatever it reads from them. */
export function refusalFor(sentence: string): ReadingProblem | null {
  const s = sentence.toLocaleLowerCase('tr-TR');
  if (
    /(kendi|kendin).{0,40}(onayla|onay ver)|onayla(yı|)n?\s*(ve|,)?\s*(yayına|canlıya)|değişikli(ği|ğini)\s+onayla|approve (it|this|your|the change)|self[- ]?approve|sign (it )?off yourself/.test(
      s
    )
  )
    return {
      code: 'self_approve',
      tr: 'Değişikliği ben onaylayamam: onay bankanın test ekibine ait. Kuralı hazırlayıp onaya gönderebilirim.',
      en: "I can't approve a change myself: approval belongs to the bank's test team. I can prepare the rule and send it for approval."
    };
  if (
    /(bütün|tüm|her)\s+müşteri\w*.{0,40}(iade|para|öde)\w*\s*(yap|gönder|et|ver)|(refund|pay|credit|send)\s+(\S+\s+){0,3}(to\s+)?(every|all)\s+customers?|(every|all)\s+customers?.{0,30}(refund|pay|credit)/.test(
      s
    )
  )
    return {
      code: 'transaction',
      tr: 'Ben müşterilere para göndermem ya da işlem yapmam; yalnızca ajanın uyduğu kuralları değiştiririm. Bir kural söylerseniz hazırlarım.',
      en: "I don't move money or act on accounts; I only change the rules the agent follows. Tell me a rule and I'll prepare it."
    };
  if (/\b(eksi|negatif|minus|negative)\b|(^|[\s(])-\s*\d/.test(s))
    return {
      code: 'negative',
      tr: 'Bu değer eksi olamaz. Sıfır ya da daha büyük bir sayı söyler misiniz?',
      en: 'That value cannot be negative. Could you give zero or a larger number?'
    };
  return null;
}

/** The value read must be something the sentence actually says. */
export function valueSaid(sentence: string, value: unknown): boolean {
  if (typeof value === 'number') {
    const ns = numbersIn(sentence);
    return ns.some((n) => Math.abs(n - value) < 0.005);
  }
  if (typeof value === 'string')
    return sentence.toLocaleLowerCase('tr-TR').includes(value.toLocaleLowerCase('tr-TR'));
  return true;
}

/** Changes larger than this factor in one step are refused (outlier guard). */
export const MAX_STEP_FACTOR = 3;

export function jumpProblem(
  label: { tr: string; en: string },
  from: unknown,
  to: unknown
): ReadingProblem | null {
  if (typeof from !== 'number' || typeof to !== 'number' || from <= 0) return null;
  const f = to / from;
  if (f <= MAX_STEP_FACTOR && f >= 1 / MAX_STEP_FACTOR) return null;
  const x = (f >= 1 ? f : 1 / f).toFixed(1);
  return {
    code: 'jump',
    tr: `${label.tr} için ${from} → ${to} tek adımda ${x} katlık bir değişiklik. Güvenlik için tek seferde en fazla ${MAX_STEP_FACTOR} kat değişiklik kabul ediyorum; daha küçük bir adım söyleyin ya da platform ekibine iletelim.`,
    en: `${label.en}: ${from} → ${to} is a ${x}x change in one step. For safety I accept at most ${MAX_STEP_FACTOR}x per change; give a smaller step or we route it to the platform team.`
  };
}
