import { getCountryName } from '@/constants/countries';
import {
  resolveTripRequirements,
  type ResolvedRequirement,
} from '@/features/trips/domain/requirement-matching';
import { todayISO } from '@/features/trips/domain/trip-status';
import { requirementCatalogService } from '@/services';

export type ChecklistInput = {
  tripId: string;
  countryCodes: readonly string[];
  startDate: string | null;
  endDate: string | null;
  /** País do passaporte principal do viajante; nulo quando não há. */
  passportCountryCode: string | null;
};

/** Requisitos que a viagem deveria ter hoje, segundo o catálogo. */
export async function resolveChecklist(input: ChecklistInput): Promise<ResolvedRequirement[]> {
  const catalog = await requirementCatalogService.loadForTrip(
    input.countryCodes,
    input.passportCountryCode,
  );

  return resolveTripRequirements(
    {
      tripId: input.tripId,
      countryCodes: input.countryCodes,
      startDate: input.startDate,
      endDate: input.endDate,
      passportCountryCode: input.passportCountryCode,
    },
    catalog,
    { countryName: getCountryName, today: todayISO() },
  );
}
