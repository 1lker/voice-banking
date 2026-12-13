'use client';

import Link from 'next/link';
import { Icons } from '@/components/icons';
import { Kbd } from '@/components/ui/kbd';
import { PlainExplainer } from '@/features/research/components/plain-explainer';
import { LangToggle, useLang } from '@/features/research/lang';
import { PAGE_EXTRAS, SOURCE_KINDS, type SourceKind } from './extras';
import { GROUPS_TR, GUIDE_TR, SOURCE_KINDS_TR } from './guide-tr';

interface Page {
  title: string;
  url: string;
  icon: keyof typeof Icons;
  shortcut?: string;
  /** One sentence: why the page exists. */
  purpose: string;
  /** Steps in the order you click. */
  use: string[];
  /** The mistake to avoid, if there is one. */
  watch?: string;
}

interface Group {
  label: string;
  intro: string;
  pages: Page[];
}

export const GROUPS: Group[] = [
  {
    label: 'Start here',
    intro: 'The one-screen summary of the platform.',
    pages: [
      {
        title: 'Platform',
        url: '/dashboard/overview',
        icon: 'dashboard',
        shortcut: 'h h',
        purpose:
          'Home: what the platform is, which banks are deployed and the KPIs from calls that really happened.',
        use: [
          'Read the hero line: one platform, many banks, deployed in days.',
          'KPI tiles count only real calls (memory + Postgres). A zero means no calls yet, not a bug.'
        ],
        watch:
          'Tiles count every real call on the bank, test calls too. Make a few clean calls before the demo so the resolution rate reflects them.'
      }
    ]
  },
  {
    label: 'Deploy a bank',
    intro: 'The deployment gap, closed step by step: bank materials in, a tested live agent out.',
    pages: [
      {
        title: '1 · Sources',
        url: '/dashboard/studio#sources',
        icon: 'sources',
        purpose:
          'What the bank can share (scenarios, SOPs, IVR tree, API spec, sandbox data). Raw data never leaves the bank.',
        use: [
          'Pick a bank at the top (each card is one bank’s bundle of shareable materials) or upload your own bundle.',
          'Click any tile, or "Browse all files", to open a file: CSVs open as tables, YAML/JSON highlighted, docs formatted.',
          '"Ask the bank" lists rules the documents do not state; those go to a human until answered.'
        ]
      },
      {
        title: '2 · Compile',
        url: '/dashboard/studio#compile',
        icon: 'cpu',
        purpose:
          'Turns the sources into a bank pack: intents, policy limits, adapter mapping, persona.',
        use: [
          'Press "Compile bank pack". Parts stream in one by one.',
          'With the LLM badge green it reads the files live; offline it uses the reviewed cache.',
          'Open the YAML tab to show the compiled pack.'
        ],
        watch: 'Compile again after switching banks; each bank has its own pack.'
      },
      {
        title: '3 · Bank pack',
        url: '/dashboard/banks',
        icon: 'bank',
        shortcut: 'b b',
        purpose:
          'The compiled output for the shipped demo banks: one config file plus a core adapter. Same code, different bank.',
        use: [
          'Switch between Yapı Kredi (TR) and Chase (US) to show portability.',
          '"Core data" shows the bank core’s native fields next to the canonical model.',
          '"Config file" is the whole bank; "Generated agent" is the prompt and tools built from it.'
        ]
      },
      {
        title: 'Intent catalog',
        url: '/dashboard/catalog',
        icon: 'route',
        purpose:
          'Every reason a customer calls, as routable intents. Each intent has its own go-live dial (off, shadow, live).',
        use: [
          'Search or filter by domain, risk or status.',
          'Click an intent to see examples, policy and the dial.',
          'Shadow and off intents are escalated to a human even if the agent understands them.',
          '“Add intent” adds a new one for this bank: name, example phrases, family and what handles it. The router knows it as soon as you save; it starts in shadow.',
          'Open an intent to edit it or remove it from this bank. Platform intents can be restored.',
          'An intent the bank added does not go live from the dial: eval gate first, then the test team signs off (not the author).'
        ]
      },
      {
        title: '4 · Evals',
        url: '/dashboard/evals',
        icon: 'shield',
        shortcut: 'e e',
        purpose:
          'Proof before the first call: the scenario suite, persona stress test and voice layers.',
        use: [
          'Run the bank-pack eval suite; every bank must pass before go-live.',
          'Persona stress test runs simulated callers against the real agent and ranks failures.',
          'Voice layers check that what is said is heard and answered correctly.'
        ],
        watch:
          'Persona and voice runs take minutes and use the live models. Start them before you need them.'
      },
      {
        title: '5 · Shadow',
        url: '/dashboard/studio#shadow',
        icon: 'eye',
        purpose:
          'Replays the bank’s test scenarios through the agent without acting, and compares each decision with the outcome the bank expects. Inside the bank, shadow runs on live calls in place.',
        use: [
          'Press Evaluate after compiling.',
          'Read the agreement rate; the disagreement rows are the interesting ones (a deliberate human exception).'
        ]
      },
      {
        title: '6 · Live rollout',
        url: '/dashboard/studio#live',
        icon: 'rocket',
        purpose:
          'Deploy the pack, then turn intents live one by one. Ends with the deployment receipt.',
        use: [
          'Deploy: every intent starts in shadow; human handoff is always live.',
          'Move the dial per intent from shadow to live.',
          'The receipt shows the time from first compile to live.'
        ],
        watch: 'Deployed Studio banks live in memory and are lost when the server restarts.'
      },
      {
        title: '7 · Change by talking',
        url: '/dashboard/talk',
        icon: 'chat',
        purpose:
          'The bank’s operations lead says a new rule out loud; it becomes a tested pack change.',
        use: [
          'Speak or type the rule (for example a new fee waiver limit).',
          'Watch it become a pack diff, new test scenarios and an eval gate run.',
          'Approve as the bank test team; the change goes live on the customer agent.'
        ]
      }
    ]
  },
  {
    label: 'Live bank',
    intro: 'The deployed agent at work, and what the bank’s staff see.',
    pages: [
      {
        title: 'Voice agent',
        url: '/dashboard/agent',
        icon: 'mic',
        shortcut: 'v v',
        purpose:
          'Talk to the agent in real time. Every tool call passes the bank’s policy engine, shown live.',
        use: [
          'Pick bank, caller, language and voice model.',
          'Press to talk; allow the microphone.',
          'Watch "Tool calls & policy" for each action and its decision.'
        ],
        watch: 'Use headphones in a room so the agent does not hear itself.'
      },
      {
        title: 'Phone call',
        url: '/call',
        icon: 'phoneCall',
        shortcut: 'c c',
        purpose: 'The same agent behind a phone-style incoming call screen, for the customer view.',
        use: [
          'Open it on a phone or a second window.',
          'Answer the call and speak; the finished call appears under Call recordings.'
        ]
      },
      {
        title: 'Branch kiosk',
        url: '/kiosk',
        icon: 'headset',
        purpose:
          'The same agent as a digital teller on a branch screen: speak, read the details, approve by touch.',
        use: [
          'Pick a sandbox customer at the simulated ID step.',
          'Speak or tap a common request; approve changes with the on-screen button.',
          'Tap Talk to a teller: the handoff lands in the Operations console.'
        ],
        watch:
          'The ID step is simulated (auth is out of scope); a remote video teller is not built.'
      },
      {
        title: 'Voice lab',
        url: '/dashboard/voice-lab',
        icon: 'adjustments',
        purpose: 'Pick the voice: the same banking lines from each candidate voice, voted blind.',
        use: [
          'Play A and B, vote for the better one.',
          'The scoreboard compares votes, latency and intelligibility.'
        ]
      },
      {
        title: 'Operations console',
        url: '/dashboard/console',
        icon: 'activity',
        shortcut: 'o o',
        purpose:
          'What the bank supervisor sees: live calls, every tool call and policy check, and exceptions that need a person.',
        use: [
          'Keep it open on a second screen during a call.',
          'Exceptions are calls the agent handed to a human, with the reason.'
        ]
      },
      {
        title: 'Call recordings',
        url: '/dashboard/calls',
        icon: 'headset',
        shortcut: 'r r',
        purpose:
          'Every call: recording, transcript, tool calls, policy decisions and the audit trail.',
        use: [
          'Click a call to open its detail.',
          'Play the recording; the timeline shows each action as it happened.',
          'The audit log is server-side and independent of the browser.'
        ]
      },
      {
        title: 'Collections calls',
        url: '/dashboard/collections',
        icon: 'phoneCall',
        purpose:
          'Second call mode: the bank calls the customer about a late payment. Pre-dial checks run in code.',
        use: [
          'Pick bank, language and the customer’s local time.',
          'Open the phone link and wait for the bank to call.',
          'After the call, the outcome is written back to the core (see "Dispositions").'
        ],
        watch:
          'Calls outside allowed hours are blocked on purpose; that is the compliance check working.'
      },
      {
        title: 'Dispute agent',
        url: '/dashboard/disputes',
        icon: 'gavel',
        shortcut: 'd d',
        purpose: 'The back office after the call: a dispute opened by voice is worked to the end.',
        use: [
          'Report an unrecognised charge on a call (for example PAYGATE), or file a test dispute here.',
          'Watch the case move through checks to a decision here.'
        ],
        watch: 'Empty until a dispute is reported on a call or filed here.'
      }
    ]
  },
  {
    label: 'Under the hood',
    intro: 'For the technical audience: how it is built and how we know it works.',
    pages: [
      {
        title: 'Watch the film',
        url: '?film=1',
        icon: 'video',
        shortcut: 'f f',
        purpose: 'The 16-second intro film, in a player on top of whatever page you are on.',
        use: [
          'Click "Watch the film" in the sidebar, or press f f, or open it from Cmd+K.',
          'Use the player for play, pause, sound and full screen; Esc closes it and you stay on the page.'
        ],
        watch: 'It starts with sound. Check the room volume before playing it to an audience.'
      },
      {
        title: 'Architecture',
        url: '/dashboard/architecture',
        icon: 'layers',
        shortcut: 'a a',
        purpose:
          'The system card: layers, deployment inside the bank, guards and limits, with live data.',
        use: ['Scroll top to bottom; each section reads from the running system.']
      },
      {
        title: 'Methodology',
        url: '/dashboard/methodology',
        icon: 'checks',
        shortcut: 'm m',
        purpose:
          'How quality is measured: test layers, shadow replay against the bank’s expected outcomes, limitations.',
        use: ['Use it to answer "how do you know it works?"']
      },
      {
        title: 'Voice vs text: context',
        url: '/dashboard/context',
        icon: 'chat',
        shortcut: 'x x',
        purpose:
          'Why a voice agent cannot hold context like a text agent, where the conversation state is kept instead, and ten hard cases with their honest status.',
        use: [
          'Use it to answer "how is voice different from text, and how do you hold context?"',
          'Click through the four steps of the two-cards call, then filter the hard cases by status.'
        ],
        watch:
          'Only the cases marked Built are enforced in code. Say "partly" and "design" as they are written.'
      },
      {
        title: 'Peak capacity plan',
        url: '/dashboard/capacity',
        icon: 'trendingUp',
        shortcut: 'p p',
        purpose:
          'A design for the production platform: when bank calls peak, how to size a fixed GPU pool, and what gets simpler when it is full.',
        use: [
          'Use it to answer "the GPUs are fixed, what happens at peak?"',
          'In Figure 2, move the slider to a bank’s busiest hour to see calls in progress.'
        ],
        watch:
          'It is a plan, not a measurement. We have not load tested; say so if asked for calls per GPU.'
      }
    ]
  }
];

