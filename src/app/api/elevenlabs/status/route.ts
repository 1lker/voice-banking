import { getActiveBank } from '@/platform/runtime/state';
import { ensureVoice, sharedVoices } from '@/platform/voice/elevenlabs';
export const dynamic = 'force-dynamic';

/** Diagnostics: is ElevenLabs configured, which native voices would we use. ?voices=1 lists candidates. */
export async function GET(req: Request) {
  if (!process.env.ELEVENLABS_API_KEY) return Response.json({ ready: false });
  const u = new URL(req.url);
  const bank = getActiveBank();
  try {
    const out: Record<string, unknown> = { ready: true, bank: bank.id };
    if (u.searchParams.get('voices')) {
      const lang = (u.searchParams.get('lang') as 'tr' | 'en') ?? 'tr';
      out.voices = (await sharedVoices(lang, u.searchParams.get('gender') ?? undefined)).map(
        (v) => ({
          id: v.voice_id,
          name: v.name,
          gender: v.gender,
          age: v.age,
          accent: v.accent,
          descriptive: v.descriptive,
          use: v.use_case,
          clones: v.cloned_by_count,
          preview: v.preview_url
        })
      );
    }
    if (u.searchParams.get('ensure'))
      out.voice = await ensureVoice(bank, (u.searchParams.get('lang') as 'tr' | 'en') ?? 'tr');
    return Response.json(out);
  } catch (e) {
    return Response.json(
      { ready: true, error: e instanceof Error ? e.message : String(e) },
      { status: 502 }
    );
  }
}
