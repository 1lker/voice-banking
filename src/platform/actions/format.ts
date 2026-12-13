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
  const time = new Intl.DateTimeFormat(loc, {
    timeZone,
    hour: 'numeric',
    minute: '2-digit'
  }).format(d);
  return lang === 'tr' ? `${day}, saat ${time} civarı` : `${day}, around ${time}`;
}
