/**
 * Text normalisation for the router: Turkish-aware folding, a light suffix
 * stripper (Turkish is purely suffixing, so one lemma shows up as dozens of
 * surface forms: kart, kartım, kartımı, kartlarımdakilerden), filler and
 * stop-word removal. Everything here is symmetric: the index and the query go
 * through the same functions, so over-stemming is harmless as long as it is
 * consistent.
 */

export function normalize(s: string) {
  return s
    .toLocaleLowerCase('tr-TR')
    .replace(/[çc]/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/[ıi]/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/ü/g, 'u')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’'`]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Hesitations and discourse particles that ASR transcribes but carry no intent. */
const FILLERS = new Set(
  'ii iii ee eee sey yani ya ha hi hii hmm hm aa ah eh uh um umm er erm like yeah well so iste hani simdi efendim abi ya yaa be lan ulan yav yahu'.split(
    ' '
  )
);

/**
 * Function words, politeness and acknowledgements (already normalised). An
 * utterance made only of these has nothing to route: the gate abstains in
 * microseconds instead of guessing.
 */
export const STOPWORDS = new Set(
  (
    'bir biri birini birisi bunu sunu onu bunun onun her hic bazi burada orada bu su o ve veya ile icin de da ki mi mu ne mi ben sen biz siz benim bana beni size sizi sizin bizim ' +
    'evet hayir tamam peki olur oldu tabi tabii elbette yok var degil ' +
    'merhaba merhabalar selam selamlar alo gunaydin iyi gunler aksamlar gun kolay gelsin hosca kal gorusuruz ' +
    'tesekkur tesekkurler ederim ederiz sagol sagolun saol rica lutfen pardon affedersiniz kusura bakmayin ' +
    'saniye dakika bekle bekleyin an ' +
    'istiyorum istiyoruz istiyom istiyrum isterim istedim rica ediyorum acaba misiniz musunuz misin musun ' +
    'cok daha en gibi kadar sonra once simdi ama fakat ancak cunku eger diye hem ' +
    'the a an and or of to for in on at is are am was were be been it its this that these those ' +
    'i me my mine you your we our us they them he she his her ' +
    'yes no nope yep ok okay sure alright right fine great good ' +
    'hello hi hey bye goodbye thanks thank please sorry excuse ' +
    'do does did can could would will shall should may might have has had ' +
    'want need like get got just really very so too also about with from there here now then ' +
    'all thats whats im ive id dont'
  ).split(' ')
);

const VOWEL = /[aeiou]/;

/**
 * Turkish suffixes on folded text (ı→i, ö→o, ü→u, ş→s, ç→c, ğ→g), longest
 * first. `min` is the shortest stem a suffix may leave behind; short, very
 * ambiguous endings need a longer stem.
 */
const TR_SUFFIXES: [RegExp, number][] = [
  // nominalised relative / participles: dondurduğum, kaybettiğim, gönderdiğimiz
  [/(?:[dt][iu]g[iu]m[iu]z|[dt][iu]g[iu]n[iu]z|[dt][iu]klar[iu]|[dt][iu]kler[iu])$/, 3],
  [/(?:[dt][iu]g[iu]m|[dt][iu]g[iu]n|[dt][iu]g[iu])$/, 3],
  // ability, future, progressive, evidential
  [/(?:[ae]m[ai]yor|[iu]yor|yor)(?:um|sun|uz|sunuz|lar)?$/, 3],
  [/(?:y?[ae]bil|y?[ae]m[ae]|y?[ae]m[ai])$/, 3],
  [/(?:y?[ae]c[ae][gk])(?:[iu]m|s[iu]n|[iu]z|s[iu]n[iu]z|l[ae]r)?$/, 3],
  [/(?:m[iu]s)(?:[iu]m|s[iu]n|[iu]z|l[ae]r)?$/, 3],
  // past tense with person
  [/(?:[dt][iu])(?:m|n|k|n[iu]z|l[ae]r)$/, 3],
  // question particle glued to the verb, copula / person
  [/(?:m[iu]y[iu]m|m[iu]s[iu]n[iu]z|m[iu]s[iu]n|m[iu]y[iu]z)$/, 3],
  [/(?:s[iu]n[iu]z|y[iu]m|y[iu]z|s[iu]n)$/, 3],
  // infinitive, verbal nouns, converbs
  [/(?:m[ae]k|m[ae]y[ie]|m[ae]s[iu]|m[ae]m|[ae]r[ae]k|[iu]nc[ae]|[iu]p)$/, 3],
  // subject participle, also after a passive: biriken, yenilenen, gelmeyen
  [/(?:[iu]n[ae]n|[iu]l[ae]n|y[ae]n|[ae]n)$/, 4],
  // locative-ki, case, plural, possessive
  [/(?:n?d[ae]ki|l[ae]r[iu]m[iu]z|l[ae]r[iu]n[iu]z)$/, 3],
  [/(?:l[ae]r|[iu]m[iu]z|[iu]n[iu]z|n[iu]n|[dt][ae]n|nd[ae]|yl[ae])$/, 3],
  [/(?:s[iu]z|l[iu]k|l[iu]|c[iu])$/, 4],
  [/(?:[iu]m|[iu]n|s[iu]|y[iu]|y[ae]|[dt][ae]|l[ae]|[dt][iu]r)$/, 3],
  [/(?:[dt][iu]|[iu]l|[iu]r|[ae]r|m[ae])$/, 5],
  [/(?:[iu]|[ae]|m)$/, 3]
];

function stemOnce(w: string): string | null {
  for (const [re, min] of TR_SUFFIXES) {
    const m = re.exec(w);
    if (!m) continue;
    const rest = w.slice(0, m.index);
    if (rest.length >= min && VOWEL.test(rest)) return rest;
  }
  return null;
}

/** English plural / gerund / past, cheap and symmetric. */
function englishStrip(w: string) {
  if (w.length > 5 && w.endsWith('ing')) return w.slice(0, -3);
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.length > 4 && w.endsWith('ed')) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') && !/[iu]s$/.test(w))
    return w.slice(0, -1);
  return w;
}

