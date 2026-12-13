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
