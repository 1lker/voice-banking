'use client';

import { Button } from '@/components/ui/button';
import { FieldGroup } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle
} from '@/components/ui/sheet';
import { Icons } from '@/components/icons';
import { useAppForm } from '@/lib/form';
import { cn } from '@/lib/utils';
import { useEffect, useState } from 'react';
import * as z from 'zod';

type L = { tr?: string; en?: string };
export interface CapabilityOption {
  key: string;
  tool: string | null;
  enabled: boolean;
}
export interface IntentFormTarget {
  /** Edit this intent; absent = add a new one. */
  intentId?: string;
  /** Example phrases to start from (e.g. what callers said before a handoff). */
  examples?: string[];
}

const AUTHOR_KEY = 'vb.catalog.author';

const schema = z.object({
  name: z.string().trim().min(3, 'Give the intent a name (3+ characters).'),
  nameEn: z.string(),
  description: z.string().max(400, 'Keep it under 400 characters.'),
  examples: z
    .string()
    .refine(
      (v) => new Set(lines(v).map((x) => x.toLocaleLowerCase('tr-TR'))).size >= 3,
      'Add at least 3 different phrases, one per line.'
    ),
  domain: z.string().min(1, 'Pick a family.'),
  capability: z.string().min(1, 'Pick what handles it.'),
  answer: z.string().max(800, 'Keep it under 800 characters.'),
  risk: z.string(),
  status: z.string(),
  by: z.string().trim().min(2, 'Your name is recorded with the change.')
});

function lines(v: string) {
  return v
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean);
}

function capabilityLabel(c: CapabilityOption) {
  if (c.key === 'faq') return 'Approved answer only (no tool)';
  if (c.key === 'handoff') return 'Always a person (no tool)';
  if (c.key === 'human_handoff') return 'Hand to a person (human_handoff)';
  return `${c.tool ?? c.key}${c.enabled ? '' : ' · tool off in this bank’s pack'}`;
}

interface RouteResult {
  text: string;
  ms: number;
  decision: string;
  intentId: string | null;
  confidence: number;
  decidedBy: string;
  reason: string;
  hits: { id: string; label: L; status: string }[];
}

