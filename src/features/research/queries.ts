import { queryOptions } from '@tanstack/react-query';
import { fetchCodebaseFacts, fetchLiveFacts, fetchVoiceEvals } from './api/service';

export const researchQueries = {
  live: () =>
    queryOptions({
      queryKey: ['research', 'live'],
      queryFn: fetchLiveFacts,
      refetchInterval: 30_000
    }),
  codebase: () =>
    queryOptions({
      queryKey: ['research', 'codebase'],
      queryFn: fetchCodebaseFacts,
      staleTime: Infinity
    }),
  voice: () =>
    queryOptions({
      queryKey: ['research', 'voice'],
      queryFn: fetchVoiceEvals,
      refetchInterval: 60_000,
      retry: false
    })
};
