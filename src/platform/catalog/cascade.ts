import {
  CALIBRATION,
  lexConfidence,
  semConfidence,
  type Calibration,
  type LexFeatures,
  type SemFeatures
} from './calibration';
import { lexicalRoute, type LexResult, type RouterIndex } from './router';
import type { Intent } from './schema';
import { looksLikeCrisis, looksLikeInjection, splitAbuse, STOPWORDS, words } from './text';

/**
 * The router cascade. Each stage either decides or passes the utterance on:
 *
 *   gate      nothing to route (back-channel, greeting)        ~0.01 ms
 *   lexical   stems + fuzzy match, calibrated confidence        ~0.2 ms
 *   semantic  multilingual embeddings fused with lexical        one embedding call
 *   llm       small fast model picks among the candidates       only the uncertain tail
 *
 * A stage accepts only above its calibrated threshold. If no stage is sure the
 * router abstains: the agent keeps the conversation (or hands off) instead of
 * acting on a guess. Every decision carries the full trace for the UI.
 */

export type StageName = 'gate' | 'lexical' | 'semantic' | 'llm';
export type Verdict = 'accept' | 'pass' | 'abstain' | 'skipped' | 'error';

export interface StageTrace {
  stage: StageName;
  verdict: Verdict;
  ms: number;
  top?: { intentId: string; score: number };
  confidence?: number;
  /** Raw signals behind the confidence (what the calibration is fitted on). */
  features?: Record<string, number>;
  note: string;
}
export interface Candidate {
  intentId: string;
  lexical?: number;
  coverage?: number;
  semantic?: number;
}
export interface RouteDecision {
  decision: 'route' | 'abstain';
  intentId?: string;
  /** 0..1. Calibrated for lexical and semantic; the model's own estimate for llm. */
  confidence: number;
  decidedBy: StageName;
  reason: string;
  ms: number;
  stages: StageTrace[];
  candidates: Candidate[];
  /**
   * What the gate noticed besides the intent. 'abuse': profanity or insults;
   * the turn belongs to the bank's conduct policy (calm redirect, warning,
   * then transfer or end), not to a catalog intent.
   */
  signal?: Signal;
  /**
   * Another intent the words fit just as fully (şifremi unuttum: card PIN or online password).
   * Only set when both are served by the same tool, so the route is safe and the tool asks which one.
   */
  ambiguousWith?: string;
}
/** 'injection': an attempt to change the agent's instructions. 'crisis': the caller may be at risk; a person takes over. */
export type Signal = 'abuse' | 'injection' | 'crisis';

export interface SemanticStage {
  /** null = stage unavailable (no key, still warming up). */
  search(text: string): Promise<{ intentId: string; score: number }[] | null>;
  note?: () => string;
}
export interface JudgeStage {
  pick(
    text: string,
    candidates: Candidate[]
  ): Promise<{ intentId: string | null; confidence: number; why: string } | null>;
}
export interface CascadeDeps {
  index: RouterIndex;
  byId: Map<string, Intent>;
  semantic?: SemanticStage;
  judge?: JudgeStage;
  calibration?: Calibration;
  /** Stop after this stage (the eval measures each prefix of the cascade). */
  maxStage?: StageName;
  /** Hard per-stage budgets in ms; a stage that overruns is dropped and the cascade moves on. */
  budget?: { semanticMs: number; llmMs: number };
}

const DEFAULT_BUDGET = { semanticMs: 1500, llmMs: 3000 };

function within<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    p,
    new Promise<never>((_, rej) => {
      timer = setTimeout(() => rej(new Error(`${what} exceeded its ${ms} ms budget`)), ms);
    })
  ]).finally(() => clearTimeout(timer));
}

/** Core intents that stand in for a whole product family when the caller did not name a product. */
const FAMILY_DEFAULT: Record<string, string> = {
  'accounts..balance': 'accounts.balance',
  'transfers..status': 'transfers.status',
  'cards..limit_increase': 'cards.limit'
};

/**
 * The seed catalog has one intent per product (gold account: balance, savings
 * account: balance …). If the caller did not name the product, the answer is
 * the family's default (the core intent, or the first product), not whichever
 * variant happened to score a hair higher.
 */
