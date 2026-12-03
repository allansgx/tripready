import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { Button } from '@/components/ui/button';
import { formatTripDate } from '@/features/trips/domain/trip-format';
import { t } from '@/i18n';
import { colors, prioritySoftColors, radius, spacing, typography } from '@/theme/tokens';

function toLocalISO(timestamp: number): string {
  const date = new Date(timestamp);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

type Props = {
  savedAt: number | null;
  pendingCount: number;
  onRetry: () => void;
  style?: StyleProp<ViewStyle>;
};

/** Avisa que a tela mostra o que o aparelho guardou, e quanto falta enviar. */
export function OfflineNotice({ savedAt, pendingCount, onRetry, style }: Props) {
  const date = savedAt === null ? '' : formatTripDate(toLocalISO(savedAt));

  return (
    <View style={[styles.box, style]} accessibilityRole="alert">
      <Text style={styles.text}>{t('offline.notice', { date })}</Text>
      {pendingCount > 0 ? (
        <Text style={styles.text}>{t('offline.pending', { count: pendingCount })}</Text>
      ) : null}
      <Button label={t('common.action.retry')} variant="ghost" onPress={onRetry} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: prioritySoftColors.recommended,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  text: { ...typography.caption, color: colors.text },
});
