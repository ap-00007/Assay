import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Card } from '../Card';
import { Typography } from '../Typography';
import { COLORS, FONTS, SPACING } from '../../constants/theme';
import type { HabitStatus } from '../../types/today';

interface PaceBarCardProps {
  dayOfMonth: number;
  daysInMonth: number;
  ratio: number;
  status: HabitStatus;
}

const STATUS_BAR_COLORS: Record<HabitStatus, string> = {
  on_track: COLORS.success,
  watch: COLORS.gold,
  at_risk: COLORS.error,
};

export function PaceBarCard({
  dayOfMonth,
  daysInMonth,
  ratio,
  status,
}: PaceBarCardProps) {
  const pct = Math.round(ratio * 100);
  // Scale bar to 150% max so 100% expected pace sits at 66.7%
  const fillPct = Math.min(100, Math.round((pct / 150) * 100));
  const expectedMarkerPct = Math.round((100 / 150) * 100);
  const barColor = STATUS_BAR_COLORS[status];

  return (
    <Card style={styles.card}>
      <Typography variant="bodyMedium" color={COLORS.primary} style={styles.copy}>
        Day {dayOfMonth} of {daysInMonth}: you've spent{' '}
        <Typography variant="bodyBold" color={barColor}>
          {pct}%
        </Typography>{' '}
        of your usual pace so far.
      </Typography>

      <View style={styles.track}>
        <View
          style={[
            styles.fill,
            { width: `${fillPct}%`, backgroundColor: barColor },
          ]}
        />
        <View
          style={[
            styles.expectedMarker,
            { left: `${expectedMarkerPct}%` },
          ]}
        />
      </View>

      <View style={styles.legendRow}>
        <Typography variant="caption" color={COLORS.textSecondary}>
          0%
        </Typography>
        <Typography variant="caption" color={COLORS.textSecondary}>
          Expected pace (100%)
        </Typography>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: SPACING.md,
    padding: 16,
  },
  copy: {
    fontFamily: FONTS.bodyMedium,
    fontSize: 13.5,
    lineHeight: 19,
    marginBottom: 12,
  },
  track: {
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.border,
    position: 'relative',
    overflow: 'visible',
    marginBottom: 6,
  },
  fill: {
    height: '100%',
    borderRadius: 4,
  },
  expectedMarker: {
    position: 'absolute',
    top: -3,
    width: 2,
    height: 14,
    backgroundColor: COLORS.primary,
    borderRadius: 1,
  },
  legendRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
});
