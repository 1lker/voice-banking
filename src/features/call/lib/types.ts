export type CallLang = 'tr' | 'en';

export type CallPhase = 'idle' | 'dialing' | 'connected' | 'ended' | 'failed';

export interface CallBank {
  id: string;
  name: string;
  country: string; // "TR" | "US"
  languages: string[];
  phone: string;
  personaName?: string;
  tint: [string, string];
  defaultLanguage: CallLang;
  customerId?: string;
}
