import { getCountryName } from '@/constants/countries';
import { catalogCache } from '@/features/trips/data/catalog-cache';
import { loadVisaRuleNotesCached } from '@/features/trips/data/visa-notes-cache';
import {
  resolveRequirementText,
  type DisplayableRequirement,
} from '@/features/trips/domain/requirement-matching';
import type { Locale } from '@/i18n/locales';
import type { TripRequirementWithGroup } from '@/services';

async function loadSources(items: readonly DisplayableRequirement[], locale: Locale) {
  const visaRuleIds = items.flatMap((item) => (item.visa_rule_id ? [item.visa_rule_id] : []));

  const [catalog, visaRuleNotes] = await Promise.all([
    catalogCache.get(locale),
    loadVisaRuleNotesCached(visaRuleIds, locale),
  ]);

  const templates = new Map(catalog.templates.map((template) => [template.id, template]));
  return { catalog, display: { templates, visaRuleNotes } };
}

/**
 * Título e descrição no idioma ativo, por cima do texto gravado (pt-BR). Sem
 * rede e sem cache, os itens seguem com o texto gravado.
 */
export async function resolveRequirementsText<T extends DisplayableRequirement>(
  items: readonly T[],
  locale: Locale,
): Promise<T[]> {
  if (items.length === 0) return [];

  try {
    const { display } = await loadSources(items, locale);
    return items.map((item) => ({
      ...item,
      ...resolveRequirementText(item, display, getCountryName),
    }));
  } catch {
    return [...items];
  }
}

/** Como `resolveRequirementsText`, para a tela de um item: traduz também o nome do grupo. */
export async function resolveRequirementDetail(
  item: TripRequirementWithGroup,
  locale: Locale,
): Promise<TripRequirementWithGroup> {
  try {
    const { catalog, display } = await loadSources([item], locale);
    const translatedGroup = item.group_id
      ? catalog.groups.find((group) => group.id === item.group_id)
      : undefined;

    return {
      ...item,
      ...resolveRequirementText(item, display, getCountryName),
      destination_groups:
        translatedGroup && item.destination_groups
          ? { ...item.destination_groups, name: translatedGroup.name }
          : item.destination_groups,
    };
  } catch {
    return item;
  }
}
