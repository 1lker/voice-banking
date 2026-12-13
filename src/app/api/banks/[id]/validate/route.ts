import YAML from 'yaml';
import { readBankConfigSource } from '@/platform/config/loader';
import { BankConfigSchema } from '@/platform/config/schema';
import { getAdapter, registeredBanks, rt } from '@/platform/runtime/state';
export const dynamic = 'force-dynamic';

/** Re-parses the bank pack's YAML source with BankConfigSchema (Deploy here, step 1). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!rt().banks.some((b) => b.id === id))
    return Response.json({ ok: false, errors: [`Unknown bank ${id}`] }, { status: 404 });
  const src = readBankConfigSource(id) ?? registeredBanks().get(id)?.yaml ?? null;
  if (!src) return Response.json({ ok: false, errors: ['No YAML source for this bank pack'] });
  let raw: unknown;
  try {
    raw = YAML.parse(src);
  } catch (e) {
    return Response.json({ ok: false, errors: [`YAML: ${e instanceof Error ? e.message : e}`] });
  }
  const parsed = BankConfigSchema.safeParse(raw);
  if (!parsed.success)
    return Response.json({
      ok: false,
      errors: parsed.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`)
    });
  const c = parsed.data;
  const adapter = getAdapter(id);
  return Response.json({
    ok: true,
    errors: [],
    bytes: src.length,
    summary: {
      id: c.id,
      name: c.name,
      languages: c.languages,
      actions: Object.values(c.actions).filter((a) => a.enabled).length,
      demoCustomers: c.demoCustomers.length
    },
    adapter: { id: adapter.id, description: adapter.description }
  });
}
