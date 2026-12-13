'use client';

import { useQuery } from '@tanstack/react-query';
import {
  Figure,
  Hero,
  Prose,
  ResearchShell,
  Section,
  Skeleton,
  ago,
  ms,
  pct
} from './components/editorial';
import {
  CompilerPipeline,
  EvalPyramid,
  ShadowFigure,
  SuiteMatrix
} from './components/methodology-figures';
import { researchQueries } from './queries';

const TOC = [
  { id: 'compiler', label: 'Deployment compiler' },
  { id: 'pyramid', label: 'Eval pyramid' },
  { id: 'suite', label: 'Deterministic suite' },
  { id: 'shadow', label: 'Shadow mode' },
  { id: 'gate', label: 'Promotion gate' },
  { id: 'repro', label: 'Reproducing these numbers' }
];

export function MethodologyView() {
  const { data: live } = useQuery(researchQueries.live());
  const { data: code } = useQuery(researchQueries.codebase());
  const { data: voiceApi } = useQuery(researchQueries.voice());
  const s = live?.shadow;
  const suitePassed = live?.suite.runs.filter((r) => r.passed).length ?? 0;
  const ready = s?.intents.filter((i) => i.recommendation === 'live').length;

  return (
    <ResearchShell toc={TOC}>
      <Hero
        eyebrow='Methodology'
        title='From a bank’s raw materials to a live agent, with evidence at every step'
        abstract={
          <>
            Onboarding a bank is treated as compilation: call transcripts, procedures and an API
            spec go in; a bank pack comes out, and it only reaches callers after passing the
            platform’s eval suite and agreeing with the bank’s own human agents on historical calls.
            Every figure below is recomputed by the running system.
          </>
        }
        stats={[
          {
            value: s ? pct((s.agree + s.deviations) / s.calls) : '…',
            label: 'policy agreement with human agents in shadow',
            hint: s ? `${s.calls} historical calls, ${s.bankName}` : undefined
          },
          {
            value: live ? `${suitePassed}/${live.suite.runs.length}` : '…',
            label: 'deterministic scenarios passing across all banks',
            hint: live ? `ran ${ago(live.suite.ranAt)} in ${ms(live.suite.ms)}` : undefined
          },
          {
            value: s ? `${ready}/${s.intents.length}` : '…',
            label: 'compiled intents that clear the promotion gate'
          },
          {
            value: code ? `${code.tests.cases}` : '…',
            label: 'unit tests gate every pull request',
            hint: code ? `${code.tests.files} test files` : undefined
          }
        ]}
        meta={
          <>
            Live facts {live ? `computed ${ago(live.generatedAt)}` : 'loading'}
            {s
              ? ` · shadow source: ${s.source === 'studio' ? 'the pack currently in the Studio' : 'the reviewed compile of the demo materials'}`
              : ''}
          </>
        }
      />

      <Section
        id='compiler'
        n={1}
        title='The deployment compiler'
        lede='Six stages. The first three turn documents into a typed, cited bank pack; the last three decide whether it is allowed to talk to customers.'
      >
        <Figure
          n={1}
          title='Pipeline status'
          caption='Click a stage. Metrics come from the Studio state on this server.'
          source='/api/research/live → shadow, pipeline'
        >
          {live ? <CompilerPipeline live={live} /> : <Skeleton h={160} />}
        </Figure>
      </Section>

      <Section
        id='pyramid'
        n={2}
        title='The eval pyramid'
        lede='Cheap deterministic checks run on every change; expensive, realistic voice evals run less often. Each tier catches failures the one below cannot see.'
      >
        <Figure
          n={2}
          title='Tiers and their latest results'
          caption='The bottom tier runs live on page load. Upper tiers show their latest committed run, or “pending” when none exists yet.'
          source='/api/research/live, evals/results/*.json, /api/evals/voice'
        >
          {live ? (
            <EvalPyramid
              live={live}
              snapshots={code?.snapshots ?? []}
              voiceApi={voiceApi ?? null}
            />
          ) : (
            <Skeleton h={340} />
          )}
        </Figure>
      </Section>

      <Section
        id='suite'
        n={3}
        title='Deterministic suite'
        lede='The same scenarios run against every bank pack, each in a fresh isolated runtime with a fresh simulated core. A bank only ships when this is green.'
      >
        <Figure
          n={3}
          title='Scenario × bank'
          caption='Green: pass. Hover a cell for the tool proposals and policy decisions it produced.'
          source='/api/research/live → suite.runs'
        >
          {live ? <SuiteMatrix live={live} /> : <Skeleton h={400} />}
        </Figure>
      </Section>

      <Section
        id='shadow'
        n={4}
        title='Shadow mode'
        lede='Before an intent takes traffic, the agent re-decides every historical call and is compared with what the human agent did. Disagreements where the human broke the written procedure are flagged to QA, not counted against the agent.'
      >
        <Figure
          n={4}
          title='Agent vs. human on historical calls'
          caption='Each square is one call. Raw agreement counts every difference; policy agreement excludes documented human deviations.'
          source='/api/research/live → shadow'
        >
          {s && live ? <ShadowFigure shadow={s} gate={live.gate} /> : <Skeleton h={360} />}
        </Figure>
      </Section>

      <Section id='gate' n={5} title='Promotion gate'>
        <Prose>
          {live ? (
            <p>
              An intent is recommended for live traffic only when <strong>all</strong> of its suite
              scenarios pass, it has at least <strong>{live.gate.minCalls}</strong> historical
              calls, intent accuracy is at least <strong>{pct(live.gate.minIntentAccuracy)}</strong>{' '}
              and policy agreement is at least <strong>{pct(live.gate.minPolicyAgreement)}</strong>.
              Otherwise it stays in shadow, where humans keep handling the calls and the agent keeps
              being scored. Human handoff is always live. Going live is a per-intent switch in the
              Studio and takes effect on the next call.
            </p>
          ) : (
            <Skeleton h={80} />
          )}
        </Prose>
      </Section>

      <Section id='repro' n={6} title='Reproducing these numbers'>
        <Prose>
          <p>
            <code>bun run test</code> runs the deterministic suite and the compiler tests.{' '}
            <code>bun run eval:conversation</code> runs the text conversation evals against the real
            model. The live endpoint <code>/api/research/live</code> recomputes the suite, the
            shadow replay and the tool-path timing (cached for 15 s);{' '}
            <code>/api/research/codebase</code> is generated at build
            {code?.commit ? (
              <>
                {' '}
                from commit <code>{code.commit}</code>
              </>
            ) : null}
            .
          </p>
        </Prose>
      </Section>
    </ResearchShell>
  );
}
