import { flywheelView } from '@/platform/studio/flywheel';
import { deleteDeployment, ledgerPersisted, loadLedger } from '@/platform/studio/ledger';
import { runState } from '@/platform/studio/store';
export const dynamic = 'force-dynamic';

/** The measured flywheel: the bank in the Studio now against every earlier deployment. */
export async function GET() {
  return Response.json(flywheelView(await loadLedger(), runState(), ledgerPersisted()));
}

/** Removes one run from the ledger (a rehearsal that should not count): ?id=<deployment id>. */
export async function DELETE(req: Request) {
  const id = new URL(req.url).searchParams.get('id');
  if (!id) return Response.json({ error: 'id is required' }, { status: 400 });
  return Response.json({ ok: await deleteDeployment(id) });
}
