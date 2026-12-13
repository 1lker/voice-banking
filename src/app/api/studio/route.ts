import { studioState } from '@/platform/studio/store';
export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json(studioState());
}