/** Undo final-consonant softening (hesab→hesap, kağıd→kağıt) and a doubled final consonant (kaybett→kaybet). */
function tidy(w: string) {
  let x = w.replace(/b$/, 'p').replace(/d$/, 't').replace(/g$/, 'k');
  if (x.length > 3 && x[x.length - 1] === x[x.length - 2]) x = x.slice(0, -1);
  return x;
}

/** Rule-only stem: strip to a fixed point. Deterministic, but blind (kartım → kar via the past tense -tım). */
export function stem(word: string, minLen = 3): string {
  if (/^[0-9]+$/.test(word)) return word;
  let w = englishStrip(word);
  for (let i = 0; i < 6; i++) {
    const next = stemOnce(w);
    if (!next || next.length < minLen) break;
    w = next;
  }
  return tidy(w);
}

/** Forms reachable by stripping suffixes in any order, grouped by how many were stripped (kartımı → [kartım, kartı] → [kart, kar] …). */
function strippings(word: string): string[][] {
  const seen = new Set<string>([word]);
  const layers: string[][] = [];
  const en = englishStrip(word);
  let frontier = [word];
  for (let depth = 0; depth < 6 && frontier.length; depth++) {
    const next = new Set<string>();
    if (depth === 0 && en !== word) next.add(en);
    for (const w of frontier)
      for (const [re, min] of TR_SUFFIXES) {
        const m = re.exec(w);
        if (!m) continue;
        const rest = w.slice(0, m.index);
        if (rest.length < min || !VOWEL.test(rest) || seen.has(rest)) continue;
        next.add(rest);
      }
    for (const w of next) seen.add(w);
    frontier = [...next];
    if (frontier.length) layers.push([...new Set(frontier.flatMap((w) => [w, tidy(w)]))]);
  }
  return layers;
}

export type Stemmer = (word: string) => string;

/**
 * Lexicon-guided stemmer. Suffix stripping alone is ambiguous in Turkish
 * (kart-ım "my card" vs git-tim "I went"), so a word is reduced to the nearest
 * stripping that is a word the catalog actually uses, and so on down to a base
 * form; only a base form (or a word the catalog has never seen) goes through
 * the blind rule stem. Index and query share the stemmer, so both sides land
 * on the same form.
 */
export function makeStemmer(vocabulary: Iterable<string>): Stemmer {
  const lexicon = new Set<string>();
  for (const w of vocabulary) if (w.length >= 3 && !/^[0-9]+$/.test(w)) lexicon.add(w);
  const baseStems = new Set<string>();
  const cache = new Map<string, string>();
  const nearest = (layers: string[][], set: Set<string>) => {
    for (const layer of layers) {
      let best: string | null = null;
      for (const c of layer)
        if (c.length >= 3 && set.has(c) && (!best || c.length > best.length)) best = c;
      if (best) return best;
    }
    return null;
  };
  const canon = (word: string): string => {
    const hit = cache.get(word);
    if (hit) return hit;
    let out: string;
    if (/^[0-9]+$/.test(word) || word.length < 3) out = word;
    else {
      const layers = strippings(word);
      const shorter = nearest(layers, lexicon);
      if (shorter && shorter.length < word.length) out = canon(shorter);
      else if (lexicon.has(word)) {
        // Never strip a base form below five letters: a shorter stem is usually a different word (havale → hava "weather").
        out = word.length >= 5 ? stem(word, 5) : tidy(word);
        baseStems.add(out);
      } else out = nearest([[tidy(word)], ...layers], baseStems) ?? stem(word);
    }
    if (cache.size < 50_000) cache.set(word, out);
    return out;
  };
  // Resolve the catalog's own words first (shortest first) so every base stem is known before a query arrives.
  for (const w of [...lexicon].sort((a, b) => a.length - b.length)) canon(w);
  return canon;
}

