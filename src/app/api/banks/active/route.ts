import { setActiveBank } from '@/platform/runtime/state';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const { id } = await req.json();
  setActiveBank(id);
  return Response.json({ ok: true, activeId: id });
}
