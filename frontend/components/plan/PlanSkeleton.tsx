import React from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { Typography } from '../Typography';
import { COLORS, SIZES, SPACING } from '../../constants/theme';
import { AlertCircle } from 'lucide-react-native';

export function PlanHeroSkeleton() {
  return (
    <View style={styles.heroSkeleton}>
      <View style={[styles.bar, styles.barShort, styles.darkBar]} />
      <View style={[styles.bar, styles.barTall, styles.darkBar]} />
      <View style={styles.row}>
        <View style={[styles.bar, styles.barHalf, styles.darkBar]} />
        <View style={[styles.bar, styles.barHalf, styles.darkBar]} />
      </View>
    </View>
  );
}

export function PlanCardSkeleton({ count = 2 }: { count?: number }) {
  return (
    <View style={styles.stack}>
      {Array.from({ length: count }).map((_, idx) => (
        <View key={idx} style={styles.cardSkeleton}>
          <View style={styles.row}>
            <View style={styles.circle} />
            <View style={styles.col}>
              <View style={[styles.bar, styles.barMed]} />
              <View style={[styles.bar, styles.barShort]} />
            </View>
          </View>
          <View style={[styles.bar, styles.barFull]} />
        </View>
      ))}
    </View>
  );
}

export function PlanInlineError({
  title,
  message,
  onRetry,
}: {
  title: string;
  message: string;
  onRetry: () => void;
}) {
  return (
    <View style={styles.errorCard}>
      <AlertCircle size={24} color={COLORS.error} />
      <Typography variant="bodyBold" color={COLORS.primary} align="center">
        {title}
      </Typography>
      <Typography variant="caption" color={COLORS.textSecondary} align="center">
        {message}
      </Typography>
      <TouchableOpacity style={styles.retryBtn} onPress={onRetry} activeOpacity={0.8}>
        <Typography variant="caption" color={COLORS.white}>
          Retry
        </Typography>
      </TouchableOpacity>
    </View>
  );
}

export function formatINRPrecise(amount: number, decimals = 0): string {
  const safe = Number.isFinite(amount) ? Math.abs(amount) : 0;
  return `₹${safe.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

const styles = StyleSheet.create({
  stack: {
    gap: SPACING.md,
  },
  heroSkeleton: {
    backgroundColor: COLORS.primary,
    borderRadius: SIZES.heroRadius,
    padding: SPACING.xl,
    gap: SPACING.base,
    marginBottom: SPACING.base,
    opacity: 0.9,
  },
  cardSkeleton: {
    backgroundColor: COLORS.surface,
    borderRadius: SIZES.cardRadius,
    padding: SPACING.base,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: SPACING.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  col: {
    flex: 1,
    gap: SPACING.sm,
  },
  circle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#EFEFEA',
  },
  bar: {
    height: 12,
    borderRadius: 6,
    backgroundColor: '#EFEFEA',
  },
  darkBar: {
    backgroundColor: '#1E293B',
  },
  barShort: {
    width: '45%',
  },
  barMed: {
    width: '72%',
  },
  barTall: {
    height: 28,
    width: '60%',
  },
  barHalf: {
    flex: 1,
    height: 20,
  },
  barFull: {
    width: '100%',
    height: 8,
  },
  errorCard: {
    backgroundColor: COLORS.surface,
    borderRadius: SIZES.cardRadius,
    padding: SPACING.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    gap: SPACING.sm,
    marginBottom: SPACING.base,
  },
  retryBtn: {
    marginTop: SPACING.xs,
    backgroundColor: COLORS.primary,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    borderRadius: SIZES.smallRadius,
  },
});

