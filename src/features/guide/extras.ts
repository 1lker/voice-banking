/**
 * Where each page's data comes from and what to say about it in the demo.
 * Keyed by the page URL used in the guide. Kept next to the guide so it changes
 * with the pages; evals/guide.test.ts fails when a nav page has no entry.
 */
export type SourceKind = 'live' | 'stored' | 'sandbox' | 'model' | 'build' | 'config';

export interface DataSource {
  /** What the number or panel is. */
  what: string;
  kind: SourceKind;
  /** Where it is read from, in plain words (API route or file). */
  from: string;
}

export interface PageExtra {
  /** What the page is for, in one plain sentence anyone can follow. */
  plain: string;
  data: DataSource[];
  /** One or two sentences to say on stage. */
  demo: string;
}

export const SOURCE_KINDS: Record<SourceKind, { label: string; hint: string }> = {
  live: {
    label: 'Live',
    hint: 'computed by the running server on each request'
  },
  stored: {
    label: 'Stored',
    hint: 'real calls and runs kept in Postgres / Cloud Storage'
  },
  sandbox: {
    label: 'Sandbox core',
    hint: 'simulated bank backend standing in for the core API'
  },
  model: { label: 'Model', hint: 'produced by a real AI model at run time' },
  build: {
    label: 'Build',
    hint: 'computed from the code when it was deployed'
  },
  config: {
    label: 'Bank pack',
    hint: 'a value in the bank’s reviewed YAML file'
  }
};

