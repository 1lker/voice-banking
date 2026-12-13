'use client';

import type { CallCopy } from '../lib/copy';

import type { ConfirmationCard } from '@/platform/runtime/types';

/** "Voice in, screen out": the agent asks, the caller approves on screen. */
export function ConfirmSheet({
  item,
  t,
  onAnswer
}: {
  item: ConfirmationCard;
  t: CallCopy;
  onAnswer: (approved: boolean) => void;
}) {
  return (
    <div className='absolute inset-x-0 bottom-0 z-30 animate-[call-sheet-up_.32s_cubic-bezier(.2,.9,.3,1)] px-3 pb-[max(12px,env(safe-area-inset-bottom))]'>
      <div className='rounded-[28px] bg-call-sheet/90 p-5 text-white shadow-2xl ring-1 ring-white/10 backdrop-blur-2xl'>
        <p className='text-[13px] font-medium uppercase tracking-wide text-white/50'>
          {t.confirmTitle}
        </p>
        <p className='mt-1 text-[20px] font-semibold'>{item.title}</p>
        <dl className='mt-4 divide-y divide-white/10 rounded-2xl bg-white/5'>
          {item.lines.map((l) => (
            <div key={l.label} className='flex items-center justify-between px-4 py-3 text-[15px]'>
              <dt className='text-white/60'>{l.label}</dt>
              <dd className='font-medium tabular-nums'>{l.value}</dd>
            </div>
          ))}
        </dl>
        <div className='mt-4 grid grid-cols-2 gap-3'>
          <button
            type='button'
            onClick={() => onAnswer(false)}
            className='h-12 rounded-2xl bg-white/10 text-[17px] font-semibold active:bg-white/20'
          >
            {t.decline}
          </button>
          <button
            type='button'
            onClick={() => onAnswer(true)}
            className='h-12 rounded-2xl bg-call-accept text-[17px] font-semibold active:bg-call-accept-pressed'
          >
            {t.approve}
          </button>
        </div>
      </div>
    </div>
  );
}
