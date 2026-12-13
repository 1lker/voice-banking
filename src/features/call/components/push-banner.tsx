'use client';

import { useState } from 'react';
import type { ConfirmationCard } from '@/platform/runtime/types';
import type { CallCopy } from '../lib/copy';
import { initials } from '../lib/format';

/**
 * A real phone call has no on-screen buttons, so high-risk actions are
 * confirmed out of band: the bank's app sends a push notification while the
 * agent reads the details aloud. The caller can also just say "yes" or press
 * 1 / 2 on the keypad. Tap the banner to expand it and see the actions.
 */
export function PushBanner({
  item,
  bankName,
  colors,
  logo,
  t,
  onAnswer
}: {
  item: ConfirmationCard;
  bankName: string;
  colors: [string, string];
  logo?: string;
  t: CallCopy;
  onAnswer: (approved: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const summary = item.lines.map((l) => l.value).join(' · ');
  return (
    <div
      className='animate-in fade-in slide-in-from-top-6 absolute inset-x-2 top-[calc(env(safe-area-inset-top)+8px)] z-30 duration-500'
      style={{ animationDelay: '900ms', animationFillMode: 'backwards' }}
    >
      {open && (
        <button
          type='button'
          aria-label={t.hide}
          className='fixed inset-0 -z-10 bg-black/30 backdrop-blur-sm'
          onClick={() => setOpen(false)}
        />
      )}
      <button
        type='button'
        onClick={() => setOpen((o) => !o)}
        className='bg-call-sheet/85 w-full rounded-[24px] p-3.5 text-left text-white shadow-2xl ring-1 ring-white/10 backdrop-blur-2xl backdrop-saturate-150 transition-transform active:scale-[0.98]'
      >
        <div className='flex items-start gap-3'>
          <span
            className='grid size-[38px] shrink-0 place-items-center rounded-[10px] text-[14px] font-semibold'
            style={
              logo
                ? { background: '#fff' }
                : { backgroundImage: `linear-gradient(160deg, ${colors[1]}, ${colors[0]})` }
            }
          >
            {logo ? (
              // oxlint-disable-next-line nextjs/no-img-element -- local SVG app icon
              <img src={logo} alt='' className='w-[80%] object-contain' draggable={false} />
            ) : (
              initials(bankName)
            )}
          </span>
          <div className='min-w-0 flex-1'>
            <div className='flex items-baseline justify-between gap-2'>
              <p className='truncate text-[15px] font-semibold'>{t.confirmTitle}</p>
              <span className='shrink-0 text-[13px] text-white/50'>{t.now}</span>
            </div>
            <p className={`text-[15px] leading-snug text-white/85 ${open ? '' : 'line-clamp-2'}`}>
              {item.title}
              {!open && summary && ` · ${summary}`}
            </p>
          </div>
        </div>
        {open && (
          <dl className='mt-3 divide-y divide-white/10 rounded-2xl bg-white/5'>
            {item.lines.map((l) => (
              <div
                key={l.label}
                className='flex items-center justify-between gap-3 px-4 py-2.5 text-[15px]'
              >
                <dt className='text-white/60'>{l.label}</dt>
                <dd className='text-right font-medium tabular-nums'>{l.value}</dd>
              </div>
            ))}
          </dl>
        )}
      </button>
      {open && (
        <div className='animate-in fade-in slide-in-from-top-2 mt-2 overflow-hidden rounded-[18px] bg-call-sheet/70 ring-1 ring-white/10 backdrop-blur-2xl duration-200'>
          <button
            type='button'
            onClick={() => onAnswer(true)}
            className='block w-full px-4 py-3.5 text-left text-[17px] active:bg-white/10'
          >
            {t.approve}
          </button>
          <div className='h-px bg-white/10' />
          <button
            type='button'
            onClick={() => onAnswer(false)}
            className='text-call-error block w-full px-4 py-3.5 text-left text-[17px] active:bg-white/10'
          >
            {t.decline}
          </button>
        </div>
      )}
    </div>
  );
}
