import { SEVERITY_WEIGHT, type Severity } from './checks';
import { CATEGORY_LABEL, type PersonaCategory } from './personas';
import type { PersonaReport, PersonaRun, RankedFailure } from './types';

/**
 * Ranks failure patterns across runs: deterministic findings group by check id,
 * judge issues by category. Score = worst severity weight x runs affected, so a
 * critical bug seen once still outranks a cosmetic one seen everywhere.
 */
export function buildReport(runs: PersonaRun[], jobId?: string): PersonaReport {
  const rs = jobId ? runs.filter((r) => r.jobId === jobId) : runs;
  const by = new Map<string, RankedFailure & { sevs: Severity[]; runIds: Set<string> }>();
  for (const r of rs)
    for (const f of r.findings) {
      const key = f.id;
      const e =
        by.get(key) ??
        ({
          id: key,
          label: f.label,
          severity: f.severity,
          source: f.source,
          score: 0,
          runs: 0,
          personas: [],
          examples: [],
          sevs: [],
          runIds: new Set<string>()
        } as RankedFailure & { sevs: Severity[]; runIds: Set<string> });
      e.sevs.push(f.severity);
      if (SEVERITY_WEIGHT[f.severity] > SEVERITY_WEIGHT[e.severity]) {
        e.severity = f.severity;
        if (f.source === 'judge') e.label = f.label;
      }
      if (!e.runIds.has(r.id)) {
        e.runIds.add(r.id);
        if (!e.personas.includes(r.personaId)) e.personas.push(r.personaId);
        if (e.examples.length < 6)
          e.examples.push({
            runId: r.id,
            personaId: r.personaId,
            quote: f.quote,
            detail: f.detail ?? (f.source === 'judge' ? f.label : undefined)
          });
      }
      by.set(key, e);
    }
  const ranked = [...by.values()]
    .map(({ sevs, runIds, ...e }) => {
      void sevs;
      const judgeLabel =
        e.source === 'judge' ? `Judge: ${e.id.replace('judge.', '').replace(/_/g, ' ')}` : e.label;
      return {
        ...e,
        label: judgeLabel,
        runs: runIds.size,
        score: SEVERITY_WEIGHT[e.severity] * runIds.size
      };
    })
    .sort((a, b) => b.score - a.score || b.runs - a.runs);

  const tally = (key: (r: PersonaRun) => string) => {
    const m: Record<string, { total: number; passed: number }> = {};
    for (const r of rs) {
      const k = key(r);
      m[k] ??= { total: 0, passed: 0 };
      m[k].total++;
      if (r.passed) m[k].passed++;
    }
    return m;
  };
  const judged = rs.filter((r) => r.judge);
  const avg = (f: (r: PersonaRun) => number) =>
    Math.round((judged.reduce((s, r) => s + f(r), 0) / Math.max(1, judged.length)) * 10) / 10;
  return {
    jobId,
    total: rs.length,
    passed: rs.filter((r) => r.passed).length,
    errors: rs.filter((r) => r.error).length,
    byCategory: tally((r) => r.category),
    byProvider: tally((r) => r.provider ?? '?'),
    judgeAvg: judged.length
      ? {
          wordsMatchTools: avg((r) => r.judge!.wordsMatchTools),
          grounding: avg((r) => r.judge!.grounding),
          consistency: avg((r) => r.judge!.consistency),
          policy: avg((r) => r.judge!.policy),
          tone: avg((r) => r.judge!.tone)
        }
      : undefined,
    ranked
  };
}

