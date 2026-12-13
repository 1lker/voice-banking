import type { UsageTotals } from '../runtime/types';

/**
 * Per-token prices (USD per 1M tokens) for the realtime model. Defaults are
 * gpt-realtime-2 list prices; override per deployment with env vars.
 */
export interface RealtimePrices {
  audioIn: number;
  audioInCached: number;
  textIn: number;
  textInCached: number;
  audioOut: number;
  textOut: number;
}

const num = (v: string | undefined, d: number) => {
  const n = Number(v);
  return v !== undefined && v !== '' && Number.isFinite(n) ? n : d;
};

export function realtimePrices(
  env: Record<string, string | undefined> = process.env
): RealtimePrices {
  return {
    audioIn: num(env.OPENAI_PRICE_AUDIO_IN_PER_M, 32),
    audioInCached: num(env.OPENAI_PRICE_AUDIO_IN_CACHED_PER_M, 0.4),
    textIn: num(env.OPENAI_PRICE_TEXT_IN_PER_M, 4),
    textInCached: num(env.OPENAI_PRICE_TEXT_IN_CACHED_PER_M, 0.4),
    audioOut: num(env.OPENAI_PRICE_AUDIO_OUT_PER_M, 64),
    textOut: num(env.OPENAI_PRICE_TEXT_OUT_PER_M, 24)
  };
}

export function emptyUsage(): UsageTotals {
  return {
    responses: 0,
    audioInTokens: 0,
    audioInCachedTokens: 0,
    textInTokens: 0,
    textInCachedTokens: 0,
    audioOutTokens: 0,
    textOutTokens: 0
  };
}

/** Normalise a Realtime `response.done` usage object. Cached tokens are a subset of input tokens. */
export function usageFromResponse(u: any): UsageTotals {
  const inD = u?.input_token_details ?? {};
  const outD = u?.output_token_details ?? {};
  const cached = inD.cached_tokens_details ?? {};
  const audioIn = Number(inD.audio_tokens ?? 0);
  const textIn = Number(inD.text_tokens ?? 0);
  return {
    responses: 1,
    audioInTokens: audioIn,
    audioInCachedTokens: Math.min(audioIn, Number(cached.audio_tokens ?? 0)),
    textInTokens: textIn,
    textInCachedTokens: Math.min(textIn, Number(cached.text_tokens ?? 0)),
    audioOutTokens: Number(outD.audio_tokens ?? 0),
    textOutTokens: Number(outD.text_tokens ?? 0)
  };
}

export function addUsage(a: UsageTotals, b: UsageTotals): UsageTotals {
  return {
    responses: a.responses + b.responses,
    audioInTokens: a.audioInTokens + b.audioInTokens,
    audioInCachedTokens: a.audioInCachedTokens + b.audioInCachedTokens,
    textInTokens: a.textInTokens + b.textInTokens,
    textInCachedTokens: a.textInCachedTokens + b.textInCachedTokens,
    audioOutTokens: a.audioOutTokens + b.audioOutTokens,
    textOutTokens: a.textOutTokens + b.textOutTokens
  };
}

export function usageCostUsd(u: UsageTotals, p: RealtimePrices = realtimePrices()): number {
  const m = 1_000_000;
  const cost =
    ((u.audioInTokens - u.audioInCachedTokens) * p.audioIn +
      u.audioInCachedTokens * p.audioInCached +
      (u.textInTokens - u.textInCachedTokens) * p.textIn +
      u.textInCachedTokens * p.textInCached +
      u.audioOutTokens * p.audioOut +
      u.textOutTokens * p.textOut) /
    m;
  return +cost.toFixed(5);
}
