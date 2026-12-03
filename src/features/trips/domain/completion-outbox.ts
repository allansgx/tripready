/** Marcação feita sem rede, à espera de ser enviada. */
export type PendingCompletion = {
  requirementId: string;
  completed: boolean;
  /** Identifica a intenção: uma marcação mais nova do mesmo item a substitui. */
  at: number;
};

/** Um item tem no máximo uma entrada: a última intenção da pessoa vence. */
export function enqueueCompletion(
  queue: readonly PendingCompletion[],
  entry: PendingCompletion,
): PendingCompletion[] {
  return [...queue.filter((item) => item.requirementId !== entry.requirementId), entry];
}

/**
 * Tira a entrada já enviada. Se o item foi marcado de novo durante o envio, a
 * entrada nova tem outro `at` e fica.
 */
export function removeCompletion(
  queue: readonly PendingCompletion[],
  entry: PendingCompletion,
): PendingCompletion[] {
  return queue.filter(
    (item) => !(item.requirementId === entry.requirementId && item.at === entry.at),
  );
}

/** A lista do servidor com o que a pessoa marcou e ainda não chegou lá. */
export function applyPendingCompletions<T extends { id: string; completed: boolean }>(
  items: readonly T[],
  queue: readonly PendingCompletion[],
): T[] {
  if (queue.length === 0) return [...items];

  const byId = new Map(queue.map((entry) => [entry.requirementId, entry.completed]));
  return items.map((item) => {
    const completed = byId.get(item.id);
    return completed === undefined || completed === item.completed ? item : { ...item, completed };
  });
}
