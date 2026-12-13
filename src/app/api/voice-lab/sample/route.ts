import { getSample } from '@/platform/voice/lab';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

/** GET ?c=<candidate>&l=<line>[&format=json][&fresh=1] -> WAV, or stats as JSON. */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const s = await getSample(
    u.searchParams.get('c') ?? '',
    u.searchParams.get('l') ?? '',
    u.searchParams.get('fresh') === '1'
  );
  if (u.searchParams.get('format') === 'json' || !s.ok || !s.wav) {
    const { wav: _w, ...rest } = s;
    return Response.json(rest, { status: s.ok ? 200 : 502 });
  }
  return new Response(new Uint8Array(s.wav), {
    headers: { 'Content-Type': 'audio/wav', 'Cache-Control': 'no-store' }
  });
}
