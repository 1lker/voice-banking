'use client';

import { shadowWords } from './components/shadow-words';
import { useQuery } from '@tanstack/react-query';
import { BankCollaboration } from './components/bank-collaboration';
import {
  Figure,
  Hero,
  KeyPoints,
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
  { id: 'bank', label: 'Working with the bank' },
  { id: 'compiler', label: 'From documents to a live agent' },
  { id: 'pyramid', label: 'How we test' },
  { id: 'suite', label: 'Every scenario, every bank' },
  { id: 'shadow', label: 'Shadow' },
  { id: 'gate', label: 'When it goes live' },
  { id: 'repro', label: 'Reproducing these numbers' }
];

export function MethodologyView() {
  const { data: live } = useQuery(researchQueries.live());
  const { data: code } = useQuery(researchQueries.codebase());
  const s = live?.shadow;
  const w = s ? shadowWords(s) : null;
  const suitePassed = live?.suite.runs.filter((r) => r.passed).length ?? 0;
  const ready = s?.intents.filter((i) => i.recommendation === 'live').length;

  return (
    <ResearchShell toc={TOC}>
      <Hero
        eyebrow='Methodology'
        title='From a bank’s raw materials to a live agent, with evidence at every step'
        abstract={
          <>
            The bank gives us its test scenarios, procedures and whatever else it can share; call
            transcripts usually stay inside the bank. We turn them into a settings file for the
            agent, then prove it is safe: automatic tests, a shadow replay of the bank’s scenarios
            against the outcomes it expects (and, inside the bank, of live calls), and a sign-off by
            the bank’s test team. Every number below is read from the running system.
          </>
        }
        stats={[
          {
            value: s ? `${s.agree}/${s.calls}` : '…',
            label: w ? `${w.unit} where the agent reached ${w.ref}` : 'shadow replay',
            hint:
              s && w
                ? s.deviations > 0
                  ? `${s.deviations === 1 ? 'In the other one' : `In ${s.deviations} others`} ${w.deviation} · ${s.bankName}`
                  : s.bankName
                : undefined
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
            label: 'automated test cases in the repo',
            hint: code
              ? `${code.tests.files} test files, run before each merge; CI itself runs a typecheck`
              : undefined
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

      <KeyPoints
        points={[
          {
            href: '#bank',
            title: 'The bank brings the scenarios',
            body: 'Their experts and test team work with us at every step, and sign off before go-live.'
          },
          {
            href: '#compiler',
            title: 'Documents become settings',
            body: s
              ? `${s.materials.files} source files became ${s.intents.length} intents, each rule citing its document.`
              : 'Documents are compiled into a reviewed settings file.'
          },
          {
            href: '#shadow',
            title: 'Checked in shadow first',
            body:
              s && w
                ? `The agent reached ${w.ref} on ${s.agree} of ${s.calls} ${w.unit}, without acting.`
                : 'The agent re-decides the bank’s cases without acting.'
          },
          {
            href: '#gate',
            title: 'Live one call reason at a time',
            body: 'Anything not proven stays in shadow while humans keep handling it.'
          }
        ]}
      />

      <Section
        id='bank'
        n={1}
        kicker='Who brings what?'
        title='Working with the bank'
        takeaway='The bank gives us its scenarios and joins every step. Their test team evaluates with us, and nothing reaches customers before they sign off.'
      >
        <Figure
          n={1}
          title='Who does what, step by step'
          caption='Our side’s numbers come from the bank currently in the Studio.'
          source='/api/research/live → shadow, suite'
        >
          {live ? <BankCollaboration live={live} /> : <Skeleton h={300} />}
        </Figure>
      </Section>

      <Section
        id='compiler'
        n={2}
        kicker='How does a new bank get onboarded?'
        title='From documents to a live agent'
        takeaway='Six steps: the first three turn the bank’s documents into settings, the last three prove those settings are safe before any customer hears them.'
        lede='Click a step to see what it does.'
      >
        <Figure
          n={2}
          title='Pipeline status'
          caption='Click a stage. Metrics come from the Studio state on this server.'
          source='/api/research/live → shadow, pipeline'
        >
          {live ? <CompilerPipeline live={live} /> : <Skeleton h={160} />}
        </Figure>
      </Section>

      <Section
        id='pyramid'
        n={3}
        kicker='How do we know it works?'
        title='Four layers of testing'
        takeaway='Cheap automatic checks run on every change; slower tests with real voices run less often. Each layer catches problems the one below cannot.'
      >
        <Figure
          n={3}
          title='Tiers and their latest results'
          caption='The bottom tier runs live on page load. Upper tiers show their latest committed run, or “pending” when none exists yet.'
          source='/api/research/live → suite, voice eval store, traffic'
        >
          {live ? (
            <EvalPyramid live={live} snapshots={code?.snapshots ?? []} />
          ) : (
            <Skeleton h={340} />
          )}
        </Figure>
      </Section>

      <Section
        id='suite'
        n={4}
        kicker='Does every bank pass the same tests?'
        title='Every scenario, every bank'
        takeaway='Yes. The same test scenarios run against every bank, each in a clean copy of the system. Green means it passed.'
        lede='Hover a cell to see what the agent tried and what the rules decided.'
      >
        <Figure
          n={4}
          title='Scenario × bank'
          caption='Green: pass. Hover a cell for the tool proposals and policy decisions it produced.'
          source='/api/research/live → suite.runs'
        >
          {live ? <SuiteMatrix live={live} /> : <Skeleton h={400} />}
        </Figure>
      </Section>

      <Section
        id='shadow'
        n={5}
        kicker='Would the agent decide what the bank expects?'
        title='Shadow: decide, but don’t act'
        takeaway='Before a call reason goes live, the agent re-decides the bank’s own test scenarios without acting, and we compare each decision with the outcome the bank expects. Inside the bank, the same comparison runs in place on live calls taken by staff, so transcripts never leave.'
        lede='When the bank’s expected outcome conflicts with its own written rule and the agent followed the rule, the case goes back to the bank’s test team and does not count against the agent.'
      >
        <Figure
          n={5}
          title={
            w
              ? `Agent vs. ${w.refShort === 'expected' ? 'expected outcome' : 'human'}, ${w.unit}`
              : 'Shadow replay'
          }
          caption='Each square is one case. Raw agreement counts every difference; policy agreement excludes cases where the reference broke the bank’s written rule.'
          source='/api/research/live → shadow'
        >
          {s && live ? <ShadowFigure shadow={s} gate={live.gate} /> : <Skeleton h={360} />}
        </Figure>
      </Section>

      <Section
        id='gate'
        n={6}
        kicker='Who decides when it goes live?'
        title='When a call reason goes live'
      >
        <Prose>
          {live ? (
            <p>
              An intent is recommended for live traffic only when <strong>all</strong> of its suite
              scenarios pass, it has at least <strong>{live.gate.minCalls}</strong> shadow cases
              (test scenarios before go-live, live calls inside the bank), intent accuracy is at
              least <strong>{pct(live.gate.minIntentAccuracy)}</strong> and policy agreement is at
              least <strong>{pct(live.gate.minPolicyAgreement)}</strong>. Otherwise it stays in
              shadow, where humans keep handling the calls and the agent keeps being scored. Human
              handoff is always live. The bank’s test team reviews the same evidence and signs off
              before an intent is switched live. Going live is a per-intent switch in the Studio and
              takes effect on the next call.
            </p>
          ) : (
            <Skeleton h={80} />
          )}
        </Prose>
      </Section>

      <Section id='repro' n={7} title='Reproducing these numbers'>
        <Prose>
          <p>
            <code>bun run test</code> runs the deterministic suite and the compiler tests.{' '}
            <code>bun run eval:conversation</code> runs the text conversation evals against the real
            model. The live endpoint <code>/api/research/live</code> recomputes the suite, the
            shadow replay and the timings when the server starts, and again only when a bank pack or
            the Studio report changes, so a live call is never slowed down;{' '}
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
