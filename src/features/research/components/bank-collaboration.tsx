'use client';
import { shadowWords } from './shadow-words';

import type { LiveFacts } from '../api/types';
import { Legend, VIZ } from './editorial';

/**
 * Who does what at each stage of onboarding a bank. Banks bring the scenarios
 * and their own test team; some data can't leave the bank, so the same
 * container runs inside it. Counts come from the Studio's current materials.
 */
export function BankCollaboration({ live }: { live: LiveFacts }) {
  const s = live.shadow;
  const stages = [
    {
      title: 'Bring materials',
      bank: 'Test scenarios, procedures, call reasons, core API or sandbox; transcripts stay inside',
      us: s
        ? `Read ${s.materials.files} files and list what is missing`
        : 'Read the materials and list what is missing'
    },
    {
      title: 'Compile',
      bank: 'Experts check each rule against the document it cites',
      us: s
        ? `Turn them into a bank pack: ${s.intents.length} intents, every limit cited`
        : 'Turn them into a bank pack with every limit cited'
    },
    {
      title: 'Test',
      bank: 'Add their own test scenarios',
      us: live
        ? `Run the platform suite: ${live.suite.scenarios} scenarios on every bank`
        : 'Run the platform suite on every bank'
    },
    {
      title: 'Shadow',
      bank: 'Test team reviews every disagreement; shadow on live calls runs inside the bank',
      us: s
        ? `Replay ${s.calls} ${shadowWords(s).unit} and compare decisions`
        : 'Replay the bank’s scenarios and compare decisions'
    },
    {
      title: 'Go live',
      bank: 'Their test team signs off, one call reason at a time',
      us: 'Switch the intent live, watch every call, roll back instantly'
    }
  ];
  const lane = 'grid grid-cols-[88px_repeat(5,minmax(0,1fr))] gap-2';
  return (
    <div className='space-y-5'>
      <div className='overflow-x-auto'>
        <div className='min-w-[720px] space-y-2'>
          <div className={lane}>
            <div />
            {stages.map((st, i) => (
              <div key={st.title} className='text-xs font-semibold'>
                <span className='text-muted-foreground mr-1 tabular-nums'>{i + 1}</span>
                {st.title}
              </div>
            ))}
          </div>
          {(['bank', 'us'] as const).map((who) => (
            <div key={who} className={lane}>
              <div className='flex items-center gap-1.5 text-xs font-semibold'>
                <span
                  className='size-2 rounded-full'
                  style={{ background: who === 'bank' ? VIZ.human : VIZ.agent }}
                />
                {who === 'bank' ? 'The bank' : 'Our team'}
              </div>
              {stages.map((st) => (
                <div
                  key={st.title}
                  className='rounded-lg border p-2.5 text-[11.5px] leading-snug'
                  style={{
                    borderColor: `color-mix(in oklab, ${who === 'bank' ? VIZ.human : VIZ.agent} 45%, transparent)`
                  }}
                >
                  {st[who]}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
      <Legend
        items={[
          { color: VIZ.human, label: 'The bank: brings scenarios, reviews, signs off' },
          { color: VIZ.agent, label: 'Our team: compiles, tests, operates' }
        ]}
      />
      <div className='rounded-lg border p-4'>
        <div className='text-sm font-semibold'>When data can’t leave the bank</div>
        <p className='text-muted-foreground mt-1 text-xs leading-relaxed'>
          Some useful data stays internal, for privacy law (KVKK) or for internal policy. We don’t
          need it to leave:
        </p>
        <ul className='text-muted-foreground mt-2 grid gap-2 text-xs sm:grid-cols-3'>
          <li className='rounded-md border p-2.5'>
            <span className='text-foreground font-medium'>Run the compiler inside the bank.</span>{' '}
            It ships in the same container as the agent, so transcripts never leave their servers.
          </li>
          <li className='rounded-md border p-2.5'>
            <span className='text-foreground font-medium'>Mask what is shared.</span> The same
            masking the agent uses for card numbers, IBANs and ID numbers can clean transcripts
            before anyone outside reads them.
          </li>
          <li className='rounded-md border p-2.5'>
            <span className='text-foreground font-medium'>Show the gaps.</span>{' '}
            {s && s.gaps
              ? `${s.gaps} call reason${s.gaps > 1 ? 's' : ''} the materials did not cover ${s.gaps > 1 ? 'go' : 'goes'} to a human until the bank fills the gap.`
              : 'Anything the materials do not cover goes to a human until the bank fills the gap.'}
          </li>
        </ul>
      </div>
    </div>
  );
}
