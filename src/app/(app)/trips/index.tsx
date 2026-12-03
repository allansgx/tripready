import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/button';
import { showDialog } from '@/components/ui/dialog';
import { OfflineNotice } from '@/features/trips/components/offline-notice';
import { TripCard } from '@/features/trips/components/trip-card';
import { TripFilterBar } from '@/features/trips/components/trip-filter-bar';
import { showTripLimitDialog } from '@/features/trips/components/trip-limit-dialog';
import { hasReachedTripLimit } from '@/features/trips/domain/trip-limits';
import {
  buildTripSummaries,
  filterTripSummaries,
  type TripFilter,
} from '@/features/trips/domain/trip-summary';
import { useTrips } from '@/features/trips/hooks/use-trips';
import { t } from '@/i18n';
import { colors, radius, spacing, typography } from '@/theme/tokens';

const BRAND_LOGO = require('@/assets/images/splash-icon.png');

/**
 * A lista de viagens: uma só, na ordem de `buildTripSummaries`, com filtros
 * rápidos no topo no lugar de cabeçalhos de seção.
 */
export default function TripsScreen() {
  const router = useRouter();
  const {
    rows,
    isLoading,
    hasLoadError: needsRetry,
    isOffline,
    lastSyncedAt,
    pendingCount,
    reviews,
    refreshIfStale,
    reload,
  } = useTrips();
  const [filter, setFilter] = useState<TripFilter>('all');
  const [isRefreshing, setIsRefreshing] = useState(false);

  async function refresh() {
    setIsRefreshing(true);
    await reload();
    setIsRefreshing(false);
  }

  useFocusEffect(
    useCallback(() => {
      refreshIfStale();
    }, [refreshIfStale]),
  );

  const summaries = buildTripSummaries(rows);
  const visible = filterTripSummaries(summaries, filter);
  const isReady = !isLoading && !needsRetry;

  // Lista ainda não carregada não barra ninguém: sem contagem, quem recusa é a
  // policy, e a tela de criação traduz a recusa.
  function createTrip() {
    if (isOffline) {
      showDialog(t('offline.title'), t('offline.needsConnection'));
      return;
    }
    if (hasReachedTripLimit(isReady ? summaries.length : null)) {
      showTripLimitDialog();
      return;
    }
    router.push('/trip-new');
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic"
        refreshControl={
          <RefreshControl refreshing={isRefreshing} onRefresh={() => void refresh()} />
        }>
        <View style={styles.header}>
          <Text style={styles.title}>{t('trips.list.title')}</Text>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('a11y.trips.createNew')}
            hitSlop={10}
            onPress={createTrip}
            style={({ pressed }) => [styles.create, pressed && styles.createPressed]}>
            <Ionicons name="add" size={20} color={colors.contrastText} />
          </Pressable>
        </View>

        {isOffline ? (
          <OfflineNotice
            savedAt={lastSyncedAt}
            pendingCount={pendingCount}
            onRetry={() => void reload()}
          />
        ) : null}

        {/* Sem nenhuma viagem cadastrada os filtros não têm o que recortar. */}
        {isReady && summaries.length > 0 ? (
          <TripFilterBar value={filter} onChange={setFilter} />
        ) : null}

        {isLoading ? (
          <View style={styles.centered}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.hint}>{t('trips.list.loading')}</Text>
          </View>
        ) : needsRetry ? (
          <View style={styles.centered}>
            <Text style={styles.hint}>{t('trips.error.loadRetry')}</Text>
            <Button
              label={t('trips.list.loadRetryButton')}
              onPress={() => void reload()}
              variant="ghost"
            />
          </View>
        ) : summaries.length === 0 ? (
          <EmptyState onCreate={createTrip} />
        ) : visible.length === 0 ? (
          <FilterEmptyState filter={filter} onSelect={setFilter} onCreate={createTrip} />
        ) : (
          <View style={styles.list}>
            {visible.map((summary) => (
              <TripCard
                key={summary.trip.id}
                summary={summary}
                hasReview={summary.trip.id in reviews}
                onPress={() =>
                  router.push({ pathname: '/trips/[id]', params: { id: summary.trip.id } })
                }
              />
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

/** O vazio de um filtro: cada um diz o que aparece ali e oferece uma saída. */
function FilterEmptyState({
  filter,
  onSelect,
  onCreate,
}: {
  filter: TripFilter;
  onSelect: (filter: TripFilter) => void;
  onCreate: () => void;
}) {
  // "Todas" vazio é o vazio geral da tela, que tem resposta própria.
  if (filter === 'all') return null;

  const options: Record<
    Exclude<TripFilter, 'all'>,
    { text: string; label: string; action: () => void }
  > = {
    ongoing: {
      text: t('trips.filterEmpty.ongoing.text'),
      label: t('trips.filterEmpty.ongoing.action'),
      action: () => onSelect('upcoming'),
    },
    upcoming: {
      text: t('trips.filterEmpty.upcoming.text'),
      label: t('trips.action.create'),
      action: onCreate,
    },
    completed: {
      text: t('trips.filterEmpty.completed.text'),
      label: t('trips.filterEmpty.completed.action'),
      action: () => onSelect('all'),
    },
  };

  const option = options[filter];

  return (
    <View style={styles.centered}>
      <Text style={styles.hint}>{option.text}</Text>
      <Button label={option.label} onPress={option.action} variant="ghost" />
    </View>
  );
}

function EmptyState({ onCreate }: { onCreate: () => void }) {
  return (
    <View style={styles.empty}>
      <Image source={BRAND_LOGO} style={styles.emptyLogo} resizeMode="contain" />
      <Text style={styles.emptyTitle}>{t('trips.list.emptyTitle')}</Text>
      <Text style={styles.emptyText}>{t('trips.list.emptyText')}</Text>
      <View style={styles.emptyAction}>
        <Button label={t('trips.action.create')} onPress={onCreate} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: {
    padding: spacing.xl - spacing.xs,
    gap: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  title: { ...typography.screenTitle, color: colors.text },
  create: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  createPressed: {
    backgroundColor: colors.primaryPressed,
  },
  list: { gap: spacing.lg },
  centered: {
    alignItems: 'center',
    gap: spacing.lg,
    paddingVertical: spacing.xxl,
  },
  hint: {
    ...typography.caption,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  empty: {
    alignItems: 'center',
    gap: spacing.md,
    paddingTop: spacing.xxl,
    paddingHorizontal: spacing.lg,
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
