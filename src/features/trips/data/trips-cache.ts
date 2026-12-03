import AsyncStorage from '@react-native-async-storage/async-storage';

import type { TripWithRelations } from '@/services';

const PREFIX = 'tripready.trips.';
const VERSION = 'v1';
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

type CacheEntry = { savedAt: number; rows: TripWithRelations[] };

function keyFor(userId: string): string {
  return `${PREFIX}${userId}.${VERSION}`;
}

export const tripsCache = {
  /** `null` sem cache, com formato antigo ou corrompido e passados 30 dias. */
  async read(userId: string): Promise<CacheEntry | null> {
    try {
      const raw = await AsyncStorage.getItem(keyFor(userId));
      if (!raw) return null;

      const entry = JSON.parse(raw) as Partial<CacheEntry>;
      if (typeof entry.savedAt !== 'number' || !Array.isArray(entry.rows)) return null;
      if (Date.now() - entry.savedAt > MAX_AGE_MS) return null;

      return { savedAt: entry.savedAt, rows: entry.rows };
    } catch {
      return null;
    }
  },

  async write(
    userId: string,
    rows: TripWithRelations[],
    savedAt: number = Date.now(),
  ): Promise<number> {
    try {
      await AsyncStorage.setItem(keyFor(userId), JSON.stringify({ savedAt, rows }));
    } catch {
      // Sem cache o app segue online; só perde o modo offline.
    }
    return savedAt;
  },

  /** De todos os usuários: quem entra depois no mesmo aparelho não herda nada. */
  async clear(): Promise<void> {
    try {
      const keys = await AsyncStorage.getAllKeys();
      await AsyncStorage.multiRemove(keys.filter((key) => key.startsWith(PREFIX)));
    } catch {
      // Cache que não sai é só dado velho, e `read` o descarta pela idade.
    }
  },
};
