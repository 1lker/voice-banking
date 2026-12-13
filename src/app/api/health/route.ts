export const dynamic = 'force-dynamic';
export function GET() {
  return Response.json({ ok: true, voice: !!process.env.OPENAI_API_KEY });
}
