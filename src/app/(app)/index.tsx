import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type ViewInstance,
} from 'react-native';
import { useSharedValue } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/button';
import { getCountryName } from '@/constants/countries';
import { NextTripHero } from '@/features/trips/components/next-trip-hero';
import type { FieldPointer } from '@/features/trips/components/season-field';
import { SeasonalBackdrop } from '@/features/trips/components/seasonal-backdrop';
import { TravelTipsCarousel } from '@/features/trips/components/travel-tips-carousel';
import { showTripLimitDialog } from '@/features/trips/components/trip-limit-dialog';
import { catalogCache } from '@/features/trips/data/catalog-cache';
import { resolveRequirementText, tripSeasons } from '@/features/trips/domain/requirement-matching';
import { hasReachedTripLimit } from '@/features/trips/domain/trip-limits';
import {
  buildTripSummaries,
  splitTripSections,
  type TripSummary,
} from '@/features/trips/domain/trip-summary';
import { useTrips } from '@/features/trips/hooks/use-trips';
import { t, useLocale, type Locale } from '@/i18n';
import { requirementCatalogService, type TripWithRelations } from '@/services';
import { colors, spacing, typography } from '@/theme/tokens';

const BRAND_LOGO = require('@/assets/images/splash-icon.png');

/**
 * Título e descrição no idioma ativo, resolvidos por cima do que já veio
 * gravado (sempre pt-BR). Falha de rede com cache frio não derruba a tela: os
 * itens continuam com o texto gravado, em pt-BR (§8.3/§12 do plano de i18n).
 */
async function resolveDisplayText(
  rows: TripWithRelations[],
  locale: Locale,
): Promise<TripWithRelations[]> {
  const allRequirements = rows.flatMap((row) => row.trip_requirements ?? []);
  if (allRequirements.length === 0) return rows;

  try {
    const visaRuleIds = allRequirements.flatMap((item) =>
      item.visa_rule_id ? [item.visa_rule_id] : [],
    );

    const [catalog, visaRuleNotes] = await Promise.all([
      catalogCache.get(locale),
      requirementCatalogService.loadVisaRuleNotes(visaRuleIds, locale),
    ]);

    const templates = new Map(catalog.templates.map((template) => [template.id, template]));

    return rows.map((row) => ({
      ...row,
      trip_requirements: (row.trip_requirements ?? []).map((item) => ({
        ...item,
        ...resolveRequirementText(item, { templates, visaRuleNotes }, getCountryName),
      })),
    }));
  } catch {
    return rows;
  }
}

