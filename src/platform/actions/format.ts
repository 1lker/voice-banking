import type { Lang, Money } from '../domain/types';

export function fmtMoney(m: Money, lang: Lang) {
  return new Intl.NumberFormat(lang === 'tr' ? 'tr-TR' : 'en-US', {
    style: 'currency',
    currency: m.currency
  }).format(m.amount);
}

/** "TR32 0010..." -> "T R 3 2 ..." style digit read-back for TTS. */
export function spellDigits(s: string) {
  return s.replace(/\s|\//g, '').split('').join(' ');
}

const DIGITS: Record<Lang, string[]> = {
  tr: ['sıfır', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz'],
  en: ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']
};

/**
 * Digits as words for a line the voice model must say verbatim: "9031" -> "dokuz, sıfır, üç, bir".
 * A speech model handed "9 0 3 1" still renders the digits itself and can swap them; words it just reads.
 */
export function sayDigits(s: string, lang: Lang) {
  return s
    .replace(/\D/g, '')
    .split('')
    .map((d) => DIGITS[lang][Number(d)])
    .join(', ');
}

export function t(lang: Lang, tr: string, en: string) {
  return lang === 'tr' ? tr : en;
}

/** Bank-local time zone, so spoken days and weekdays match what the customer sees. */
export function bankTimeZone(country: 'TR' | 'US') {
  return country === 'TR' ? 'Europe/Istanbul' : 'America/New_York';
}

/**
 * A timestamp the agent can say as-is: "Monday, December 14, around 12:00 PM" /
 * "14 Aralık Pazartesi, saat 12:00 civarı". The model must not work out weekdays itself.
 */
export function spokenWhen(iso: string | undefined, lang: Lang, timeZone: string) {
  if (!iso) return undefined;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return undefined;
  const loc = lang === 'tr' ? 'tr-TR' : 'en-US';
  const day = new Intl.DateTimeFormat(loc, {
    timeZone,
    weekday: 'long',
    month: 'long',
    day: 'numeric'
  }).format(d);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(d);
  const h = Number(parts.find((x) => x.type === 'hour')?.value ?? 0);
  const m = Number(parts.find((x) => x.type === 'minute')?.value ?? 0);
  // Said the way people say it: "saat on üç" (not "on üç sıfır sıfır"), "1 PM", "1:30 PM".
  const time =
    lang === 'tr'
      ? m
        ? `${h}.${String(m).padStart(2, '0')}`
        : `${h}`
      : `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}`;
  return lang === 'tr' ? `${day}, saat ${time} civarı` : `${day}, around ${time}`;
}

/** A calendar day the agent can say as-is: "15 Aralık Salı" / "Tuesday, December 15". */
export function spokenDay(isoDate: string | undefined, lang: Lang, timeZone: string) {
  if (!isoDate) return undefined;
  const d = new Date(isoDate.length === 10 ? `${isoDate}T12:00:00Z` : isoDate);
  if (Number.isNaN(d.getTime())) return undefined;
  return new Intl.DateTimeFormat(lang === 'tr' ? 'tr-TR' : 'en-US', {
    timeZone,
    weekday: 'long',
    month: 'long',
    day: 'numeric'
  }).format(d);
}

/**
 * A card-statement descriptor as a person would say it:
 * "SQ *STREAMPLUS 8885551212" -> "Streamplus", "WHOLE FOODS MKT #10234" -> "Whole Foods Mkt",
 * "$34.00 OVERDRAFT FEE" stays readable as "Overdraft Fee". Never reads phone or store numbers.
 */
export function spokenMerchant(raw: string, lang: Lang = 'en') {
  void lang; // brand names keep Latin casing in both languages (no dotless ı: "Digitalsrv", not "Dıgıtalsrv")
  const facilitated = raw.includes('*');
  let s = facilitated ? raw.slice(raw.lastIndexOf('*') + 1) : raw;
  s = s
    .replace(/#\s*\d+/g, ' ')
    .replace(/[$€₺]?\d[\d.,]*\s*(TL|TRY|USD)?/g, (m) => (/^\d{1,3}$/.test(m.trim()) ? m : ' '))
    .replace(/[_*#|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  // "GLBL*DIGITALSRV IST": a trailing 2-3 letter city/country code after a facilitator prefix is noise.
  if (facilitated) s = s.replace(/\s+[A-Z]{2,3}$/, '');
  const lower = (w: string) => w.replace(/İ/g, 'i').replace(/I/g, 'i').toLowerCase();
  s = s
    .split(' ')
    .map((w) =>
      w.length > 1 && w === w.toUpperCase() && /[A-ZÇĞİÖŞÜ]/.test(w) ? w[0] + lower(w.slice(1)) : w
    )
    .join(' ');
  return s || raw;
}

/**
 * "birinci / ilki / ikincisi / sonuncu", "the first one / second / last": which item of a list the
 * customer means, zero-based (-1 = last). Only the customer's latest utterance counts, so an
 * ordinal from an earlier topic never leaks into this one.
 */
export function ordinalSaid(utterances: string[]): number | undefined {
  const u = (utterances.at(-1) ?? '').toLocaleLowerCase('tr');
  if (
    /\b(sonuncu\p{L}*|en son\p{L}*|last( one)?)(?!\p{L})/u.test(u) &&
    !/last (week|month|night|time)/.test(u)
  )
    return -1;
  if (/(^|[^\p{L}])(birinci\p{L}*|ilki\p{L}*|ilk(?!\p{L})|first)/u.test(u)) return 0;
  if (/(^|[^\p{L}])(ikinci\p{L}*|diğer\p{L}*|öbür\p{L}*|second|the other)/u.test(u)) return 1;
  if (/(^|[^\p{L}])(üçüncü\p{L}*|third)/u.test(u)) return 2;
  return undefined;
}
