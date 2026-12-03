import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  LayoutAnimation,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AccordionSection } from '@/components/ui/accordion-section';
import { Button } from '@/components/ui/button';
import { CountryFlag } from '@/components/ui/country-flag';
import { showDialog } from '@/components/ui/dialog';
import { ProgressRing } from '@/components/ui/progress-ring';
import { getCountryName } from '@/constants/countries';
import { useAuth } from '@/features/auth/auth-context';
import { ReminderOptInCard } from '@/features/notifications/components/reminder-opt-in-card';
import {
  canAskForReminders,
  markRemindersAsked,
  requestReminderPermission,
} from '@/features/notifications/data/reminder-permission';
import {
  cancelTripReminders,
  scheduleReminderPreview,
  syncTripReminders,
} from '@/features/notifications/data/reminder-scheduler';
import {
  CelebrationOverlay,
  type Celebration,
} from '@/features/trips/components/celebration-overlay';
import { FlagRow } from '@/features/trips/components/flag-row';
import { usePassports } from '@/features/passports/passports-context';
import { resolveRequirementsText } from '@/features/trips/data/requirement-text';
import { setRequirementCompleted } from '@/features/trips/data/set-completed';
import { applyRuleReview } from '@/features/trips/data/apply-rule-review';
import { OfflineNotice } from '@/features/trips/components/offline-notice';
import { useTrips } from '@/features/trips/hooks/use-trips';
import { loadTripDetail } from '@/features/trips/data/trip-detail';
import { markTripsStale } from '@/features/trips/data/trips-store';
import {
  CATEGORY_ICONS,
  categoryLabel,
  CHECKLIST_CATEGORIES,
  priorityLabel,
} from '@/features/trips/data/checklist-catalog';
import {
  activeRequirements,
  groupRequirementsByCategory,
  isSectionComplete,
  nextPendingCategory,
  tripSeasons,
} from '@/features/trips/domain/requirement-matching';
import {
  formatRuleReviewBanner,
  formatRuleReviewSummary,
  formatTripDates,
  summarizeTripSeasons,
} from '@/features/trips/domain/trip-format';
import { computeTripProgress, type TripProgress } from '@/features/trips/domain/trip-progress';
import { needsEntryRulesReview } from '@/features/trips/domain/trip-passport';
import { getTripStatus } from '@/features/trips/domain/trip-status';
import { destinationsWithoutVerifiedRule } from '@/features/trips/domain/visa-coverage';
import { getLocale, t } from '@/i18n';
import { formatList } from '@/i18n/format';
import { layoutTransition, SECTION_TOGGLE_MS, useReduceMotion } from '@/lib/animation';
import { tripsService, type TripRequirementWithGroup } from '@/services';
import {
  colors,
  priorityColors,
  prioritySoftColors,
  radius,
  seasonBorderColors,
  seasonColors,
  seasonSoftColors,
  shadow,
  spacing,
  typography,
} from '@/theme/tokens';
import type { RequirementCategory, TripCity, TripCountry } from '@/types/models';

// Uma pausa para a marcação do último item ser vista — a fração da seção fecha
// a conta — antes de a seção ceder o lugar para a próxima.
const COMPLETION_BEAT_MS = 360;

function wait(duration: number) {
  return new Promise((resolve) => setTimeout(resolve, duration));
}

/** "8 de 11 itens verificados", sempre no mesmo formato. */
function progressLabel(progress: TripProgress): string {
  if (progress.total === 0) return t('trips.progress.empty');
  return t('trips.progress.checked', {
    count: progress.total,
    done: progress.done,
    total: progress.total,
  });
}

