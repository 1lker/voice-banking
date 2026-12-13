'use client';

import { useEffect, useRef } from 'react';
import { getAudioContext } from '../lib/tones';
import { initials } from '../lib/format';

/** Bank avatar with a soft ring that breathes with the agent's voice level. */
export function CallAvatar({
  name,
  stream,
  size = 112,
  live,
  colors,
  logo
}: {
  name: string;
  /** Bank logo under /public; shown on a white disc, like a contact photo. */
  logo?: string;
  colors?: [string, string];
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
      {logo ? (
        <div className='relative grid size-full place-items-center rounded-full bg-white shadow-2xl ring-1 ring-white/20'>
          {/* oxlint-disable-next-line nextjs/no-img-element -- local SVG, any aspect ratio */}
          <img
            src={logo}
            alt={name}
            className='h-auto max-h-[46%] w-[68%] object-contain'
            draggable={false}
          />
        </div>
      ) : (
        <div
          className='from-call-avatar-from to-call-avatar-to relative grid size-full place-items-center rounded-full bg-gradient-to-b text-white shadow-2xl ring-1 ring-white/15'
          style={{
            fontSize: size * 0.36,
            ...(colors && {
              backgroundImage: `linear-gradient(160deg, ${colors[1]} -20%, ${colors[0]} 90%)`
            })
          }}
        >
          <span className='font-normal tracking-tight text-white'>{initials(name)}</span>
        </div>
      )}
    </div>
  );
}
