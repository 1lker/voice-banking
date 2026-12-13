'use client';

import { useEffect, useRef } from 'react';

interface Line {
  id: string;
  role: 'user' | 'agent' | 'system';
  text: string;
  final: boolean;
}

/** Live transcript of the call, newest at the bottom. */
export function Captions({ lines, title }: { lines: Line[]; title: string }) {
  const end = useRef<HTMLDivElement>(null);
  const visible = lines.filter((l) => l.role !== 'system' && l.text.trim()).slice(-12);
  const last = visible.at(-1)?.text;
  useEffect(() => {
    // Braces matter: newer browsers return a Promise from scrollIntoView.
    end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [last]);
  return (
    <div className='animate-in fade-in slide-in-from-bottom-2 mx-4 flex max-h-full flex-col overflow-hidden rounded-[26px] bg-black/25 ring-1 ring-white/10 backdrop-blur-2xl duration-300'>
      <p className='flex items-center gap-2 px-5 pt-4 pb-2 text-[13px] font-medium text-white/55'>
        <span className='bg-call-accept size-1.5 animate-pulse rounded-full' />
        {title}
      </p>
      <div className='min-h-0 overflow-y-auto px-5 pb-4 [mask-image:linear-gradient(to_bottom,transparent,black_16px)]'>
        <div className='flex flex-col gap-2.5 pt-2'>
          {visible.map((l) => (
            <p
              key={l.id}
              className={
                l.role === 'agent'
                  ? 'text-[17px] leading-snug text-white'
                  : 'text-[17px] leading-snug text-white/50'
              }
            >
              {l.text}
            </p>
          ))}
          <div ref={end} />
        </div>
      </div>
    </div>
  );
}