export default function TripChecklistScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const navigation = useNavigation();
  const { user } = useAuth();
  const userId = user?.id ?? '';
  const { isOffline, lastSyncedAt, pendingCount, reviews } = useTrips();
  const review = id ? (reviews[id] ?? null) : null;
  const { passports } = usePassports();

  // `router.canGoBack()` enxerga a árvore inteira e podia levar para outra aba.
  function goBackToTrips() {
    const state = navigation.getState();
    if ((state?.index ?? 0) > 0) {
      navigation.goBack();
      return;
    }
    router.replace('/trips');
  }

  const [name, setName] = useState('');
  const [dates, setDates] = useState('');
  /** Datas como vêm do banco — o texto formatado não serve para calcular estação. */
  const [range, setRange] = useState<{ start: string | null; end: string | null }>({
    start: null,
    end: null,
  });
  const [countries, setCountries] = useState<TripCountry[]>([]);
  const [cities, setCities] = useState<TripCity[]>([]);
  const [requirements, setRequirements] = useState<TripRequirementWithGroup[]>([]);
  /** A lista mais recente, para dois toques seguidos não partirem da mesma foto. */
  const requirementsRef = useRef<TripRequirementWithGroup[]>([]);

  function commitRequirements(next: TripRequirementWithGroup[]) {
    requirementsRef.current = next;
    setRequirements(next);
  }
  const [passportCountryCode, setPassportCountryCode] = useState<string | null>(null);
  const [phase, setPhase] = useState<'loading' | 'ready' | 'missing' | 'failed'>('loading');
  const isLoading = phase === 'loading';
  const [expanded, setExpanded] = useState<ReadonlySet<RequirementCategory>>(new Set());
  const [supersededOpen, setSupersededOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [celebration, setCelebration] = useState<Celebration | null>(null);
  const [showOptIn, setShowOptIn] = useState(false);
  const [optInBusy, setOptInBusy] = useState(false);

  const reduceMotion = useReduceMotion();

  // Rolagem até a seção recém-aberta. As posições vêm do `onLayout` de cada
  // cartão, medidas dentro da lista; o alvo espera a medida chegar atualizada.
  const scrollRef = useRef<ScrollViewInstance>(null);
  const listTopRef = useRef(0);
  const sectionTopsRef = useRef(new Map<RequirementCategory, number>());
  const scrollTargetRef = useRef<RequirementCategory | null>(null);
  /** Identifica o avanço em curso: um novo toque invalida o anterior. */
  const advanceRef = useRef(0);

  function consumeScrollTarget(category: RequirementCategory) {
    if (scrollTargetRef.current !== category) return;
    scrollTargetRef.current = null;

    const top = sectionTopsRef.current.get(category);
    if (top === undefined) return;

    scrollRef.current?.scrollTo({
      y: Math.max(listTopRef.current + top - spacing.lg, 0),
      animated: !reduceMotion,
    });
  }

  function animateSections() {
    if (!reduceMotion) LayoutAnimation.configureNext(layoutTransition());
  }

  /** Espera só quando há animação a acompanhar. */
  function beat(duration: number) {
    return reduceMotion ? Promise.resolve() : wait(duration);
  }

  /** A viagem no formato que o agendador espera. */
  const reminderTrip = { id: id ?? '', start_date: range.start, end_date: range.end };

  function showOfflineDialog() {
    showDialog(t('offline.title'), t('offline.needsConnection'));
  }

  /** Menu ••• : edição e exclusão ficam separadas, como ações distintas. */
  function openMenu() {
    if (!id) return;

    showDialog(name, undefined, [
      {
        text: t('trips.action.edit'),
        onPress: () =>
          isOffline
            ? showOfflineDialog()
            : router.push({ pathname: '/trip-edit', params: { tripId: id } }),
      },
      {
        text: t('trips.action.delete'),
        style: 'destructive',
        onPress: () => (isOffline ? showOfflineDialog() : confirmDelete()),
      },
      // Some do build de produção junto com o `__DEV__`.
      ...(__DEV__ ? [{ text: t('trips.menu.testReminders'), onPress: previewReminders }] : []),
      { text: t('common.action.cancel'), style: 'cancel' },
    ]);
  }

  /** Só em desenvolvimento: os lembretes reais desta viagem, em segundos. */
  async function previewReminders() {
    if (!id) return;

    try {
      if (!(await requestReminderPermission())) {
        setNotice(t('trips.reminders.permissionNeeded'));
        return;
      }

      const count = await scheduleReminderPreview(reminderTrip, activeRequirements(requirements));
      setNotice(
        count === 0 ? t('trips.reminders.none') : t('trips.reminders.scheduled', { count }),
      );
    } catch {
      setNotice(t('trips.error.menuRetry'));
    }
  }

  function confirmDelete() {
    showDialog(t('trips.deleteConfirm.title'), t('trips.deleteConfirm.message'), [
      { text: t('common.action.cancel'), style: 'cancel' },
      {
        text: t('trips.action.delete'),
        style: 'destructive',
        onPress: async () => {
          if (!id) return;
          try {
            // A cascata do banco remove países, cidades e requisitos junto.
            await tripsService.remove(id);
            markTripsStale();
            await cancelTripReminders(id).catch(() => {});
            router.replace('/trips');
          } catch {
            setNotice(t('trips.error.menuRetry'));
          }
        },
      },
    ]);
  }

  // Abertura inicial decidida uma vez por viagem: a primeira categoria com
  // obrigatório pendente nasce aberta, e depois quem manda é a pessoa.
  const didExpandRef = useRef(false);

  const load = useCallback(async () => {
    if (!id) return;

    try {
      const detail = await loadTripDetail(userId, id);
      if (!detail) {
        setPhase('missing');
        return;
      }
      setName(detail.name);
      setDates(formatTripDates(detail.start_date, detail.end_date));
      setRange({ start: detail.start_date, end: detail.end_date });
      setCountries(detail.trip_countries ?? []);
      setCities(detail.trip_cities ?? []);
      setPassportCountryCode(detail.passport_country_code);

      const resolved = await resolveRequirementsText(detail.trip_requirements, getLocale());
      commitRequirements(resolved);
      setPhase('ready');
      setNotice(null);

      if (!didExpandRef.current) {
        didExpandRef.current = true;

        const first = groupRequirementsByCategory(resolved, CHECKLIST_CATEGORIES).find((section) =>
          section.items.some((item) => item.priority === 'required' && !item.completed),
        );

        if (first) setExpanded(new Set([first.category]));
      }
    } catch {
      setPhase((current) => (current === 'ready' ? current : 'failed'));
      setNotice(t('trips.checklist.loadRetry'));
    }
  }, [id, userId]);

  // Recarrega ao voltar da edição da viagem ou do detalhe de um item.
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  function confirmReview() {
    if (!id || !review) return;
    if (isOffline) {
      showOfflineDialog();
      return;
    }

    showDialog(t('trips.review.title'), formatRuleReviewSummary(review), [
      { text: t('trips.review.later'), style: 'cancel' },
      {
        text: t('trips.review.apply'),
        onPress: async () => {
          try {
            await applyRuleReview(id, review);
            await load();
            setNotice(t('trips.review.done'));
          } catch {
            setNotice(t('trips.review.error'));
          }
        },
      },
    ]);
  }

  // O filtro é refeito em cada derivação em vez de virar um memo compartilhado:
  // o React Compiler não preserva a memoização de um array que atravessa várias
  // chamadas.
  const progress = useMemo(
    () => computeTripProgress(activeRequirements(requirements)),
    [requirements],
  );

  // A comemoração dispara só na virada, nunca ao reabrir uma viagem pronta.
  const previousRef = useRef<{ ready: boolean; complete: boolean } | null>(null);

  useEffect(() => {
    if (isLoading) return;

    const complete = progress.total > 0 && progress.done === progress.total;
    const previous = previousRef.current;
    previousRef.current = { ready: progress.isReady, complete };

    // Primeira leitura depois de carregar: só registra o ponto de partida.
    if (!previous) return;

    if (!previous.complete && complete) {
      setCelebration({
        title: t('trips.celebration.allDone.title'),
        message: t('trips.celebration.allDone.message'),
      });
      return;
    }

    if (!previous.ready && progress.isReady) {
      setCelebration({
        title: t('trips.celebration.ready.title'),
        message: t('trips.celebration.ready.message'),
      });
    }
  }, [isLoading, progress]);

  // O convite espera a checklist carregar: é diante dos itens que ele se
  // explica. Viagem sem data futura não tem lembrete a oferecer.
  useEffect(() => {
    if (isLoading || !range.start) return;
    if (getTripStatus({ start_date: range.start, end_date: range.end }) !== 'upcoming') return;

    let active = true;
    void canAskForReminders()
      .then((canAsk) => {
        if (active && canAsk) setShowOptIn(true);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [isLoading, range]);

  async function enableReminders() {
    setOptInBusy(true);
    try {
      if (await requestReminderPermission()) {
        await syncTripReminders(reminderTrip, activeRequirements(requirements), review !== null);
      }
    } catch {
      // Nada a dizer: o app funciona igual sem lembrete.
    } finally {
      setOptInBusy(false);
      setShowOptIn(false);
    }
  }

  function dismissReminders() {
    setShowOptIn(false);
    void markRemindersAsked().catch(() => {});
  }

  // A estação sai dos países da viagem: dezembro é inverno em Viena e verão no Rio.
  const season = useMemo(
    () =>
      summarizeTripSeasons(
        tripSeasons(
          countries.map((country) => country.country_code),
          range.start,
          range.end,
        ),
        getTripStatus({ start_date: range.start, end_date: range.end }),
      ),
    [countries, range],
  );

  const sections = useMemo(
    () => groupRequirementsByCategory(activeRequirements(requirements), CHECKLIST_CATEGORIES),
    [requirements],
  );

  // A viagem perdeu o passaporte que a explicava, e não está concluída: sem
  // escolher outro, nenhuma regra de entrada volta a ser conferida.
  const needsPassportReview = needsEntryRulesReview(
    {
      passport_country_code: passportCountryCode,
      start_date: range.start,
      end_date: range.end,
    },
    passports,
  );

  // O que a troca de passaporte tirou de vigência. Continua na tela, fora das
  // contagens: o item não pode sumir sem explicação nem seguir se apresentando
  // como exigência.
  const superseded = useMemo(
    () => requirements.filter((requirement) => requirement.superseded_at !== null),
    [requirements],
  );

  // O aviso só existe quando tem destino a nomear: ele diz onde a checklist não
  // pôde aplicar regra conferida, e nunca substitui o item de exigências de
  // entrada, que continua obrigatório em todo destino internacional.
  const unverified = useMemo(
    () =>
      destinationsWithoutVerifiedRule(
        countries.map((country) => country.country_code),
        activeRequirements(requirements),
        passportCountryCode,
      ).map((code) => getCountryName(code)),
    [countries, requirements, passportCountryCode],
  );

  function toggleSection(category: RequirementCategory) {
    // O toque manual assume o comando e cancela um avanço em curso.
    advanceRef.current += 1;

    // Seção lá embaixo abre fora da janela: a rolagem leva o cabeçalho para o
    // topo e os itens aparecem sem o usuário procurar.
    if (!expanded.has(category)) scrollTargetRef.current = category;

    setExpanded((current) => {
      const next = new Set(current);
      if (!next.delete(category)) next.add(category);
      return next;
    });
  }

  /**
   * Seção completa fecha e entrega a vez à próxima com item por verificar, um
   * tempo de cada vez: a marcação se vê, a seção recolhe, a seguinte abre junto
   * com a rolagem que a traz para a janela.
   */
  async function advanceAfterCompleting(
    category: RequirementCategory,
    updated: TripRequirementWithGroup[],
  ) {
    const grouped = groupRequirementsByCategory(updated, CHECKLIST_CATEGORIES);
    const section = grouped.find((item) => item.category === category);
    if (!section || !isSectionComplete(section)) return;

    const following = nextPendingCategory(grouped, category);
    const run = (advanceRef.current += 1);

    await beat(COMPLETION_BEAT_MS);
    if (advanceRef.current !== run) return;

    animateSections();
    setExpanded((current) => {
      const next = new Set(current);
      next.delete(category);
      return next;
    });

    if (!following) return;

    await beat(SECTION_TOGGLE_MS);
    if (advanceRef.current !== run) return;

    animateSections();
    setExpanded((current) => new Set(current).add(following));
    scrollTargetRef.current = following;
  }

  async function toggle(requirement: TripRequirementWithGroup) {
    const next = !requirement.completed;

    const updated = requirementsRef.current.map((item) =>
      item.id === requirement.id ? { ...item, completed: next } : item,
    );

    // Atualiza na hora: a checklist reflete o progresso sem esperar a rede.
    animateSections();
    commitRequirements(updated);
    setNotice(null);

    if (next) void advanceAfterCompleting(requirement.category, activeRequirements(updated));

    try {
      await setRequirementCompleted(userId, requirement.id, next);

      // Aqui, e não só ao voltar para a lista: marcar o último obrigatório
      // cancela o lembrete de pendência no ato.
      void syncTripReminders(reminderTrip, activeRequirements(updated), review !== null).catch(
        () => {},
      );
    } catch {
      commitRequirements(
        requirementsRef.current.map((item) =>
          item.id === requirement.id ? { ...item, completed: requirement.completed } : item,
        ),
      );
      setNotice(t('trips.checklist.toggleRetry'));
    }
  }

  function openRequirement(requirement: TripRequirementWithGroup) {
    router.push({
      pathname: '/trips/item/[requirementId]',
      params: { requirementId: requirement.id, tripId: requirement.trip_id },
    });
  }

  if (isLoading) {
    return (
      <SafeAreaView style={styles.screen} edges={['top']}>
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.hint}>{t('trips.checklist.loading')}</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (phase === 'missing' || phase === 'failed') {
    const missing = phase === 'missing';

    return (
      <SafeAreaView style={styles.screen} edges={['top']}>
        <View style={styles.centered}>
          <Text style={styles.hint}>
            {missing ? t('trips.detail.notFound') : t('trips.error.loadRetry')}
          </Text>
          <Button
            label={missing ? t('trips.action.seeTrips') : t('common.action.retry')}
            variant="ghost"
            onPress={() => {
              if (missing) {
                router.replace('/trips');
                return;
              }
              setPhase('loading');
              void load();
            }}
          />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}
      {review ? (
        <View style={styles.review}>
          <Text style={styles.reviewBannerText}>{formatRuleReviewBanner(review)}</Text>
          <Button label={t('trips.review.action')} variant="ghost" onPress={confirmReview} />
        </View>
      ) : null}
      {isOffline ? (
        <OfflineNotice
          style={styles.offline}
          savedAt={lastSyncedAt}
          pendingCount={pendingCount}
          onRetry={() => void load()}
        />
      ) : null}

      {/* "automatic": sem isso o fim da lista fica sob a tab bar flutuante do iOS. */}
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic"
        // Rede de segurança: quando o alvo já estava aberto, o `onLayout` dele
        // não dispara e só a mudança de altura da lista denuncia o rearranjo.
        onContentSizeChange={() => {
          const target = scrollTargetRef.current;
          if (target) requestAnimationFrame(() => consumeScrollTarget(target));
        }}
        showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('common.action.back')}
            hitSlop={12}
            onPress={goBackToTrips}
            style={styles.back}>
            <Ionicons name="chevron-back" size={22} color={colors.text} />
          </Pressable>

          <View style={styles.headerTexts}>
            <FlagRow codes={countries.map((country) => country.country_code)} size={18} />
            <Text style={styles.title} numberOfLines={2}>
              {name}
            </Text>
            {cities.length > 0 ? (
              <Text style={styles.cities} numberOfLines={2}>
                {cities.map((city) => city.city_name).join(' · ')}
              </Text>
            ) : null}
            <Text style={styles.dates}>{dates}</Text>
            {/* Informação, não ação: é o que explica esta checklist, inclusive
                numa viagem concluída cujo passaporte já saiu do perfil. */}
            {passportCountryCode ? (
              <Text style={styles.passport}>
                {t('trips.passport.label', { country: getCountryName(passportCountryCode) })}
              </Text>
            ) : null}
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('a11y.trips.menuOptions')}
            hitSlop={12}
            onPress={openMenu}
            style={styles.menuButton}>
            <Ionicons name="ellipsis-horizontal" size={20} color={colors.text} />
          </Pressable>
        </View>

        <View
          style={[
            styles.progressCard,
            season
              ? {
                  backgroundColor: seasonSoftColors[season.season],
                  borderColor: seasonBorderColors[season.season],
                  borderWidth: 1,
                }
              : null,
          ]}>
          <View style={styles.progressRow}>
            <ProgressRing percent={progress.percent} />
            <View style={styles.progressTexts}>
              <Text style={styles.progressLabel}>{progressLabel(progress)}</Text>
              <RequiredLine progress={progress} />
            </View>
          </View>

          {season ? (
            <View style={styles.seasonRow}>
              <View style={styles.seasonBadge}>
                <Text style={styles.seasonEmoji}>{season.emoji}</Text>
              </View>
              <View style={styles.seasonTexts}>
                <Text style={styles.seasonHeadline}>{season.headline}</Text>
                {season.detail ? (
                  <Text style={[styles.seasonDetail, { color: seasonColors[season.season] }]}>
                    {season.detail}
                  </Text>
                ) : null}
              </View>
            </View>
          ) : null}
        </View>

        {needsPassportReview ? (
          <View style={styles.reviewCard}>
            <Text style={styles.reviewTitle}>{t('trips.passport.review.title')}</Text>
            <Text style={styles.reviewText}>{t('trips.passport.review.message')}</Text>
            <Button
              label={t('trips.passport.review.action')}
              onPress={() => router.push({ pathname: '/trip-edit', params: { tripId: id } })}
            />
          </View>
        ) : null}

        {unverified.length > 0 ? (
          <View style={styles.coverageNote}>
            <Ionicons name="information-circle-outline" size={16} color={colors.textSecondary} />
            <Text style={styles.coverageText}>
              {t('trips.checklist.unverifiedDestinations', {
                countries: formatList(unverified, getLocale()),
              })}
            </Text>
          </View>
        ) : null}

        {showOptIn ? (
          <ReminderOptInCard
            onEnable={enableReminders}
            onDismiss={dismissReminders}
            busy={optInBusy}
          />
        ) : null}

        <View
          style={styles.list}
          onLayout={(event) => {
            listTopRef.current = event.nativeEvent.layout.y;
          }}>
          {sections.length === 0 ? (
            <Text style={styles.hint}>{t('trips.checklist.empty')}</Text>
          ) : (
            sections.map((section) => (
              <View
                key={section.category}
                onLayout={(event) => {
                  sectionTopsRef.current.set(section.category, event.nativeEvent.layout.y);
                  consumeScrollTarget(section.category);
                }}>
                <AccordionSection
                  title={categoryLabel(section.category)}
                  icon={
                    <Ionicons
                      name={CATEGORY_ICONS[section.category]}
                      size={18}
                      color={colors.primary}
                    />
                  }
                  progress={{ done: section.done, total: section.total }}
                  // Categoria só de informativos não tem fração: uma barra em
                  // zero pareceria trabalho pendente.
                  meta={t('trips.checklist.itemCount', { count: section.items.length })}
                  expanded={expanded.has(section.category)}
                  onToggle={() => toggleSection(section.category)}>
                  {section.items.map((requirement, index) => (
                    <RequirementRow
                      key={requirement.id}
                      requirement={requirement}
                      first={index === 0}
                      onToggle={() => void toggle(requirement)}
                      onOpen={() => openRequirement(requirement)}
                    />
                  ))}
                </AccordionSection>
              </View>
            ))
          )}
        </View>

        {superseded.length > 0 ? (
          <View style={styles.list}>
            <AccordionSection
              title={t('trips.checklist.superseded.title')}
              icon={<Ionicons name="archive-outline" size={18} color={colors.textSecondary} />}
              iconBackground={colors.background}
              meta={t('trips.checklist.itemCount', { count: superseded.length })}
              expanded={supersededOpen}
              onToggle={() => {
                animateSections();
                setSupersededOpen((open) => !open);
              }}>
              <Text style={styles.supersededHint}>{t('trips.checklist.superseded.hint')}</Text>
              {superseded.map((requirement) => (
                <Text key={requirement.id} style={styles.supersededItem} numberOfLines={2}>
                  {requirement.title}
                </Text>
              ))}
            </AccordionSection>
          </View>
        ) : null}

        {progress.total === 0 ? (
          <Button
            label={t('trips.checklist.refresh')}
            variant="ghost"
            onPress={() => void load()}
          />
        ) : null}
      </ScrollView>

      <CelebrationOverlay celebration={celebration} onDismiss={() => setCelebration(null)} />
    </SafeAreaView>
  );
}

/** Como estão os obrigatórios: some só quando não há nenhum a responder. */
function RequiredLine({ progress }: { progress: ReturnType<typeof computeTripProgress> }) {
  if (progress.total === 0 || progress.requiredTotal === 0) return null;

  if (progress.isReady) {
    return (
      <Text style={[styles.progressPending, { color: colors.primary }]}>
        {t('trips.checklist.allRequiredDone')}
      </Text>
    );
  }

  if (progress.requiredPending === 0) return null;

  return (
    <Text style={[styles.progressPending, { color: priorityColors.required }]}>
      {t('trips.requiredPendingCount', { count: progress.requiredPending })}
    </Text>
  );
}

/** Dois alvos irmãos: a caixa marca o item, o resto da linha abre o detalhe. */
function RequirementRow({
  requirement,
  first,
  onToggle,
  onOpen,
}: {
  requirement: TripRequirementWithGroup;
  first: boolean;
  onToggle: () => void;
  onOpen: () => void;
}) {
  const tone = priorityColors[requirement.priority];

  return (
    <View style={[styles.item, !first && styles.itemDivided]}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: requirement.completed }}
        accessibilityLabel={t(
          requirement.completed ? 'a11y.requirement.uncheck' : 'a11y.requirement.check',
          { title: requirement.title },
        )}
        hitSlop={8}
        onPress={onToggle}
        style={[styles.checkbox, requirement.completed && styles.checkboxDone]}>
        {requirement.completed ? (
          <Ionicons name="checkmark" size={14} color={colors.contrastText} />
        ) : null}
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('a11y.openItem', { name: requirement.title })}
        onPress={onOpen}
        style={({ pressed }) => [styles.itemMain, pressed && styles.itemPressed]}>
        <View style={styles.itemTexts}>
          <Text
            style={[styles.itemTitle, requirement.completed && styles.itemTitleDone]}
            numberOfLines={2}>
            {requirement.title}
          </Text>

          <View style={styles.itemMeta}>
            <View style={[styles.dot, { backgroundColor: tone }]} />
            <Text style={[styles.priority, { color: tone }]}>
              {priorityLabel(requirement.priority)}
            </Text>
            {requirement.country_code ? (
              <CountryFlag code={requirement.country_code} size={13} />
            ) : null}
          </View>
        </View>

        <Ionicons name="chevron-forward" size={16} color={colors.textSecondary} />
      </Pressable>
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
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.lg,
  },
  hint: {
    ...typography.caption,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  back: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -spacing.sm,
    marginTop: spacing.xs,
  },
  menuButton: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.xs,
  },
  headerTexts: { flex: 1, gap: spacing.xs },
  passport: { ...typography.caption, color: colors.textSecondary },
  reviewCard: {
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
  },
  reviewTitle: { ...typography.bodyStrong, color: colors.text },
  reviewText: { ...typography.caption, color: colors.textSecondary },
  supersededHint: {
    ...typography.caption,
    color: colors.textSecondary,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  supersededItem: {
    ...typography.body,
    color: colors.textSecondary,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  title: { ...typography.screenTitle, color: colors.text },
  cities: { ...typography.caption, color: colors.textSecondary },
  dates: { ...typography.caption, color: colors.textSecondary },
  progressCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
    ...shadow.card,
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
  },
  progressTexts: { flex: 1, gap: spacing.xs },
  progressLabel: { ...typography.bodyStrong, color: colors.text },
  progressPending: { ...typography.caption, fontWeight: '600' },
  seasonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    // Filete branco: separa sem introduzir mais uma cor sobre o fundo tingido.
    borderTopWidth: 1,
    borderTopColor: colors.surface,
    paddingTop: spacing.md,
  },
  seasonBadge: {
    width: 34,
    height: 34,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  seasonEmoji: { fontSize: 16, lineHeight: 20 },
  seasonTexts: { flex: 1, gap: 2 },
  seasonHeadline: { ...typography.caption, color: colors.text, fontWeight: '600' },
  seasonDetail: { ...typography.caption, fontWeight: '600' },
  review: {
    marginHorizontal: spacing.xl - spacing.xs,
    marginTop: spacing.sm,
    backgroundColor: prioritySoftColors.recommended,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  reviewBannerText: {
    ...typography.caption,
    color: colors.text,
  },
  offline: {
    marginHorizontal: spacing.xl - spacing.xs,
    marginTop: spacing.sm,
  },
  notice: {
    marginHorizontal: spacing.xl - spacing.xs,
    marginTop: spacing.sm,
    ...typography.caption,
    color: colors.text,
    backgroundColor: prioritySoftColors.recommended,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  coverageNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  coverageText: {
    ...typography.caption,
    color: colors.textSecondary,
    flex: 1,
  },
  list: { gap: spacing.md },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
  },
  itemMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  itemDivided: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  itemPressed: { opacity: 0.6 },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.progressTrack,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxDone: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  itemTexts: { flex: 1, gap: spacing.xs },
  itemTitle: { ...typography.body, color: colors.text },
  itemTitleDone: {
    color: colors.textSecondary,
    textDecorationLine: 'line-through',
  },
  itemMeta: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  dot: { width: 7, height: 7, borderRadius: radius.pill },
  priority: { ...typography.caption, fontWeight: '600' },
});
