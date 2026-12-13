'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { LAYERS } from '@/features/platform/layers';
import type { CodebaseFacts, LiveFacts } from './api/types';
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
import { GuardChain } from './components/guard-chain';
import { LatencyBudget } from './components/latency-budget';
import { PolicyFlow } from './components/policy-flow';
import { BankMatrix, CodeComposition } from './components/portability';
import { RouterDiagram, ScalingChart } from './components/scaling';
import { SystemDiagram } from './components/system-diagram';
import { Topology } from './components/topology';
import { VoiceStack } from './components/voice-stack';
import { researchQueries } from './queries';

const TOC = [
  { id: 'system', label: 'How a call flows' },
  { id: 'policy', label: 'Model proposes, code decides' },
  { id: 'guards', label: 'Optional guards' },
  { id: 'latency', label: 'Speed' },
  { id: 'voice', label: 'Voice model choice' },
  { id: 'portability', label: 'One platform, many banks' },
  { id: 'scale', label: '1000 intents' },
  { id: 'onprem', label: 'Inside the bank' },
  { id: 'limits', label: 'Limitations' }
];

function layerFacts(id: string, live?: LiveFacts, code?: CodebaseFacts): string[] {
  if (!live) return [];
  const b = live.banks;
  switch (id) {
    case 'caller':
      return [
        'Verified upstream by the bank’s IVR (auth is out of scope here).',
        'Phone (DTMF 1/2 confirms) or web (on-screen confirmation card).'
      ];
    case 'channel':
      return [
        'Browser: WebRTC straight to the model, audio never transits our server.',
        'Phone: SIP gateway in the bank, same session contract.'
      ];
    case 'voice':
      return b.map(
        (x) =>
          `${x.name}: ${x.voice.provider} · ${x.voice.model} · voice ${x.voice.voice} · ${x.turn.type} (${x.turn.eagerness}), reasoning ${x.turn.reasoningEffort}`
      );
    case 'agent':
      return b.map(
        (x) =>
          `${x.name}: persona ${x.persona}, ${x.context.tools} tools (${x.context.toolSchemaChars.toLocaleString('en-US')} chars of schema), ${x.context.instructionChars.toLocaleString('en-US')} chars of instructions, generated from the pack`
      );
    case 'policy': {
      const rules = new Set(
        live.suite.runs.flatMap((r) => r.steps.flatMap((s) => s.rules.map((x) => x.id)))
      );
      return [
        `${rules.size} distinct rules fired across the eval suite, ${[...rules].filter((r) => r.startsWith('global.')).length} of them global.`,
        'Decisions: allow · confirm (read-back + yes) · deny · escalate to a human.'
      ];
    }
    case 'actions':
      return live.actions.map((a) => `${a.tool}: ${a.description}`);
    case 'adapter': {
      const per = code?.areas.find((a) => a.id === 'per-bank');
      return [
        ...b.map(
          (x) =>
            `${x.name}: ${x.adapter}${x.source === 'studio' ? ' (generated declarative mapping)' : ''}`
        ),
        ...(per
          ? [`${per.lines} lines of hand-written adapter code across ${per.files} banks.`]
          : [])
      ];
    }
    case 'core':
      return [
        'Simulated here with realistic shapes: Turkish legacy fields in kuruş, US nested JSON in cents with MCCs.'
      ];
    default:
      return [];
  }
}