const KIND_STYLE: Record<SourceKind, string> = {
  live: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  stored: 'bg-sky-500/10 text-sky-700 dark:text-sky-300',
  sandbox: 'bg-amber-500/10 text-amber-800 dark:text-amber-300',
  model: 'bg-violet-500/10 text-violet-700 dark:text-violet-300',
  build: 'bg-muted text-muted-foreground',
  config: 'bg-teal-500/10 text-teal-700 dark:text-teal-300'
};

function kinds(tr: boolean) {
  return tr ? SOURCE_KINDS_TR : SOURCE_KINDS;
}

function KindChip({ kind }: { kind: SourceKind }) {
  const k = kinds(useLang() === 'tr')[kind];
  return (
    <span
      title={k.hint}
      className={`inline-flex shrink-0 rounded px-1.5 py-px text-[10px] font-medium tracking-wide uppercase ${KIND_STYLE[kind]}`}
    >
      {k.label}
    </span>
  );
}

export function GuideView() {
  const tr = useLang() === 'tr';
  const t = (en: string, trText: string) => (tr ? trText : en);
  const groupText = (g: Group) => (tr ? (GROUPS_TR[g.label] ?? g) : g);
  // Turkish overlay per page; English stays the fallback for anything missing.
  const pageText = (p: Page) => {
    const x = tr ? GUIDE_TR[p.url] : undefined;
    return {
      plain: x?.plain ?? PAGE_EXTRAS[p.url]?.plain,
      purpose: x?.purpose ?? p.purpose,
      use: x?.use ?? p.use,
      watch: x ? x.watch : p.watch
    };
  };
  return (
    <div className='flex flex-col gap-8'>
      <LangToggle className='self-start' />
      <PlainExplainer />
      <div className='bg-card flex flex-col gap-2 rounded-xl border p-4'>
        <p className='text-sm font-medium'>
          {t('Where the data on each page comes from', 'Her sayfadaki veri nereden geliyor')}
        </p>
        <div className='flex flex-wrap gap-x-4 gap-y-1.5'>
          {(Object.keys(SOURCE_KINDS) as SourceKind[]).map((k) => (
            <span key={k} className='text-muted-foreground flex items-center gap-1.5 text-xs'>
              <KindChip kind={k} />
              {kinds(tr)[k].hint}
            </span>
          ))}
        </div>
      </div>
      <nav aria-label='Sections' className='flex flex-wrap gap-2'>
        {GROUPS.map((g) => (
          <a
            key={g.label}
            href={`#${slug(g.label)}`}
            className='hover:bg-muted rounded-full border px-3 py-1 text-xs font-medium transition-colors'
          >
            {groupText(g).label}
          </a>
        ))}
      </nav>
      {GROUPS.map((g) => (
        <section key={g.label} id={slug(g.label)} className='flex scroll-mt-20 flex-col gap-3'>
          <div>
            <h2 className='text-base font-semibold'>{groupText(g).label}</h2>
            <p className='text-muted-foreground text-sm'>{groupText(g).intro}</p>
          </div>
          <div className='grid gap-3 lg:grid-cols-2'>
            {g.pages.map((p) => {
              const I = Icons[p.icon];
              const x = pageText(p);
              return (
                <article
                  key={p.url}
                  className='bg-card flex flex-col gap-2.5 rounded-xl border p-4'
                >
                  <div className='flex items-center gap-2'>
                    <I className='text-muted-foreground size-4 shrink-0' />
                    <Link href={p.url} className='font-medium underline-offset-4 hover:underline'>
                      {p.title}
                    </Link>
                    {p.shortcut && (
                      <span
                        className='ml-auto flex gap-0.5'
                        title={t('Keyboard shortcut', 'Klavye kısayolu')}
                      >
                        {p.shortcut.split(' ').map((k, i) => (
                          <Kbd key={i}>{k}</Kbd>
                        ))}
                      </span>
                    )}
                  </div>
                  {x.plain && <p className='text-[15px] leading-snug font-semibold'>{x.plain}</p>}
                  <p className='text-muted-foreground text-sm leading-snug'>{x.purpose}</p>
                  <ol className='text-muted-foreground ml-4 list-decimal space-y-1 text-sm leading-snug marker:text-xs'>
                    {x.use.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ol>
                  <Extras url={p.url} />
                  {x.watch && (
                    <p className='mt-auto flex gap-1.5 rounded-md bg-amber-500/10 px-2.5 py-1.5 text-xs leading-snug text-amber-800 dark:text-amber-300'>
                      <Icons.warning className='mt-px size-3.5 shrink-0' />
                      {x.watch}
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

function Extras({ url }: { url: string }) {
  const tr = useLang() === 'tr';
  const x = PAGE_EXTRAS[url];
  const xt = tr ? GUIDE_TR[url] : undefined;
  if (!x)
    return (
      <p className='text-destructive text-xs'>
        No data-source or demo note for this page yet (src/features/guide/extras.ts).
      </p>
    );
  return (
    <>
      <div className='flex flex-col gap-1 border-t pt-2.5'>
        <p className='text-muted-foreground text-[11px] font-medium tracking-wide uppercase'>
          {tr ? 'Veri ve kaynağı' : 'Data and where it comes from'}
        </p>
        <ul className='space-y-1'>
          {x.data.map((d, i) => (
            <li key={d.what} className='flex items-start gap-2 text-xs leading-snug'>
              <KindChip kind={d.kind} />
              <span>
                <span className='font-medium'>{xt?.data[i]?.[0] ?? d.what}</span>
                <span className='text-muted-foreground'>: {xt?.data[i]?.[1] ?? d.from}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <blockquote className='border-l-2 border-teal-500 pl-3 text-sm leading-snug italic'>
        <span className='text-muted-foreground mb-0.5 block text-[11px] font-medium tracking-wide not-italic uppercase'>
          {tr ? 'Demoda söyleyin' : 'Say in the demo'}
        </span>
        {xt?.demo ?? x.demo}
      </blockquote>
    </>
  );
}

function slug(s: string) {
  return s.toLowerCase().replace(/[^a-z]+/g, '-');
}
