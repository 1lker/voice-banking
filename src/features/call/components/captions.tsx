'use client';

import { useEffect, useRef } from 'react';

interface Line {
  id: string;
  role: 'user' | 'agent' | 'system';
  text: string;
}

/** Live captions of the conversation, newest at the bottom. */
export function Captions({ lines }: { lines: Line[] }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Braces matter: newer browsers return a Promise from scrollIntoView.
    end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [lines]);
  const visible = lines.filter((l) => l.role !== 'system' && l.text.trim()).slice(-8);
  return (
    <div className='max-h-full overflow-y-auto px-6 [mask-image:linear-gradient(to_bottom,transparent,black_24px)]'>
      <div className='flex flex-col gap-2 pt-6'>
        {visible.map((l) => (
          <p
            key={l.id}
            className={
              l.role === 'agent'
                ? 'text-[17px] leading-snug text-white'
                : 'text-right text-[15px] leading-snug text-white/60'
            }
          >
            {l.text}
          </p>
        ))}
        <div ref={end} />
      </div>
    </div>
  );
}
