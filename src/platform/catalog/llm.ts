import 'server-only';

/**
 * Model access for the router's slow stages (Gemini API): one embedding model
 * for the semantic stage, one small fast model for the low-confidence tail.
 * Both are resolved once per process from the live model list (env overrides
 * win), so the router follows the newest model without a code change.
 */

const API = 'https://generativelanguage.googleapis.com/v1beta';
const key = () => process.env.GOOGLE_AI_API_KEY || process.env.GEMINI_API_KEY || '';

export const routerLlmAvailable = () => !!key() && process.env.ROUTER_LLM !== 'off';

interface ModelInfo {
  name: string;
  supportedGenerationMethods?: string[];
}
const g = globalThis as unknown as {
  __vbRouterModels?: Promise<ModelInfo[]>;
  __vbRouterState?: {
    embedModel?: string;
    judgeModel?: string;
    lastError?: string;
    noThinkingConfig?: Set<string>;
    noTaskType?: Set<string>;
  };
};
const state = (g.__vbRouterState ??= {});

export const routerModelState = () => ({
  available: routerLlmAvailable(),
  embedModel: state.embedModel ?? null,
  judgeModel: state.judgeModel ?? null,
  lastError: state.lastError ?? null
});

async function call(path: string, body: unknown, timeoutMs: number): Promise<any> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(`${API}/${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      signal: ctl.signal,
      headers: { 'x-goog-api-key': key(), 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    if (!r.ok) {
      const err = new Error(`Gemini ${r.status}: ${(await r.text()).slice(0, 240)}`);
      (err as Error & { status?: number }).status = r.status;
      throw err;
    }
    return await r.json();
  } catch (e) {
    state.lastError = `${path.split('?')[0]}: ${e instanceof Error ? e.message : String(e)}`.slice(
      0,
      300
    );
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

function models(): Promise<ModelInfo[]> {
  g.__vbRouterModels ??= call('models?pageSize=1000', undefined, 8000)
    .then((j) => (j.models ?? []) as ModelInfo[])
    .catch(() => {
      g.__vbRouterModels = undefined;
      return [];
    });
  return g.__vbRouterModels;
}

const short = (n: string) => n.replace(/^models\//, '');

/** Candidates in preference order: stable before preview, newest first. */
async function candidates(method: string, prefer: RegExp[], fallback: string[]) {
  const all = (await models())
    .filter((m) => m.supportedGenerationMethods?.includes(method))
    .map((m) => short(m.name))
    .filter((n) => !/live|tts|image|audio|vision|robotics|computer/.test(n))
    .sort()
    .reverse();
  const out: string[] = [];
  for (const re of prefer) {
    const hits = all.filter((n) => re.test(n));
    out.push(
      ...hits.filter((n) => !/preview|exp/.test(n)),
      ...hits.filter((n) => /preview|exp/.test(n))
    );
  }
  return [...new Set([...out, ...fallback])];
}

async function withModel<T>(
  slot: 'embedModel' | 'judgeModel',
  env: string | undefined,
  list: () => Promise<string[]>,
  run: (model: string) => Promise<T>
): Promise<T> {
  if (env) {
    state[slot] = env;
    return run(env);
  }
  if (state[slot]) return run(state[slot]!);
  let last: unknown;
  for (const m of (await list()).slice(0, 4)) {
    try {
      const v = await run(m);
      state[slot] = m;
      return v;
    } catch (e) {
      last = e;
      // Only a "this model cannot do that" answer moves on to the next candidate.
      const s = (e as { status?: number }).status;
      if (s !== 400 && s !== 404) throw e;
    }
  }
  throw last ?? new Error('no usable model');
}

function unit(v: number[]): Float32Array {
  const out = new Float32Array(v.length);
  let n = 0;
  for (const x of v) n += x * x;
  n = Math.sqrt(n) || 1;
  for (let i = 0; i < v.length; i++) out[i] = v[i] / n;
  return out;
}

export const EMBED_DIM = 768;

/** Unit-length embeddings for up to 100 texts in one request. */
export async function embedBatch(texts: string[], timeoutMs: number): Promise<Float32Array[]> {
  return withModel(
    'embedModel',
    process.env.ROUTER_EMBED_MODEL,
    () =>
      candidates(
        'embedContent',
        [/^gemini-embedding-[\d.]+/, /embedding/],
        ['gemini-embedding-001']
      ),
    async (model) => {
      const req = (taskType: boolean) => ({
        requests: texts.map((t) => ({
          model: `models/${model}`,
          content: { parts: [{ text: t }] },
          outputDimensionality: EMBED_DIM,
          ...(taskType ? { taskType: 'SEMANTIC_SIMILARITY' } : {})
        }))
      });
      const noTask = (state.noTaskType ??= new Set());
      let j;
      try {
        j = await call(`models/${model}:batchEmbedContents`, req(!noTask.has(model)), timeoutMs);
      } catch (e) {
        if ((e as { status?: number }).status !== 400 || noTask.has(model)) throw e;
        noTask.add(model);
        j = await call(`models/${model}:batchEmbedContents`, req(false), timeoutMs);
      }
      const vecs = (j.embeddings ?? []) as { values: number[] }[];
      if (vecs.length !== texts.length) throw new Error('embedding count mismatch');
      return vecs.map((e) => unit(e.values));
    }
  );
}

/** One JSON answer from the small fast model, no thinking, temperature 0. */
export async function judgeJson(system: string, user: string, timeoutMs: number): Promise<unknown> {
  return withModel(
    'judgeModel',
    process.env.ROUTER_JUDGE_MODEL,
    () =>
      candidates(
        'generateContent',
        [/^gemini-[\d.]+-flash-lite/, /flash-lite/, /^gemini-[\d.]+-flash/],
        ['gemini-flash-lite-latest']
      ),
    async (model) => {
      const noThink = (state.noThinkingConfig ??= new Set());
      const req = (think: boolean) => ({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: {
          temperature: 0,
          maxOutputTokens: 256,
          responseMimeType: 'application/json',
          ...(think ? { thinkingConfig: { thinkingBudget: 0 } } : {})
        }
      });
      let j;
      try {
        j = await call(`models/${model}:generateContent`, req(!noThink.has(model)), timeoutMs);
      } catch (e) {
        if ((e as { status?: number }).status !== 400 || noThink.has(model)) throw e;
        noThink.add(model);
        j = await call(`models/${model}:generateContent`, req(false), timeoutMs);
        state.lastError = undefined;
      }
      const text = (
        (j.candidates?.[0]?.content?.parts ?? []) as { text?: string; thought?: boolean }[]
      )
        .filter((p) => !p.thought)
        .map((p) => p.text ?? '')
        .join('');
      const m = /\{[\s\S]*\}/.exec(text);
      if (!m) throw new Error(`judge returned no JSON: ${text.slice(0, 80)}`);
      return JSON.parse(m[0]);
    }
  );
}
