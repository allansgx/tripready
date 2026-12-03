import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ListRow } from '@/components/ui/list-row';
import { SectionLabel } from '@/components/ui/section-label';
import { appVersionLabel } from '@/constants/app-version';
import { useAuth } from '@/features/auth/auth-context';
import { DeleteAccountModal } from '@/features/auth/delete-account-modal';
import { getAvatarInitial, getAvatarUrl, getDisplayName } from '@/features/auth/user-profile';
import { PassportsSection } from '@/features/passports/passports-section';
import { chooseLocale, getDeviceLocale, t, useLocaleChoice, type Locale } from '@/i18n';
import { LANGUAGE_NAMES, SUPPORTED_LOCALES } from '@/i18n/locales';
import { profilesService } from '@/services';
import { colors, radius, shadow, spacing, typography } from '@/theme/tokens';

export default function ProfileScreen() {
  const { user, signOut } = useAuth();
  const router = useRouter();
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);

  /** O modal confirma; quem exclui é a tela de processamento. */
  function startDeletion() {
    setIsDeleteOpen(false);
    router.push('/account-deleting');
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} contentInsetAdjustmentBehavior="automatic">
        <Text style={styles.title}>{t('profile.title')}</Text>

        <View style={styles.identity}>
          <Avatar url={getAvatarUrl(user)} initial={getAvatarInitial(user)} size={56} />
          <View style={styles.identityTexts}>
            <Text style={styles.name} numberOfLines={1}>
              {getDisplayName(user, t('auth.profile.defaultDisplayName'))}
            </Text>
            <Text style={styles.email} numberOfLines={1}>
              {user?.email ?? user?.id}
            </Text>
          </View>
          <Button
            label={t('profile.editButton')}
            variant="soft"
            size="sm"
            onPress={() => router.push('/profile/edit')}
          />
        </View>

        <PassportsSection />

        <LanguageSection />

        <View>
          <SectionLabel>{t('profile.section.legal')}</SectionLabel>
          <Card>
            <ListRow
              label={t('profile.privacyPolicy')}
              icon={<Ionicons name="information-circle-outline" size={18} color={colors.primary} />}
              onPress={() => router.push('/legal/privacidade')}
            />
            <ListRow
              label={t('profile.termsOfUse')}
              icon={<Ionicons name="document-text-outline" size={18} color={colors.primary} />}
              onPress={() => router.push('/legal/termos')}
            />
          </Card>
        </View>

        <View>
          <SectionLabel>{t('profile.section.account')}</SectionLabel>
          <Card>
            <ListRow
              label={t('profile.signOut')}
              icon={<Ionicons name="log-out-outline" size={18} color={colors.danger} />}
              iconBackground={colors.dangerSoft}
              right={null}
              onPress={() => void signOut()}
            />
          </Card>
        </View>

        {/* Fora do cartão, e por último: excluir a conta não é uma opção entre
            outras da seção — é a saída definitiva. */}
        <View style={styles.dangerZone}>
          <Button
            label={t('profile.deleteAccount')}
            variant="outline"
            tone="danger"
            onPress={() => setIsDeleteOpen(true)}
          />
        </View>

        {appVersionLabel ? <Text style={styles.version}>{appVersionLabel}</Text> : null}
      </ScrollView>

      <DeleteAccountModal
        visible={isDeleteOpen}
        onClose={() => setIsDeleteOpen(false)}
        onConfirm={startDeletion}
      />
    </SafeAreaView>
  );
}

/**
 * A troca vale na hora e é gravada depois: a escolha local é quem manda no que
 * a tela desenha, e o perfil só a carrega para outro aparelho. "Padrão do
 * dispositivo" apaga a escolha — é o único jeito de desfazê-la.
 */
function LanguageSection() {
  const { user } = useAuth();
  const choice = useLocaleChoice();
  const [isPickerOpen, setIsPickerOpen] = useState(false);

  function select(next: Locale | null) {
    setIsPickerOpen(false);
    if (next === choice) return;

    chooseLocale(next);
    if (user) void profilesService.setLocale(user.id, next).catch(() => {});
  }

  const current = choice ? LANGUAGE_NAMES[choice] : t('profile.language.system');

  return (
    <View>
      <SectionLabel>{t('profile.language.title')}</SectionLabel>
      <Card>
        <ListRow
          label={current}
          description={choice === null ? LANGUAGE_NAMES[getDeviceLocale()] : undefined}
          icon={<Ionicons name="language-outline" size={18} color={colors.primary} />}
          accessibilityLabel={t('a11y.language.current', { language: current })}
          onPress={() => setIsPickerOpen(true)}
        />
      </Card>

      <LanguagePicker
        visible={isPickerOpen}
        selected={choice}
        onSelect={select}
        onClose={() => setIsPickerOpen(false)}
      />
    </View>
  );
}

function LanguagePicker({
  visible,
  selected,
  onSelect,
  onClose,
}: {
  visible: boolean;
  selected: Locale | null;
  onSelect: (locale: Locale | null) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}>
      <View style={styles.pickerRoot}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.action.close')}
          style={StyleSheet.absoluteFill}
          onPress={onClose}>
          <View style={styles.pickerBackdrop} />
        </Pressable>

        <View
          accessibilityViewIsModal
          style={[styles.pickerSheet, { paddingBottom: Math.max(insets.bottom, spacing.xl) }]}>
          <View style={styles.pickerHandle} />
          <Text style={styles.pickerTitle}>{t('profile.language.sheetTitle')}</Text>

          <Card>
            {SUPPORTED_LOCALES.map((locale) => (
              <ListRow
                key={locale}
                label={LANGUAGE_NAMES[locale]}
                selected={selected === locale}
                onPress={() => onSelect(locale)}
              />
            ))}
            <ListRow
              label={t('profile.language.system')}
              description={LANGUAGE_NAMES[getDeviceLocale()]}
              selected={selected === null}
              onPress={() => onSelect(null)}
            />
          </Card>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.xl - spacing.xs, gap: spacing.xl },
  title: { ...typography.screenTitle, color: colors.text },
  identity: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  dangerZone: { marginTop: spacing.sm },
  identityTexts: { flex: 1, gap: 2 },
  name: { ...typography.bodyStrong, color: colors.text },
  email: { ...typography.caption, color: colors.textSecondary },
  version: {
    ...typography.caption,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  pickerRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  pickerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(17, 17, 20, 0.45)',
  },
  pickerSheet: {
    backgroundColor: colors.background,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingTop: spacing.sm,
    paddingHorizontal: spacing.xl - spacing.xs,
    gap: spacing.md,
    ...shadow.card,
  },
  pickerHandle: {
    width: 36,
    height: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.progressTrack,
    alignSelf: 'center',
  },
  pickerTitle: {
    ...typography.bodyStrong,
    color: colors.text,
    textAlign: 'center',
  },
});
