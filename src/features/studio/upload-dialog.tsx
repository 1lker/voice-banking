'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Icons } from '@/components/icons';
import { useUploadMaterials } from './use-studio';

/** Bring another bank's materials: transcripts (.txt), procedures (.md), OpenAPI spec, sandbox JSON. */
export function UploadMaterialsButton({ disabled }: { disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [bankName, setBankName] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const upload = useUploadMaterials();

  return (
    <>
      <Button
        variant='outline'
        className='w-full'
        onClick={() => setOpen(true)}
        disabled={disabled}
      >
        <Icons.upload className='size-4' /> Use another bank’s materials
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className='sm:max-w-lg'>
          <DialogHeader>
            <DialogTitle>Bring a new bank</DialogTitle>
            <DialogDescription>
              Drop in the raw files a bank would hand over: call transcripts (.txt with
              Agent:/Customer: turns), procedure docs (.md), an OpenAPI spec (.yaml/.json) and a
              sandbox export (.json). New materials compile with the live LLM; there is no cache to
              fall back on.
            </DialogDescription>
          </DialogHeader>
          <div className='grid gap-4'>
            <div className='grid gap-2'>
              <Label htmlFor='bank-name'>Bank name</Label>
              <Input
                id='bank-name'
                value={bankName}
                placeholder='e.g. Lakeside Credit Union'
                onChange={(e) => setBankName(e.target.value)}
              />
            </div>
            <div className='grid gap-2'>
              <Label htmlFor='bank-files'>Files</Label>
              <Input
                id='bank-files'
                type='file'
                multiple
                accept='.txt,.md,.yaml,.yml,.json'
                onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
              />
              {files.length > 0 && (
                <p className='text-muted-foreground text-xs'>
                  {files.length} files, {Math.round(files.reduce((n, f) => n + f.size, 0) / 1024)}{' '}
                  KB
                </p>
              )}
            </div>
          </div>
          <div className='bg-muted/50 rounded-lg border border-dashed p-3 text-sm'>
            <div className='font-medium'>No files at hand?</div>
            <p className='text-muted-foreground mb-2'>
              Load Lakeside Federal Credit Union: a US bank with a different core API, Reg E rules
              and its own fee schedule, never seen by the compiler or its cache.
            </p>
            <Button
              size='sm'
              variant='secondary'
              disabled={upload.isPending}
              onClick={() =>
                upload.mutate({ sample: 'lakeside' }, { onSuccess: () => setOpen(false) })
              }
            >
              <Icons.database className='size-4' /> Load Lakeside FCU sample
            </Button>
          </div>
          <DialogFooter>
            <Button variant='ghost' onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!files.length || !bankName.trim() || upload.isPending}
              onClick={() =>
                upload.mutate({ bankName, files }, { onSuccess: () => setOpen(false) })
              }
            >
              {upload.isPending ? (
                <Icons.spinner className='size-4 animate-spin' />
              ) : (
                <Icons.upload className='size-4' />
              )}
              Load materials
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
