import { apiClient } from '@/lib/api-client';
import type { CodebaseFacts, LiveFacts } from './types';

export const fetchLiveFacts = () => apiClient<LiveFacts>('/research/live');
export const fetchCodebaseFacts = () => apiClient<CodebaseFacts>('/research/codebase');
