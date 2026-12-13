'use client';

import { useMemo, useState, type ReactNode } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Icons } from '@/components/icons';
import { cn } from '@/lib/utils';
import type { MaterialFile } from '@/platform/studio/types';

type View = 'csv' | 'json' | 'yaml' | 'markdown' | 'transcript' | 'text';

function viewOf(file: MaterialFile): View {
  const name = file.path.toLowerCase();
  if (name.endsWith('.csv')) return 'csv';
  if (name.endsWith('.json')) return 'json';
  if (/\.ya?ml$/.test(name)) return 'yaml';
  if (name.endsWith('.md')) return 'markdown';
  if (file.kind === 'transcript') return 'transcript';
  return 'text';
}

const VIEW_LABEL: Record<View, string> = {
  csv: 'Table',
  json: 'JSON',
  yaml: 'YAML',
  markdown: 'Document',
  transcript: 'Conversation',
  text: 'Text'
};

/* ----------------------------------------------------------------------------------------------
 * CSV
 * --------------------------------------------------------------------------------------------*/

/** RFC 4180-ish parser: quoted fields, doubled quotes, CRLF. */
function parseCsv(src: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((v) => v.trim() && v !== '…'));
}

const NUMERIC = /^-?\d+(\.\d+)?$/;

function CsvView({ text }: { text: string }) {
  const [q, setQ] = useState('');
  const [head, ...body] = useMemo(() => parseCsv(text), [text]);
  const cols = head ?? [];
  const numeric = cols.map((_, c) => {
    const vals = body.map((r) => r[c]).filter(Boolean);
    return vals.length > 0 && vals.every((v) => NUMERIC.test(v));
  });
  const long = cols.map((_, c) => {
    const vals = body.map((r) => r[c] ?? '');
    return vals.reduce((n, v) => n + v.length, 0) / Math.max(vals.length, 1) > 28;
  });
  const needle = q.trim().toLocaleLowerCase('tr');
  const rows = needle
    ? body.filter((r) => r.some((v) => v.toLocaleLowerCase('tr').includes(needle)))
    : body;

  if (!cols.length) return <Empty />;
  return (
    <div className='flex min-h-0 flex-1 flex-col gap-2'>
      <div className='flex items-center gap-2'>
        <div className='relative max-w-xs flex-1'>
          <Icons.search className='text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2' />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder='Filter rows…'
            className='h-8 pl-8 text-xs'
            aria-label='Filter rows'
          />
        </div>
        <span className='text-muted-foreground text-xs tabular-nums'>
          {needle ? `${rows.length} of ${body.length}` : body.length} rows · {cols.length} columns
        </span>
      </div>
      <div className='min-h-0 flex-1 overflow-auto rounded-lg border'>
        <table className='w-full border-separate border-spacing-0 text-xs'>
          <thead>
            <tr>
              <th className='bg-muted text-muted-foreground sticky top-0 left-0 z-20 border-b px-2 py-2 text-right font-normal tabular-nums'>
                #
              </th>
              {cols.map((c, i) => (
                <th
                  key={c + i}
                  className={cn(
                    'bg-muted sticky top-0 z-10 border-b px-2.5 py-2 text-left font-mono text-[11px] font-medium whitespace-nowrap',
                    numeric[i] && 'text-right'
                  )}
                >
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const n = body.indexOf(r) + 1;
              return (
                <tr key={n} className='hover:bg-muted/40 align-top'>
                  <td className='bg-background text-muted-foreground sticky left-0 border-b px-2 py-1.5 text-right tabular-nums'>
                    {n}
                  </td>
                  {cols.map((_, c) => (
                    <td
                      key={c}
                      className={cn(
                        'border-b px-2.5 py-1.5 leading-snug',
                        numeric[c] && 'text-right tabular-nums',
                        long[c] ? 'min-w-[18rem]' : 'whitespace-nowrap',
                        !r[c] && 'text-muted-foreground/50'
                      )}
                    >
                      {r[c] ? <Highlight text={r[c]} q={needle} /> : '–'}
                    </td>
                  ))}
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td
                  colSpan={cols.length + 1}
                  className='text-muted-foreground px-3 py-6 text-center'
                >
                  No rows match “{q}”.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Highlight({ text, q }: { text: string; q: string }) {
  if (!q) return text;
  const at = text.toLocaleLowerCase('tr').indexOf(q);
  if (at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <mark className='bg-brand/25 text-foreground rounded-sm'>
        {text.slice(at, at + q.length)}
      </mark>
      {text.slice(at + q.length)}
    </>
  );
}

/* ----------------------------------------------------------------------------------------------
 * YAML / JSON
 * --------------------------------------------------------------------------------------------*/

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

function CodeView({ text, lang }: { text: string; lang: 'json' | 'yaml' | 'text' }) {
  const lines = useMemo(() => {
    let src = text;
    if (lang === 'json') {
      try {
        src = JSON.stringify(JSON.parse(text), null, 2);
      } catch {
        /* truncated or invalid: show as is */
      }
    }
    return src.replace(/\n$/, '').split('\n');
  }, [text, lang]);
  const paint = lang === 'json' ? jsonLine : lang === 'yaml' ? yamlLine : (l: string) => l;
  return (
    <div className='bg-muted/40 min-h-0 flex-1 overflow-auto rounded-lg border'>
      <pre className='py-2 font-mono text-xs leading-5'>
        {lines.map((l, i) => (
          <div key={i} className='hover:bg-muted flex'>
            <span className='text-muted-foreground/60 sticky left-0 w-11 shrink-0 bg-inherit pr-3 text-right tabular-nums select-none'>
              {i + 1}
            </span>
            <span className='pr-4 break-words whitespace-pre-wrap'>{paint(l) || ' '}</span>
          </div>
        ))}
      </pre>
    </div>
  );
}

/* ----------------------------------------------------------------------------------------------
 * Markdown
 * --------------------------------------------------------------------------------------------*/

const MD: Components = {
  h1: (p) => <h1 className='mt-2 mb-3 text-xl font-semibold tracking-tight' {...p} />,
  h2: (p) => <h2 className='mt-6 mb-2 border-b pb-1 text-base font-semibold' {...p} />,
  h3: (p) => <h3 className='mt-5 mb-1.5 text-sm font-semibold' {...p} />,
  h4: (p) => <h4 className='mt-4 mb-1 text-sm font-medium' {...p} />,
  p: (p) => <p className='my-2 leading-relaxed' {...p} />,
  ul: (p) => <ul className='my-2 ml-5 list-disc space-y-1 marker:text-muted-foreground' {...p} />,
  ol: (p) => (
    <ol className='my-2 ml-5 list-decimal space-y-1 marker:text-muted-foreground' {...p} />
  ),
  li: (p) => <li className='leading-relaxed' {...p} />,
  a: (p) => (
    <a
      className='text-brand underline underline-offset-2'
      target='_blank'
      rel='noreferrer'
      {...p}
    />
  ),
  strong: (p) => <strong className='font-semibold' {...p} />,
  blockquote: (p) => (
    <blockquote className='text-muted-foreground my-3 border-l-2 pl-3 italic' {...p} />
  ),
  hr: () => <hr className='my-5' />,
  code: ({ className, ...p }) =>
    className ? (
      <code className={cn('font-mono text-xs', className)} {...p} />
    ) : (
      <code className='bg-muted rounded px-1 py-0.5 font-mono text-[0.85em]' {...p} />
    ),
  pre: (p) => (
    <pre className='bg-muted my-3 overflow-x-auto rounded-lg p-3 font-mono text-xs' {...p} />
  ),
  table: (p) => (
    <div className='my-3 overflow-x-auto rounded-lg border'>
      <table className='w-full text-xs' {...p} />
    </div>
  ),
  thead: (p) => <thead className='bg-muted' {...p} />,
  th: (p) => <th className='border-b px-2.5 py-1.5 text-left font-medium' {...p} />,
  td: (p) => <td className='border-b px-2.5 py-1.5 align-top leading-snug' {...p} />
};

/** Splits YAML front matter (source, retrieved, publisher…) off a markdown file. */
function frontMatter(text: string): { meta: [string, string[]][]; body: string } {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!m) return { meta: [], body: text };
  // Line-based on purpose: bank docs often hold "a: b" inside plain values, which strict YAML rejects.
  const meta: [string, string[]][] = [];
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([\w.-]+):\s*(.*)$/);
    const item = line.match(/^\s+-\s+(.*)$/);
    if (kv) meta.push([kv[1], kv[2] ? [kv[2].replace(/^["']|["']$/g, '')] : []]);
    else if (item && meta.length) meta[meta.length - 1][1].push(item[1]);
  }
  return { meta, body: text.slice(m[0].length) };
}

function MarkdownView({ text }: { text: string }) {
  const { meta, body } = useMemo(() => frontMatter(text), [text]);
  return (
    <div className='min-h-0 flex-1 overflow-y-auto'>
      <article className='mx-auto max-w-[72ch] pb-6 text-sm [&_tr:last-child_td]:border-b-0'>
        {meta.length > 0 && (
          <dl className='bg-muted/40 mb-4 grid gap-1.5 rounded-lg border p-3 text-xs'>
            {meta.map(([k, vs]) => (
              <div key={k} className='grid grid-cols-[7rem_1fr] gap-2'>
                <dt className='text-muted-foreground'>{k.replace(/_/g, ' ')}</dt>
                <dd className='flex min-w-0 flex-col gap-0.5'>
                  {vs.map((v) =>
                    /^https?:\/\//.test(v) ? (
                      <a
                        key={v}
                        href={v}
                        target='_blank'
                        rel='noreferrer'
                        className='text-brand truncate underline-offset-2 hover:underline'
                        title={v}
                      >
                        {v.replace(/^https?:\/\/(www\.)?/, '')}
                      </a>
                    ) : (
                      <span key={v}>{v}</span>
                    )
                  )}
                </dd>
              </div>
            ))}
          </dl>
        )}
        <ReactMarkdown remarkPlugins={[remarkGfm]} components={MD}>
          {body}
        </ReactMarkdown>
      </article>
    </div>
  );
}

/* ----------------------------------------------------------------------------------------------
 * Transcript
 * --------------------------------------------------------------------------------------------*/

const AGENT = /^(TEMSILCI|TEMSİLCİ|AGENT|Temsilci|Agent)$/;
const TURN = /^\s*([A-Za-zÇĞİÖŞÜçğıöşü]+)\s*:\s*(.*)$/;

function TranscriptView({ text }: { text: string }) {
  const { meta, turns } = useMemo(() => {
    const meta: [string, string][] = [];
    const turns: { agent: boolean; who: string; text: string }[] = [];
    for (const line of text.split('\n')) {
      const h = line.match(/^#\s*([\w.]+):\s*(.*)$/);
      if (h) {
        meta.push([h[1].replace(/^outcome\./, ''), h[2]]);
        continue;
      }
      const t = line.match(TURN);
      if (t) turns.push({ agent: AGENT.test(t[1]), who: t[1], text: t[2] });
      else if (line.trim() && turns.length) turns[turns.length - 1].text += ` ${line.trim()}`;
    }
    return { meta, turns };
  }, [text]);

  if (!turns.length) return <CodeView text={text} lang='text' />;
  const note = meta.find(([k]) => k === 'note')?.[1];
  return (
    <div className='flex min-h-0 flex-1 flex-col gap-3'>
      <dl className='grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-lg border p-3 text-xs sm:grid-cols-3'>
        {meta
          .filter(([k]) => k !== 'note')
          .map(([k, v]) => (
            <div key={k} className='min-w-0'>
              <dt className='text-muted-foreground'>{k.replace(/_/g, ' ')}</dt>
              <dd className='truncate font-mono' title={v}>
                {v}
              </dd>
            </div>
          ))}
        {note && (
          <div className='col-span-full border-t pt-2'>
            <dt className='text-muted-foreground'>outcome</dt>
            <dd className='leading-snug'>{note}</dd>
          </div>
        )}
      </dl>
      <ol className='flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-1 pb-4'>
        {turns.map((t, i) => (
          <li
            key={i}
            className={cn('flex max-w-[85%] flex-col gap-0.5', !t.agent && 'self-end items-end')}
          >
            <span className='text-muted-foreground px-1 text-[10px] font-medium tracking-wide uppercase'>
              {t.agent ? 'Agent' : 'Customer'}
            </span>
            <span
              className={cn(
                'rounded-2xl px-3 py-2 text-sm leading-snug',
                t.agent ? 'bg-muted rounded-tl-sm' : 'bg-brand/15 rounded-tr-sm'
              )}
            >
              {t.text}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/* ----------------------------------------------------------------------------------------------
 * Shell
 * --------------------------------------------------------------------------------------------*/

function Empty() {
  return <div className='text-muted-foreground p-6 text-center text-sm'>This file is empty.</div>;
}

export function SourceViewer({ file }: { file: MaterialFile }) {
  const view = viewOf(file);
  const [raw, setRaw] = useState(false);
  const [copied, setCopied] = useState(false);
  const text = file.preview ?? '';
  const truncated = text.endsWith('\n…');

  const copy = () => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    });
  };

  return (
    <div className='flex min-h-0 flex-1 flex-col gap-3 px-4 pb-4'>
      <div className='flex items-center gap-2'>
        {view !== 'text' && (
          <div className='bg-muted inline-flex rounded-md p-0.5 text-xs'>
            {[false, true].map((r) => (
              <button
                key={String(r)}
                type='button'
                onClick={() => setRaw(r)}
                className={cn(
                  'rounded px-2.5 py-1 transition-colors',
                  raw === r
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {r ? 'Raw' : VIEW_LABEL[view]}
              </button>
            ))}
          </div>
        )}
        <Button variant='ghost' size='sm' className='ml-auto h-7 text-xs' onClick={copy}>
          {copied ? <Icons.check className='size-3.5' /> : <Icons.copy className='size-3.5' />}
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
      {!text.trim() ? (
        <Empty />
      ) : raw ? (
        <CodeView text={text} lang='text' />
      ) : view === 'csv' ? (
        <CsvView text={text} />
      ) : view === 'json' || view === 'yaml' ? (
        <CodeView text={text} lang={view} />
      ) : view === 'markdown' ? (
        <MarkdownView text={text} />
      ) : view === 'transcript' ? (
        <TranscriptView text={text} />
      ) : (
        <CodeView text={text} lang='text' />
      )}
      {truncated && (
        <p className='text-muted-foreground text-xs'>
          Preview shows the first 40,000 characters of this file.
        </p>
      )}
    </div>
  );
}
