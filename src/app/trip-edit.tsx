import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/button';
import { showDialog } from '@/components/ui/dialog';
import { CountryFlag } from '@/components/ui/country-flag';
import { DateRangePicker } from '@/components/ui/date-range-picker';
import { SectionLabel } from '@/components/ui/section-label';
import { TextField } from '@/components/ui/text-field';
import { getCountryName, type Country } from '@/constants/countries';
import { CountryPickerList } from '@/features/passports/country-picker-list';
import { PassportChoiceList } from '@/features/passports/passport-choice-list';
import { CityStep } from '@/features/trips/components/city-step';
import { DateRangeSummary } from '@/features/trips/components/date-range-summary';
import {
  changeTripPassport,
  updateTripWithDestinations,
  type TripEditBaseline,
} from '@/features/trips/data/trip-persistence';
import { formatTripLimitMessage } from '@/features/trips/domain/trip-format';
import {
  canAddCountry,
  checkTripLimits,
  MAX_TRIP_COUNTRIES,
  MAX_TRIP_DURATION_DAYS,
  MAX_TRIP_NAME_LENGTH,
} from '@/features/trips/domain/trip-limits';
import { getTripStatus } from '@/features/trips/domain/trip-status';
import { useDiscardGuard } from '@/features/trips/hooks/use-discard-guard';
import { useTripDraft } from '@/features/trips/hooks/use-trip-draft';
import { t } from '@/i18n';
import { isPassportChangeConflict, tripsService } from '@/services';
import { colors, radius, spacing, typography } from '@/theme/tokens';

/**
 * "Editar viagem": tela única com as mesmas seções e o mesmo `useTripDraft` do
 * fluxo de criação, inicializado com os dados existentes.
 */
