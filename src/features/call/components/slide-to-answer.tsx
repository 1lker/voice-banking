'use client';

import { useRef, useState } from 'react';

const THUMB = 64;
const PAD = 6;

/** Lock-screen style "slide to answer" track. Fires onAnswer at the end. */
export function SlideToAnswer({ label, onAnswer }: { label: string; onAnswer: () => void }) {
  const track = useRef<HTMLDivElement>(null);
  const startX = useRef<number | null>(null);
  const [x, setX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState(0);

  const max = () => (track.current?.clientWidth ?? 300) - THUMB - PAD * 2;

  const onDown = (e: React.PointerEvent) => {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    startX.current = e.clientX - x;
    setDragging(true);
  };
  const onMove = (e: React.PointerEvent) => {
    if (startX.current === null) return;
    const nx = Math.min(max(), Math.max(0, e.clientX - startX.current));
    setX(nx);
    setProgress(nx / Math.max(1, max()));
  };
  const onUp = () => {
    startX.current = null;
    setDragging(false);
    if (x >= max() * 0.85) {
      setX(max());
      onAnswer(); // still inside the pointerup gesture, so mic + audio unlock work on iOS
    } else {
      setX(0);
      setProgress(0);
    }
  };

  return (
    <div
      ref={track}
      className='relative h-[76px] w-full overflow-hidden rounded-full bg-white/15 backdrop-blur-2xl backdrop-saturate-150'
    >
      <span
        className='call-shimmer absolute inset-0 grid place-items-center pl-16 text-[19px] font-normal'
        style={{ opacity: 1 - progress * 1.6 }}
      >
        {label}
      </span>
      <button
        type='button'
        aria-label={label}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onKeyDown={(e) => e.key === 'Enter' && onAnswer()}
        className='bg-call-accept absolute top-[6px] left-[6px] grid size-16 touch-none place-items-center rounded-full text-white shadow-lg'
        style={{
          transform: `translateX(${x}px)`,
          transition: dragging ? 'none' : 'transform 0.35s cubic-bezier(.2,.9,.3,1.2)'
        }}
      >
        <svg viewBox='0 0 24 24' className='size-8' fill='currentColor' aria-hidden>
          <path d='M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z' />
        </svg>
      </button>
    </div>
  );
}
