'use client';

import { useMemo, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

const T = {
  key: 'text-sky-700 dark:text-sky-300',
  str: 'text-emerald-700 dark:text-emerald-300',
  num: 'text-amber-700 dark:text-amber-300',
  lit: 'text-violet-700 dark:text-violet-300',
  com: 'text-muted-foreground italic',
  punct: 'text-muted-foreground'
};

function scalar(v: string, key = 0): ReactNode {
  const s = v.trim();
  if (!s) return v;
  const lead = v.slice(0, v.indexOf(s));
  const cls = /^["']/.test(s)
    ? T.str
    : /^-?\d+(\.\d+)?$/.test(s)
      ? T.num
      : /^(true|false|null|~|yes|no)$/i.test(s)
        ? T.lit
        : /^[|>][-+]?$/.test(s) || /^[[\]{}]$/.test(s)
          ? T.punct
          : T.str;
  return (
    <span key={key}>
      {lead}
      <span className={cls}>{s}</span>
    </span>
  );
}

function yamlLine(line: string): ReactNode {
  const hash = line.search(/(^|\s)#/);
  const body = hash >= 0 ? line.slice(0, hash) : line;
  const comment = hash >= 0 ? line.slice(hash) : '';
  const m = body.match(/^(\s*(?:-\s+)?)(["']?[^\s:#'"][^:#]*?["']?)(:)(\s.*|$)/);
  const d = body.match(/^(\s*)(-\s+)?(.*)$/) ?? ['', '', '', body];
  return (
    <>
      {m ? (
        <>
          <span className={T.punct}>{m[1]}</span>
          <span className={T.key}>{m[2]}</span>
          <span className={T.punct}>{m[3]}</span>
          {scalar(m[4])}
        </>
      ) : (
        <>
          {d[1]}
          {d[2] && <span className={T.punct}>{d[2]}</span>}
          {scalar(d[3])}
        </>
      )}
      {comment && <span className={T.com}>{comment}</span>}
    </>
  );
}

function jsonLine(line: string): ReactNode {
  const out: ReactNode[] = [];
  const re = /("(?:[^"\\]|\\.)*")(\s*:)?|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|\b(true|false|null)\b/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) {
    if (m.index > last)
      out.push(
        <span key={last} className={T.punct}>
          {line.slice(last, m.index)}
        </span>
      );
    if (m[1])
      out.push(
        <span key={m.index} className={m[2] ? T.key : T.str}>
          {m[1]}
          {m[2] && <span className={T.punct}>{m[2]}</span>}
        </span>
      );
    else
      out.push(
        <span key={m.index} className={m[3] ? T.num : T.lit}>
          {m[0]}
        </span>
      );
    last = re.lastIndex;
  }
  if (last < line.length)
    out.push(
      <span key={last} className={T.punct}>
        {line.slice(last)}
      </span>
    );
  return out;
}

export type CodeLang = 'json' | 'yaml' | 'text';

/** Guesses the language of a code string: JSON if it parses, YAML if most lines are `key:`. */
export function detectLang(text: string): CodeLang {
  const t = text.trim();
  if (/^[[{]/.test(t)) {
    try {
      JSON.parse(t);
      return 'json';
    } catch {
      /* not JSON */
    }
  }
  const lines = t.split('\n').filter((l) => l.trim() && !l.trim().startsWith('#'));
  const keyed = lines.filter((l) => /^\s*(-\s+)?["']?[\w.-]+["']?:(\s|$)/.test(l)).length;
  return lines.length > 1 && keyed / lines.length > 0.5 ? 'yaml' : 'text';
}

/**
 * Read-only code view with line numbers and light YAML/JSON highlighting.
 * `lang='auto'` detects; JSON is pretty-printed when it parses.
 */
export function CodeView({
  text,
  lang = 'auto',
  className,
  lineNumbers = true
}: {
  text: string;
  lang?: CodeLang | 'auto';
  className?: string;
  lineNumbers?: boolean;
}) {
  const resolved = lang === 'auto' ? detectLang(text) : lang;
  const lines = useMemo(() => {
    let src = text;
    if (resolved === 'json') {
      try {
        src = JSON.stringify(JSON.parse(text), null, 2);
      } catch {
        /* truncated or invalid: show as is */
      }
    }
    return src.replace(/\n$/, '').split('\n');
  }, [text, resolved]);
  const paint = resolved === 'json' ? jsonLine : resolved === 'yaml' ? yamlLine : (l: string) => l;
  return (
    <div className={cn('bg-muted/40 min-h-0 flex-1 overflow-auto rounded-lg border', className)}>
      <pre className={cn('py-2 font-mono text-xs leading-5', !lineNumbers && 'pl-3')}>
        {lines.map((l, i) => (
          <div key={i} className='hover:bg-muted flex'>
            {lineNumbers && (
              <span className='text-muted-foreground/60 w-11 shrink-0 pr-3 text-right tabular-nums select-none'>
                {i + 1}
              </span>
            )}
            <span className='pr-4 break-words whitespace-pre-wrap'>{paint(l) || ' '}</span>
          </div>
        ))}
      </pre>
    </div>
  );
}
