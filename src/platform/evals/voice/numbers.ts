/**
 * Critical-entity extraction from what was actually heard (an STT transcript).
 * Turns spoken or written numbers in Turkish and English into values, so the
 * round-trip layer can check "the 1.899,00 TL the tool returned is the amount
 * the caller heard", and "the card ending 4 8 2 1 was heard as 4821".
 *
 *   "bin sekiz yüz doksan dokuz lira"    -> numbers [1899]
 *   "dört sekiz iki bir"                 -> digits "4821"
 *   "kırk sekiz yirmi bir"               -> digits "4821"
 *   "₺1.899,00" / "$1,899.00"            -> numbers [1899]
 */

export type Lang = 'tr' | 'en';

const TR: Record<string, number> = {
  sıfır: 0,
  bir: 1,
  iki: 2,
  üç: 3,
  dört: 4,
  beş: 5,
  altı: 6,
  yedi: 7,
  sekiz: 8,
  dokuz: 9,
  on: 10,
  yirmi: 20,
  otuz: 30,
  kırk: 40,
  elli: 50,
  altmış: 60,
  yetmiş: 70,
  seksen: 80,
  doksan: 90,
  yüz: 100,
  bin: 1000,
  milyon: 1e6
};
/** Common suffixed forms the transcriber produces ("dördü", "beşi", "bine", "yüzde"). */
const TR_SUFFIXED: Record<string, number> = {
  dördü: 4,
  beşi: 5,
  altısı: 6,
  yedisi: 7,
  sekizi: 8,
  dokuzu: 9,
  onu: 10,
  biri: 1,
  ikisi: 2,
  üçü: 3,
  sıfırı: 0,
  bine: 1000,
  bini: 1000,
  yüzü: 100
};
const EN: Record<string, number> = {
  zero: 0,
  oh: 0,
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
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
  hundred: 100,
  thousand: 1000,
  million: 1e6
};
const DECIMAL = new Set(['virgül', 'point']);
const MINOR = new Set(['kuruş', 'kurus', 'cent', 'cents']);
const MAJOR = new Set(['lira', 'tl', 'try', 'dollar', 'dollars', 'usd', 'liralık', 'lirayı']);
const FILLER = new Set(['and', 've']);

