import React from 'react';
import { View, TouchableOpacity, StyleSheet } from 'react-native';
import { Card } from '../Card';
import { Typography } from '../Typography';
import { COLORS, FONTS, SPACING } from '../../constants/theme';
import { formatINR } from '../../services/finance';
import { ChevronRight } from 'lucide-react-native';

interface TopCategoryCardProps {
  name: string;
  amount: number;
  deltaVsAvgPct: number;
  onPress: () => void;
}

export function TopCategoryCard({
  name,
  amount,
  deltaVsAvgPct,
  onPress,
}: TopCategoryCardProps) {
  const deltaSign = deltaVsAvgPct > 0 ? '+' : '';
  const deltaColor =
    deltaVsAvgPct > 10
      ? COLORS.error
      : deltaVsAvgPct < -5
        ? COLORS.success
        : COLORS.textSecondary;

  return (
    <TouchableOpacity activeOpacity={0.8} onPress={onPress}>
      <Card style={styles.card}>
        <View style={styles.row}>
          <View style={styles.left}>
            <Typography variant="caption" color={COLORS.textSecondary}>
              Top spending category
            </Typography>
            <Typography variant="bodyBold" color={COLORS.primary} style={styles.name}>
              {name}
            </Typography>
            <Typography variant="caption" color={deltaColor} style={styles.delta}>
              {deltaSign}
              {deltaVsAvgPct}% vs your 3-month average
            </Typography>
          </View>

          <View style={styles.right}>
            <Typography variant="bodyBold" color={COLORS.primary} style={styles.amount}>
              {formatINR(amount)}
            </Typography>
            <ChevronRight size={16} color={COLORS.textSecondary} />
          </View>
        </View>
      </Card>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: SPACING.md,
    padding: 16,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  left: {
    flex: 1,
    paddingRight: 12,
  },
  name: {
    fontFamily: FONTS.bodyBold,
    fontSize: 16,
    marginTop: 2,
  },
  delta: {
    fontSize: 12,
    marginTop: 3,
  },
  right: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  amount: {
    fontFamily: FONTS.bodyBold,
    fontSize: 17,
  },
});
