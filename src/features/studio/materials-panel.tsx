'use client';

import { useState } from 'react';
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
import type { MaterialFile, StudioState } from '@/platform/studio/types';
import { formatBytes, SectionTitle, ToneBadge } from './studio-ui';
import { UploadMaterialsButton } from './upload-dialog';

const KIND_META: Record<MaterialFile['kind'], { label: string; icon: Icon }> = {
  transcript: { label: 'Call transcripts', icon: Icons.phoneCall },
  procedure: { label: 'Procedures', icon: Icons.fileDescription },
  api_spec: { label: 'API spec', icon: Icons.api },
  sandbox: { label: 'Sandbox export', icon: Icons.database },
  readme: { label: 'Readme', icon: Icons.post }
};

function fileName(path: string) {
  return path.split('/').pop() ?? path;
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
  const [open, setOpen] = useState<MaterialFile | null>(null);
  const m = state.materials;
  const files = m.files ?? [];
  const count = (k: MaterialFile['kind']) => files.filter((f) => f.kind === k).length;

  const groups = (Object.keys(KIND_META) as MaterialFile['kind'][])
    .map((k) => ({ kind: k, files: files.filter((f) => f.kind === k) }))
    .filter((g) => g.files.length > 0);

  const tiles: { label: string; value: number; icon: Icon }[] = [
    { label: 'Call transcripts', value: m.transcripts, icon: Icons.phoneCall },
    { label: 'Procedure docs', value: m.procedures, icon: Icons.fileDescription },
    { label: 'API spec', value: count('api_spec'), icon: Icons.api },
    { label: 'Sandbox export', value: count('sandbox'), icon: Icons.database }
  ];

  return (
    <Card>
      <CardHeader>
        <SectionTitle
          n={1}
          title='Raw materials from the bank'
          description={
            <>
              What <span className='text-foreground font-medium'>{m.bankName}</span> handed over. No
              forms, no templates: the same files they would give a consultant.
            </>
          }
          action={
            state.llmAvailable ? (
              <ToneBadge t='success'>
                <Icons.sparkles /> LLM: available
              </ToneBadge>
            ) : (
              <ToneBadge t='warning'>
                <Icons.warning /> LLM: offline, using reviewed cache
              </ToneBadge>
            )
          }
        />
      </CardHeader>
      <CardContent className='grid gap-6 lg:grid-cols-5'>
        <div className='flex flex-col gap-4 lg:col-span-2'>
          <div className='grid grid-cols-2 gap-3'>
            {tiles.map((t) => (
              <div key={t.label} className='flex items-center gap-3 rounded-lg border p-3'>
                <t.icon className='text-muted-foreground size-5 shrink-0' />
                <div>
                  <div className='text-2xl leading-none font-semibold tabular-nums'>{t.value}</div>
                  <div className='text-muted-foreground mt-1 text-xs'>{t.label}</div>
                </div>
              </div>
            ))}
          </div>
          <div className='bg-muted/50 rounded-lg border border-dashed p-3 text-sm'>
            <div className='mb-1 flex items-center gap-1.5 font-medium'>
              <Icons.clock className='size-4' /> Normally: weeks of FDE work
            </div>
            <p className='text-muted-foreground'>
              A forward-deployed engineer reads every call and SOP, hand-writes intents, limits and
              fee rules into config, maps the core banking API field by field, then writes tests.
              The Studio does this in one pass and cites its sources.
            </p>
          </div>
          <Button size='lg' className='w-full' onClick={onCompile} disabled={compiling}>
            {compiling ? (
              <Icons.spinner className='size-4 animate-spin' />
            ) : (
              <Icons.wand className='size-4' />
            )}
            {compiling ? 'Compiling…' : state.pack ? 'Recompile bank pack' : 'Compile bank pack'}
          </Button>
          <UploadMaterialsButton disabled={compiling} />
        </div>

        <div className='lg:col-span-3'>
          <div className='text-muted-foreground mb-2 text-xs font-medium'>
            {files.length} files · click to preview
          </div>
          <div className='max-h-[340px] overflow-y-auto rounded-lg border'>
            {groups.length === 0 && (
              <div className='text-muted-foreground p-4 text-sm'>No files found.</div>
            )}
            {groups.map((g) => {
              const meta = KIND_META[g.kind];
              return (
                <div key={g.kind}>
                  <div className='bg-muted/70 text-muted-foreground sticky top-0 z-10 flex items-center gap-1.5 border-b px-3 py-1.5 text-xs font-semibold tracking-wide uppercase backdrop-blur'>
                    <meta.icon className='size-3.5' /> {meta.label}
                    <span className='font-normal'>({g.files.length})</span>
                  </div>
                  {g.files.map((f) => (
                    <button
                      key={f.path}
                      type='button'
                      onClick={() => setOpen(f)}
                      className={cn(
                        'hover:bg-muted/60 flex w-full items-center gap-3 border-b px-3 py-1.5 text-left last:border-b-0',
                        open?.path === f.path && 'bg-muted'
                      )}
                    >
                      <span className='min-w-0 flex-1 truncate font-mono text-xs'>
                        {fileName(f.path)}
                      </span>
                      <span className='text-muted-foreground shrink-0 text-xs tabular-nums'>
                        {formatBytes(f.bytes)}
                      </span>
                      <Icons.eye className='text-muted-foreground size-3.5 shrink-0' />
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      </CardContent>

      <Sheet open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        <SheetContent side='right' className='w-full sm:max-w-2xl'>
          {open && (
            <>
              <SheetHeader>
                <SheetTitle className='font-mono text-sm'>{fileName(open.path)}</SheetTitle>
                <SheetDescription>
                  {KIND_META[open.kind].label} · {formatBytes(open.bytes)} · {open.path}
                </SheetDescription>
              </SheetHeader>
              <div className='min-h-0 flex-1 overflow-y-auto px-4 pb-4'>
                <pre className='bg-muted rounded-md p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap'>
                  {open.preview || '(empty)'}
                </pre>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </Card>
  );
}
