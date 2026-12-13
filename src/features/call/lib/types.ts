export type CallLang = 'tr' | 'en';

export type CallPhase =
  | 'idle'
  | 'incoming'
  | 'dialing'
  | 'answering'
  | 'connected'
  | 'ending'
  | 'ended'
  | 'failed';

export interface CallBank {
  id: string;
  name: string;
  country: string; // "TR" | "US"
  languages: string[];
  phone: string;
  personaName?: string;
  tint: [string, string];
  accent: string;
  defaultLanguage: CallLang;
  customerId?: string;
  /** Voice provider from the bank pack (voice.provider). */
  voiceProvider?: string;
  logo?: string;
}