/** Início: a próxima viagem e o ambiente dela. A lista fica na aba Viagens. */
export default function HomeScreen() {
  const router = useRouter();
  const locale = useLocale();
  const {
    rows,
    isLoading: isLoadingTrips,
    hasLoadError: needsRetry,
    refreshIfStale,
    reload,
  } = useTrips();

  // `undefined` enquanto o texto da primeira leitura não foi resolvido.
  const [nextTrip, setNextTrip] = useState<TripSummary | null | undefined>(undefined);
  const isLoading = isLoadingTrips || nextTrip === undefined;
  // O vazio daqui é "nenhuma viagem ativa", e não "nenhuma viagem": dez
  // concluídas chegam nesta tela com o botão de criar.
  const tripCount = isLoadingTrips || needsRetry ? null : rows.length;

  // `SharedValue` porque quem lê é o worklet da simulação, na UI thread.
  const pointer = useSharedValue<FieldPointer>({ x: 0, y: 0, active: false });

  // Onde a tela começa na janela: o toque chega em coordenadas da janela e as
  // partículas vivem em coordenadas da tela.
  const screenRef = useRef<ViewInstance>(null);
  const origin = useRef({ x: 0, y: 0 });

  function measureOrigin() {
    screenRef.current?.measureInWindow((x, y) => {
      origin.current = { x, y };
    });
  }

  useEffect(() => {
    if (isLoadingTrips) return;

    let active = true;
    void resolveDisplayText(rows, locale).then((resolved) => {
      if (!active) return;
      // `buildTripSummaries` já ordena por relevância.
      const sections = splitTripSections(buildTripSummaries(resolved));
      setNextTrip(sections.active[0] ?? null);
    });

    return () => {
      active = false;
    };
  }, [rows, locale, isLoadingTrips]);

  useFocusEffect(
    useCallback(() => {
      refreshIfStale();
    }, [refreshIfStale]),
  );

  function createTrip() {
    if (hasReachedTripLimit(tripCount)) {
      showTripLimitDialog();
      return;
    }
    router.push('/trip-new');
  }

  // As estações saem dos destinos: dezembro é inverno em Viena e verão no Rio.
  const seasons = useMemo(
    () =>
      nextTrip
        ? tripSeasons(nextTrip.countryCodes, nextTrip.trip.start_date, nextTrip.trip.end_date)
        : [],
    [nextTrip],
  );

  // O toque é lido, nunca capturado: `onTouch*` borbulha sem disputar o gesto
  // com a rolagem nem com os botões. `pageX/pageY` porque o evento borbulha, e
  // a origem do `location` seria a view tocada lá embaixo.
  function trackTouch(event: GestureResponderEvent) {
    const touch = event.nativeEvent.touches[0];
    if (!touch) return;
    pointer.value = {
      x: touch.pageX - origin.current.x,
      y: touch.pageY - origin.current.y,
      active: true,
    };
  }

  // `onTouchCancel` importa tanto quanto o `onTouchEnd`: quando o sistema
  // interrompe o toque, é o único aviso que chega.
  function releaseTouch() {
    pointer.value = { x: 0, y: 0, active: false };
  }

  const showsTrip = !isLoading && !needsRetry && nextTrip !== null;

  return (
    <View
      ref={screenRef}
      style={styles.screen}
      onLayout={measureOrigin}
      onTouchStart={trackTouch}
      onTouchMove={trackTouch}
      onTouchEnd={releaseTouch}
      onTouchCancel={releaseTouch}>
      {/* A `key` carrega as estações: mudar as datas remonta o campo. */}
      <SeasonalBackdrop
        key={nextTrip ? `${nextTrip.trip.id}:${seasons.join('-')}` : 'empty'}
        seasons={seasons}
        seed={nextTrip?.trip.id ?? ''}
        pointer={pointer}
      />

      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={[styles.content, showsTrip ? null : styles.centered]}>
          {isLoading ? (
            <View style={styles.status}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={styles.hint}>{t('trips.home.loading')}</Text>
            </View>
          ) : needsRetry ? (
            <View style={styles.status}>
              <Text style={styles.hint}>{t('trips.error.loadRetry')}</Text>
              <Button label={t('trips.home.loadRetryButton')} onPress={reload} variant="ghost" />
            </View>
          ) : nextTrip ? (
            <NextTripHero
              summary={nextTrip}
              seasons={seasons}
              onOpen={() =>
                router.push({ pathname: '/trips/[id]', params: { id: nextTrip.trip.id } })
              }
            />
          ) : (
            <EmptyState onCreate={createTrip} />
          )}
        </View>
      </SafeAreaView>
    </View>
  );
}

function EmptyState({ onCreate }: { onCreate: () => void }) {
  return (
    <View style={styles.empty}>
      <Image source={BRAND_LOGO} style={styles.emptyLogo} resizeMode="contain" />
      <Text style={styles.emptyTitle}>{t('trips.home.emptyTitle')}</Text>
      <Text style={styles.emptyText}>{t('trips.home.emptyText')}</Text>
      <View style={styles.emptyAction}>
        <Button label={t('trips.action.create')} onPress={onCreate} />
      </View>
      <TravelTipsCarousel />
    </View>
  );
}

const styles = StyleSheet.create({
  // O bege quem pinta é o ambiente sazonal, e só quando há estação a mostrar.
  screen: { flex: 1, backgroundColor: colors.background },
  safe: { flex: 1 },
  content: {
    flex: 1,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xxl + spacing.md,
    // A barra de abas do iOS é translúcida e flutua sobre o conteúdo.
    paddingBottom: spacing.xxl,
  },
  /** Sem viagem, carregando ou sem conexão: um bloco só, no meio da tela. */
  centered: {
    justifyContent: 'center',
  },
  status: {
    alignItems: 'center',
    gap: spacing.lg,
  },
  hint: {
    ...typography.caption,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  empty: {
    alignItems: 'center',
    gap: spacing.md,
  },
  emptyLogo: {
    width: 72,
    height: 72,
    marginBottom: spacing.sm,
  },
  emptyTitle: {
    ...typography.title,
    color: colors.text,
    textAlign: 'center',
  },
  emptyText: {
    ...typography.caption,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  emptyAction: {
    alignSelf: 'stretch',
    marginTop: spacing.md,
  },
});
