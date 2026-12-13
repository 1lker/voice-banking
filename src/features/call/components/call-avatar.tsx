'use client';

import { useEffect, useRef } from 'react';
import { getAudioContext } from '../lib/tones';
import { initials } from '../lib/format';

/** Bank avatar with a soft ring that breathes with the agent's voice level. */
export function CallAvatar({
  name,
  stream,
  size = 112,
  live
}: {
  name: string;
  stream: MediaStream | null;
  size?: number;
  live: boolean;
}) {
  const ring = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const ctx = getAudioContext();
    const el = ring.current;
    if (!ctx || !stream || !live || !el || stream.getAudioTracks().length === 0) return;
    const src = ctx.createMediaStreamSource(stream);
    const an = ctx.createAnalyser();
    an.fftSize = 512;
    src.connect(an);
    const buf = new Uint8Array(an.fftSize);
    let raf = 0;
    let level = 0;
    const loop = () => {
      an.getByteTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += ((v - 128) / 128) ** 2;
      const rms = Math.sqrt(sum / buf.length);
      level += (Math.min(1, rms * 5) - level) * 0.25;
      el.style.transform = `scale(${1 + level * 0.22})`;
      el.style.opacity = String(0.15 + level * 0.6);
      raf = requestAnimationFrame(loop);
    };
    loop();
    return () => {
      cancelAnimationFrame(raf);
      src.disconnect();
    };
  }, [stream, live]);

  return (
    <div className='relative grid place-items-center' style={{ width: size, height: size }}>
      <div
        ref={ring}
        className='absolute inset-0 rounded-full bg-white/40 opacity-0 transition-[opacity] will-change-transform'
        aria-hidden
      />
      <div
        className='relative grid size-full place-items-center rounded-full bg-gradient-to-b from-call-avatar-from to-call-avatar-to text-white shadow-lg'
        style={{ fontSize: size * 0.38 }}
      >
        <span className='font-medium tracking-tight'>{initials(name)}</span>
      </div>
    </div>
  );
}