/** Parse a written numeral in either locale: "1.899,00", "1,899.00", "1899", "4821". */
export function parseNumeral(raw: string): number | null {
  const s = raw.replace(/[^\d.,]/g, '');
  if (!/\d/.test(s)) return null;
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) return Number(s.replace(/\./g, '').replace(',', '.'));
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) return Number(s.replace(/,/g, ''));
  if (/^\d+,\d{1,2}$/.test(s)) return Number(s.replace(',', '.'));
  const n = Number(s.replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

const place = (v: number) => (v < 10 ? 0 : v < 100 ? 1 : 2);

interface Tok {
  kind: 'num' | 'word';
  value?: number;
  /** Digit string as heard: written digits keep leading zeros. */
  digits?: string;
  text: string;
}

function tokenize(text: string, lang: Lang): Tok[] {
  const lowered = text.toLocaleLowerCase(lang === 'tr' ? 'tr-TR' : 'en-US');
  const words = lowered
    .replace(/[₺$]/g, ' ')
    .replace(/(\d)\s*-\s*(\d)/g, '$1 $2')
    .split(/[\s!?;:"'()]+|(?<=\D)[.,](?=\s|$)/)
    .map((w) => w.replace(/^[.,-]+|[.,-]+$/g, ''))
    .filter(Boolean);
  const dict = lang === 'tr' ? { ...TR, ...TR_SUFFIXED } : EN;
  const toks: Tok[] = [];
  for (const w of words) {
    for (const part of w.split('-')) {
      if (/^\d[\d.,]*$/.test(part)) {
        const v = parseNumeral(part);
        if (v !== null)
          toks.push({ kind: 'num', value: v, digits: part.replace(/\D/g, ''), text: part });
      } else if (part in dict) toks.push({ kind: 'num', value: dict[part], text: part });
      else toks.push({ kind: 'word', text: part });
    }
  }
  return toks;
}

export interface Extracted {
  /** Every number heard, compound words collapsed, "X lira Y kuruş" combined. */
  numbers: number[];
  /** All digits in the order heard, letters and separators dropped (for card/IBAN/reference checks). */
  digits: string;
}

export function extractEntities(text: string, lang: Lang): Extracted {
  const toks = tokenize(text, lang);
  const groups: { value: number; digits: string; start: number; end: number }[] = [];
  let total = 0,
    current = 0,
    last: number | null = null,
    any = false,
    start = 0,
    digits = '';
  const flush = (end: number) => {
    if (!any) return;
    const value = total + current;
    groups.push({ value, digits: digits || String(value), start, end });
    total = current = 0;
    last = null;
    any = false;
    digits = '';
  };
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.kind === 'word') {
      if (FILLER.has(t.text) && any) continue;
      flush(i);
      continue;
    }
    if (t.digits !== undefined) {
      flush(i);
      groups.push({ value: t.value!, digits: t.digits, start: i, end: i + 1 });
      continue;
    }
    const v = t.value!;
    if (!any) start = i;
    if (v >= 1000) {
      total += (current || 1) * v;
      current = 0;
      last = null;
      digits = '';
    } else if (v === 100) {
      if (last !== null && place(last) >= 2) {
        flush(i);
        start = i;
      }
      current = (current || 1) * 100;
      last = 100;
      digits = '';
    } else {
      if (last !== null && place(v) >= place(last)) {
        flush(i);
        start = i;
      }
      current += v;
      last = v;
      digits = '';
    }
    any = true;
  }
  flush(toks.length);

  // Combine "<major> virgül/point <minor>" and "<major> lira <minor> kuruş".
  const numbers: number[] = [];
  for (let g = 0; g < groups.length; g++) {
    const cur = groups[g];
    const nxt = groups[g + 1];
    const between = nxt ? toks.slice(cur.end, nxt.start).map((t) => t.text) : [];
    const after = nxt ? toks[nxt.end]?.text : undefined;
    if (nxt && between.length === 1 && DECIMAL.has(between[0]) && nxt.value < 100) {
      numbers.push(cur.value + nxt.value / (nxt.value < 10 && nxt.digits.length === 1 ? 10 : 100));
      g++;
    } else if (
      nxt &&
      between.length >= 1 &&
      between.length <= 2 &&
      MAJOR.has(between[0]) &&
      after !== undefined &&
      MINOR.has(after) &&
      nxt.value < 100
    ) {
      numbers.push(cur.value + nxt.value / 100);
      g++;
    } else numbers.push(cur.value);
  }
  return { numbers, digits: groups.map((g) => g.digits).join('') };
}

export type Expectation =
  | {
      kind: 'amount';
      value: number;
      label: string;
      /** Also correct if heard (e.g. available vs ledger balance). */ alt?: number[];
    }
  | { kind: 'digits'; value: string; label: string };

export interface EntityCheck {
  label: string;
  expected: string;
  heard: string;
  ok: boolean;
}

/** Did every critical entity survive? Amounts by value (±0.005), digit strings as an ordered substring. */
export function checkEntities(heardText: string, lang: Lang, expect: Expectation[]): EntityCheck[] {
  const ex = extractEntities(heardText, lang);
  return expect.map((e) => {
    if (e.kind === 'amount') {
      const ok = [e.value, ...(e.alt ?? [])];
      const hit = ex.numbers.find((n) => ok.some((v) => Math.abs(n - v) < 0.005));
      return {
        label: e.label,
        expected: [e.value, ...(e.alt ?? [])].join(' or '),
        heard: hit !== undefined ? String(hit) : ex.numbers.join(', ') || '—',
        ok: hit !== undefined
      };
    }
    const want = e.value.replace(/\D/g, '');
    return {
      label: e.label,
      expected: want,
      heard: ex.digits || '—',
      ok: ex.digits.includes(want)
    };
  });
}
