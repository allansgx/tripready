import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';

import { CountryFlag } from '@/components/ui/country-flag';
import { getCitySuggestions } from '@/constants/cities';
import { getCountryName, normalizeSearch } from '@/constants/countries';
import { t } from '@/i18n';
import { colors, radius, spacing, typography } from '@/theme/tokens';

export type SelectedCity = { countryCode: string; cityName: string };

/**
 * Seleção de cidades por país escolhido, restrita às sugestões do catálogo.
 * Cidade gravada fora delas continua aparecendo e pode sair: o que a viagem já
 * tem nunca some calado. Com mais de um país os blocos viram sanfona, senão a
 * tela deixa de caber. Sem handlers, a mesma lista vira leitura — é a forma da
 * conferência final.
 */
export function CityStep({
  countryCodes,
  selected,
  onToggle,
  onRemoveCountry,
}: {
  countryCodes: readonly string[];
  selected: readonly SelectedCity[];
  /** Sem ele os chips viram etiquetas, e as sugestões não escolhidas somem. */
  onToggle?: (city: SelectedCity) => void;
  /** Quando existe, cada país ganha um botão que o tira do roteiro. */
  onRemoveCountry?: (code: string) => void;
}) {
  const [openCode, setOpenCode] = useState<string | null>(countryCodes[0] ?? null);

  // Fechar tudo é uma escolha válida e precisa sobreviver; o que não sobrevive
  // é um país aberto que saiu do roteiro.
  const open =
    openCode !== null && !countryCodes.includes(openCode) ? (countryCodes[0] ?? null) : openCode;

  const collapsible = countryCodes.length > 1;

  return (
    <View style={styles.container}>
      {countryCodes.map((code) => (
        <CountrySection
          key={code}
          code={code}
          selected={selected.filter((city) => city.countryCode === code)}
          expanded={!collapsible || open === code}
          collapsible={collapsible}
          onOpen={() => setOpenCode((current) => (current === code ? null : code))}
          onToggle={onToggle}
          onRemoveCountry={onRemoveCountry}
        />
      ))}
    </View>
  );
}

function CountrySection({
  code,
  selected,
  expanded,
  collapsible,
  onOpen,
  onToggle,
  onRemoveCountry,
}: {
  code: string;
  selected: readonly SelectedCity[];
  expanded: boolean;
  collapsible: boolean;
  onOpen: () => void;
  onToggle?: (city: SelectedCity) => void;
  onRemoveCountry?: (code: string) => void;
}) {
  const countryName = getCountryName(code);
  const suggestions = getCitySuggestions(code);

  // A comparação ignora acento e caixa: "sao paulo" e "São Paulo" são a mesma
  // cidade, e o `unique` de `trip_cities` não sabe disso.
  const selectedKeys = new Set(selected.map((city) => normalizeSearch(city.cityName)));
  const suggestionKeys = new Set(suggestions.map(normalizeSearch));

  // Cidade que a viagem já tem e o catálogo não sugere — gravada em outro
  // idioma ou antes de a lista mudar. Entra depois das sugestões.
  const custom = selected
    .map((city) => city.cityName)
    .filter((cityName) => !suggestionKeys.has(normalizeSearch(cityName)));

  const summary =
    selected.length > 0
      ? selected.map((city) => city.cityName).join(', ')
      : t('trips.cityStep.none');

  return (
    <Animated.View layout={LinearTransition.duration(180)} style={styles.section}>
      <View style={styles.headerRow}>
        <Pressable
          accessibilityRole={collapsible ? 'button' : undefined}
          accessibilityLabel={countryName}
          accessibilityState={collapsible ? { expanded } : undefined}
          accessibilityHint={collapsible ? t('a11y.cityStep.openCountry') : undefined}
          onPress={collapsible ? onOpen : undefined}
          style={styles.header}>
          <CountryFlag code={code} />

          <View style={styles.headerTexts}>
            <Text style={styles.sectionTitle}>{countryName}</Text>
            <Text style={styles.sectionSummary} numberOfLines={1}>
              {summary}
            </Text>
          </View>

          {collapsible ? (
            <Ionicons
              name={expanded ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={colors.textSecondary}
            />
          ) : null}
        </Pressable>

        {onRemoveCountry ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('a11y.cityStep.removeCountry', { country: countryName })}
            hitSlop={10}
            onPress={() => onRemoveCountry(code)}
            style={styles.removeButton}>
            <Ionicons name="close-circle" size={22} color={colors.textSecondary} />
          </Pressable>
        ) : null}
      </View>

      {expanded ? (
        <Animated.View
          entering={FadeIn.duration(160)}
          exiting={FadeOut.duration(120)}
          style={styles.body}>
          {onToggle ? (
            suggestions.length === 0 && custom.length === 0 ? (
              <Text style={styles.emptyBody}>{t('trips.cityStep.noSuggestions')}</Text>
            ) : (
              <View style={styles.chips}>
                {suggestions.map((cityName) => {
                  const isSelected = selectedKeys.has(normalizeSearch(cityName));

                  return (
                    <Pressable
                      key={cityName}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isSelected }}
                      onPress={() => onToggle({ countryCode: code, cityName })}
                      style={[styles.chip, isSelected && styles.chipSelected]}>
                      {isSelected ? (
                        <Ionicons name="checkmark" size={14} color={colors.contrastText} />
                      ) : null}
                      <Text style={[styles.chipLabel, isSelected && styles.chipLabelSelected]}>
                        {cityName}
                      </Text>
                    </Pressable>
                  );
                })}

                {/*
                  Esta cidade só existe na tela porque a viagem já a tem:
                  tocá-la não desmarca, apaga. Por isso ela leva um "x" no lugar
                  do certinho — o ícone conta o que o toque faz.
                */}
                {custom.map((cityName) => (
                  <Pressable
                    key={cityName}
                    accessibilityRole="button"
                    accessibilityLabel={t('a11y.cityStep.removeCity', { city: cityName })}
                    onPress={() => onToggle({ countryCode: code, cityName })}
                    style={[styles.chip, styles.chipSelected]}>
                    <Text style={[styles.chipLabel, styles.chipLabelSelected]}>{cityName}</Text>
                    <Ionicons name="close" size={14} color={colors.contrastText} />
                  </Pressable>
                ))}
              </View>
            )
          ) : selected.length > 0 ? (
            <View style={styles.chips}>
              {selected.map((city) => (
                <View key={city.cityName} style={[styles.chip, styles.chipSelected]}>
                  <Text style={[styles.chipLabel, styles.chipLabelSelected]}>{city.cityName}</Text>
                </View>
              ))}
            </View>
          ) : (
            <Text style={styles.emptyBody}>{t('trips.cityStep.emptyCountry')}</Text>
          )}
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.md },
  section: {
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  header: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 44,
  },
  headerTexts: { flex: 1, gap: 2 },
  sectionTitle: { ...typography.bodyStrong, color: colors.text },
  sectionSummary: { ...typography.caption, color: colors.textSecondary },
  removeButton: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  body: { gap: spacing.md, paddingBottom: spacing.sm },
  emptyBody: { ...typography.caption, color: colors.textSecondary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  chipSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipLabel: { ...typography.caption, fontWeight: '600', color: colors.text },
  chipLabelSelected: { color: colors.contrastText },
});
