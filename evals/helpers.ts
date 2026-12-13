import { startCall } from '@/platform/runtime/calls';
import { handleToolCall, resolveConfirmation } from '@/platform/runtime/orchestrator';
import { getAdapter, rt, setActiveBank } from '@/platform/runtime/state';

export const BANKS = ['bogazici', 'harbor'] as const;

export function freshRuntime() {
  delete (globalThis as any).__vbRuntime;
}

/** Open a call for a bank's demo customer (index) without any voice provider. */
export async function openCall(bankId: string, customerIndex = 0, utterances: string[] = []) {
  setActiveBank(bankId);
  const bank = rt().banks.find((b) => b.id === bankId)!;
  const s = await startCall({
    customerId: bank.demoCustomers[customerIndex].id,
    channel: 'web',
    mode: 'ptt'
  });
  for (const u of utterances)
    s.call.transcript.push({ id: u, role: 'user', text: u, at: new Date().toISOString() });
  const tool = (name: string, args: unknown = {}) =>
    handleToolCall(s.call.id, name, args) as Promise<any>;
  return {
    ...s,
    tool,
    adapter: getAdapter(bankId),
    confirm: (id: string, ok = true) => resolveConfirmation(id, ok, 'screen') as Promise<any>
  };
}

export const until = async (fn: () => Promise<boolean> | boolean, ms = 2000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn()) return true;
    await new Promise((r) => setTimeout(r, 10));
  }
  return false;
};
