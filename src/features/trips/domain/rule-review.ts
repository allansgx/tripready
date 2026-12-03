import {
  contentUpdate,
  type ExistingRequirementForPassport,
  type RequirementContentUpdate,
  type ResolvedRequirement,
} from './requirement-matching.ts';

export type ReviewableRequirement = ExistingRequirementForPassport & {
  description: string | null;
  source_name: string | null;
  source_url: string | null;
};

/** O que a checklist de uma viagem precisa mudar para voltar a refletir as regras de hoje. */
export type RuleReview = {
  toInsert: ResolvedRequirement[];
  toRemoveIds: string[];
  toUpdate: RequirementContentUpdate[];
  /** Itens que a pessoa já verificou e que mudaram ou deixaram de valer: conferir de novo. */
  verifiedAffected: number;
  /** Destinos citados pela mudança, sem repetição. */
  countryCodes: string[];
};

function originKey(item: {
  template_id: string | null;
  group_id: string | null;
  country_code: string | null;
}): string {
  return `${item.template_id ?? ''}|${item.group_id ?? ''}|${item.country_code ?? ''}`;
}

/**
 * Só item de visto muda de conteúdo com a regra, e só se compara texto
 * canônico (o gravado é pt-BR e o motor devolve pt-BR): trocar de idioma
 * nunca gera revisão.
 */
function changedRule(current: ReviewableRequirement, desired: ResolvedRequirement): boolean {
  if (desired.visa_rule_id === null) return false;

  return (
    current.visa_rule_id !== desired.visa_rule_id ||
    current.description !== desired.description ||
    current.source_name !== desired.source_name ||
    current.source_url !== desired.source_url
  );
}

/**
 * Compara a checklist gravada com a que o motor geraria hoje. `null` quando não
 * há nada a fazer. Item verificado nunca entra em `toRemoveIds`, e item
 * manual ou superado é ignorado.
 */
export function detectRuleDrift(
  current: readonly ReviewableRequirement[],
  desired: readonly ResolvedRequirement[],
): RuleReview | null {
  const fromCatalog = current.filter(
    (item) => item.template_id !== null && item.superseded_at === null,
  );
  const currentByKey = new Map(fromCatalog.map((item) => [originKey(item), item]));
  const desiredByKey = new Map(desired.map((item) => [originKey(item), item]));

  const toInsert = desired.filter((item) => !currentByKey.has(originKey(item)));
  const gone = fromCatalog.filter((item) => !desiredByKey.has(originKey(item)));
  const toRemove = gone.filter((item) => !item.completed);

  const changed = fromCatalog.flatMap((item) => {
    const target = desiredByKey.get(originKey(item));
    return target && changedRule(item, target) ? [{ item, target }] : [];
  });
  const toUpdate = changed.map(({ item, target }) => contentUpdate(item.id, target));

  if (toInsert.length === 0 && toRemove.length === 0 && toUpdate.length === 0) return null;

  const verifiedAffected =
    gone.filter((item) => item.completed).length +
    changed.filter(({ item }) => item.completed).length;

  const countryCodes = new Set<string>();
  for (const item of [...toInsert, ...toRemove, ...changed.map(({ item }) => item)]) {
    if (item.country_code) countryCodes.add(item.country_code);
  }

  return {
    toInsert,
    toRemoveIds: toRemove.map((item) => item.id),
    toUpdate,
    verifiedAffected,
    countryCodes: [...countryCodes].sort(),
  };
}