export default function EditTripScreen() {
  const { tripId } = useLocalSearchParams<{ tripId: string }>();
  const router = useRouter();

  const {
    draft,
    isDirty,
    toggleCountry,
    toggleCity,
    changeName,
    setRange,
    setPassport,
    hydrate,
    resolvedName,
  } = useTripDraft();

  const [baseline, setBaseline] = useState<TripEditBaseline | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [pickingCountries, setPickingCountries] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [passportBusy, setPassportBusy] = useState(false);
  /** Muda para reler a viagem quando ela foi alterada em outro lugar. */
  const [reload, setReload] = useState(0);
  /** Datas como estão gravadas: é por elas que o banco decide se a viagem acabou. */
  const [savedRange, setSavedRange] = useState<{ start: string | null; end: string | null }>({
    start: null,
    end: null,
  });

  useEffect(() => {
    if (!tripId) return;
    let active = true;

    tripsService
      .getDetail(tripId)
      .then((detail) => {
        if (!active) return;
        if (!detail) {
          setMissing(true);
          return;
        }

        hydrate({
          name: detail.name,
          countryCodes: (detail.trip_countries ?? []).map((country) => country.country_code),
          cities: (detail.trip_cities ?? []).map((city) => ({
            countryCode: city.country_code,
            cityName: city.city_name,
          })),
          range: { start: detail.start_date, end: detail.end_date },
          passportCountryCode: detail.passport_country_code,
        });

        setSavedRange({ start: detail.start_date, end: detail.end_date });
        setBaseline({
          countryCodes: (detail.trip_countries ?? []).map((country) => country.country_code),
          cities: detail.trip_cities ?? [],
          requirements: detail.trip_requirements ?? [],
        });
      })
      .catch(() => {
        if (active) setLoadFailed(true);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [tripId, hydrate, reload]);

  const limits = checkTripLimits({
    countryCodes: draft.countryCodes,
    startDate: draft.range.start,
    endDate: draft.range.end,
  });

  // O país que não cabe não entra calado: o rodapé explica por que aquele toque
  // não marcou nada.
  function selectCountry(country: Country) {
    if (!canAddCountry(draft.countryCodes, country.code)) {
      setNotice(formatTripLimitMessage('countries'));
      return;
    }
    setNotice(null);
    toggleCountry(country.code);
  }

  useEffect(() => {
    if (!saved) return;

    const timer = setTimeout(() => router.back(), 900);
    return () => clearTimeout(timer);
  }, [saved, router]);

  useDiscardGuard(isDirty && !saved, {
    title: t('trip.edit.discardConfirm.title'),
    message: t('trip.edit.discardConfirm.message'),
    keep: t('trip.edit.discardConfirm.continue'),
    discard: t('trip.edit.discardConfirm.discard'),
  });

  /**
   * A troca vale na hora, e não no "Salvar": ela reescreve a checklist, e um
   * botão que às vezes faz isso e às vezes não deixaria a pessoa sem saber o
   * que acabou de acontecer.
   */
  function confirmPassportChange(countryCode: string) {
    if (countryCode === draft.passportCountryCode || passportBusy) return;

    showDialog(t('trip.passport.change.title'), t('trip.passport.change.message'), [
      { text: t('common.action.cancel'), style: 'cancel' },
      {
        text: t('trip.passport.change.confirm'),
        onPress: () => void applyPassportChange(countryCode),
      },
    ]);
  }

  async function applyPassportChange(countryCode: string) {
    if (!tripId) return;

    setPassportBusy(true);
    setNotice(null);
    try {
      const outcome = await changeTripPassport({
        tripId,
        expectedCountryCode: draft.passportCountryCode,
        passportCountryCode: countryCode,
      });

      setPassport(countryCode);
      setNotice(
        outcome.superseded > 0
          ? t('trip.passport.changed.superseded', { count: outcome.superseded })
          : t('trip.passport.changed.same'),
      );
    } catch (error) {
      // A viagem mudou em outro lugar: reler é o que torna a mensagem
      // verdadeira, e a diferença seria calculada sobre dado velho.
      if (isPassportChangeConflict(error)) {
        setNotice(t('trip.passport.change.conflict'));
        setReload((current) => current + 1);
      } else {
        setNotice(t('trip.passport.change.error'));
      }
    } finally {
      setPassportBusy(false);
    }
  }

  async function save() {
    if (!tripId || !baseline) return;

    // Última barreira antes de gravar: editar não pode levar a viagem para fora
    // dos limites.
    if (!limits.isValid) {
      setNotice(formatTripLimitMessage(limits.issue));
      return;
    }

    setBusy(true);
    setNotice(null);
    try {
      await updateTripWithDestinations(
        tripId,
        draft,
        resolvedName,
        baseline,
        draft.passportCountryCode,
      );
      setSaved(true);
    } catch {
      setNotice(t('trip.edit.error.saveRetry'));
      setBusy(false);
    }
  }

  if (isLoading) {
    return (
      <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.hint}>{t('trip.edit.loading')}</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (missing || loadFailed) {
    return (
      <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
        <View style={styles.centered}>
          <Text style={styles.hint}>
            {t(missing ? 'trips.detail.notFound' : 'trip.edit.error.loadRetry')}
          </Text>
          <Button
            label={t(missing ? 'common.action.close' : 'common.action.retry')}
            variant="ghost"
            onPress={() => {
              if (missing) {
                router.back();
                return;
              }
              setLoadFailed(false);
              setIsLoading(true);
              setReload((current) => current + 1);
            }}
          />
        </View>
      </SafeAreaView>
    );
  }

  // Mesmo seletor da criação, em tela cheia.
  if (pickingCountries) {
    return (
      <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
        <View style={styles.pickerHeader}>
          <Text style={styles.title}>{t('trip.countryStep.title')}</Text>
          <Text style={styles.subtitle}>{t('trip.edit.countryPicker.subtitle')}</Text>
        </View>

        <CountryPickerList
          searchByCity
          onSelect={selectCountry}
          selectedCodes={draft.countryCodes}
        />

        <View style={styles.footer}>
          <Button
            label={t('trip.edit.countryPicker.done')}
            onPress={() => {
              setNotice(null);
              setPickingCountries(false);
            }}
            disabled={draft.countryCodes.length === 0}
          />
          {/* Aqui o botão não conta os países, então o contador segue útil — e
              dá lugar ao aviso quando o toque esbarra no teto. */}
          <Text style={styles.hint}>
            {notice ??
              (draft.countryCodes.length === 0
                ? t('trip.edit.hint.keepCountry')
                : draft.countryCodes.length >= MAX_TRIP_COUNTRIES
                  ? t('trip.countrySelection.atLimit', { max: MAX_TRIP_COUNTRIES })
                  : t('trip.countrySelection', { count: draft.countryCodes.length }))}
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.action.close')}
          hitSlop={12}
          onPress={() => router.back()}
          style={styles.headerButton}>
          <Ionicons name="close" size={22} color={colors.text} />
        </Pressable>
        <Text style={styles.headerTitle}>{t('trips.action.edit')}</Text>
        <View style={styles.headerButton} />
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={styles.body}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          {saved ? (
            <View style={styles.savedBanner}>
              <Text style={styles.savedText}>{t('trip.edit.savedBanner')}</Text>
            </View>
          ) : null}

          <View style={styles.section}>
            <SectionLabel>{t('trip.edit.section.name')}</SectionLabel>
            <TextField
              label={t('trip.name.label')}
              value={draft.name}
              onChangeText={changeName}
              placeholder={t('trip.edit.name.placeholder')}
              returnKeyType="done"
              maxLength={MAX_TRIP_NAME_LENGTH}
              selectTextOnFocus
            />
          </View>

          <View style={styles.section}>
            <SectionLabel>{t('trip.edit.section.countries')}</SectionLabel>
            <View style={styles.countryList}>
              {draft.countryCodes.map((code) => (
                <View key={code} style={styles.countryRow}>
                  <CountryFlag code={code} />
                  <Text style={styles.countryName} numberOfLines={1}>
                    {getCountryName(code)}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('a11y.tripEdit.removeCountry', {
                      country: getCountryName(code),
                    })}
                    hitSlop={10}
                    onPress={() => toggleCountry(code)}>
                    <Ionicons name="close-circle" size={22} color={colors.textSecondary} />
                  </Pressable>
                </View>
              ))}
            </View>

            <Button
              label={t('trip.edit.addRemoveCountries')}
              variant="ghost"
              onPress={() => setPickingCountries(true)}
            />
          </View>

          {draft.countryCodes.length > 0 ? (
            <View style={styles.section}>
              <SectionLabel>{t('trip.edit.section.cities')}</SectionLabel>
              <CityStep
                countryCodes={draft.countryCodes}
                selected={draft.cities}
                onToggle={toggleCity}
              />
            </View>
          ) : null}

          {/* Viagem concluída não troca de passaporte: ela é o registro do que
              foi preparado, e a função no banco recusa de qualquer forma. */}
          {getTripStatus({ start_date: savedRange.start, end_date: savedRange.end }) !==
          'completed' ? (
            <View style={styles.section}>
              <SectionLabel>{t('trip.edit.section.passport')}</SectionLabel>
              <PassportChoiceList
                selectedCountryCode={draft.passportCountryCode}
                onSelect={confirmPassportChange}
              />
              <Text style={styles.hint}>{t('trip.edit.passport.hint')}</Text>
            </View>
          ) : null}

          <View style={styles.section}>
            <SectionLabel>{t('trip.edit.section.dates')}</SectionLabel>
            <DateRangePicker
              value={draft.range}
              onChange={setRange}
              maxDurationDays={MAX_TRIP_DURATION_DAYS}
            />
            <DateRangeSummary
              value={draft.range}
              onClear={() => setRange({ start: null, end: null })}
            />
            <Text style={styles.hint}>
              {limits.isValid
                ? t('trip.limit.durationHint', { max: MAX_TRIP_DURATION_DAYS })
                : formatTripLimitMessage(limits.issue)}
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <View style={styles.footer}>
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        <Button
          label={t('trip.edit.save')}
          onPress={() => void save()}
          loading={busy}
          disabled={
            !isDirty || saved || passportBusy || draft.countryCodes.length === 0 || !limits.isValid
          }
        />
        {!isDirty && !saved ? (
          <Text style={styles.hint}>{t('trip.edit.hint.changeToSave')}</Text>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surface },
  flex: { flex: 1 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.lg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xl - spacing.xs,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
  },
  headerButton: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { ...typography.bodyStrong, color: colors.text },
  pickerHeader: {
    paddingHorizontal: spacing.xl - spacing.xs,
    paddingTop: spacing.lg,
    paddingBottom: spacing.lg,
    gap: spacing.xs,
  },
  title: { ...typography.screenTitle, color: colors.text },
  subtitle: { ...typography.caption, color: colors.textSecondary },
  body: {
    paddingHorizontal: spacing.xl - spacing.xs,
    paddingBottom: spacing.xl,
    gap: spacing.xl,
  },
  section: { gap: spacing.md },
  countryList: { gap: spacing.sm },
  countryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 52,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    backgroundColor: colors.background,
  },
  countryName: { ...typography.body, color: colors.text, flex: 1 },
  savedBanner: {
    backgroundColor: colors.primarySoft,
    borderRadius: radius.md,
    padding: spacing.lg,
  },
  savedText: { ...typography.bodyStrong, color: colors.primary, textAlign: 'center' },
  footer: {
    paddingHorizontal: spacing.xl - spacing.xs,
    paddingTop: spacing.md,
    gap: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  notice: { ...typography.caption, color: colors.text },
  hint: { ...typography.caption, color: colors.textSecondary, textAlign: 'center' },
});
