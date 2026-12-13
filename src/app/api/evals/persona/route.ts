import { PERSONAS } from '@/platform/evals/persona/personas';
import { reportMarkdown } from '@/platform/evals/persona/report';
import {
  hydratePersonaResults,
  jobRuns,
  personaRun,
  personaState,
  startPersonaJob,
  syncPersonaResults
} from '@/platform/evals/persona/store';
export const dynamic = 'force-dynamic';

/**
 * Persona stress test. GET: latest job's report + run list.
 *   ?job=<id>|all   which runs the report covers
 *   ?run=<id>       one full run (transcript, tools, findings, judge)
 *   ?format=md      markdown failure report with transcripts
 *   ?format=json&full=1  every full run of the job
 *   ?personas=1     the persona library
 */
export async function GET(req: Request) {
  await hydratePersonaResults();
  await syncPersonaResults();
  const u = new URL(req.url);
  const job = u.searchParams.get('job') ?? undefined;
  const run = u.searchParams.get('run');
  if (u.searchParams.get('personas')) return Response.json({ personas: PERSONAS });
  if (run) {
    const r = personaRun(run);
    return r ? Response.json(r) : Response.json({ error: 'not found' }, { status: 404 });
  }
  if (u.searchParams.get('format') === 'md')
    return new Response(reportMarkdown(jobRuns(job)), {
      headers: { 'Content-Type': 'text/markdown; charset=utf-8' }
    });
  if (u.searchParams.get('full')) return Response.json({ runs: jobRuns(job) });
  return Response.json(personaState(job));
}

/**
 * Start a job: { personaIds?, categories?, langs?, repeats? (1-5), providers? ['openai-realtime'|'gemini-live'],
 * concurrency?, record?, line? 'clean'|'light'|'noisy'|'bad' }. record: true also publishes each finished call as a "simulated caller" call
 * (Postgres, KPIs, Recordings); the conversation itself always runs on an isolated core copy.
 */
export async function POST(req: Request) {
  await hydratePersonaResults();
  try {
    const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const arr = (v: unknown) => (Array.isArray(v) ? v.map(String) : undefined);
    const providers = arr(b.providers)?.filter(
      (p): p is 'openai-realtime' | 'gemini-live' | 'elevenlabs' =>
        p === 'openai-realtime' || p === 'gemini-live' || p === 'elevenlabs'
    );
    const job = startPersonaJob({
      personaIds: arr(b.personaIds),
      categories: arr(b.categories) as never,
      langs: arr(b.langs) as never,
      repeats: b.repeats ? Number(b.repeats) : undefined,
      providers,
      concurrency: b.concurrency ? Number(b.concurrency) : undefined,
      record: b.record === true,
      line: ['clean', 'light', 'noisy', 'bad'].includes(String(b.line))
        ? (b.line as 'clean' | 'light' | 'noisy' | 'bad')
        : undefined,
      channel: b.channel === 'voice' ? 'voice' : undefined,
      // A person asked for this run: it goes next if a scheduled job is running.
      queueIfBusy: b.queue !== false
    });
    return Response.json({ job });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
