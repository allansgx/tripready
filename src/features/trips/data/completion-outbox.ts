import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  enqueueCompletion,
  removeCompletion,
  type PendingCompletion,
} from '@/features/trips/domain/completion-outbox';
import { isConnectionError, tripRequirementsService } from '@/services';

const PREFIX = 'tripready.outbox.completions.';
const VERSION = 'v1';

export type CompletionOutcome = 'sent' | 'rejected';

function keyFor(userId: string): string {
  return `${PREFIX}${userId}.${VERSION}`;
}

async function readQueue(userId: string): Promise<PendingCompletion[]> {
  try {
    const raw = await AsyncStorage.getItem(keyFor(userId));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as PendingCompletion[]) : [];
  } catch {
    return [];
  }
}

async function writeQueue(userId: string, queue: PendingCompletion[]): Promise<void> {
  try {
    if (queue.length === 0) await AsyncStorage.removeItem(keyFor(userId));
    else await AsyncStorage.setItem(keyFor(userId), JSON.stringify(queue));
  } catch {
    // Sem gravar, a marcação vale até o app fechar.
  }
}

// Uma fila só por vez: duas descargas em paralelo enviariam a mesma entrada.
let running: Promise<unknown> = Promise.resolve();
// O que a descarga decidiu sobre cada entrada, para quem a enfileirou saber.
const outcomes = new Map<string, CompletionOutcome>();
let lastAt = 0;

function outcomeKey(entry: PendingCompletion): string {
  return `${entry.requirementId}:${entry.at}`;
}

async function drain(userId: string): Promise<void> {
  const queue = await readQueue(userId);

  for (const entry of queue) {
    try {
      await tripRequirementsService.setCompleted(entry.requirementId, entry.completed);
      outcomes.set(outcomeKey(entry), 'sent');
    } catch (error) {
      // Sem rede, o resto espera. Recusa (item apagado, policy) não melhora
      // com tentativa: a entrada sai, e quem a enfileirou fica sabendo.
      if (isConnectionError(error)) return;
      outcomes.set(outcomeKey(entry), 'rejected');
    }
    await writeQueue(userId, removeCompletion(await readQueue(userId), entry));
  }
}

export function pendingCompletions(userId: string): Promise<PendingCompletion[]> {
  return readQueue(userId);
}

/** Envia o que está na fila, em ordem; para na primeira falha de rede. */
export function flushCompletions(userId: string): Promise<void> {
  const next = running.then(() => drain(userId));
  running = next.catch(() => {});
  return next;
}

/** Grava a intenção e tenta enviar; devolve o que aconteceu com ela. */
export async function submitCompletion(
  userId: string,
  requirementId: string,
  completed: boolean,
): Promise<CompletionOutcome | 'queued'> {
  lastAt = Math.max(Date.now(), lastAt + 1);
  const entry: PendingCompletion = { requirementId, completed, at: lastAt };

  // Dentro da fila de execução: a leitura e a gravação não se cruzam com a descarga.
  const queued = running.then(async () =>
    writeQueue(userId, enqueueCompletion(await readQueue(userId), entry)),
  );
  running = queued.catch(() => {});
  await queued;

  await flushCompletions(userId);

  const outcome = outcomes.get(outcomeKey(entry));
  outcomes.delete(outcomeKey(entry));
  return outcome ?? 'queued';
}

export async function clearCompletions(): Promise<void> {
  try {
    const keys = await AsyncStorage.getAllKeys();
    await AsyncStorage.multiRemove(keys.filter((key) => key.startsWith(PREFIX)));
  } catch {
    // Fila que não sai pertence a um usuário que já não está aqui.
  }
  outcomes.clear();
}
