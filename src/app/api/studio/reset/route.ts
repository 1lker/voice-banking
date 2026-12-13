import { resetStudio } from '@/platform/studio/store';
export const dynamic = 'force-dynamic';

export function POST() {
  resetStudio();
  return Response.json({ ok: true });
}
