import { useCallback, useSyncExternalStore } from 'react';

import { useAuth } from '@/features/auth/auth-context';
import {
  getTripsSnapshot,
  loadTrips,
  refreshTripsIfStale,
  subscribeTrips,
} from '@/features/trips/data/trips-store';
import type { RuleReview } from '@/features/trips/domain/rule-review';
import type { TripWithRelations } from '@/services';

const NO_TRIPS: TripWithRelations[] = [];
const NO_REVIEWS: Record<string, RuleReview> = {};

/**
 * A lista de viagens compartilhada entre Início e Viagens: ganhar foco só busca
 * de novo quando uma escrita marcou a lista com `markTripsStale`.
 */
export function useTrips() {
  const { user } = useAuth();
  const userId = user?.id ?? null;

  const current = useSyncExternalStore(subscribeTrips, getTripsSnapshot, getTripsSnapshot);
  const own = current !== null && current.userId === userId ? current : null;

  const refreshIfStale = useCallback(() => {
    if (userId) refreshTripsIfStale(userId);
  }, [userId]);

  const reload = useCallback(() => (userId ? loadTrips(userId) : Promise.resolve()), [userId]);

  return {
    rows: own?.status === 'ready' ? own.rows : NO_TRIPS,
    isLoading: userId !== null && own === null,
    hasLoadError: own?.status === 'failed',
    isOffline: own?.status === 'ready' && own.offline,
    lastSyncedAt: own?.status === 'ready' ? own.savedAt : null,
    pendingCount: own?.status === 'ready' ? own.pending : 0,
    reviews: own?.status === 'ready' ? own.reviews : NO_REVIEWS,
    refreshIfStale,
    reload,
  };
}
