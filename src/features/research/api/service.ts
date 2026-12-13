import { apiClient } from '@/lib/api-client';
import type { CodebaseFacts, LiveFacts } from './types';

export const fetchLiveFacts = () => apiClient<LiveFacts>('/research/live');
export const fetchCodebaseFacts = () => apiClient<CodebaseFacts>('/research/codebase');

/** Voice eval layer (owned by the voice-eval feature). Absent until that feature ships. */
export async function fetchVoiceEvals(): Promise<unknown | null> {
  const res = await fetch('/api/evals/voice');
  if (!res.ok) return null;
  return res.json().catch(() => null);
}
