import { cancelAllTripReminders } from '@/features/notifications/data/reminder-scheduler';
import { clearCompletions } from '@/features/trips/data/completion-outbox';
import { tripsCache } from '@/features/trips/data/trips-cache';
import { passportsCache } from '@/features/passports/passports-cache';

/** Tudo o que o aparelho guardou de uma conta; quem entra depois não herda nada. */
export async function clearLocalData(): Promise<void> {
  await Promise.allSettled([
    cancelAllTripReminders(),
    tripsCache.clear(),
    clearCompletions(),
    passportsCache.clear(),
  ]);
}