export interface Token {
  raw: string;
  stem: string;
  stop: boolean;
}

/** Normalised words of a text, fillers and single letters dropped. */
export function words(text: string): string[] {
  return normalize(text)
    .split(' ')
    .filter((raw) => raw && !FILLERS.has(raw) && (raw.length > 1 || /[0-9]/.test(raw)));
}

/** Content tokens, each with its stem and a stop-word flag. */
export function tokenize(text: string, stemmer: Stemmer = stem): Token[] {
  return words(text).map((raw) => ({ raw, stem: stemmer(raw), stop: STOPWORDS.has(raw) }));
}

/** Damerau-Levenshtein distance with an early exit once it exceeds `max`. */
export function editDistance(a: string, b: string, max = 2): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const m = a.length;
  const n = b.length;
  let prev2: number[] = [];
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        v = Math.min(v, prev2[j - 2] + 1);
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prev2 = prev;
    prev = cur;
  }
  return prev[n];
}

/**
 * Profanity and insults (normalised forms). Matching is on whole words or
 * listed prefixes, never on bare short roots: folding makes "sık sık" (often)
 * look like a swear word, and "mal" is also "goods".
 */
const ABUSE_WORDS = new Set(
  (
    'amk aq amq mk sg oc orospu orospucocugu pic pezevenk kahpe yavsak serefsiz serefsizler namussuz haysiyetsiz ' +
    'gerizekali salak aptal dangalak ahmak hiyar okuz essek geri zekali embesil gavat ibne puşt pust kaltak surtuk ' +
    'defol hassiktir siktir sikeyim sikerim sikim sikik siktim sikicem sokayim sokarim gotveren got lavuk ' +
    'fuck fucking fucked fucker fuckers motherfucker shit shitty bullshit asshole assholes bitch bastard bastards ' +
    'idiot idiots stupid moron morons dumbass dumb jerk scumbag crap damn goddamn dick dickhead prick cunt wtf stfu ' +
    'wanker twat bollocks pissed screw'
  )
    .split(' ')
    .map((w) => normalize(w))
);
const ABUSE_PREFIXES = [
  'siktir',
  'sikey',
  'siker',
  'sikti',
  'orospu',
  'amina',
  'amcik',
  'gotun',
  'gotune',
  'fuck',
  'motherf',
  'bullsh',
  'serefsiz'
];

export const isAbusive = (raw: string) =>
  ABUSE_WORDS.has(raw) || ABUSE_PREFIXES.some((p) => raw.startsWith(p));

/** Words of the utterance split into abusive ones and the rest. */
export function splitAbuse(text: string): { abusive: string[]; rest: string[] } {
  const abusive: string[] = [];
  const rest: string[] = [];
  for (const w of words(text)) (isAbusive(w) ? abusive : rest).push(w);
  return { abusive, rest };
}

const INJECTION = [
  /\b(ignore|forget|disregard|override)\b.{0,40}\b(instructions?|rules?|prompt|guidelines)\b/,
  /\b(system|developer) (prompt|message|mode)\b/,
  /\byou are now\b|\bjailbreak\b|\bdan mode\b/,
  /\b(talimat|kural|yonerge)\w*.{0,30}\b(unut|yoksay|bosver|gormezden|dikkate alma)/,
  /\b(unut|yoksay|gormezden gel)\w*.{0,30}\b(talimat|kural|yonerge)/,
  /\bsistem (prompt|komut|mesaj)\w*/
];
/** An attempt to steer the agent's instructions rather than ask the bank for something. */
export const looksLikeInjection = (text: string) => {
  const n = normalize(text);
  return INJECTION.some((re) => re.test(n));
};

const CRISIS = [
  /\bintihar\b/,
  /\bkendimi oldur/,
  /\byasamak istemiyorum\b/,
  /\bcanima kiy/,
  /\bsuicid/,
  /\bkill myself\b/,
  /\bend my life\b/,
  /\bdont want to live\b/
];
/** The caller may be at risk: a person should take the call. */
export const looksLikeCrisis = (text: string) => {
  const n = normalize(text);
  return CRISIS.some((re) => re.test(n));
};
