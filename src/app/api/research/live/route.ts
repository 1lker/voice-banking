import { getLiveFacts } from '@/features/research/api/data';
export const dynamic = 'force-dynamic';

/** Live facts for the Architecture and Methodology pages (suite traces, shadow replay, tool-path timing, traffic). */
export async function GET() {
  return Response.json(await getLiveFacts());
}
