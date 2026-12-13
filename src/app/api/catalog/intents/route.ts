import {
  CatalogEditError,
  createIntent,
  hydrateCustomIntents,
  removeIntent,
  restoreIntent,
  updateIntent
} from '@/platform/catalog/custom';
import { rt } from '@/platform/runtime/state';
import { z } from 'zod';
export const dynamic = 'force-dynamic';

const Body = z.object({
  bankId: z.string().optional(),
  intentId: z.string().optional(),
  name: z.string().max(120),
  nameEn: z.string().max(120).optional(),
  description: z.string().max(400).optional(),
  domain: z.string(),
  capability: z.string(),
  risk: z.enum(['low', 'medium', 'high']).optional(),
  status: z.enum(['live', 'shadow', 'off']).optional(),
  examples: z.array(z.string()).max(60),
  answer: z.string().max(800).optional(),
  by: z.string().max(80).optional()
});

async function run<T>(fn: () => Promise<T>) {
  try {
    await hydrateCustomIntents();
    return Response.json(await fn());
  } catch (e) {
    const status = e instanceof CatalogEditError ? e.status : 500;
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status });
  }
}

/** POST: add an intent to this bank's catalog (starts in shadow or off, never live). */
export async function POST(req: Request) {
  const p = Body.safeParse(await req.json().catch(() => ({})));
  if (!p.success) return Response.json({ error: 'Fill in every required field.' }, { status: 400 });
  return run(() => createIntent(p.data.bankId || rt().activeBankId, p.data));
}

/** PATCH {intentId, ...}: edit an intent (the bank's version overrides the platform's). */
export async function PATCH(req: Request) {
  const p = Body.safeParse(await req.json().catch(() => ({})));
  if (!p.success || !p.data.intentId)
    return Response.json({ error: 'Fill in every required field.' }, { status: 400 });
  return run(() => updateIntent(p.data.bankId || rt().activeBankId, p.data.intentId!, p.data));
}

/** DELETE ?bankId&id[&restore=1]: remove an intent from the bank's catalog, or undo an edit/removal. */
export async function DELETE(req: Request) {
  const u = new URL(req.url);
  const bankId = u.searchParams.get('bankId') || rt().activeBankId;
  const id = u.searchParams.get('id') ?? '';
  return run(() =>
    u.searchParams.get('restore')
      ? restoreIntent(bankId, id)
      : removeIntent(bankId, id, u.searchParams.get('by') ?? undefined)
  );
}
