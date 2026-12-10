import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Card } from '../Card';
import { Typography } from '../Typography';
import { COLORS, FONTS, SPACING } from '../../constants/theme';
import { formatINR } from '../../services/finance';

interface SafeToSpendCardProps {
  amount: number;
}

export function SafeToSpendCard({ amount }: SafeToSpendCardProps) {
  return (
    <Card style={styles.card}>
      <View style={styles.row}>
        <View>
          <Typography variant="caption" color={COLORS.textSecondary}>
            Safe to spend today
          </Typography>
          <Typography variant="caption" color={COLORS.textSecondary} style={styles.sub}>
            After upcoming bills & obligations
          </Typography>
        </View>
        <Typography variant="bodyBold" color={COLORS.primary} style={styles.amount}>
          {formatINR(amount)}
        </Typography>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: SPACING.md,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sub: {
    fontSize: 11,
    marginTop: 2,
  },
  amount: {
    fontFamily: FONTS.bodyBold,
    fontSize: 22,
    color: COLORS.primary,
  },
});
