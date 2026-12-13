import type { CoreBankingAdapter } from './types';
import { TrCoreAdapter } from './tr-core/adapter';
import { UsCoreAdapter } from './us-core/adapter';

/** Adapter factories, referenced by `core.adapter` in each bank's config file. */
export const ADAPTERS: Record<string, () => CoreBankingAdapter> = {
  'tr-legacy-core': () => new TrCoreAdapter(),
  'us-rest-core': () => new UsCoreAdapter()
};
