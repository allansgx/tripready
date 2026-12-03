import { clearRuleReview, markTripsStale } from '@/features/trips/data/trips-store';
import type { RuleReview } from '@/features/trips/domain/rule-review';
import { todayISO } from '@/features/trips/domain/trip-status';
import { tripRequirementsService } from '@/services';

/** Aplica a revisão que a pessoa confirmou e tira o aviso da lista. */
export async function applyRuleReview(tripId: string, review: RuleReview): Promise<void> {
  await tripRequirementsService.applyRuleReview({
    tripId,
    today: todayISO(),
    removeIds: review.toRemoveIds,
    updates: review.toUpdate,
    inserts: review.toInsert,
  });
  markTripsStale();
  clearRuleReview(tripId);
}
