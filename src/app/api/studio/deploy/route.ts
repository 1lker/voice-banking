import { deploy } from '@/platform/studio/store';
export const dynamic = 'force-dynamic';

export function POST() {
  try {
    return Response.json(deploy());
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
