import { AppState, type AppStateStatus, type NativeEventSubscription } from 'react-native';

import { syncAllTripReminders } from '@/features/notifications/data/reminder-scheduler';
import { tripsService, type TripWithRelations } from '@/services';

export type TripsSnapshot =
  | { userId: string; status: 'ready'; rows: TripWithRelations[] }
  | { userId: string; status: 'failed' }
  | null;

let snapshot: TripsSnapshot = null;
let freshFor: string | null = null;
let latestRequest = 0;
const listeners = new Set<() => void>();
let foreground: NativeEventSubscription | null = null;

function publish(next: TripsSnapshot) {
  snapshot = next;
  for (const listener of listeners) listener();
}

// A mudança pode ter vindo de outro aparelho. Um ouvinte só, por mais telas
// que estejam assinando, para a volta ao app custar uma requisição.
function onAppStateChange(state: AppStateStatus) {
  if (state === 'active' && snapshot !== null) void loadTrips(snapshot.userId);
}

export function subscribeTrips(listener: () => void): () => void {
  listeners.add(listener);
  foreground ??= AppState.addEventListener('change', onAppStateChange);

  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    foreground?.remove();
    foreground = null;

    // Sem nenhuma tela assinando, a área logada saiu: no próximo login a lista
    // é buscada de novo, e nada da sessão anterior aparece.
    latestRequest++;
    freshFor = null;
    snapshot = null;
  };
}

export function getTripsSnapshot(): TripsSnapshot {
  return snapshot;
}

// Marca antes de buscar: outra tela que ganhe foco durante a requisição não
// dispara uma segunda.
export async function loadTrips(userId: string): Promise<void> {
  const request = ++latestRequest;
  freshFor = userId;
  if (snapshot?.userId === userId && snapshot.status === 'failed') publish(null);

  try {
    const rows = await tripsService.listWithRelations(userId);
    if (request !== latestRequest) return;
    publish({ userId, status: 'ready', rows });

    // Reconciliação completa: é aqui que lembrete de viagem excluída some.
    void syncAllTripReminders(rows).catch(() => {});
  } catch {
    if (request !== latestRequest) return;
    freshFor = null;
    // Com uma lista já na tela, a falha não a troca pelo aviso de erro.
    if (snapshot?.userId === userId && snapshot.status === 'ready') return;
    publish({ userId, status: 'failed' });
  }
}

export function refreshTripsIfStale(userId: string): void {
  if (freshFor !== userId) void loadTrips(userId);
}

/** Chamar depois de toda escrita que muda o que a lista mostra. */
export function markTripsStale(): void {
  freshFor = null;
}
