import { getCodebaseFacts } from '@/features/research/api/data';

/**
 * Prerendered at build time from the source tree, so it is regenerated on every
 * deploy (the runtime image has no src/). In dev it is computed per request.
 */
export const dynamic = 'force-static';

export function GET() {
  return Response.json(getCodebaseFacts());
}
