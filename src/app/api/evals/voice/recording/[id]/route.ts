import { hydrateVoiceResults, recording } from '@/platform/evals/voice/results';
export const dynamic = 'force-dynamic';

/** Stereo WAV of a voice-to-voice run: left = caller (as the agent heard it), right = agent. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await hydrateVoiceResults();
  const wav = await recording(id);
  if (!wav) return Response.json({ error: 'recording not found' }, { status: 404 });
  return new Response(new Uint8Array(wav), {
    headers: {
      'Content-Type': 'audio/wav',
      'Content-Length': String(wav.length),
      'Content-Disposition': `inline; filename="${id}.wav"`,
      'Cache-Control': 'private, max-age=3600'
    }
  });
}
