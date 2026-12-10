import React from 'react';
import { View, TouchableOpacity, StyleSheet, Text } from 'react-native';
import { Card } from '../Card';
import { Typography } from '../Typography';
import { COLORS, FONTS, SPACING } from '../../constants/theme';
import { formatINR } from '../../services/finance';
import type { Confidence, HabitStatus } from '../../types/today';
import { ChevronRight } from 'lucide-react-native';

interface TodayHeroCardProps {
  status: HabitStatus;
  confidence: Confidence;
  healthScore: number;
  likely: number;
  worstCase: number;
  bestCase: number;
  hasProjectionRange?: boolean;
  onPress: () => void;
}

const STATUS_CONFIG: Record<
  HabitStatus,
  { label: string; bg: string; text: string; dot: string }
> = {
  on_track: {
    label: 'On track',
    bg: 'rgba(22, 163, 74, 0.18)',
    text: '#4ADE80',
    dot: '#4ADE80',
  },
  watch: {
    label: 'Watch',
    bg: 'rgba(214, 169, 40, 0.2)',
    text: COLORS.gold,
    dot: COLORS.gold,
  },
  at_risk: {
    label: 'At risk',
    bg: 'rgba(220, 38, 38, 0.2)',
    text: '#FCA5A5',
    dot: '#F87171',
  },
};

export function TodayHeroCard({
  status,
  confidence,
  healthScore,
  likely,
  worstCase,
  bestCase,
  hasProjectionRange = true,
  onPress,
}: TodayHeroCardProps) {
  const badge = STATUS_CONFIG[status];
  const isLowData = confidence === 'low_data';

  return (
    <TouchableOpacity activeOpacity={0.88} onPress={onPress}>
      <Card variant="hero" style={styles.card}>
        <View style={styles.topRow}>
          <View style={[styles.statusChip, { backgroundColor: badge.bg }]}>
            <View style={[styles.dot, { backgroundColor: badge.dot }]} />
            <Text style={[styles.statusText, { color: badge.text }]}>
              {badge.label}
            </Text>
          </View>

          {isLowData ? (
            <View style={styles.lowDataBadge}>
              <Text style={styles.lowDataText}>Learning your patterns</Text>
            </View>
          ) : (
            <ChevronRight size={18} color="rgba(255,255,255,0.55)" />
          )}
        </View>

        <View style={styles.scoreRow}>
          <View>
            <Typography variant="caption" style={styles.label}>
              Financial Health Score
            </Typography>
            <View style={styles.scoreValueRow}>
              <Text style={styles.scoreAmount}>{healthScore}</Text>
              <Text style={styles.scoreOutOf}>/100</Text>
            </View>
          </View>

          <View style={styles.projectionCol}>
            <Typography variant="caption" style={styles.projLabel}>
              Projected month-end
            </Typography>
            <Text style={styles.projAmount}>
              {isLowData ? '—' : formatINR(likely)}
            </Text>
          </View>
        </View>

        {!isLowData && hasProjectionRange ? (
          <Typography variant="caption" style={styles.rangeText}>
            Likely range {formatINR(worstCase)} – {formatINR(bestCase)}
          </Typography>
        ) : isLowData ? (
          <Typography variant="caption" style={styles.rangeText}>
            Add or sync ~30 days of transactions for a reliable range.
          </Typography>
        ) : null}
      </Card>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: SPACING.md,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  statusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusText: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: 12,
  },
  lowDataBadge: {
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  lowDataText: {
    color: 'rgba(255, 255, 255, 0.8)',
    fontFamily: FONTS.bodyMedium,
    fontSize: 11,
  },
  label: {
    color: 'rgba(255, 255, 255, 0.7)',
    fontFamily: FONTS.bodyMedium,
    fontSize: 13,
    marginBottom: 4,
  },
  scoreRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginBottom: 8,
  },
  scoreValueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  scoreAmount: {
    color: COLORS.white,
    fontFamily: FONTS.bodyBold,
    fontSize: 40,
    lineHeight: 44,
  },
  scoreOutOf: {
    color: 'rgba(255, 255, 255, 0.55)',
    fontFamily: FONTS.bodySemiBold,
    fontSize: 16,
    marginLeft: 3,
  },
  projectionCol: {
    alignItems: 'flex-end',
  },
  projLabel: {
    color: 'rgba(255, 255, 255, 0.65)',
    fontFamily: FONTS.bodyMedium,
    fontSize: 11.5,
    marginBottom: 2,
  },
  projAmount: {
    color: COLORS.gold,
    fontFamily: FONTS.bodyBold,
    fontSize: 19,
  },
  rangeText: {
    color: 'rgba(255, 255, 255, 0.68)',
    fontFamily: FONTS.body,
    fontSize: 12.5,
  },
});
