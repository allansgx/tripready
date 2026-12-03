import { DEFAULT_LOCALE, type Locale } from './locales.ts';

/**
 * O idioma ativo, isolado de `index.ts` para módulos puros (sem `expo-localization` nem `react`)
 * lidos pelo `node --test`. Caminho relativo com extensão, como o resto de `src/i18n`.
 */

let deviceLocale: Locale = DEFAULT_LOCALE;
let choice: Locale | null = null;
let active: Locale = deviceLocale;

const listeners = new Set<() => void>();

/** Chamado uma vez por `index.ts`, síncrono, antes de qualquer leitura. */
export function initDeviceLocale(locale: Locale): void {
  deviceLocale = locale;
  active = choice ?? deviceLocale;
}

export function getDeviceLocale(): Locale {
  return deviceLocale;
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function apply(next: Locale | null): void {
  choice = next;
  active = next ?? deviceLocale;
  for (const listener of listeners) listener();
}

export function getActiveLocale(): Locale {
  return active;
}

export function getChoice(): Locale | null {
  return choice;
}
