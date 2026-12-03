import AsyncStorage from '@react-native-async-storage/async-storage';

import type { Passport } from '@/types/models';

const PREFIX = 'tripready.passports.';
const VERSION = 'v1';

function keyFor(userId: string): string {
  return `${PREFIX}${userId}.${VERSION}`;
}

/**
 * Os passaportes do último acesso. Sem eles, abrir o app sem rede parece
 * "nenhum passaporte" ou erro de conexão e barra a pessoa na porta.
 */
export const passportsCache = {
  async read(userId: string): Promise<Passport[] | null> {
    try {
      const raw = await AsyncStorage.getItem(keyFor(userId));
      const parsed: unknown = raw ? JSON.parse(raw) : null;
      return Array.isArray(parsed) && parsed.length > 0 ? (parsed as Passport[]) : null;
    } catch {
      return null;
    }
  },

  async write(userId: string, rows: Passport[]): Promise<void> {
    try {
      await AsyncStorage.setItem(keyFor(userId), JSON.stringify(rows));
    } catch {
      // Sem cache o app segue online; só perde o modo offline.
    }
  },

  async clear(): Promise<void> {
    try {
      const keys = await AsyncStorage.getAllKeys();
      await AsyncStorage.multiRemove(keys.filter((key) => key.startsWith(PREFIX)));
    } catch {
      // Sobra de outro usuário é lida só com a chave dele.
    }
  },
};