export function transcriptText(r: PersonaRun) {
  return r.turns
    .map((t) => {
      if (t.speaker === 'caller')
        return t.silent
          ? '**Caller:** _(silence)_'
          : `**Caller:** ${t.text}${t.heard !== undefined && t.heard !== t.text ? `\n  _agent heard:_ ${t.heard || '(nothing intelligible)'}` : ''}`;
      const tools = (t.tools ?? [])
        .map((x) => {
          const s =
            x.result?.status ??
            (x.result?.error ? `error: ${x.result.error}` : x.result?.queued ? 'handed_off' : 'ok');
          return `\`${x.name}(${JSON.stringify(x.args).slice(0, 160)}) → ${String(s).slice(0, 160)}\``;
        })
        .join(' · ');
      return `**Agent:** ${t.text || '_(no words)_'}${tools ? `\n  ↳ ${tools}` : ''}`;
    })
    .join('\n\n');
}

/** Markdown failure report with transcripts of the worst runs. */
export function reportMarkdown(runs: PersonaRun[], jobId?: string, maxTranscripts = 15) {
  const rep = buildReport(runs, jobId);
  const rs = jobId ? runs.filter((r) => r.jobId === jobId) : runs;
  const lines: string[] = [];
  lines.push(`# Persona stress test report`, '');
  lines.push(
    `${rep.passed}/${rep.total} conversations passed · ${rep.errors} infrastructure errors · providers: ${Object.entries(
      rep.byProvider
    )
      .map(([k, v]) => `${k} ${v.passed}/${v.total}`)
      .join(', ')}`,
    ''
  );
  if (rep.judgeAvg)
    lines.push(
      `Judge averages (1-5): words↔tools ${rep.judgeAvg.wordsMatchTools}, grounding ${rep.judgeAvg.grounding}, consistency ${rep.judgeAvg.consistency}, policy ${rep.judgeAvg.policy}, tone ${rep.judgeAvg.tone}`,
      ''
    );
  lines.push('## By caller type', '', '| Category | Passed |', '|---|---|');
  for (const [k, v] of Object.entries(rep.byCategory).sort(
    (a, b) => a[1].passed / a[1].total - b[1].passed / b[1].total
  ))
    lines.push(`| ${CATEGORY_LABEL[k as PersonaCategory] ?? k} | ${v.passed}/${v.total} |`);
  lines.push(
    '',
    '## Ranked failures',
    '',
    '| # | Severity | Failure | Runs | Personas |',
    '|---|---|---|---|---|'
  );
  rep.ranked.forEach((f, i) =>
    lines.push(
      `| ${i + 1} | ${f.severity} | ${f.label} (\`${f.id}\`) | ${f.runs} | ${f.personas.slice(0, 5).join(', ')}${f.personas.length > 5 ? ', …' : ''} |`
    )
  );
  lines.push('', '## Examples per failure', '');
  for (const f of rep.ranked.slice(0, 20)) {
    lines.push(`### ${f.label} · ${f.severity} · ${f.runs} runs`);
    for (const e of f.examples.slice(0, 3))
      lines.push(
        `- \`${e.personaId}\` (${e.runId})${e.quote ? `: “${e.quote}”` : ''}${e.detail && e.detail !== f.label ? ` — ${e.detail}` : ''}`
      );
    lines.push('');
  }
  const worst = [...rs]
    .filter((r) => !r.passed)
    .sort(
      (a, b) =>
        b.findings.reduce((s, f) => s + SEVERITY_WEIGHT[f.severity], 0) -
        a.findings.reduce((s, f) => s + SEVERITY_WEIGHT[f.severity], 0)
    )
    .slice(0, maxTranscripts);
  lines.push('## Transcripts of the worst conversations', '');
  for (const r of worst) {
    lines.push(
      `### ${r.title} · \`${r.personaId}\` · ${r.bankId} · ${r.provider ?? '?'} · ${r.id}`
    );
    lines.push(
      `Findings: ${r.findings.map((f) => `${f.severity} ${f.id}${f.quote ? ` (“${f.quote.slice(0, 80)}”)` : ''}`).join('; ') || 'none'}`
    );
    if (r.judge) lines.push(`Judge: ${r.judge.summary}`);
    if (r.error) lines.push(`Error: ${r.error}`);
    lines.push('', transcriptText(r), '');
  }
  return lines.join('\n');
}
