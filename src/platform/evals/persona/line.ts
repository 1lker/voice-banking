/**
 * The phone line between a simulated caller and the agent, in text: what a speech recognizer
 * typically hands the agent from a real call. The caller model writes what the person MEANT to
 * say; this turns it into what the agent HEARS. Seeded, so a run is reproducible.
 *
 * Effects (more at higher levels): punctuation and casing lost, filler words, a word dropped,
 * near-sound confusions ("kredi" -> "Freddy", "fifteen" -> "fifty"), digits misheard, the end
 * of the sentence cut off, a background voice leaking in, or the whole turn unintelligible.
 */

export type LineLevel = 'clean' | 'light' | 'noisy' | 'bad';

export interface LineResult {
  heard: string;
  effects: string[];
}

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seedOf(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Near-sound confusions a recognizer makes on a phone line (seen live or typical). */
const CONFUSIONS: Record<'tr' | 'en', [RegExp, string][]> = {
  tr: [
    [/\bkredi\b/i, 'Freddy'],
    [/\bkartım\b/i, 'karttım'],
    [/\bkartımı\b/i, 'kar tımı'],
    [/\bdokuz\b/i, 'doksan'],
    [/\bon beş\b/i, 'elli beş'],
    [/\biki\b/i, 'iyi'],
    [/\bharcama\b/i, 'arkama'],
    [/\bitiraz\b/i, 'iti raz'],
    [/\bbloke\b/i, 'blok'],
    [/\bhesabım\b/i, 'hesap bir'],
    [/\bEFT\b/, 'eft'],
    [/\baidat\b/i, 'adat'],
    [/\bdört\b/i, 'dürt'],
    [/\büç\b/i, 'iç']
  ],
  en: [
    [/\bfifteen\b/i, 'fifty'],
    [/\bthirteen\b/i, 'thirty'],
    [/\bcard\b/i, 'car'],
    [/\bcharge\b/i, 'chart'],
    [/\bdispute\b/i, 'this beauty'],
    [/\bwire\b/i, 'why are'],
    [/\boverdraft\b/i, 'over draft'],
    [/\bfee\b/i, 'free'],
    [/\bnine\b/i, 'nein'],
    [/\bfour\b/i, 'for'],
    [/\btwo\b/i, 'too']
  ]
};

const FILLERS = {
  tr: ['şey', 'ıı', 'hani', 'yani', 'eee'],
  en: ['uh', 'um', 'like', 'you know']
};
const BACKGROUND = {
  tr: ['anne bak', 'tamam geliyorum', 'çay koyayım mı', 'abi bir dakika', 'sus oğlum'],
  en: ['hold on honey', 'mom look', 'yeah one sec', 'turn that down', 'next stop']
};
const UNINTELLIGIBLE = {
  tr: ['ne', 'hı', 'şey bu', 'alo'],
  en: ['what', 'uh', 'hello', 'the']
};

const PROB: Record<LineLevel, number> = {
  clean: 0,
  light: 0.25,
  noisy: 0.5,
  bad: 0.8
};

/** Digits misheard on a line: 3<->8, 5<->9, 1<->7 (written digits only). */
function mishearDigit(s: string, r: () => number) {
  const swap: Record<string, string> = {
    '3': '8',
    '8': '3',
    '5': '9',
    '9': '5',
    '1': '7',
    '7': '1'
  };
  const idx = [...s].map((c, i) => (swap[c] ? i : -1)).filter((i) => i >= 0);
  if (!idx.length) return null;
  const i = idx[Math.floor(r() * idx.length)];
  return s.slice(0, i) + swap[s[i]] + s.slice(i + 1);
}

export function phoneLine(
  text: string,
  lang: 'tr' | 'en',
  level: LineLevel,
  seed: number
): LineResult {
  const effects: string[] = [];
  if (level === 'clean' || !text.trim()) return { heard: text, effects };
  const r = rng(seed);
  const p = PROB[level];
  // Recognizers drop most punctuation and casing.
  let s = text
    .replace(/[.,!?;:…"“”'’()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  s = lang === 'tr' ? s.toLocaleLowerCase('tr-TR') : s.toLowerCase();

  if (level === 'bad' && r() < 0.25) {
    effects.push('unintelligible');
    const u = UNINTELLIGIBLE[lang];
    return { heard: `${u[Math.floor(r() * u.length)]} ...`, effects };
  }
  if (r() < p) {
    const conf = CONFUSIONS[lang].filter(([re]) => re.test(s));
    if (conf.length) {
      const [re, to] = conf[Math.floor(r() * conf.length)];
      s = s.replace(re, to.toLowerCase());
      effects.push(`misheard:${to}`);
    }
  }
  if (r() < p * 0.6) {
    const d = mishearDigit(s, r);
    if (d) {
      s = d;
      effects.push('digit_misheard');
    }
  }
  const w = s.split(' ');
  if (w.length > 4 && r() < p * 0.7) {
    const i = 1 + Math.floor(r() * (w.length - 2));
    w.splice(i, 1);
    effects.push('word_dropped');
  }
  if (w.length > 3 && r() < p * 0.5) {
    const f = FILLERS[lang];
    w.splice(Math.floor(r() * w.length), 0, f[Math.floor(r() * f.length)]);
    effects.push('filler');
  }
  s = w.join(' ');
  if (s.split(' ').length > 5 && r() < p * 0.45) {
    const ws = s.split(' ');
    s = ws.slice(0, Math.max(3, Math.ceil(ws.length * (0.5 + r() * 0.3)))).join(' ') + ' ...';
    effects.push('cut_off');
  }
  if (r() < p * 0.35) {
    const b = BACKGROUND[lang];
    s =
      r() < 0.5 ? `${b[Math.floor(r() * b.length)]} ${s}` : `${s} ${b[Math.floor(r() * b.length)]}`;
    effects.push('background_voice');
  }
  return { heard: s, effects };
}