/** After saving: say a phrase the way a caller would and see where the live router sends it. */
function TryPhrase({
  bankId,
  intentId,
  first,
  lang
}: {
  bankId: string;
  intentId: string;
  first: string;
  lang: 'tr' | 'en';
}) {
  const [text, setText] = useState(first);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<RouteResult | null>(null);
  const [err, setErr] = useState('');
  const run = async (say: string) => {
    if (!say.trim()) return;
    setBusy(true);
    setErr('');
    try {
      const r = await fetch('/api/catalog/route-test', {
        method: 'POST',
        body: JSON.stringify({ bankId, text: say })
      });
      if (!r.ok) throw new Error(`Router check failed (${r.status})`);
      setRes(await r.json());
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    void run(first);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [intentId]);
  const hit = res?.hits.find((h) => h.id === res.intentId);
  const mine = res?.intentId === intentId;
  return (
    <div className='flex flex-col gap-3'>
      <form
        className='flex gap-2'
        onSubmit={(e) => {
          e.preventDefault();
          void run(text);
        }}
      >
        <Input
          aria-label='Phrase to try'
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder='Say it the way a caller would'
        />
        <Button type='submit' variant='outline' disabled={busy || !text.trim()}>
          {busy ? <Icons.spinner className='size-4 animate-spin' /> : 'Try'}
        </Button>
      </form>
      {err && <p className='text-destructive text-sm'>{err}</p>}
      {res && (
        <div
          className={cn(
            'rounded-md border p-3 text-sm',
            mine ? 'border-emerald-500/40 bg-emerald-500/5' : 'border-amber-500/40 bg-amber-500/5'
          )}
        >
          <div className='font-medium'>
            {mine
              ? 'Routes to the new intent'
              : res.decision === 'route'
                ? `Routes to another intent: ${hit?.label[lang] ?? hit?.label.en ?? res.intentId}`
                : 'The router is not sure and would ask or hand over'}
          </div>
          <div className='text-muted-foreground mt-1 text-xs'>
            “{res.text}” · decided by {res.decidedBy} · confidence {res.confidence.toFixed(2)} ·{' '}
            {res.ms.toFixed(1)} ms
          </div>
          {!mine && (
            <div className='text-muted-foreground mt-1 text-xs'>
              {res.reason} Add this phrasing as an example if it should land here.
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function IntentForm({
  bankId,
  lang,
  target,
  domains,
  capabilities,
  onClose,
  onSaved,
  onOpenIntent
}: {
  bankId?: string;
  lang: 'tr' | 'en';
  target: IntentFormTarget | null;
  domains: { id: string; label: L }[];
  capabilities: CapabilityOption[];
  onClose: () => void;
  onSaved: () => void;
  onOpenIntent: (id: string) => void;
}) {
  const editId = target?.intentId;
  const [error, setError] = useState('');
  const [saved, setSaved] = useState<{
    id: string;
    first: string;
    persisted: boolean;
    demoted?: boolean;
  } | null>(null);

  const form = useAppForm({
    defaultValues: {
      name: '',
      nameEn: '',
      description: '',
      examples: '',
      domain: '',
      capability: 'handoff',
      answer: '',
      risk: 'low',
      status: 'shadow',
      by: ''
    },
    validators: { onSubmit: schema },
    onSubmit: async ({ value }) => {
      setError('');
      if (value.capability === 'faq' && !value.answer.trim()) {
        setError('An answer-only intent needs the approved answer the agent will give.');
        return;
      }
      localStorage.setItem(AUTHOR_KEY, value.by.trim());
      const examples = lines(value.examples);
      const r = await fetch('/api/catalog/intents', {
        method: editId ? 'PATCH' : 'POST',
        body: JSON.stringify({ ...value, examples, bankId, intentId: editId })
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setError(j.error ?? `Could not save (${r.status})`);
        return;
      }
      onSaved();
      setSaved({
        id: j.id,
        first: examples[0],
        persisted: !!j.persisted,
        demoted: j.demoted
      });
    }
  });

  // Opening: empty form for a new intent, or the current definition for an edit.
  useEffect(() => {
    if (!target || !bankId) return;
    setSaved(null);
    setError('');
    const by = localStorage.getItem(AUTHOR_KEY) ?? '';
    form.reset({
      name: '',
      nameEn: '',
      description: '',
      examples: (target.examples ?? []).join('\n'),
      domain: '',
      capability: 'handoff',
      answer: '',
      risk: 'low',
      status: 'shadow',
      by
    });
    if (!target.intentId) return;
    let stale = false;
    void fetch(`/api/catalog/intent?${new URLSearchParams({ bankId, id: target.intentId })}`)
      .then((r) => r.json())
      .then((d) => {
        const it = d.intent;
        if (stale || !it) return;
        form.reset({
          name: it.label[lang] ?? it.label.en ?? it.label.tr ?? '',
          nameEn: lang === 'tr' ? (it.label.en ?? '') : '',
          description: it.description ?? '',
          examples: (it.examples as string[]).join('\n'),
          domain: it.domain,
          capability: it.capability,
          answer: it.answer?.[lang] ?? it.answer?.en ?? it.answer?.tr ?? '',
          risk: it.risk,
          status: it.status,
          by
        });
      });
    return () => {
      stale = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, bankId]);

  return (
    <Sheet open={!!target} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className='overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-xl'>
        <SheetHeader>
          <SheetTitle>
            {saved ? 'Saved. Try a phrase' : editId ? 'Edit intent' : 'Add an intent'}
          </SheetTitle>
          <SheetDescription>
            {saved ? (
              <code className='text-[11px]'>{saved.id}</code>
            ) : editId ? (
              <code className='text-[11px]'>{editId}</code>
            ) : (
              'A reason customers call this bank that the catalog does not cover yet. The router learns it from the example phrases as soon as you save.'
            )}
          </SheetDescription>
        </SheetHeader>

        {saved && bankId ? (
          <div className='flex flex-col gap-4 px-4 pb-6'>
            <p className='text-sm'>
              {editId
                ? 'The router is already using the new definition.'
                : 'The router knows this intent now. It starts in shadow: the agent recognises the request and a person still handles it.'}
              {saved.demoted &&
                ' Because the definition changed, it is back in shadow until the test team signs off again.'}
            </p>
            {!saved.persisted && (
              <p className='text-xs text-amber-600 dark:text-amber-400'>
                No database is configured on this server, so this is kept in memory until the next
                restart.
              </p>
            )}
            <TryPhrase bankId={bankId} intentId={saved.id} first={saved.first} lang={lang} />
            <p className='text-muted-foreground text-xs'>
              Going live is a separate step on the intent itself: the eval gate checks its phrases
              against the whole catalog, then the bank’s test team signs off.
            </p>
            <div className='flex flex-wrap gap-2'>
              <Button
                onClick={() => {
                  onClose();
                  onOpenIntent(saved.id);
                }}
              >
                Open intent and go-live gate
              </Button>
              <Button variant='outline' onClick={onClose}>
                Done
              </Button>
            </div>
          </div>
        ) : (
          <form
            className='px-4 pb-6'
            onSubmit={(e) => {
              e.preventDefault();
              void form.handleSubmit();
            }}
          >
            <FieldGroup>
              <form.AppField
                name='name'
                children={(field) => (
                  <field.TextField
                    label={lang === 'tr' ? 'Name (Turkish)' : 'Name'}
                    required
                    placeholder={lang === 'tr' ? 'Kart aidatı iadesi' : 'Annual fee refund'}
                  />
                )}
              />
              {lang === 'tr' && (
                <form.AppField
                  name='nameEn'
                  children={(field) => (
                    <field.TextField
                      label='Name (English)'
                      description='Shown in the console. Left empty, the Turkish name is used.'
                      placeholder='Annual fee refund'
                    />
                  )}
                />
              )}
              <form.AppField
                name='description'
                children={(field) => (
                  <field.TextareaField
                    label='What the caller wants'
                    description='A note for the bank team. The router does not read it.'
                    rows={2}
                  />
                )}
              />
              <form.AppField
                name='examples'
                children={(field) => (
                  <field.TextareaField
                    label='Example phrases'
                    required
                    description='One per line, the way callers really say it. At least 3; more varied phrases route better.'
                    rows={6}
                    placeholder={
                      lang === 'tr'
                        ? 'kart aidatımı geri alabilir miyim\naidat kesilmiş iade istiyorum\nyıllık kart ücreti neden alındı'
                        : 'can I get my annual fee back\nyou charged a card fee, I want a refund\nwhy was I charged a yearly fee'
                    }
                  />
                )}
              />
              <div className='grid gap-4 sm:grid-cols-2'>
                <form.AppField
                  name='domain'
                  children={(field) => (
                    <field.SelectField
                      label='Family'
                      required
                      placeholder='Pick a family'
                      options={domains.map((d) => ({
                        value: d.id,
                        label: d.label[lang] ?? d.label.en ?? d.label.tr ?? d.id
                      }))}
                    />
                  )}
                />
                <form.AppField
                  name='capability'
                  children={(field) => (
                    <field.SelectField
                      label='Handled by'
                      required
                      options={capabilities.map((c) => ({
                        value: c.key,
                        label: capabilityLabel(c)
                      }))}
                    />
                  )}
                />
              </div>
              <form.AppField
                name='answer'
                children={(field) => (
                  <field.TextareaField
                    label='Approved answer or guidance'
                    description='What the agent may say, in the bank’s wording. Required for an answer-only intent.'
                    rows={3}
                  />
                )}
              />
              <div className='grid gap-4 sm:grid-cols-2'>
                <form.AppField
                  name='risk'
                  children={(field) => (
                    <field.SelectField
                      label='Risk'
                      options={[
                        { value: 'low', label: 'Low' },
                        { value: 'medium', label: 'Medium' },
                        { value: 'high', label: 'High' }
                      ]}
                    />
                  )}
                />
                {!editId && (
                  <form.AppField
                    name='status'
                    children={(field) => (
                      <field.SelectField
                        label='Starts as'
                        description='Live needs the eval gate and the test team’s sign-off.'
                        options={[
                          {
                            value: 'shadow',
                            label: 'Shadow (recognised, person handles)'
                          },
                          { value: 'off', label: 'Off' }
                        ]}
                      />
                    )}
                  />
                )}
              </div>
              <form.AppField
                name='by'
                children={(field) => (
                  <field.TextField
                    label='Your name'
                    required
                    description='Recorded with the change. Whoever writes an intent cannot sign off its go-live.'
                    placeholder='Name, team'
                  />
                )}
              />
              {error && <p className='text-destructive text-sm'>{error}</p>}
              <div className='flex gap-2'>
                <form.AppForm>
                  <form.SubmitButton>{editId ? 'Save changes' : 'Add intent'}</form.SubmitButton>
                </form.AppForm>
                <Button type='button' variant='outline' onClick={onClose}>
                  Cancel
                </Button>
              </div>
            </FieldGroup>
          </form>
        )}
      </SheetContent>
    </Sheet>
  );
}
