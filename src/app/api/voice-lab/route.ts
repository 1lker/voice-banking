import { LAB_CANDIDATES, LAB_LINES, loadVotes, voteSummary } from '@/platform/voice/lab';
export const dynamic = 'force-dynamic';

export async function GET() {
  await loadVotes();
  return Response.json({
    candidates: LAB_CANDIDATES,
    lines: LAB_LINES,
    votes: voteSummary(),
    ready: {
      openai: !!process.env.OPENAI_API_KEY,
      gemini: !!(process.env.GOOGLE_AI_API_KEY || process.env.GEMINI_API_KEY),
      eleven: !!process.env.ELEVENLABS_API_KEY
    }
  });
}