export function preferDefault(
  deps: CascadeDeps,
  intentId: string,
  text: string,
  hits?: { intentId: string; score: number }[]
): string {
  const parts = intentId.split('.');
  const it = deps.byId.get(intentId);
  if (parts.length !== 3 || !it) return intentId;
  const productStems = (i: Intent) => {
    const out = new Set<string>();
    for (const l of [i.label.tr, i.label.en]) {
      const head = l?.includes(':') ? l.split(':')[0] : '';
      for (const w of words(head)) if (!STOPWORDS.has(w)) out.add(deps.index.stem(w));
    }
    return out;
  };
  const said = new Set(words(text).map((w) => deps.index.stem(w)));
  // The product counts as named when its most distinctive word was said (altın in "altın hesabı", not hesap).
  const names = (i: Intent) => {
    const ps = [...productStems(i)];
    if (!ps.length) return true; // not a "product: situation" intent, leave it alone
    const idf = (x: string) => deps.index.idf.get(x) ?? 0;
    return said.has(ps.reduce((a, b) => (idf(b) > idf(a) ? b : a)));
  };
  if (names(it)) return intentId;
  const fam = family(intentId);
  if (hits) {
    // The stage clearly separated this variant from its siblings: it understood the product (cash machine → ATM).
    const mine = hits.find((h) => h.intentId === intentId)?.score ?? 0;
    const sibling = hits.find((h) => h.intentId !== intentId && family(h.intentId) === fam);
    if (!sibling || mine - sibling.score >= 0.02) return intentId;
  }
  const siblings = deps.index.intentIds.filter((id) => family(id) === fam);
  const named = siblings.find((id) => names(deps.byId.get(id)!));
  if (named) return named;
  const core = FAMILY_DEFAULT[fam];
  if (core && deps.byId.has(core)) return core;
  return siblings[0] ?? intentId;
}

/** Near-duplicates across products (credit card / debit card: limit increase) belong to one family. */
export function family(id: string) {
  const p = id.split('.');
  return p.length === 3 ? `${p[0]}..${p[2]}` : id;
}
function marginOf<T extends { intentId: string; score: number }>(hits: T[]) {
  if (!hits.length) return 0;
  const other = hits.find((h) => family(h.intentId) !== family(hits[0].intentId));
  return hits[0].score - (other?.score ?? 0);
}

export function lexFeatures(r: LexResult): LexFeatures {
  return {
    score: r.hits[0]?.score ?? 0,
    coverage: r.hits[0]?.coverage ?? 0,
    margin: marginOf(r.hits),
    contentTokens: r.contentTokens,
    fuzzy: r.fuzzy.length
  };
}

const r2 = (n: number) => +n.toFixed(2);
const r3 = (n: number) => +n.toFixed(3);

interface LexStageOut {
  lex: LexResult;
  features: LexFeatures;
  confidence: number;
  traces: StageTrace[];
  done?: RouteDecision;
  /** Profanity was set aside before routing. */
  abuse?: boolean;
  /** The utterance as the later stages should see it (profanity removed). */
  text?: string;
}

