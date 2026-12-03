import { flushCompletions, pendingCompletions } from '@/features/trips/data/completion-outbox';
import { tripsCache } from '@/features/trips/data/trips-cache';
import { getTripsSnapshot, setTripsOffline } from '@/features/trips/data/trips-store';
import { applyPendingCompletions } from '@/features/trips/domain/completion-outbox';
import {
  tripRequirementsService,
  tripsService,
  type TripDetail,
  type TripRequirementWithGroup,
} from '@/services';

/** O que o aparelho guarda do usuário: a lista em memória e, sem ela, o disco. */
async function savedTrips(userId: string): Promise<TripDetail[]> {
  const snapshot = getTripsSnapshot();
  if (snapshot?.userId === userId && snapshot.status === 'ready') return snapshot.rows;
  return (await tripsCache.read(userId))?.rows ?? [];
}

/**
 * A viagem do servidor; sem rede, a última salva. Só a falha de rede cai no
 * salvo — viagem inexistente continua sendo `null`.
 */
export async function loadTripDetail(userId: string, tripId: string): Promise<TripDetail | null> {
  try {
    await flushCompletions(userId);
    const detail = await tripsService.getDetail(tripId);
    setTripsOffline(false);
    if (!detail) return null;
    const pending = await pendingCompletions(userId);
    return {
      ...detail,
      trip_requirements: applyPendingCompletions(detail.trip_requirements, pending),
    };
  } catch (error) {
    const saved = (await savedTrips(userId)).find((trip) => trip.id === tripId);
    if (!saved) throw error;
    setTripsOffline(true);
    return saved;
  }
}

/** Como `loadTripDetail`, para um item da checklist. */
export async function loadRequirementDetail(
  userId: string,
  requirementId: string,
): Promise<TripRequirementWithGroup | null> {
  try {
    await flushCompletions(userId);
    const item = await tripRequirementsService.getById(requirementId);
    setTripsOffline(false);
    if (!item) return null;
    return applyPendingCompletions([item], await pendingCompletions(userId))[0] ?? item;
  } catch (error) {
    for (const trip of await savedTrips(userId)) {
      const saved = trip.trip_requirements.find((item) => item.id === requirementId);
      if (saved) {
        setTripsOffline(true);
        return saved;
      }
    }
    throw error;
  }
}