export function ArchitectureView() {
  const { data: live } = useQuery(researchQueries.live());
  const { data: code } = useQuery(researchQueries.codebase());
  const [sel, setSel] = useState('policy');
  const layer = LAYERS.find((l) => l.id === sel);

  const suitePass = live
    ? live.suite.runs.filter((r) => r.passed).length / live.suite.runs.length
    : null;
  const perBank = code
    ? (() => {
        const shared = code.areas
          .filter((a) => a.kind === 'shared')
          .reduce((s, a) => s + a.lines, 0);
        const pb =
          (code.areas.find((a) => a.id === 'per-bank')?.lines ?? 0) +
          (code.areas.find((a) => a.id === 'config')?.lines ?? 0);
        const n = Math.max(1, code.bankFiles.length);
        return pb / n / (shared + pb);
      })()
    : null;

  return (
    <ResearchShell toc={TOC}>
      <Hero
        eyebrow='System card · Architecture'
        title='A voice agent a bank can actually deploy'
        abstract={
          <>
            A voice model talks to the caller. Anything that touches money or a card is decided by
            plain code with the bank’s own rules, never by the AI. Everything that differs between
            banks lives in a reviewed settings file. Every number on this page is read from the
            running system, so it stays current.
          </>
        }
        stats={[
          { value: live ? live.banks.length : '…', label: 'banks running on the same code path' },
          {
            value: suitePass !== null ? pct(suitePass) : '…',
            label: 'deterministic eval scenarios passing',
            hint: live ? `${live.suite.runs.length} runs, ${ago(live.suite.ranAt)}` : undefined
          },
          {
            value: live ? ms(live.toolPath.read.p95) : '…',
            label: 'p95 server tool path (policy + actions)',
            hint: 'in-process, simulated core'
          },
          {
            value: perBank !== null ? pct(perBank, 1) : '…',
            label: 'of a bank’s code is bank-specific',
            hint: 'adapter + pack vs shared platform'
          }
        ]}
        meta={
          <>
            Live facts {live ? `computed ${ago(live.generatedAt)}` : 'loading'} · code facts from
            build {code?.commit ? <code>{code.commit}</code> : ''}{' '}
            {code ? `(${ago(code.builtAt)})` : ''}
          </>
        }
      />

      <KeyPoints
        points={[
          {
            href: '#policy',
            title: 'The AI asks, code decides',
            body: 'Every action is checked against the bank’s rules in plain code before anything changes.'
          },
          {
            href: '#latency',
            title: 'Safety costs about a millisecond',
            body: 'Checks run in microseconds; the turn is dominated by the voice model.'
          },
          {
            href: '#portability',
            title: 'A new bank is settings, not a rebuild',
            body:
              perBank !== null
                ? `Only ${pct(perBank, 1)} of the code a bank needs is bank-specific.`
                : 'Only settings and a small adapter change per bank.'
          },
          {
            href: '#onprem',
            title: 'Runs inside the bank',
            body: 'One container on the bank’s servers; customer data stays inside.'
          }
        ]}
      />

      <Section
        id='system'
        n={1}
        kicker='How does a call flow?'
        title='The path of a call'
        takeaway='The caller talks to a voice model; every action the model wants goes through our server, where the bank’s rules decide.'
        lede='Click any box to see what it does and what changes from one bank to another. Boxes light up while a call is happening.'
      >
        <Figure
          n={1}
          title='Request path'
          caption='Audio goes from the caller straight to the voice model. Every tool call the model makes crosses into our server, where policy decides. Line counts are measured from the source tree at build time.'
          source='/api/research/live, /api/research/codebase, live event stream'
        >
          {code || live ? (
            <SystemDiagram live={live} code={code} selected={sel} onSelect={setSel} />
          ) : (
            <Skeleton h={260} />
          )}
          <div className='mt-6 grid gap-6 border-t pt-5 md:grid-cols-[220px_1fr]'>
            <div>
              <div className='text-sm font-semibold capitalize'>{layer?.name ?? sel}</div>
              <div className='text-muted-foreground text-xs'>{layer?.what}</div>
              {layer && (
                <div className='text-muted-foreground mt-2 text-xs'>Per bank: {layer.perBank}</div>
              )}
            </div>
            <ul className='text-muted-foreground space-y-1 text-xs'>
              {layerFacts(sel, live, code).map((f) => (
                <li key={f} className='border-b pb-1 last:border-0'>
                  {f}
                </li>
              ))}
            </ul>
          </div>
        </Figure>
      </Section>

      <Section
        id='policy'
        n={2}
        kicker='Can the AI move money on its own?'
        title='The model proposes, code decides'
        takeaway='No. The AI can only ask. Plain code checks the request against the bank’s rules and answers allow, confirm, deny or hand to a human.'
        lede='Pick a test scenario on the left to see each check it went through and the decision it got.'
      >
        <Figure
          n={2}
          title='Policy trace, replayed from the eval suite'
          caption='Each scenario of the deterministic suite runs in a throw-away runtime; the trace below is what the policy engine recorded. The bar is the distribution of outcomes over every proposal the suite made.'
          source='/api/research/live → suite.runs[].steps'
        >
          {live ? <PolicyFlow live={live} /> : <Skeleton h={420} />}
        </Figure>
      </Section>

      <Section
        id='guards'
        n={3}
        kicker='What extra safety can a bank switch on?'
        title='Optional guards per layer'
        takeaway='Each bank can turn on extra checks, like hiding card numbers or blocking prompt tricks. They cost microseconds and can only make a decision stricter.'
        lede='Switches here change the bank on this server right away.'
      >
        <Figure
          n={3}
          title='Guards per stage, live'
          caption='Switches change the selected bank on this server immediately (the next call uses them). Costs are live p50s once a guard has run, otherwise an in-process benchmark; a guard flashes when it fires on a real call.'
          source='/api/guards, guard.hit events, /api/research/live → guardBench'
        >
          {live ? <GuardChain live={live} /> : <Skeleton h={260} />}
        </Figure>
      </Section>

      <Section
        id='latency'
        n={4}
        kicker='How fast does the agent answer?'
        title='Where the time goes in one turn'
        takeaway='Most of a turn is the voice model and the caller’s own pause. Our own checks take about a millisecond, so safety does not slow the agent down.'
        lede='Solid bars are measured or come from the bank’s settings. Striped bars are targets we have not measured yet. Hover a bar for its source.'
      >
        <Figure
          n={4}
          title='Where the milliseconds go'
          caption={
            <>
              End-of-turn settings come from the bank pack. The server path is timed live; model
              first-audio uses the voice-to-voice eval median once a run is committed. With
              preambles on, the caller hears “let me check” while the tool runs, so perceived
              latency stops at the first audio. Hover a segment for its source.
            </>
          }
          source='bank pack voice.tuning, /api/research/live → toolPath + traffic, evals/results/voice.json'
        >
          {live ? (
            <LatencyBudget live={live} snapshots={code?.snapshots ?? []} />
          ) : (
            <Skeleton h={220} />
          )}
        </Figure>
      </Section>

      <Section
        id='voice'
        n={5}
        kicker='Which voice model, and why?'
        title='Voice model choice'
        takeaway='We buy the voice and own the brain: the model can be swapped per bank, while rules, tools and logs stay with us.'
        lede='Bars rank the models we compared on a public benchmark. Click one for its details.'
      >
        <Figure
          n={5}
          title='Speech models we evaluated'
          caption='Public benchmark numbers with their sources, plus our own blind A/B votes on Turkish and English banking lines from the Voice lab. The models currently running come from the loaded bank packs.'
          source='src/platform/voice/benchmarks.ts, /api/research/live → banks, voiceLab'
        >
          <VoiceStack live={live} />
        </Figure>
      </Section>

      <Section
        id='portability'
        n={6}
        kicker='What changes for a new bank?'
        title='One platform, many banks'
        takeaway='Only settings and, at most, a small adapter to the bank’s systems. The rest of the code is shared by every bank.'
      >
        <Figure
          n={6}
          title='Every bank, side by side'
          caption='Read from the configs the runtime has loaded right now, including any bank deployed from the Studio in this session.'
          source='/api/research/live → banks'
        >
          {live ? <BankMatrix live={live} /> : <Skeleton h={380} />}
        </Figure>
        <Figure
          n={7}
          title='Who owns which line of code'
          caption='Non-blank lines in the source tree. Simulated cores and the UI are excluded from the ratio; they are not what a bank deployment ships.'
          source='/api/research/codebase (computed at build)'
        >
          {code ? <CodeComposition code={code} live={live} /> : <Skeleton h={200} />}
        </Figure>
      </Section>

      <Section
        id='scale'
        n={7}
        kicker='Does this work for a thousand call reasons?'
        title='Scaling to 1000 intents'
        takeaway='Yes. A fast router maps each of ~1000 call reasons onto a handful of actions, so the AI always sees the same few tools.'
        lede='Giving the AI one tool per reason would make every call slower and less accurate (orange). Routing keeps it flat (blue).'
      >
        <Figure
          n={8}
          title='Context per turn vs. catalog size'
          caption='Projection from measured numbers: today’s tool schema and instruction sizes, at ~4 characters per token. Drag K to change how many tools the router hands to the voice model.'
          source='/api/research/live → banks[].context'
        >
          {live ? <ScalingChart live={live} /> : <Skeleton h={300} />}
        </Figure>
        <Figure
          n={9}
          title='The shipped router, on the live catalog'
          caption='Catalog size, capability mapping and routing accuracy on held-out synthetic phrasings (generated test sentences, not real calls) are computed from the active bank’s catalog on every refresh.'
          source='/api/research/live → catalogs'
        >
          {live ? <RouterDiagram live={live} /> : <Skeleton h={120} />}
        </Figure>
      </Section>

      <Section
        id='onprem'
        n={8}
        kicker='Where does it run?'
        title='Inside the bank'
        takeaway='One container on the bank’s own servers. Customer data and decisions stay inside; only the voice audio goes to the model provider.'
      >
        <Figure
          n={10}
          title='Deployment inside the bank'
          caption='Bank pack files and runtime variables are read from the repository at build time.'
          source='/api/research/codebase → bankFiles, env'
        >
          {code ? <Topology code={code} live={live} /> : <Skeleton h={360} />}
        </Figure>
      </Section>

      <Section id='limits' n={9} kicker='What is not real yet?' title='Limitations'>
        <Prose>
          <p>
            <strong>Simulated:</strong> the bank cores (realistic shapes, in memory), telephony
            (browser and a simulated phone; SIP is the production path) and persistence (in memory;
            Postgres and a queue in production). Authentication is out of scope: the caller is
            assumed verified by the bank’s IVR.
          </p>
          <p>
            <strong>Not yet measured:</strong> segments drawn hatched in Figure 4 are design
            budgets. They are replaced automatically when the voice-to-voice evals commit a run, and
            by live timings once real calls flow through this server.
          </p>
          <p>
            <strong>Projection:</strong> the all-tools line in Figure 8 is a counterfactual
            extrapolated from measured schema sizes; the routed design is what runs.
          </p>
        </Prose>
      </Section>
    </ResearchShell>
  );
}
