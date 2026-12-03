import AsyncStorage from '@react-native-async-storage/async-storage';

import type { Locale } from '@/i18n/locales';
import { requirementCatalogService } from '@/services';

const VERSION = 'v1';

type Notes = Record<string, string | null>;

function keyFor(locale: Locale): string {
  return `tripready.visaNotes.${locale}.${VERSION}`;
}

async function readNotes(locale: Locale): Promise<Notes> {
  try {
    const raw = await AsyncStorage.getItem(keyFor(locale));
    return raw ? (JSON.parse(raw) as Notes) : {};
  } catch {
    return {};
  }
}

async function remember(locale: Locale, fresh: ReadonlyMap<string, string | null>) {
  try {
    const merged = { ...(await readNotes(locale)), ...Object.fromEntries(fresh) };
    await AsyncStorage.setItem(keyFor(locale), JSON.stringify(merged));
  } catch {
    // Sem cache o texto offline cai no gravado na checklist.
  }
}

/**
 * Textos das regras de visto no idioma ativo. Sempre busca no servidor, que é
 * quem sabe da regra vigente; só a falha de rede cai no que ficou guardado.
 */
export async function loadVisaRuleNotesCached(
  visaRuleIds: readonly string[],
  locale: Locale,
): Promise<Map<string, string | null>> {
  try {
    const fresh = await requirementCatalogService.loadVisaRuleNotes(visaRuleIds, locale);
    void remember(locale, fresh);
    return fresh;
  } catch {
    const saved = await readNotes(locale);
    const ids = visaRuleIds.filter((id) => id in saved);
    return new Map(ids.map((id) => [id, saved[id] ?? null]));
  }
}
