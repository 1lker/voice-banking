'use client';

import type { BankFact, CodebaseFacts, LiveFacts } from '../api/types';
import { Details, Legend, VIZ } from './editorial';

const ROWS: { label: string; get: (b: BankFact) => string }[] = [
  { label: 'Country · currency', get: (b) => `${b.country} · ${b.currency}` },
  { label: 'Languages', get: (b) => b.languages.join(', ') },
  { label: 'Core adapter', get: (b) => b.adapter },
  { label: 'Persona', get: (b) => b.persona },
  { label: 'Voice (default)', get: (b) => b.voice.label },
  {
    label: 'Dispute auto-approve up to',
    get: (b) => `${b.policy.disputeAutoApproveMax.toLocaleString('en-US')} ${b.currency}`
  },
  { label: 'Dispute window', get: (b) => `${b.policy.disputeMaxAgeDays} days` },
  { label: 'Fee waivers per year', get: (b) => String(b.policy.feeWaiversPerYear) },
  {
    label: 'Flags that force a human',
    get: (b) => b.policy.flagsRequiringHuman.join(', ') || 'none'
  },
  { label: 'Escalation phrases', get: (b) => String(b.policy.triggerPhrases) },
  { label: 'Actions live', get: (b) => String(b.actions.length) },
  { label: 'Tools the model sees', get: (b) => String(b.context.tools) },
  {
    label: 'Pack origin',
    get: (b) =>
      b.source === 'studio'
        ? 'compiled by Studio'
        : 'seeded by hand, recompiled by Studio from sources'
  }
];

/** Every bank side by side: what differs is configuration; the code path is identical. */
export function BankMatrix({ live }: { live: LiveFacts }) {
  const banks = live.banks;
  return (
    <div className='overflow-x-auto'>
      <table className='w-full text-xs'>
        <thead>
          <tr className='border-b'>
            <th className='text-muted-foreground py-2 pr-4 text-left font-normal'>
              From the bank pack
            </th>
            {banks.map((b) => (
              <th key={b.id} className='py-2 pr-4 text-left font-semibold'>
                {b.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ROWS.map((r) => {
            const vals = banks.map(r.get);
            const differs = new Set(vals).size > 1;
            return (
              <tr key={r.label} className='border-b last:border-0'>
                <td className='text-muted-foreground py-1.5 pr-4'>{r.label}</td>
                {vals.map((v, i) => (
                  <td
                    key={i}
                    className='py-1.5 pr-4 font-mono text-[11px]'
                    style={differs ? { color: 'var(--foreground)' } : { opacity: 0.55 }}
                  >
                    {differs && (
                      <span
                        className='mr-1.5 inline-block size-1.5 rounded-full align-middle'
                        style={{ background: VIZ.config }}
                      />
                    )}
                    {v}
                  </td>
                ))}
              </tr>
            );
          })}
          <tr>
            <td className='text-muted-foreground py-1.5 pr-4'>Platform code path</td>
            <td colSpan={banks.length} className='py-1.5 font-mono text-[11px]'>
              identical: agent → policy → actions → canonical adapter API
            </td>
          </tr>
        </tbody>
      </table>
      <div className='mt-3'>
        <Legend items={[{ color: VIZ.config, label: 'Differs between banks' }]} />
      </div>
    </div>
  );
}

/** Lines of code by ownership: shared platform vs per-bank adapter vs bank packs. */
export function CodeComposition({ code, live }: { code: CodebaseFacts; live?: LiveFacts }) {
  const shared = code.areas.filter((a) => a.kind === 'shared');
  const perBank = code.areas.find((a) => a.id === 'per-bank');
  const config = code.areas.find((a) => a.id === 'config');
  const sharedLines = shared.reduce((s, a) => s + a.lines, 0);
  const handBanks =
    live?.banks.filter((b) => b.source === 'yaml').length || code.bankFiles.length || 1;
  const studioBanks = live?.banks.filter((b) => b.source === 'studio') ?? [];
  const parts = [
    { label: 'Shared platform', lines: sharedLines, color: VIZ.agent },
    { label: 'Hand-written bank adapters', lines: perBank?.lines ?? 0, color: VIZ.human },
    { label: 'Bank packs (YAML)', lines: config?.lines ?? 0, color: VIZ.config }
  ];
  const total = parts.reduce((s, p) => s + p.lines, 0);
  const perBankShare = ((perBank?.lines ?? 0) + (config?.lines ?? 0)) / handBanks / total;

  return (
    <div className='space-y-6'>
      <div className='grid gap-6 md:grid-cols-3'>
        <div>
          <div className='text-4xl font-semibold tracking-tight tabular-nums'>
            {(perBankShare * 100).toFixed(1)}%
          </div>
          <div className='text-muted-foreground mt-1 text-xs'>
            of the code a new bank needs is bank-specific (adapter + pack), averaged over{' '}
            {handBanks} hand-onboarded banks
          </div>
        </div>
        <div>
          <div className='text-4xl font-semibold tracking-tight tabular-nums'>
            {sharedLines.toLocaleString('en-US')}
          </div>
          <div className='text-muted-foreground mt-1 text-xs'>
            lines of shared platform code every bank runs unchanged
          </div>
        </div>
        <div>
          <div className='text-4xl font-semibold tracking-tight tabular-nums'>0</div>
          <div className='text-muted-foreground mt-1 text-xs'>
            lines of hand-written adapter code for{' '}
            {studioBanks.length
              ? studioBanks.map((b) => b.name).join(', ')
              : 'a Studio-compiled bank'}
            : the compiler emits a declarative mapping instead
          </div>
        </div>
      </div>
      <div className='space-y-2'>
        <div className='flex h-8 w-full gap-[2px]'>
          {parts.map((p) => (
            <div
              key={p.label}
              title={`${p.label}: ${p.lines.toLocaleString('en-US')} lines`}
              className='h-full rounded-[4px]'
              style={{ width: `${(p.lines / total) * 100}%`, background: p.color, minWidth: 3 }}
            />
          ))}
        </div>
        <Legend
          items={parts.map((p) => ({
            color: p.color,
            label: `${p.label} · ${p.lines.toLocaleString('en-US')}`
          }))}
        />
      </div>
      <Details label='Show lines of code per module'>
        <div className='grid gap-x-8 gap-y-1 text-xs sm:grid-cols-2'>
          {shared
            .sort((a, b) => b.lines - a.lines)
            .map((a) => (
              <div
                key={a.id}
                className='grid grid-cols-[1fr_auto] items-center gap-3 border-b py-1'
              >
                <span className='text-muted-foreground'>{a.label}</span>
                <span className='flex items-center gap-2 tabular-nums'>
                  <span
                    className='inline-block h-1.5 rounded-full'
                    style={{
                      width: Math.max(4, (a.lines / sharedLines) * 140),
                      background: VIZ.agent
                    }}
                  />
                  {a.lines.toLocaleString('en-US')}
                </span>
              </div>
            ))}
        </div>
      </Details>
    </div>
  );
}
