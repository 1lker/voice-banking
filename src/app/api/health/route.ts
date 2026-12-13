export const dynamic = 'force-dynamic';
export function GET() {
  return Response.json({
    ok: true,
    voice: !!process.env.OPENAI_API_KEY,
    gemini: !!(process.env.GOOGLE_AI_API_KEY || process.env.GEMINI_API_KEY)
  });
}
