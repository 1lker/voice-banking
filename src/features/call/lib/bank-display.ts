import type { CallBank, CallLang } from './types';

// Display-only dialer details. Numbers are fictional.
const PHONE_BY_COUNTRY: Record<string, string> = {
  TR: '0850 222 04 44',
  US: '+1 (800) 555-0142'
};

/** Shape of an item from GET /api/banks (only the fields the dialer needs). */
export interface BankApiShape {
  id: string;
  name: string;
  country: string;
  languages: string[];
  defaultLanguage?: string;
  theme?: { primary?: string; accent?: string };
  persona?: { name?: string };
  demoCustomers?: { id: string; name: string; phone: string }[];
  voice?: { provider?: string };
  logo?: string;
}

/** Mixes a hex colour toward black, for the bottom of the call background. */
function darken(hex: string, amount: number) {
  const n = parseInt(hex.replace('#', ''), 16);
  const ch = (shift: number) => Math.round(((n >> shift) & 255) * (1 - amount));
  return `rgb(${ch(16)}, ${ch(8)}, ${ch(0)})`;
}

export function toCallBank(b: BankApiShape): CallBank {
  const primary = b.theme?.primary ?? '#2A017B';
  const def = b.defaultLanguage === 'en' || b.defaultLanguage === 'tr' ? b.defaultLanguage : null;
  return {
    id: b.id,
    name: b.name,
    country: b.country,
    languages: b.languages,
    phone: PHONE_BY_COUNTRY[b.country] ?? PHONE_BY_COUNTRY.US,
    personaName: b.persona?.name,
    tint: [primary, darken(primary, 0.88)],
    accent: b.theme?.accent ?? '#2EC4B6',
    defaultLanguage: (def ?? (b.country === 'TR' ? 'tr' : 'en')) as CallLang,
    customerId: b.demoCustomers?.[0]?.id,
    voiceProvider: b.voice?.provider,
    logo: b.logo
  };
}

export const FALLBACK_TINT: [string, string] = ['#2A017B', 'rgb(5, 0, 15)'];

export function ringRegion(country: string): 'tr' | 'us' {
  return country === 'TR' ? 'tr' : 'us';
}
