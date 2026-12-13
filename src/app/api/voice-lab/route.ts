import {
  LAB_CANDIDATES,
  LAB_LINES,
  loadStats,
  loadVotes,
  measureAll,
  measuringNow,
  statList,
  voteSummary
} from '@/platform/voice/lab';
export const dynamic = 'force-dynamic';

export async function GET() {
  await Promise.all([loadVotes(), loadStats()]);
  return Response.json({
    candidates: LAB_CANDIDATES,
    lines: LAB_LINES,
    votes: voteSummary(),
    stats: statList(),
    measuring: measuringNow(),
    ready: {
      openai: !!process.env.OPENAI_API_KEY,
      gemini: !!(process.env.GOOGLE_AI_API_KEY || process.env.GEMINI_API_KEY),
      eleven: !!process.env.ELEVENLABS_API_KEY
    }
  });
}

/** Measure every voice on every line on the server (fills the scoreboard; real calls only). */
export async function POST(req: Request) {
  const { fresh } = (await req.json().catch(() => ({}))) as { fresh?: boolean };
  await loadStats();
  return Response.json(measureAll(!!fresh));
}
