'use client';

import { useEffect, useRef } from 'react';
import { useQueryState } from 'nuqs';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';

const SRC = '/film/freya-intro.mp4';
const POSTER = '/film/freya-intro-poster.jpg';

/**
 * The intro film in a dialog, opened from anywhere with `?film=1` (sidebar "Watch the film",
 * Cmd+K, or a shared link). Closing (Esc, the X, or clicking outside) clears the param, so
 * the page underneath never changes.
 */
export function FilmDialog() {
  // Any value opens it (?film=1), so links stay short; closing removes the param
  const [film, setFilm] = useQueryState('film');
  const open = film !== null;
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const v = video.current;
    if (!open || !v) return;
    v.currentTime = 0;
    // Opening is a click, so sound is normally allowed; if the browser still refuses, start muted
    v.play().catch(() => {
      v.muted = true;
      void v.play().catch(() => undefined);
    });
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={(o) => void setFilm(o ? '1' : null)}>
      <DialogContent className='gap-0 overflow-hidden bg-black p-0 ring-white/10 sm:max-w-5xl [&>[data-slot=dialog-close]]:z-10 [&>[data-slot=dialog-close]]:text-white [&>[data-slot=dialog-close]]:hover:bg-white/15'>
        <DialogTitle className='sr-only'>Freya Voice Banking: the film</DialogTitle>
        <DialogDescription className='sr-only'>
          A 16-second introduction to the platform. Press Escape to close.
        </DialogDescription>
        <video
          ref={video}
          src={SRC}
          poster={POSTER}
          controls
          playsInline
          preload='metadata'
          className='aspect-video w-full bg-black'
        />
      </DialogContent>
    </Dialog>
  );
}
