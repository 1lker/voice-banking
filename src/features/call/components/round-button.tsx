'use client';

import type { ReactNode } from 'react';

export function RoundButton({
  icon,
  label,
  active,
  disabled,
  onClick
}: {
  icon: ReactNode;
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type='button'
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className='group flex flex-col items-center gap-2 disabled:opacity-35'
    >
      <span
        className={[
          'grid size-[78px] place-items-center rounded-full transition-[background-color,transform] duration-150 group-active:scale-95',
          '[&_svg]:size-[34px] [&_svg]:stroke-[1.5]',
          active
            ? 'bg-white text-call-ink'
            : 'bg-white/[0.18] text-white backdrop-blur-2xl backdrop-saturate-150 group-active:bg-white/40'
        ].join(' ')}
      >
        {icon}
      </span>
      <span className='text-[13px] font-normal tracking-[0.01em] text-white'>{label}</span>
    </button>
  );
}

export function EndCallButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type='button'
      onClick={onClick}
      aria-label={label}
      className='grid size-[76px] place-items-center rounded-full bg-call-end text-white shadow-lg shadow-call-end/30 transition-transform active:scale-95 active:bg-call-end-pressed'
    >
      <svg viewBox='0 0 24 24' className='size-9 rotate-[135deg]' fill='currentColor' aria-hidden>
        <path d='M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z' />
      </svg>
    </button>
  );
}

export function StartCallButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type='button'
      onClick={onClick}
      aria-label={label}
      className='grid size-[76px] place-items-center rounded-full bg-call-accept text-white shadow-lg shadow-call-accept/30 transition-transform active:scale-95 active:bg-call-accept-pressed'
    >
      <svg viewBox='0 0 24 24' className='size-9' fill='currentColor' aria-hidden>
        <path d='M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z' />
      </svg>
    </button>
  );
}
