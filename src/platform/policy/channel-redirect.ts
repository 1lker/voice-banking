import type { BankConfig } from '../config/schema';

/**
 * Channel redirects (pack `policy.channelRedirects`): the bank serves some
 * requests only on another channel ("kart limit değişikliği sadece mobil
 * uygulamadan"). The agent then declines the change politely with the bank's
 * approved sentence and texts a deep link, so the call is resolved without a
 * human. Pure module: used by the policy engine, orchestrator, ops reading
 * and generated scenarios.
 */

export type Channel = 'mobile_app' | 'internet_banking' | 'branch' | 'atm';
export const CHANNELS: Channel[] = ['mobile_app', 'internet_banking', 'branch', 'atm'];

export const CHANNEL_LABEL: Record<Channel, { tr: string; en: string }> = {
  mobile_app: { tr: 'mobil uygulamamız', en: 'our mobile app' },
  internet_banking: { tr: 'internet şubemiz', en: 'online banking' },
  branch: { tr: 'şubelerimiz', en: 'a branch' },
  atm: { tr: 'ATM’lerimiz', en: 'our ATMs' }
};

/** Customer-facing names of the capabilities a redirect can name. */
export const CAPABILITY_LABEL: Record<string, { tr: string; en: string }> = {
  card_limit: { tr: 'Kart limit değişikliği', en: 'Card limit changes' },
  card_controls: { tr: 'Kart kullanım ayarları', en: 'Card usage settings' },
  card_freeze: { tr: 'Kart dondurma', en: 'Card freezes' },
  card_replace: { tr: 'Yeni kart talebi', en: 'Card replacement' },
  card_debt: { tr: 'Kart borcu ödeme', en: 'Card payments' },
  password_reset: { tr: 'Şifre işlemleri', en: 'Password resets' },
  fee_explain: { tr: 'Ücret iadesi', en: 'Fee refunds' },
  dispute_charge: { tr: 'Harcama itirazı', en: 'Disputes' },
  rewards_points: { tr: 'Puan kullanımı', en: 'Points redemption' },
  transfer: { tr: 'Para transferi', en: 'Transfers' }
};

/** Words that name a capability in an ops lead's sentence (order matters: most specific first). */
const CAP_WORDS: [string, RegExp][] = [
  ['card_limit', /(limit)/],
  ['password_reset', /(şifre|sifre|parola|password|pin)/],
  ['card_freeze', /(dondur|freeze)/],
  ['card_controls', /(internet alışveriş|yurt ?dışı|temassız|contactless|online purchases)/],
  ['card_replace', /(yeni kart|kart yenile|replacement card|replace)/],
  ['rewards_points', /(puan|bonus|points|rewards)/],
  ['dispute_charge', /(itiraz|dispute|chargeback)/],
  ['card_debt', /(borç öde|borc ode|kart borcu|card payment|pay (the|my) card)/],
  ['fee_explain', /(ücret iade|ucret iade|fee refund)/]
];

const CHANNEL_WORDS: [Channel, RegExp][] = [
  ['mobile_app', /(mobil|uygulama|app\b|mobile)/],
  ['internet_banking', /(internet şube|internet bankacılı|online banking|web)/],
  ['branch', /(şube|sube|branch)/],
  ['atm', /\batm/]
];

/** "X sadece mobil uygulamadan yapılabilir" -> {capability, channel}, or null. */
export function readRedirect(text: string): { capability: string; channel: Channel } | null {
  const s = text.toLocaleLowerCase('tr-TR');
  if (!/(sadece|yalnızca|yalnizca|yalnız|yalniz|only|just|exclusively)/.test(s)) return null;
  const channel = CHANNEL_WORDS.find(([, re]) => re.test(s))?.[0];
  const capability = CAP_WORDS.find(([, re]) => re.test(s))?.[0];
  return channel && capability ? { capability, channel } : null;
}

export function redirectFor(bank: Pick<BankConfig, 'policy'>, capability: string) {
  return bank.policy.channelRedirects?.[capability];
}

/** Deep link the agent texts the caller (sandbox: shown, not sent by a carrier). */
export function deepLink(bankId: string, capability: string, channel: Channel) {
  return channel === 'mobile_app'
    ? `https://app.${bankId}.example/open?go=${capability}`
    : channel === 'internet_banking'
      ? `https://online.${bankId}.example/${capability}`
      : channel === 'branch'
        ? `https://${bankId}.example/branches`
        : `https://${bankId}.example/atms`;
}