export const PAGE_EXTRAS: Record<string, PageExtra> = {
  '/dashboard/overview': {
    plain: 'The front door: what the platform does and how the live bank is doing.',
    data: [
      {
        what: 'Resolution, cost and saving tiles',
        kind: 'stored',
        from: 'completed calls on the active bank (/api/state, Postgres)'
      },
      {
        what: 'Human baseline cost',
        kind: 'config',
        from: 'bank pack economics, an assumption, not measured'
      },
      {
        what: 'Working / sandbox / vision tags',
        kind: 'build',
        from: 'module list in the code'
      }
    ],
    demo: 'Agents do the work, people handle the exceptions. Every tile here comes from calls that really happened on this bank; the human cost is the bank’s own assumption.'
  },
  '/dashboard/studio#sources': {
    plain: 'What the bank gave us to learn from.',
    data: [
      {
        what: 'Source tiles and file viewer',
        kind: 'build',
        from: 'studio-materials/<bank> shipped with the code, or an uploaded bundle'
      },
      {
        what: '“Ask the bank” list',
        kind: 'model',
        from: 'the compiler’s gap report: rules the documents do not state'
      }
    ],
    demo: 'Banks will not hand us transcripts, so the Studio runs inside the bank and reads what they can share. Only the pack and metrics leave.'
  },
  '/dashboard/studio#compile': {
    plain: 'Turns the bank’s documents into the agent’s settings.',
    data: [
      {
        what: 'Compiled parts (intents, policies, persona, adapter mapping)',
        kind: 'model',
        from: 'OpenAI Responses API when the LLM badge is green; reviewed cache otherwise'
      },
      {
        what: 'Citations on each value',
        kind: 'model',
        from: 'the source file and line the compiler took it from'
      }
    ],
    demo: 'This is the forward-deployed engineer’s week, done by the compiler in about a minute, with every value citing the document it came from.'
  },
  '/dashboard/banks': {
    plain: 'The finished settings for each bank, side by side.',
    data: [
      {
        what: 'Bank cards and config file',
        kind: 'config',
        from: 'banks/<id>.yaml'
      },
      {
        what: 'Core data',
        kind: 'sandbox',
        from: 'the bank’s core adapter over the simulated core'
      },
      {
        what: 'Generated agent prompt and tools',
        kind: 'live',
        from: 'built from the pack on request'
      }
    ],
    demo: 'Same code, two banks in two countries. Switching bank changes the persona, rails, limits and core format; no code changes.'
  },
  '/dashboard/catalog': {
    plain: 'Every reason a customer might call, and whether the agent may handle it yet.',
    data: [
      {
        what: 'Intent counts and dials',
        kind: 'config',
        from: 'seed catalog + banks/<id>.catalog.yaml overlay + Studio-compiled intents + the bank’s own edits'
      },
      {
        what: 'Intents the bank added, edited or removed',
        kind: 'stored',
        from: 'Postgres (catalog_custom_intents), re-applied after every deploy'
      },
      {
        what: 'Router result in “Try the router”',
        kind: 'live',
        from: 'the server-side router cascade on your sentence'
      },
      {
        what: 'Out-of-distribution eval',
        kind: 'stored',
        from: 'committed snapshot, or a fresh run on this server'
      }
    ],
    demo: 'Every reason a customer calls, each with its own go-live dial. This is call steering: the router decides in under a millisecond and abstains when unsure.'
  },
  '/dashboard/evals': {
    plain: 'The tests that prove the agent works before a customer hears it.',
    data: [
      {
        what: 'Bank-pack suite',
        kind: 'live',
        from: 'deterministic scenarios run in an isolated runtime per bank'
      },
      {
        what: 'Persona stress test',
        kind: 'model',
        from: 'simulated callers against the real agent, LLM judge'
      },
      {
        what: 'Round-trip and voice-to-voice results',
        kind: 'stored',
        from: 'voice eval store (Cloud Storage) and committed snapshots'
      }
    ],
    demo: 'Four layers, cheapest first. The bank’s test team runs these with us, and nothing goes live until its gate is green.'
  },
  '/dashboard/studio#shadow': {
    plain: 'The agent decides real cases without acting, and we check it.',
    data: [
      {
        what: 'Agree / deviation / mismatch per call',
        kind: 'live',
        from: 'agent decisions on the bank’s test scenarios (or past calls, if the bank shared any) vs. the outcome the bank expects'
      }
    ],
    demo: 'Banks keep their transcripts, so before go-live the agent re-decides the bank’s own test scenarios without acting. Inside the bank, the same check runs in place on live calls. Every disagreement goes to the bank’s test team.'
  },
  '/dashboard/studio#live': {
    plain: 'Switch the agent on, one call reason at a time.',
    data: [
      {
        what: 'Per-intent rollout state',
        kind: 'live',
        from: 'Studio state in server memory (lost on restart by design)'
      },
      {
        what: 'Promotion gate',
        kind: 'build',
        from: 'SHADOW_GATE thresholds in the code'
      }
    ],
    demo: 'Go-live is per call reason, not a big bang. Anything not proven stays in shadow, and one click rolls an intent back.'
  },
  '/dashboard/talk': {
    plain: 'Bank staff change a rule by saying it out loud.',
    data: [
      {
        what: 'Pack diff and the sentence it cites',
        kind: 'model',
        from: 'the ops agent turning speech into a whitelisted policy change'
      },
      {
        what: 'Eval result on the change',
        kind: 'live',
        from: 'suite re-run against the patched pack'
      }
    ],
    demo: 'The scarce input is what the bank’s staff know. Their ops lead says a rule; it becomes a tested pack change that a person approves.'
  },
  '/dashboard/agent': {
    plain: 'Talk to the agent yourself and watch every decision.',
    data: [
      {
        what: 'Conversation',
        kind: 'model',
        from: 'the selected realtime voice model (Gemini Live, OpenAI Realtime or ElevenLabs)'
      },
      {
        what: 'Tool calls and policy rules',
        kind: 'live',
        from: 'server tool path: adapter, policy engine, actions'
      },
      {
        what: 'Balances, cards, transactions',
        kind: 'sandbox',
        from: 'simulated core behind the bank’s adapter'
      }
    ],
    demo: 'The model proposes, code decides. Watch the right panel: every action the model asks for is checked against the bank’s rules before anything changes.'
  },
  '/call': {
    plain: 'What the customer sees: a normal phone call.',
    data: [
      {
        what: 'The call',
        kind: 'model',
        from: 'same voice agent as the Voice agent page, hands-free with turn detection'
      }
    ],
    demo: 'This is what the customer experiences: a phone call, with the bank’s persona, in Turkish or English.'
  },
  '/kiosk': {
    plain: 'A self-service screen in a branch: the digital teller.',
    data: [
      {
        what: 'The session',
        kind: 'model',
        from: 'same voice agent, bank pack and tools as the phone call, hands-free, with on-screen confirm'
      }
    ],
    demo: 'A new channel, not a new product: the bank pack that runs the phone line also runs a branch kiosk, and a handoff goes to the same human queue.'
  },
  '?film=1': {
    plain: 'A 16-second intro film of the product.',
    data: [
      {
        what: 'The film',
        kind: 'build',
        from: 'a 16-second video shipped with the app (public/film/freya-intro.mp4)'
      }
    ],
    demo: 'Play it before the cover: one call, four words, and why every bank we compile makes the next one faster.'
  },
  '/dashboard/voice-lab': {
    plain: 'How we chose the voice: blind listening plus measurements.',
    data: [
      {
        what: 'Samples',
        kind: 'model',
        from: 'each candidate voice generating the same line live'
      },
      {
        what: 'Votes',
        kind: 'stored',
        from: 'blind A/B votes kept across deploys'
      },
      {
        what: 'First audio and intelligibility',
        kind: 'live',
        from: '“Measure all”: timing plus an independent transcriber'
      }
    ],
    demo: 'We picked the voice by listening blind and measuring, not by vendor claims. Vote on a pair and the names appear.'
  },
  '/dashboard/console': {
    plain: 'What the bank’s supervisors see during the day.',
    data: [
      {
        what: 'Calls, transcripts, tool calls',
        kind: 'stored',
        from: 'live event stream + Postgres'
      },
      {
        what: 'Exception queue',
        kind: 'live',
        from: 'cases the agents could not or should not decide'
      },
      {
        what: 'Cost tiles',
        kind: 'config',
        from: 'minutes × model rate and the pack’s human baseline (estimates)'
      }
    ],
    demo: 'What the bank’s operations team sees: every decision with the rule that allowed it, and a queue that holds only the exceptions.'
  },
  '/dashboard/calls': {
    plain: 'Every call, with recording, transcript and why each decision was made.',
    data: [
      {
        what: 'Call list, recordings, transcripts',
        kind: 'stored',
        from: 'Postgres + Cloud Storage (stereo: customer left, agent right)'
      }
    ],
    demo: 'Every call keeps its recording, transcript and audit trail, so QA and the regulator can replay exactly what was said and decided.'
  },
  '/dashboard/collections': {
    plain: 'The bank calls the customer about a late payment.',
    data: [
      {
        what: 'Overdue cases',
        kind: 'sandbox',
        from: 'the simulated core’s collections module'
      },
      {
        what: 'Pre-dial checks',
        kind: 'config',
        from: 'collections rules in the bank pack, evaluated now'
      },
      {
        what: 'Dispositions',
        kind: 'live',
        from: 'written back to the core after each call'
      }
    ],
    demo: 'Freya told us collections is the top ask after inbound. Same platform, the bank calls first: compliance checks in code, verify before disclosing, promises written back to the core.'
  },
  '/dashboard/disputes': {
    plain: 'After the call, the back-office work gets done too.',
    data: [
      {
        what: 'Cases and evidence',
        kind: 'sandbox',
        from: 'the simulated core through the same adapter'
      },
      {
        what: 'Decision',
        kind: 'config',
        from: 'auto-approve limits and flags in the bank pack'
      }
    ],
    demo: 'The call ends and the back-office work gets done too: evidence, decision, credit and chargeback. Humans only see the cases above the bank’s limit.'
  },
  '/dashboard/architecture': {
    plain: 'How the system is built, explained with live numbers.',
    data: [
      {
        what: 'Suite, timings, routing, guards',
        kind: 'live',
        from: '/api/research/live, computed after each start on a worker thread'
      },
      {
        what: 'Code size per area',
        kind: 'build',
        from: '/api/research/codebase, computed at build'
      }
    ],
    demo: 'A system card for the platform. Every number on it is read from the running system, so it cannot drift from the code.'
  },
  '/dashboard/methodology': {
    plain: 'How we prove it is safe, step by step.',
    data: [
      { what: 'Shadow, suite, gate', kind: 'live', from: '/api/research/live' },
      {
        what: 'Voice and text eval tiers',
        kind: 'stored',
        from: 'latest run on this server, or the committed snapshot'
      }
    ],
    demo: 'How a bank goes from documents to a live agent, and the evidence at each step. The bank’s test team signs off before anything reaches a customer.'
  },
  '/dashboard/context': {
    plain: 'Why voice is harder than text, and how the agent keeps the thread.',
    data: [
      {
        what: 'First audio, routing time, instruction size, voice-to-voice pass count',
        kind: 'live',
        from: '/api/research/live'
      },
      {
        what: 'Hard cases and their status',
        kind: 'build',
        from: 'written from the code named on each card; update when that code changes'
      }
    ],
    demo: 'In voice the customer cannot scroll back, the input is noisy and the answer must start in a second. So the conversation state lives in code, not in the model’s memory. Here is the call where that mattered, and ten harder cases with where each one stands.'
  },
  '/dashboard/capacity': {
    plain: 'How a fixed set of GPUs should carry the busiest minutes without dropping a call.',
    data: [
      {
        what: 'Peak patterns and Turkish call volumes',
        kind: 'build',
        from: 'published sources linked under each figure (Technion, Call Centre Helper, Bankrate, TBB)'
      },
      {
        what: 'Calls-in-progress calculator',
        kind: 'build',
        from: 'arithmetic on the number you enter; nothing is measured by this system'
      }
    ],
    demo: 'Monday, late morning, the first quarter of the hour. Spend fewer GPU-seconds per call, move what can wait off the peak, and when full simplify the service, never drop the call. The bank signs the thresholds.'
  }
};
