import { pendingCompletions, submitCompletion } from '@/features/trips/data/completion-outbox';
import { markTripsStale, patchRequirementCompletion } from '@/features/trips/data/trips-store';
import { DataAccessError } from '@/services';

/**
 * Marca ou desmarca um item. Sem rede a marcação fica guardada e segue valendo;
 * devolve `queued` nesse caso e lança só quando o servidor recusa.
 */
export async function setRequirementCompleted(
  userId: string,
  requirementId: string,
  completed: boolean,
): Promise<'saved' | 'queued'> {
  const outcome = await submitCompletion(userId, requirementId, completed);

  if (outcome === 'rejected') {
    throw new DataAccessError('Tente atualizar o requisito novamente');
  }

  patchRequirementCompletion(requirementId, completed, (await pendingCompletions(userId)).length);
  if (outcome === 'sent') markTripsStale();
  return outcome === 'sent' ? 'saved' : 'queued';
}
