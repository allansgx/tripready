import { resolveChecklist } from '@/features/trips/data/checklist-resolver';
import { getTripStatus } from '@/features/trips/domain/trip-status';
import { detectRuleDrift, type RuleReview } from '@/features/trips/domain/rule-review';
import type { TripWithRelations } from '@/services';

/**
 * O que mudaria na checklist se ela fosse montada hoje. `null` para viagem
 * concluída (é o registro do que foi preparado), sem passaporte ou sem mudança.
 */
export async function findRuleReview(trip: TripWithRelations): Promise<RuleReview | null> {
  if (getTripStatus(trip) === 'completed') return null;
  if (!trip.passport_country_code) return null;

  const desired = await resolveChecklist({
    tripId: trip.id,
    countryCodes: trip.trip_countries.map((country) => country.country_code),
    startDate: trip.start_date,
    endDate: trip.end_date,
    passportCountryCode: trip.passport_country_code,
  });

  return detectRuleDrift(trip.trip_requirements, desired);
}