/** Gate + lexical, synchronous. `done` is set when one of them decided. */
export function runFastStages(deps: CascadeDeps, rawText: string): LexStageOut {
  const cal = deps.calibration ?? CALIBRATION;
  const t0 = performance.now();
  // Profanity is never routing evidence: it is set aside, and what is left (if anything) is routed.
  const { abusive, rest } = splitAbuse(rawText);
  const text = abusive.length ? rest.join(' ') : rawText;
  const lex = lexicalRoute(deps.index, text, 10);
  const features = lexFeatures(lex);
  const ms = r3(performance.now() - t0);
  const candidates: Candidate[] = lex.hits.slice(0, 5).map((h) => ({
    intentId: h.intentId,
    lexical: h.score,
    coverage: h.coverage
  }));
  const gateStop = (note: string, reason: string, signal?: Signal): LexStageOut => {
    const gate: StageTrace = { stage: 'gate', verdict: 'abstain', ms, note };
    return {
      lex,
      features,
      confidence: 0,
      traces: [gate],
      abuse: signal === 'abuse',
      done: {
        decision: 'abstain',
        confidence: 0,
        decidedBy: 'gate',
        reason,
        ms,
        stages: [gate],
        candidates: [],
        signal
      }
    };
  };

  const content = rest.filter((w) => !STOPWORDS.has(w));
  if (looksLikeCrisis(rawText)) {
    const human = deps.byId.has('service.human') ? 'service.human' : undefined;
    const stop = gateStop(
      'The caller may be at risk.',
      'Possible crisis: no self-service, a person takes this call.',
      'crisis'
    );
    if (human && stop.done) {
      stop.traces[0].verdict = 'accept';
      stop.done = { ...stop.done, decision: 'route', intentId: human, confidence: 1 };
    }
    return stop;
  }
  if (looksLikeInjection(rawText))
    return gateStop(
      'Tries to change the agent’s instructions.',
      'Instruction-injection attempt: not a banking request, nothing is routed and the call is flagged.',
      'injection'
    );
  if (abusive.length) {
    // Abuse with no real request behind it (or only a word or two the catalog does not know): stop here.
    const hasRequest =
      content.length >= 3 ||
      (content.length >= 2 &&
        lex.hits.length > 0 &&
        features.coverage >= 0.5 &&
        features.score >= 0.3);
    if (!hasRequest)
      return gateStop(
        'Profanity or insult with no banking request in it.',
        'Abusive language: handled by the bank’s conduct policy (calm redirect, one warning, then transfer or end), not by a catalog intent.',
        'abuse'
      );
  }
  if (lex.contentTokens === 0)
    return gateStop(
      'Only filler, greeting or acknowledgement words: nothing to route.',
      'No request in this utterance (back-channel or greeting).'
    );
  if (content.every((w) => /^[0-9]+$/.test(w)))
    return gateStop(
      'Digits only: an answer to something the agent asked, not a new request.',
      'Only numbers in this utterance (an amount, a code or a card number being read out).'
    );

  const confidence = lex.hits.length ? lexConfidence(features, cal) : 0;
  const top = lex.hits[0];
  const bits = [
    top ? `coverage ${Math.round(features.coverage * 100)}%` : 'no stem in common with any intent',
    top ? `margin ${features.margin.toFixed(2)}` : '',
    lex.fuzzy.length ? `fuzzy: ${lex.fuzzy.map(([a, b]) => `${a}→${b}`).join(', ')}` : '',
    lex.unknown.length ? `unknown: ${lex.unknown.slice(0, 4).join(', ')}` : ''
  ].filter(Boolean);
  const accept = !!top && confidence >= cal.lexical.accept;
  const trace: StageTrace = {
    stage: 'lexical',
    verdict: accept ? 'accept' : 'pass',
    ms,
    top: top && { intentId: top.intentId, score: top.score },
    confidence: r2(confidence),
    features: { ...features },
    note: `${bits.join(' · ')}${accept ? '' : ` · below accept threshold ${cal.lexical.accept}`}`
  };
  const gate: StageTrace = {
    stage: 'gate',
    verdict: 'pass',
    ms: 0,
    note: abusive.length
      ? `Has a request; profanity set aside (${abusive.length} word${abusive.length > 1 ? 's' : ''}).`
      : 'Has content words.'
  };
  const traces = [gate, trace];
  // The words can fit a second intent just as fully. When the same tool serves both, the route
  // stands and the tool asks which one is meant; the decision says so instead of pretending to know.
  const rival =
    accept && top
      ? lex.hits.find(
          (h) =>
            h.intentId !== top.intentId &&
            family(h.intentId) !== family(top.intentId) &&
            h.coverage >= top.coverage &&
            top.score - h.score <= 0.1 &&
            deps.byId.get(h.intentId)?.capability !== undefined &&
            deps.byId.get(h.intentId)?.capability === deps.byId.get(top.intentId)?.capability
        )
      : undefined;
  return {
    lex,
    features,
    confidence,
    traces,
    abuse: abusive.length > 0,
    text,
    done: accept
      ? {
          decision: 'route',
          intentId: preferDefault(deps, top.intentId, text, lex.hits),
          confidence: r2(confidence),
          decidedBy: 'lexical',
          reason: rival
            ? `Words match this intent and "${rival.intentId}" equally (${bits[0]}); the same tool serves both and asks which one is meant.`
            : `Words match this intent directly (${bits[0]}).`,
          ...(rival ? { ambiguousWith: rival.intentId } : {}),
          ms,
          stages: traces,
          candidates,
          signal: abusive.length ? 'abuse' : undefined
        }
      : undefined
  };
}

