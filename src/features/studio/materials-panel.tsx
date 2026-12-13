'use client';

import { useState } from 'react';
import Image from 'next/image';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle
} from '@/components/ui/sheet';
import { Icons, type Icon } from '@/components/icons';
import { cn } from '@/lib/utils';
import type { MaterialFile, SourceInventoryItem, StudioState } from '@/platform/studio/types';
import { formatBytes, SectionTitle, ToneBadge, tone } from './studio-ui';
import { UploadMaterialsButton } from './upload-dialog';
import { useLoadSample } from './use-studio';
import { SourceViewer } from './source-viewer';

type Kind = MaterialFile['kind'];

const KIND_META: Record<Kind, { label: string; unit: string; icon: Icon }> = {
  transcript: { label: 'Call transcripts', unit: 'calls', icon: Icons.phoneCall },
  scenarios: { label: 'Bank test scenarios', unit: 'scenarios', icon: Icons.testPipe },
  dispositions: { label: 'CRM call reasons', unit: 'reason codes', icon: Icons.listDetails },
  ivr: { label: 'IVR menu tree', unit: 'files', icon: Icons.sitemap },
  procedure: { label: 'Procedures / SOPs / fee tables', unit: 'docs', icon: Icons.fileDescription },
  kb: { label: 'Knowledge base / FAQ', unit: 'articles', icon: Icons.book },
  api_spec: { label: 'Core API spec', unit: 'files', icon: Icons.api },
  sandbox: { label: 'Test-environment data', unit: 'files', icon: Icons.database },
  readme: { label: 'Bundle notes', unit: 'files', icon: Icons.post }
};

/** Source types shown inside the perimeter, in reading order. */
const INVENTORY: Kind[] = [
  'transcript',
  'scenarios',
  'dispositions',
  'ivr',
  'procedure',
  'kb',
  'api_spec',
  'sandbox'
];

/** Kinds the bank publishes itself (linked to their URLs); the rest come from the bank's systems. */
const PUBLIC_KINDS = new Set<string>(['procedure', 'kb']);

const WITHHELD_NOTE = 'Withheld by the bank (KVKK); shadow mode reads live calls in place';
const ASK_PREVIEW = 8;

function fileName(path: string) {
  return path.split('/').pop() ?? path;
}

/** Client-side inventory so the perimeter is filled before compiling; the compiled one wins after. */
function inventory(state: StudioState): SourceInventoryItem[] {
  const m = state.materials;
  const compiled = new Map((state.pack?.studio.sources ?? []).map((s) => [s.kind, s]));
  const files = (k: Kind) => m.files.filter((f) => f.kind === k).length;
  const calls = files('transcript');
  const items: Partial<Record<Kind, number>> = {
    transcript: calls,
    scenarios: Math.max(0, m.transcripts - calls),
    dispositions: m.dispositions?.length ?? 0,
    procedure: m.procedures,
    kb: m.kb?.length ?? 0
  };
  return INVENTORY.map(
    (k) =>
      compiled.get(k) ?? {
        kind: k,
        label: KIND_META[k].label,
        files: files(k),
        items: items[k] ?? files(k),
        leaves: false
      }
  );
}

function BankPicker({ state, disabled }: { state: StudioState; disabled: boolean }) {
  const load = useLoadSample();
  const m = state.materials;
  const isCurrent = (s: StudioState['samples'][number]) =>
    m.id === s.id || m.id.endsWith(`/${s.id}`) || m.bankName === s.name;
  return (
    <div className='flex flex-col gap-2'>
      <div className='text-muted-foreground text-xs font-medium'>Bank</div>
      <div className='grid gap-2 sm:grid-cols-2 xl:grid-cols-5'>
        {state.samples.map((s) => {
          const active = isCurrent(s);
          const busy = load.isPending && load.variables === s.id;
          return (
            <button
              key={s.id}
              type='button'
              disabled={disabled || load.isPending}
              onClick={() => !active && load.mutate(s.id)}
              aria-pressed={active}
              className={cn(
                'flex items-start gap-2.5 rounded-lg border p-2.5 text-left transition-colors disabled:opacity-60',
                active ? tone.brand.box : 'hover:bg-muted/60'
              )}
            >
              <span className='flex h-9 w-14 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-white px-1'>
                {busy ? (
                  <Icons.spinner className='text-brand size-4 animate-spin' />
                ) : s.logo ? (
                  <Image
                    src={s.logo}
                    alt=''
                    width={48}
                    height={28}
                    unoptimized
                    className='h-7 w-12 object-contain'
                  />
                ) : (
                  <Icons.bank className='text-muted-foreground size-4' />
                )}
              </span>
              <span className='min-w-0'>
                <span className='block text-sm leading-snug font-medium break-words'>{s.name}</span>
                <span className='text-muted-foreground line-clamp-2 text-xs leading-snug'>
                  {s.note}
                </span>
              </span>
            </button>
          );
        })}
        <div className='flex items-center'>
          <UploadMaterialsButton disabled={disabled} />
        </div>
      </div>
    </div>
  );
}

