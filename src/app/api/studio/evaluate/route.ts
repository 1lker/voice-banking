import { runEvaluation } from '@/platform/studio/store';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

export async function POST() {
  try {
    return Response.json(await runEvaluation());
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
