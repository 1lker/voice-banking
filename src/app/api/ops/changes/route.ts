import { interpret } from '@/platform/ops/interpret';
import { detectLang, refusalFor } from '@/platform/ops/reading';
import { recordRequest } from '@/platform/ops/requests';
import {
  OpsError,
  currentPackYaml,
  evaluateChange,
  hydrateChanges,
  knobView,
  listChanges,
  proposeChange,
  replayLive
} from '@/platform/ops/policy-change';
import { getActiveBank, getBank } from '@/platform/runtime/state';
import { z } from 'zod';
export const dynamic = 'force-dynamic';

/** Pack changes for a bank (newest first), its knobs and current pack YAML. */
export async function GET(req: Request) {
  await hydrateChanges();
  replayLive();
  const id = new URL(req.url).searchParams.get('bankId') ?? getActiveBank().id;
  try {
    const bank = getBank(id);
    return Response.json({
      bankId: bank.id,
      bankName: bank.name,
      knobs: knobView(bank, bank.defaultLanguage === 'tr' ? 'tr' : 'en'),
      changes: listChanges(bank.id),
      yaml: currentPackYaml(bank.id)
    });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 404 });
  }
}

const Body = z.object({
  bankId: z.string().optional(),
  utterance: z.string().min(3).max(500),
  speaker: z.string().max(80).optional(),
  role: z.string().max(80).optional()
});

/** Typed path: one sentence from the ops lead -> proposed change -> eval gate. */
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return Response.json({ error: parsed.error.message }, { status: 400 });
  const b = parsed.data;
  await hydrateChanges();
  const lang = detectLang(b.utterance);
  try {
    const bank = getBank(b.bankId ?? getActiveBank().id);
    const refusal = refusalFor(b.utterance);
    if (refusal)
      return Response.json({ error: refusal[lang], code: refusal.code }, { status: 422 });
    const it = await interpret(bank, b.utterance);
    if (!it.edits.length) {
      // Not a knob: say why, and keep the request for the platform team instead of dropping it.
      const req = recordRequest({
        bankId: bank.id,
        utterance: b.utterance,
        speaker: b.speaker?.trim() || 'Operasyon sorumlusu',
        channel: 'text'
      });
      return Response.json(
        {
          error:
            lang === 'tr'
              ? 'Bu bir politika ayarı değil; platform backlog’una ekledim.'
              : 'Not a policy knob; added to the platform backlog.',
          unmapped: { ...req, note: it.note }
        },
        { status: 422 }
      );
    }
    const change = proposeChange({
      bankId: bank.id,
      edits: it.edits,
      provenance: {
        speaker: b.speaker?.trim() || 'Operasyon sorumlusu',
        role: b.role?.trim() || '',
        utterance: b.utterance.trim(),
        at: new Date().toISOString(),
        channel: 'text'
      },
      engine: it.engine
    });
    return Response.json(await evaluateChange(change.id));
  } catch (e) {
    const status = e instanceof OpsError ? e.status : 500;
    const error = e instanceof OpsError ? e.text(lang) : e instanceof Error ? e.message : String(e);
    return Response.json({ error }, { status });
  }
}
