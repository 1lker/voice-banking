import { queryOptions } from '@tanstack/react-query';
import { fetchCodebaseFacts, fetchLiveFacts } from './api/service';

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
    })
};
