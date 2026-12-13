import { emit, getBank } from '@/platform/runtime/state';
import { VoiceTuningSchema, resolveTuning } from '@/platform/voice/tuning';
import { z } from 'zod';
export const dynamic = 'force-dynamic';

const PatchSchema = z.object({
  model: z.string().min(1).optional(),
  voice: z.string().min(1).optional(),
  provider: z.enum(['openai-realtime', 'gemini-live', 'elevenlabs']).optional(),
  tuning: VoiceTuningSchema.optional(),
  /** Drop live edits and go back to what the bank pack says. */
  reset: z.boolean().optional()
});

/** Voice model + tuning for one bank, as the next call will use it. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const bank = getBank(id);
  return Response.json(view(bank));
}

/**
 * Live voice tuning from the Agent page. Changes the in-memory bank config only
 * (the next call picks it up; a restart goes back to the YAML pack).
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const parsed = PatchSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return Response.json({ error: parsed.error.message }, { status: 400 });
  const bank = getBank(id);
  const p = parsed.data;
  const g = globalThis as unknown as { __vbVoicePack?: Map<string, typeof bank.voice> };
  const packs = (g.__vbVoicePack ??= new Map());
  if (!packs.has(id)) packs.set(id, structuredClone(bank.voice));
  if (p.reset) bank.voice = structuredClone(packs.get(id)!);
  if (p.model) bank.voice.model = p.model;
  if (p.voice) bank.voice.voice = p.voice;
  if (p.provider) bank.voice.provider = p.provider;
  if (p.tuning) bank.voice.tuning = mergeTuning(bank.voice.tuning ?? {}, p.tuning);
  emit({ bankId: id, type: 'bank.updated', layer: 'voice', data: { voice: bank.voice } });
  return Response.json(view(bank));
}

function view(bank: ReturnType<typeof getBank>) {
  return {
    model: bank.voice.model,
    voice: bank.voice.voice,
    provider: bank.voice.provider,
    tuning: bank.voice.tuning ?? {},
    resolved: resolveTuning(bank.voice.tuning)
  };
}

/** One level deep: nested groups (turnDetection, noiseReduction, ...) merge key by key. */
function mergeTuning(a: Record<string, unknown>, b: Record<string, unknown>) {
  const out: Record<string, unknown> = { ...a };
  for (const [k, v] of Object.entries(b)) {
    if (v === undefined) continue;
    const prev = out[k];
    out[k] =
      v && typeof v === 'object' && !Array.isArray(v) && prev && typeof prev === 'object'
        ? { ...(prev as object), ...v }
        : v;
  }
  return out as z.infer<typeof VoiceTuningSchema>;
}
