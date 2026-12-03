import * as Network from 'expo-network';
import { AppState, type AppStateStatus, type NativeEventSubscription } from 'react-native';

import { syncAllTripReminders } from '@/features/notifications/data/reminder-scheduler';
import { flushCompletions, pendingCompletions } from '@/features/trips/data/completion-outbox';
import { findRuleReview } from '@/features/trips/data/rule-review';
import { tripsCache } from '@/features/trips/data/trips-cache';
import { applyPendingCompletions } from '@/features/trips/domain/completion-outbox';
import type { RuleReview } from '@/features/trips/domain/rule-review';
import { tripsService, type TripWithRelations } from '@/services';

export type TripsSnapshot =
  | {
      userId: string;
      status: 'ready';
      rows: TripWithRelations[];
      /** Quando estes dados saíram do servidor; vale também para o que veio do disco. */
      savedAt: number;
      /** A última tentativa de atualizar falhou: o que está na tela é o salvo. */
      offline: boolean;
      /** Marcações feitas sem rede que ainda não chegaram ao servidor. */
      pending: number;
      /** Viagens cuja checklist já não bate com as regras de hoje, por id. */
      reviews: Record<string, RuleReview>;
    }
  | { userId: string; status: 'failed' }
  | null;

let snapshot: TripsSnapshot = null;
let freshFor: string | null = null;
let latestRequest = 0;
// Uma checagem por viagem e por versão dela: sem isso, cada carga refaria a consulta do catálogo.
const reviewed = new Set<string>();
const listeners = new Set<() => void>();
let foreground: NativeEventSubscription | null = null;
let connection: { remove: () => void } | null = null;

function publish(next: TripsSnapshot) {
  snapshot = next;
  for (const listener of listeners) listener();
}

// A mudança pode ter vindo de outro aparelho. Um ouvinte só, por mais telas
// que estejam assinando, para a volta ao app custar uma requisição.
function onAppStateChange(state: AppStateStatus) {
  if (state === 'active' && snapshot !== null) void loadTrips(snapshot.userId);
}

// A rede voltou: é a hora de enviar as marcações guardadas e rever a lista.
function onNetworkChange(state: Network.NetworkState) {
  if (state.isInternetReachable && snapshot !== null) void loadTrips(snapshot.userId);
}

export function subscribeTrips(listener: () => void): () => void {
  listeners.add(listener);
  foreground ??= AppState.addEventListener('change', onAppStateChange);
  connection ??= Network.addNetworkStateListener(onNetworkChange);

  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    foreground?.remove();
    foreground = null;
    connection?.remove();
    connection = null;

    // Sem nenhuma tela assinando, a área logada saiu: no próximo login a lista
    // é buscada de novo, e nada da sessão anterior aparece.
    latestRequest++;
    freshFor = null;
    reviewed.clear();
    snapshot = null;
  };
}

export function getTripsSnapshot(): TripsSnapshot {
  return snapshot;
}

// O disco entra na tela enquanto a rede responde, e só se a rede ainda não chegou.
async function hydrateFromCache(userId: string, request: number): Promise<void> {
  const cached = await tripsCache.read(userId);
  if (!cached || request !== latestRequest || snapshot !== null) return;
  publish({
    userId,
    status: 'ready',
    rows: cached.rows,
    savedAt: cached.savedAt,
    offline: false,
    pending: (await pendingCompletions(userId)).length,
    reviews: {},
  });
}

