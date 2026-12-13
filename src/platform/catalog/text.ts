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
  'ii iii ee eee sey yani ya ha hi hii hmm hm aa ah eh uh um umm er erm like yeah well so iste hani simdi efendim abi ya yaa be'.split(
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
    'bir bu su o ve veya ile icin de da ki mi mu ne mi ben sen biz siz benim bana beni size sizi sizin bizim ' +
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
  // locative-ki, case, plural, possessive
  [/(?:n?d[ae]ki|l[ae]r[iu]m[iu]z|l[ae]r[iu]n[iu]z)$/, 3],
  [/(?:l[ae]r|[iu]m[iu]z|[iu]n[iu]z|n[iu]n|[dt][ae]n|nd[ae]|yl[ae])$/, 3],
  [/(?:s[iu]z|l[iu]k|l[iu]|c[iu])$/, 4],
  [/(?:[iu]m|[iu]n|s[iu]|y[iu]|y[ae]|[dt][ae]|l[ae]|[dt][iu]r)$/, 3],
  [/(?:[dt][iu]|[iu]l|[iu]r|[ae]r|m[ae])$/, 4],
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

const stemCache = new Map<string, string>();

/** Strip suffixes to a fixed point, then undo final-consonant softening (hesab→hesap, kağıd→kağıt). */
export function stem(word: string): string {
  const hit = stemCache.get(word);
  if (hit) return hit;
  let w = word;
  if (/^[0-9]+$/.test(w)) return w;
  // English plural / gerund / past, cheap and symmetric
  if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith('ies')) w = w.slice(0, -3) + 'y';
  else if (w.length > 4 && w.endsWith('ed')) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') && !/[iu]s$/.test(w))
    w = w.slice(0, -1);
  for (let i = 0; i < 6; i++) {
    const next = stemOnce(w);
    if (!next) break;
    w = next;
  }
  w = w.replace(/b$/, 'p').replace(/d$/, 't').replace(/g$/, 'k');
  // doubled final consonant left by stripping (kaybett → kaybet, hakk → hak)
  if (w.length > 3 && w[w.length - 1] === w[w.length - 2]) w = w.slice(0, -1);
  if (stemCache.size < 50_000) stemCache.set(word, w);
  return w;
}

export interface Token {
  raw: string;
  stem: string;
  stop: boolean;
}

/** Normalised content tokens, fillers dropped, each with its stem and a stop-word flag. */
export function tokenize(text: string): Token[] {
  const out: Token[] = [];
  for (const raw of normalize(text).split(' ')) {
    if (!raw || FILLERS.has(raw)) continue;
    if (raw.length === 1 && !/[0-9]/.test(raw)) continue;
    out.push({ raw, stem: stem(raw), stop: STOPWORDS.has(raw) });
  }
  return out;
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
