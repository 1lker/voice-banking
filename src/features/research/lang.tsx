'use client';

import { useSyncExternalStore } from 'react';
import { cn } from '@/lib/utils';

/**
 * Reader language for the Under-the-hood pages only (Architecture,
 * Methodology, Page guide). Default English; the choice is kept in
 * localStorage. Product terms (intent, eval, shadow, bank pack, policy,
 * pipeline) stay in English in the Turkish text on purpose.
 */
export type Lang = 'en' | 'tr';
const KEY = 'uth-lang';
const listeners = new Set<() => void>();

function read(): Lang {
  try {
    return localStorage.getItem(KEY) === 'tr' ? 'tr' : 'en';
  } catch {
    return 'en';
  }
}

export function setLang(l: Lang) {
  try {
    localStorage.setItem(KEY, l);
  } catch {}
  listeners.forEach((f) => f());
}

function subscribe(f: () => void) {
  listeners.add(f);
  const onStorage = (e: StorageEvent) => e.key === KEY && f();
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(f);
    window.removeEventListener('storage', onStorage);
  };
}

export function useLang(): Lang {
  return useSyncExternalStore(subscribe, read, () => 'en');
}

/** `const t = useT(); t('English', 'Türkçe')` */
export function useT() {
  const l = useLang();
  return (en: string, tr: string) => (l === 'tr' ? tr : en);
}

/** For text in server components or props: picks the string for the current language. */
export function T({ en, tr }: { en: React.ReactNode; tr: React.ReactNode }) {
  return <>{useLang() === 'tr' ? tr : en}</>;
}

export function LangToggle({ className }: { className?: string }) {
  const l = useLang();
  return (
    <div
      role='group'
      aria-label='Language'
      className={cn('inline-flex rounded-full border p-0.5 text-[11px] font-medium', className)}
    >
      {(['en', 'tr'] as const).map((x) => (
        <button
          key={x}
          type='button'
          onClick={() => setLang(x)}
          aria-pressed={l === x}
          className={cn(
            'rounded-full px-2.5 py-0.5 transition-colors',
            l === x
              ? 'bg-foreground text-background'
              : 'text-muted-foreground hover:text-foreground'
          )}
        >
          {x === 'en' ? 'EN' : 'TR'}
        </button>
      ))}
    </div>
  );
}