// Marca antes de buscar: outra tela que ganhe foco durante a requisição não
// dispara uma segunda.
export async function loadTrips(userId: string): Promise<void> {
  const request = ++latestRequest;
  freshFor = userId;
  if (snapshot?.userId === userId && snapshot.status === 'failed') publish(null);

  const hydration = snapshot === null ? hydrateFromCache(userId, request) : Promise.resolve();

  try {
    // Antes de buscar: o que a pessoa marcou sem rede não pode ser desfeito pela lista.
    await flushCompletions(userId);
    const fetched = await tripsService.listWithRelations(userId);
    const pending = await pendingCompletions(userId);
    const rows = fetched.map((trip) => ({
      ...trip,
      trip_requirements: applyPendingCompletions(trip.trip_requirements, pending),
    }));
    if (request !== latestRequest) return;
    const savedAt = Date.now();
    publish({
      userId,
      status: 'ready',
      rows,
      savedAt,
      offline: false,
      pending: pending.length,
      reviews: snapshot?.userId === userId && snapshot.status === 'ready' ? snapshot.reviews : {},
    });
    void tripsCache.write(userId, rows, savedAt);

    // Reconciliação completa: é aqui que lembrete de viagem excluída some.
    void syncAllTripReminders(rows, reviewIds(userId)).catch(() => {});
    void reviewTrips(userId, rows, request);
  } catch {
    await hydration;
    if (request !== latestRequest) return;
    freshFor = null;
    // Com uma lista já na tela, a falha não a troca pelo aviso de erro.
    if (snapshot?.userId === userId && snapshot.status === 'ready') {
      publish({ ...snapshot, offline: true });
      return;
    }
    publish({ userId, status: 'failed' });
  }
}

function reviewIds(userId: string): Set<string> {
  if (snapshot?.status !== 'ready' || snapshot.userId !== userId) return new Set();
  return new Set(Object.keys(snapshot.reviews));
}

function setReview(userId: string, tripId: string, review: RuleReview | null): void {
  if (snapshot?.status !== 'ready' || snapshot.userId !== userId) return;

  const { [tripId]: _removed, ...rest } = snapshot.reviews;
  publish({ ...snapshot, reviews: review ? { ...rest, [tripId]: review } : rest });
}

// Uma viagem por vez e sem bloquear a lista; falha de rede não marca como vista.
async function reviewTrips(
  userId: string,
  rows: TripWithRelations[],
  request: number,
): Promise<void> {
  for (const trip of rows) {
    const key = `${trip.id}:${trip.updated_at}`;
    if (reviewed.has(key)) continue;
    reviewed.add(key);

    try {
      const review = await findRuleReview(trip);
      if (request !== latestRequest) return;
      setReview(userId, trip.id, review);
    } catch {
      reviewed.delete(key);
    }
  }

  // A véspera passa a citar a revisão pendente.
  if (request === latestRequest) {
    void syncAllTripReminders(rows, reviewIds(userId)).catch(() => {});
  }
}

/** Depois de aplicar a revisão: o aviso sai sem esperar a próxima carga. */
export function clearRuleReview(tripId: string): void {
  if (snapshot?.status !== 'ready') return;
  setReview(snapshot.userId, tripId, null);
  void syncAllTripReminders(snapshot.rows, reviewIds(snapshot.userId)).catch(() => {});
}

export function refreshTripsIfStale(userId: string): void {
  if (freshFor !== userId) void loadTrips(userId);
}

/** Chamar depois de toda escrita que muda o que a lista mostra. */
export function markTripsStale(): void {
  freshFor = null;
}

/** A marcação de um item vale na lista e no disco já, sem esperar o servidor. */
export function patchRequirementCompletion(
  requirementId: string,
  completed: boolean,
  pending: number,
): void {
  if (snapshot?.status !== 'ready') return;

  const rows = snapshot.rows.map((trip) => ({
    ...trip,
    trip_requirements: applyPendingCompletions(trip.trip_requirements, [
      { requirementId, completed, at: 0 },
    ]),
  }));
  publish({ ...snapshot, rows, pending });
  void tripsCache.write(snapshot.userId, rows, snapshot.savedAt);
}

/** Uma chamada que chegou ao servidor prova que há rede; uma que não chegou, o contrário. */
export function setTripsOffline(offline: boolean): void {
  if (snapshot?.status !== 'ready' || snapshot.offline === offline) return;
  publish({ ...snapshot, offline });
}