function SourceTile({ item, onOpen }: { item: SourceInventoryItem; onOpen: () => void }) {
  const meta = KIND_META[item.kind];
  const empty = item.items === 0 && item.files === 0;
  const withheld = empty && item.kind === 'transcript';
  return (
    <button
      type='button'
      onClick={onOpen}
      disabled={empty}
      title={withheld ? (item.note ?? WITHHELD_NOTE) : undefined}
      className={cn(
        'bg-background flex items-start gap-2.5 rounded-lg border p-2.5 text-left transition-colors',
        !empty && 'hover:bg-muted/60',
        empty && 'border-dashed',
        withheld && tone.warning.box
      )}
    >
      <meta.icon
        className={cn(
          'mt-0.5 size-4 shrink-0',
          withheld ? tone.warning.text : 'text-muted-foreground'
        )}
      />
      <span className='min-w-0'>
        <span className={cn('block text-xs leading-snug', empty && 'text-muted-foreground')}>
          {item.label}
        </span>
        {withheld ? (
          <>
            <span className={cn('block text-sm font-semibold', tone.warning.text)}>
              Withheld <span className='text-xs font-normal'>(KVKK)</span>
            </span>
            <span className='text-muted-foreground block text-xs leading-snug'>
              Shadow mode reads live calls in place
            </span>
          </>
        ) : empty ? (
          <span className='text-muted-foreground block text-sm'>Not provided</span>
        ) : (
          <span className='block text-sm'>
            <span className='font-semibold tabular-nums'>{item.items}</span>{' '}
            <span className='text-muted-foreground text-xs'>
              {item.items === 1 ? meta.unit.replace(/s$/, '') : meta.unit}
            </span>
          </span>
        )}
        {!empty && !withheld && (
          <span className='text-muted-foreground block text-[10px] tracking-wide uppercase'>
            {PUBLIC_KINDS.has(item.kind) ? 'Public document' : 'From the bank'}
          </span>
        )}
      </span>
    </button>
  );
}

function Perimeter({
  state,
  compiling,
  onCompile,
  onOpenKind
}: {
  state: StudioState;
  compiling: boolean;
  onCompile: () => void;
  onOpenKind: (k: Kind) => void;
}) {
  const items = inventory(state);
  return (
    <div className='flex flex-col items-stretch gap-3 lg:flex-row lg:items-center'>
      <div className='bg-muted/30 flex-1 rounded-xl border-2 border-dashed p-3'>
        <div className='mb-3 flex items-center gap-1.5 text-xs font-semibold tracking-wide uppercase'>
          <Icons.shield className={cn('size-4', tone.success.text)} />
          Bank perimeter · on-prem Studio appliance
        </div>
        <div className='grid grid-cols-2 gap-2 md:grid-cols-4'>
          {items.map((it) => (
            <SourceTile key={it.kind} item={it} onOpen={() => onOpenKind(it.kind)} />
          ))}
        </div>
        <div className='mt-3 flex flex-col gap-3 rounded-lg border bg-background p-3 sm:flex-row sm:items-center'>
          <div className='flex min-w-0 flex-1 items-start gap-2.5'>
            <Icons.cpu className='text-brand mt-0.5 size-5 shrink-0' />
            <div className='min-w-0'>
              <div className='text-sm font-medium'>Studio compiler</div>
              <div className='text-muted-foreground text-xs'>
                Reads every source above in place and cites each value. Replaces weeks of
                forward-deployed engineering.
              </div>
            </div>
          </div>
          <Button onClick={onCompile} disabled={compiling} className='shrink-0'>
            {compiling ? (
              <Icons.spinner className='size-4 animate-spin' />
            ) : (
              <Icons.wand className='size-4' />
            )}
            {compiling ? 'Compiling…' : state.pack ? 'Recompile bank pack' : 'Compile bank pack'}
          </Button>
        </div>
      </div>

      <Icons.arrowRight className='text-muted-foreground size-6 shrink-0 self-center max-lg:rotate-90' />

      <div className={cn('rounded-xl border-2 p-3 lg:w-56', tone.brand.box)}>
        <div className='text-xs font-semibold tracking-wide uppercase'>Leaves the bank</div>
        <ul className='mt-2 flex flex-col gap-1.5 text-sm'>
          <li className='flex items-center gap-1.5'>
            <Icons.fileCode className='text-brand size-4 shrink-0' /> Bank pack (YAML)
          </li>
          <li className='flex items-center gap-1.5'>
            <Icons.activity className='text-brand size-4 shrink-0' /> Aggregate metrics
          </li>
          <li className='flex items-center gap-1.5'>
            <Icons.checks className='text-brand size-4 shrink-0' /> Eval results
          </li>
        </ul>
        <div className='text-muted-foreground mt-2 text-xs'>No raw customer data.</div>
      </div>
    </div>
  );
}

