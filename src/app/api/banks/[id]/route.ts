import { readBankConfigSource } from '@/platform/config/loader';
import { buildInstructions, buildTools } from '@/platform/agent/build';
import { getAdapter, getBank, registeredBanks } from '@/platform/runtime/state';
export const dynamic = 'force-dynamic';

/** Config source + the same customer seen raw (native core) and canonical (after adapter). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const bank = getBank(id);
  const adapter = getAdapter(id);
  const customerId = bank.demoCustomers[0].id;
  const customer = (await adapter.getCustomer(customerId))!;
  return Response.json({
    yaml: readBankConfigSource(id) ?? registeredBanks().get(id)?.yaml ?? null,
    adapter: { id: adapter.id, description: adapter.description },
    raw: await adapter.rawCustomerRecord(customerId),
    canonical: {
      customer,
      accounts: await adapter.listAccounts(customerId),
      cards: await adapter.listCards(customerId)
    },
    agent: {
      instructions: buildInstructions(bank, customer, bank.defaultLanguage, 'phone'),
      tools: buildTools(bank, bank.defaultLanguage)
    }
  });
}