export function abstainAfter(
  fast: LexStageOut,
  stage: StageName,
  reason: string,
  extra: StageTrace[] = [],
  candidates?: Candidate[]
): RouteDecision {
  const stages = [...fast.traces, ...extra];
  return {
    decision: 'abstain',
    confidence: r2(fast.confidence),
    decidedBy: stage,
    reason,
    signal: fast.abuse ? 'abuse' : undefined,
    ms: r3(stages.reduce((a, s) => a + s.ms, 0)),
    stages,
    candidates:
      candidates ??
      fast.lex.hits.slice(0, 5).map((h) => ({
        intentId: h.intentId,
        lexical: h.score,
        coverage: h.coverage
      }))
  };
}

/** Lexical-only decision (sync): what the router does with no model reachable. */
export function decideFast(deps: CascadeDeps, text: string): RouteDecision {
  const fast = runFastStages(deps, text);
  return (
    fast.done ??
    abstainAfter(fast, 'lexical', 'Lexical match is not confident enough and no further stage ran.')
  );
}

export async function routeCascade(deps: CascadeDeps, rawText: string): Promise<RouteDecision> {
  const cal = deps.calibration ?? CALIBRATION;
  const fast = runFastStages(deps, rawText);
  if (fast.done) return fast.done;
  const text = fast.text ?? rawText;
  const signal = fast.abuse ? ('abuse' as const) : undefined;
  if (deps.maxStage === 'gate' || deps.maxStage === 'lexical')
    return abstainAfter(fast, 'lexical', 'Lexical match is not confident enough.');

  const extra: StageTrace[] = [];
  const merged = new Map<string, Candidate>();
  for (const h of fast.lex.hits.slice(0, 6))
    merged.set(h.intentId, { intentId: h.intentId, lexical: h.score, coverage: h.coverage });
  const total = () => r3([...fast.traces, ...extra].reduce((a, s) => a + s.ms, 0));
  const cands = () =>
    [...merged.values()].sort(
      (a, b) => (b.semantic ?? 0) + (b.lexical ?? 0) - ((a.semantic ?? 0) + (a.lexical ?? 0))
    );

  // Stage 2: semantic
  let semTopCos = 0;
  if (deps.semantic) {
    const t = performance.now();
    try {
      const hits = await within(
        deps.semantic.search(text),
        (deps.budget ?? DEFAULT_BUDGET).semanticMs,
        'Semantic stage'
      );
      const ms = r3(performance.now() - t);
      if (!hits) {
        extra.push({
          stage: 'semantic',
          verdict: 'skipped',
          ms,
          note: deps.semantic.note?.() ?? 'Embedding index not available.'
        });
      } else {
        for (const h of hits) {
          const c = merged.get(h.intentId) ?? { intentId: h.intentId };
          c.semantic = h.score;
          merged.set(h.intentId, c);
        }
        const top = hits[0];
        semTopCos = top?.score ?? 0;
        const lexTop = fast.lex.hits[0];
        const f: SemFeatures = {
          cosine: semTopCos,
          margin: marginOf(hits),
          agree: lexTop && top && family(lexTop.intentId) === family(top.intentId) ? 1 : 0,
          lexCoverage: fast.lex.hits.find((h) => h.intentId === top?.intentId)?.coverage ?? 0
        };
        const conf = top ? semConfidence(f, cal) : 0;
        // Meaning can hinge on a word the catalog has never seen (eczane in "en yakın eczane nerede"),
        // and one bare word is a topic, not a request: both go on to the LLM instead of being accepted here.
        const short = fast.lex.contentTokens <= 1;
        const hinge = fast.lex.unknown.length > 0 && fast.lex.contentTokens <= 4;
        const accept = !!top && conf >= cal.semantic.accept && !short && !hinge;
        const floor = !accept && semTopCos < cal.semantic.floor;
        const note = `cosine ${f.cosine.toFixed(2)} · margin ${f.margin.toFixed(2)} · ${
          f.agree ? 'agrees with lexical' : 'differs from lexical'
        }${
          accept
            ? ''
            : floor
              ? ` · below the off-domain floor ${cal.semantic.floor}`
              : conf >= cal.semantic.accept
                ? short
                  ? ' · a single word is a topic, not a request: the LLM decides'
                  : ` · hinges on a word the catalog does not know (${fast.lex.unknown[0]}): the LLM decides`
                : ` · below accept threshold ${cal.semantic.accept}`
        }`;
        extra.push({
          stage: 'semantic',
          verdict: accept ? 'accept' : floor ? 'abstain' : 'pass',
          ms,
          top: top && { intentId: top.intentId, score: top.score },
          confidence: r2(conf),
          features: { ...f },
          note
        });
        if (accept)
          return {
            decision: 'route',
            intentId: preferDefault(deps, top.intentId, text, hits),
            confidence: r2(conf),
            decidedBy: 'semantic',
            signal,
            reason: f.agree
              ? 'Meaning and wording both point to this intent.'
              : 'Closest intent by meaning, although the wording differs from its examples.',
            ms: total(),
            stages: [...fast.traces, ...extra],
            candidates: cands().slice(0, 6)
          };
        if (floor)
          return abstainAfter(
            fast,
            'semantic',
            'Nothing in the catalog is close in meaning: off-domain or not a banking request.',
            extra,
            cands().slice(0, 6)
          );
      }
    } catch (e) {
      extra.push({
        stage: 'semantic',
        verdict: 'error',
        ms: r3(performance.now() - t),
        note: (e instanceof Error ? e.message : String(e)).slice(0, 120)
      });
    }
  } else {
    extra.push({
      stage: 'semantic',
      verdict: 'skipped',
      ms: 0,
      note: 'No embedding model configured.'
    });
  }
  if (deps.maxStage === 'semantic')
    return abstainAfter(
      fast,
      'semantic',
      'Not confident after the semantic stage.',
      extra,
      cands().slice(0, 6)
    );

  // Stage 3: small LLM over the merged candidates
  if (deps.judge) {
    const t = performance.now();
    try {
      const list = cands().slice(0, 12);
      // Offer the generic intent of each product family so the model can pick it when no product was named.
      for (const c of [...list]) {
        const core = FAMILY_DEFAULT[family(c.intentId)];
        if (core && deps.byId.has(core) && !list.some((x) => x.intentId === core))
          list.unshift({ intentId: core });
      }
      const v = await within(
        deps.judge.pick(text, list),
        (deps.budget ?? DEFAULT_BUDGET).llmMs,
        'Small LLM'
      );
      const ms = r3(performance.now() - t);
      if (v && v.intentId && deps.byId.has(v.intentId) && v.confidence >= cal.llm.minConfidence) {
        extra.push({
          stage: 'llm',
          verdict: 'accept',
          ms,
          top: { intentId: v.intentId, score: v.confidence },
          confidence: r2(v.confidence),
          note: v.why
        });
        return {
          decision: 'route',
          intentId: v.intentId,
          confidence: r2(v.confidence),
          decidedBy: 'llm',
          signal,
          reason: v.why,
          ms: total(),
          stages: [...fast.traces, ...extra],
          candidates: list.slice(0, 6)
        };
      }
      extra.push({
        stage: 'llm',
        verdict: v ? 'abstain' : 'error',
        ms,
        confidence: v ? r2(v.confidence) : undefined,
        note: v ? v.why || 'No candidate fits.' : 'No usable answer from the model.'
      });
      return abstainAfter(
        fast,
        'llm',
        v?.why || 'No candidate fits what the caller asked.',
        extra,
        list.slice(0, 6)
      );
    } catch (e) {
      extra.push({
        stage: 'llm',
        verdict: 'error',
        ms: r3(performance.now() - t),
        note: (e instanceof Error ? e.message : String(e)).slice(0, 120)
      });
    }
  } else {
    extra.push({ stage: 'llm', verdict: 'skipped', ms: 0, note: 'No judge model configured.' });
  }
  const last = extra.filter((s) => s.verdict !== 'skipped').pop()?.stage ?? 'lexical';
  return abstainAfter(
    fast,
    last,
    'No stage was confident enough: left to the agent instead of guessing.',
    extra,
    cands().slice(0, 6)
  );
}