/** Honest provenance note for the demo bundles, kept small. */
function DemoFootnote() {
  return (
    <p className='text-muted-foreground text-[11px]'>
      Public documents link to the bank&apos;s own pages. Sources marked &quot;From the bank&quot;
      were prepared for this demo in the bank&apos;s formats.
    </p>
  );
}

function AskBankCard({ items }: { items: string[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, ASK_PREVIEW);
  return (
    <div className='flex flex-col rounded-xl border p-3'>
      <div className='flex items-center gap-1.5 text-sm font-semibold'>
        <Icons.messageQuestion className={cn('size-4', tone.warning.text)} />
        Ask the bank: not in the documents
      </div>
      <p className='text-muted-foreground mt-0.5 text-xs'>
        Limits and rules the sources do not state, written to the bank in its own language. The
        agent hands these to a human until the bank answers.
      </p>
      {items.length === 0 ? (
        <div className='text-muted-foreground mt-3 text-sm'>Nothing flagged.</div>
      ) : (
        <ol className='mt-2 grid gap-x-8 gap-y-1.5 text-sm md:grid-cols-2'>
          {shown.map((q, n) => (
            <li key={q} className='flex gap-2 leading-snug'>
              <span className='text-muted-foreground w-4 shrink-0 text-right tabular-nums'>
                {n + 1}.
              </span>
              <span className='min-w-0 break-words'>{q}</span>
            </li>
          ))}
        </ol>
      )}
      {items.length > ASK_PREVIEW && (
        <Button
          variant='link'
          size='sm'
          className='mt-1 self-start px-0'
          onClick={() => setAll((v) => !v)}
        >
          {all ? 'Show fewer' : `Show ${items.length - ASK_PREVIEW} more`}
        </Button>
      )}
    </div>
  );
}

export function MaterialsPanel({
  state,
  onCompile,
  compiling
}: {
  state: StudioState;
  onCompile: () => void;
  compiling: boolean;
}) {
  const [kind, setKind] = useState<Kind | 'all' | null>(null);
  const [open, setOpen] = useState<MaterialFile | null>(null);
  const [full, setFull] = useState(false);
  const m = state.materials;
  const files = m.files ?? [];
  const listed = kind === 'all' ? files : files.filter((f) => f.kind === kind);
  const askBank = m.askBank?.length ? m.askBank : (state.pack?.studio.askBank ?? []);

  const close = () => {
    setKind(null);
    setOpen(null);
  };

  return (
    <Card>
      <CardHeader>
        <SectionTitle
          n={1}
          title='Sources from the bank'
          description={
            <span className='inline-flex flex-wrap items-center gap-1.5'>
              {m.logo && (
                <Image
                  src={m.logo}
                  alt=''
                  width={80}
                  height={20}
                  unoptimized
                  className='h-6 w-auto rounded-sm bg-white px-1 py-0.5'
                />
              )}
              <span className='text-foreground font-medium'>{m.bankName}</span>
              <span>· what the bank can share. Raw data never leaves the bank.</span>
            </span>
          }
          action={
            state.llmAvailable ? (
              <ToneBadge
                t='success'
                title='A language model is configured, so Compile reads these files live. Any part that fails validation falls back to the reviewed cache.'
              >
                <Icons.sparkles /> LLM: available
              </ToneBadge>
            ) : (
              <ToneBadge
                t='warning'
                title='No language model is configured on the server, so Compile uses the reviewed compile of these files.'
              >
                <Icons.warning /> LLM: offline, using reviewed cache
              </ToneBadge>
            )
          }
        />
      </CardHeader>
      <CardContent className='flex flex-col gap-5'>
        <BankPicker state={state} disabled={compiling} />
        <div className='flex flex-col gap-1'>
          <Perimeter
            state={state}
            compiling={compiling}
            onCompile={onCompile}
            onOpenKind={setKind}
          />
          <Button
            variant='link'
            size='sm'
            className='text-muted-foreground self-start px-0'
            onClick={() => setKind('all')}
          >
            <Icons.eye className='size-3.5' /> Browse all {files.length} files
          </Button>
          <DemoFootnote />
        </div>
        <AskBankCard items={askBank} />
      </CardContent>

      <Sheet open={kind !== null} onOpenChange={(o) => !o && close()}>
        <SheetContent
          side='right'
          className={cn(
            'gap-3 data-[side=right]:w-full',
            open && full
              ? 'data-[side=right]:sm:max-w-none'
              : open
                ? 'data-[side=right]:sm:max-w-4xl'
                : 'data-[side=right]:sm:max-w-xl'
          )}
        >
          {open ? (
            <>
              <SheetHeader className='pr-20 pb-0'>
                <div className='flex min-w-0 items-center gap-2'>
                  <Button
                    variant='ghost'
                    size='icon-sm'
                    className='-ml-1.5 shrink-0'
                    onClick={() => setOpen(null)}
                    aria-label='Back to files'
                    title='Back to files'
                  >
                    <Icons.chevronLeft className='size-4' />
                  </Button>
                  {(() => {
                    const M = KIND_META[open.kind].icon;
                    return <M className='text-muted-foreground size-4 shrink-0' />;
                  })()}
                  <SheetTitle className='truncate font-mono text-sm'>
                    {fileName(open.path)}
                  </SheetTitle>
                </div>
                <SheetDescription className='pl-8 text-xs'>
                  {KIND_META[open.kind].label} · {formatBytes(open.bytes)} ·{' '}
                  <span className='font-mono'>{open.path}</span>
                </SheetDescription>
              </SheetHeader>
              <Button
                variant='ghost'
                size='icon-sm'
                className='absolute top-3 right-11 max-sm:hidden'
                onClick={() => setFull((v) => !v)}
                aria-label={full ? 'Exit full screen' : 'Full screen'}
                title={full ? 'Exit full screen' : 'Full screen'}
              >
                {full ? <Icons.minimize /> : <Icons.maximize />}
              </Button>
              <SourceViewer key={open.path} file={open} />
            </>
          ) : (
            <>
              <SheetHeader>
                <SheetTitle>
                  {kind === 'all' || kind === null ? 'All source files' : KIND_META[kind].label}
                </SheetTitle>
                <SheetDescription>
                  {listed.length} files from {m.bankName} · click to preview
                </SheetDescription>
              </SheetHeader>
              <div className='min-h-0 flex-1 overflow-y-auto px-4 pb-4'>
                <div className='rounded-lg border'>
                  {listed.length === 0 && (
                    <div className='text-muted-foreground p-4 text-sm'>No files.</div>
                  )}
                  {listed.map((f) => {
                    const meta = KIND_META[f.kind];
                    return (
                      <button
                        key={f.path}
                        type='button'
                        onClick={() => setOpen(f)}
                        className='hover:bg-muted/60 flex w-full items-center gap-3 border-b px-3 py-1.5 text-left last:border-b-0'
                      >
                        <meta.icon className='text-muted-foreground size-3.5 shrink-0' />
                        <span className='min-w-0 flex-1 truncate font-mono text-xs'>
                          {fileName(f.path)}
                        </span>
                        <span className='text-muted-foreground shrink-0 text-xs tabular-nums'>
                          {formatBytes(f.bytes)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </Card>
  );
}
