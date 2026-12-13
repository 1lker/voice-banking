import { OpsError, evaluateChange, hydrateChanges } from '@/platform/ops/policy-change';
import { detectLang } from '@/platform/ops/reading';
import { proposeTeach } from '@/platform/ops/teach';
import { getActiveBank } from '@/platform/runtime/state';
import { z } from 'zod';
export const dynamic = 'force-dynamic';

const Body = z.object({
  bankId: z.string().optional(),
  gapKey: z.string().min(1),
  instruction: z.string().max(400).optional(),
  actionKey: z.string().optional(),
  speaker: z.string().max(80).optional(),
  role: z.string().max(80).optional(),
  channel: z.enum(['voice', 'text']).optional()
});

/** Teach the agent from a handoff gap: proposed change -> replay + gate (same pipeline as rules). */
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return Response.json({ error: parsed.error.message }, { status: 400 });
  const b = parsed.data;
  const lang = detectLang(b.instruction || 'öğret');
  await hydrateChanges();
  try {
    const c = await proposeTeach({
      bankId: b.bankId ?? getActiveBank().id,
      gapKey: b.gapKey,
      instruction: b.instruction,
      actionKey: b.actionKey,
      provenance: {
        speaker: b.speaker?.trim() || 'Operasyon sorumlusu',
        role: b.role?.trim() || '',
        at: new Date().toISOString(),
        channel: b.channel ?? 'text'
      }
    });
    return Response.json(await evaluateChange(c.id));
  } catch (e) {
    const status = e instanceof OpsError ? e.status : 500;
    const error = e instanceof OpsError ? e.text(lang) : e instanceof Error ? e.message : String(e);
    return Response.json({ error }, { status });
  }
}
