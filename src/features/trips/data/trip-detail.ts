import { tripsCache } from '@/features/trips/data/trips-cache';
import { getTripsSnapshot } from '@/features/trips/data/trips-store';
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
    return await tripsService.getDetail(tripId);
  } catch (error) {
    const saved = (await savedTrips(userId)).find((trip) => trip.id === tripId);
    if (!saved) throw error;
    return saved;
  }
}

/** Como `loadTripDetail`, para um item da checklist. */
export async function loadRequirementDetail(
  userId: string,
  requirementId: string,
): Promise<TripRequirementWithGroup | null> {
  try {
    return await tripRequirementsService.getById(requirementId);
  } catch (error) {
    for (const trip of await savedTrips(userId)) {
      const saved = trip.trip_requirements.find((item) => item.id === requirementId);
      if (saved) return saved;
    }
    throw error;
  }
}
