import 'server-only';
import type { CollectionsPort } from '../adapters/types';
import type { CoreBankingAdapter } from '../adapters/types';
import { emit, newId, rt } from '../runtime/state';
import type { CollectionsCallState, ExceptionItem } from '../runtime/types';

export function collectionsPort(adapter: CoreBankingAdapter): CollectionsPort {
  if (!adapter.collections) throw new Error(`Core ${adapter.id} has no collections module`);
  return adapter.collections;
}

/** Per-call collections state (verification, disclosure, dispositions). */
export function callState(callId: string): CollectionsCallState | undefined {
  return rt().calls.get(callId)?.collections;
}

export function openException(e: Omit<ExceptionItem, 'id' | 'createdAt' | 'status'>) {
  const item: ExceptionItem = {
    ...e,
    id: newId('exc'),
    createdAt: new Date().toISOString(),
    status: 'open'
  };
  rt().exceptions.unshift(item);
  emit({
    bankId: e.bankId,
    callId: e.callId,
    type: 'exception.created',
    layer: 'ops',
    data: { exception: item }
  });
  return item;
}
