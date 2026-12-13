import 'server-only';
import { rt } from '../../runtime/state';
import { studio } from '../../studio/store';
import { voiceEvalsAvailable } from './openai';
import { persistVoiceResults, voiceStore, voiceSummary } from './results';
import type { AgentProvider } from './agent';
import { roundTripTasks } from './roundtrip';
import { sampleScenarios, V2V_SCENARIOS } from './scenarios';
import type { VoiceEvalState, VoiceJob, VoiceLayer } from './types';
import { runV2V } from './v2v';

function availableBanks(bankIds?: string[]) {
  const all = rt().banks.map((b) => ({
    id: b.id,
    languages: b.languages as ('tr' | 'en')[],
    defaultLanguage: b.defaultLanguage as string
  }));
  const pack = studio().pack;
  if (pack && !all.some((b) => b.id === pack.config.id))
    all.push({
      id: pack.config.id,
      languages: pack.config.languages as ('tr' | 'en')[],
      defaultLanguage: pack.config.defaultLanguage
    });
  return bankIds?.length ? all.filter((b) => bankIds.includes(b.id)) : all;
}

async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>) {
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.max(1, Math.min(n, items.length)) }, async () => {
      while (i < items.length) await fn(items[i++]);
    })
  );
}

/** The bank's configured voice stack (deployed bank or Studio candidate). */
export function providerOf(bankId: string): string | undefined {
  return (
    rt().banks.find((b) => b.id === bankId)?.voice.provider ??
    (studio().pack?.config.id === bankId ? studio().pack?.config.voice.provider : undefined)
  );
}

export function voiceState(): VoiceEvalState {
  const s = voiceStore();
  const banks = new Set(
    [...s.roundtrip.values()].map((c) => c.bankId).concat(s.v2v.map((r) => r.bankId))
  );
  return {
    available: voiceEvalsAvailable(),
    job: s.job,
    roundtrip: [...s.roundtrip.values()].sort((a, b) => a.id.localeCompare(b.id)),
    v2v: [...s.v2v].sort((a, b) => b.startedAt.localeCompare(a.startedAt)),
    providers: Object.fromEntries([...banks].map((b) => [b, providerOf(b) ?? '?'])),
    bankNames: Object.fromEntries(
      [...banks].map((b) => [
        b,
        rt().banks.find((x) => x.id === b)?.name ??
          (studio().pack?.config.id === b ? studio().pack?.config.name : undefined) ??
          b
      ])
    ),
    byIntent: Object.fromEntries([...banks].map((b) => [b, voiceSummary(b, providerOf(b))]))
  };
}

export function scenarioCatalog() {
  return V2V_SCENARIOS.map(({ id, title, lang, intent, persona }) => ({
    id,
    title,
    lang,
    intent,
    persona
  }));
}

/**
 * Start a background job (one at a time). Round-trip runs every critical case;
 * voice-to-voice runs a stratified sample (cost), or the named scenarios.
 */
export function startVoiceJob(opts: {
  layer: VoiceLayer;
  bankIds?: string[];
  sample?: number;
  scenarioIds?: string[];
  /** Force a voice stack; default = each bank's configured voice.provider. */
  provider?: AgentProvider;
}): VoiceJob {
  const s = voiceStore();
  if (s.job?.status === 'running') return s.job;
  if (!voiceEvalsAvailable()) throw new Error('OPENAI_API_KEY is not set on the server');
  const banks = availableBanks(opts.bankIds);
  if (!banks.length) throw new Error('no matching bank');
  const job: VoiceJob = {
    id: `vj_${Date.now().toString(36)}`,
    layer: opts.layer,
    provider: opts.provider ?? 'bank',
    bankIds: banks.map((b) => b.id),
    status: 'running',
    done: 0,
    total: 0,
    startedAt: new Date().toISOString()
  };
  s.job = job;

  const work = async () => {
    if (opts.layer === 'roundtrip') {
      const tasks = roundTripTasks(banks, opts.provider);
      job.total = tasks.length;
      await pool(tasks, Number(process.env.VOICE_EVAL_CONCURRENCY ?? 4), async (t) => {
        job.current = t.label;
        try {
          const c = await t.run();
          s.roundtrip.set(c.id, c);
        } catch (e) {
          // An infrastructure error is recorded as inconclusive, never as a pass.
          const [bankId] = t.label.split('.');
          s.roundtrip.set(t.label, {
            id: t.label,
            bankId,
            intent: 'card_freeze',
            lang: 'tr',
            direction: 'caller_says',
            condition: '-',
            source: '',
            spoken: '',
            heard: '',
            checks: [],
            passed: false,
            inconclusive: true,
            ms: 0,
            error: e instanceof Error ? e.message : String(e)
          });
        }
        job.done++;
      });
      await persistVoiceResults();
    } else {
      const picks: { sc: (typeof V2V_SCENARIOS)[number]; bankId: string }[] = [];
      // Each scenario runs on a bank native to its language when one is selected
      // (tr.* on the TR bank, en.* on the US bank): the scenarios' facts live there.
      // Native = some available bank speaks this language by default (not only the selected ones),
      // so a single-bank run of the TR bank never picks up en.* scenarios written for the US bank.
      const all = availableBanks();
      const native = (lang: string) => all.some((x) => x.defaultLanguage === lang);
      for (const b of banks) {
        const candidates = V2V_SCENARIOS.filter(
          (x) =>
            (native(x.lang) ? b.defaultLanguage === x.lang : b.languages.includes(x.lang)) &&
            (!opts.scenarioIds?.length || opts.scenarioIds.includes(x.id))
        );
        const chosen = opts.scenarioIds?.length
          ? candidates
          : sampleScenarios(candidates, opts.sample ?? 2);
        for (const sc of chosen) picks.push({ sc, bankId: b.id });
      }
      job.total = picks.length;
      await pool(picks, Number(process.env.V2V_CONCURRENCY ?? 3), async ({ sc, bankId }) => {
        job.current = `${bankId}: ${sc.title}`;
        const { run, wav } = await runV2V(sc, bankId, opts.provider);
        if (wav) s.recordings.set(run.id, wav);
        s.v2v.push(run);
        await persistVoiceResults(wav ? { bankId, id: run.id, wav } : undefined);
        if (s.v2v.length > 60) {
          const dropped = s.v2v.splice(0, s.v2v.length - 60);
          for (const d of dropped) s.recordings.delete(d.id);
        }
        job.done++;
      });
    }
  };

  work()
    .then(() => {
      job.status = 'done';
    })
    .catch((e) => {
      job.status = 'error';
      job.error = e instanceof Error ? e.message : String(e);
    })
    .finally(() => {
      job.finishedAt = new Date().toISOString();
      job.current = undefined;
    });
  return job;
}
