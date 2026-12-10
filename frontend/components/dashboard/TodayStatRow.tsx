import React from 'react';
import { View, TouchableOpacity, StyleSheet } from 'react-native';
import { Card } from '../Card';
import { Typography } from '../Typography';
import { COLORS, FONTS, SPACING } from '../../constants/theme';
import { formatINR } from '../../services/finance';
import { HelpCircle } from 'lucide-react-native';

interface TodayStatRowProps {
  spentTotal: number;
  essential: number;
  discretionary: number;
  moneyLeft: number;
  onPressMoneyLeftInfo: () => void;
}

export function TodayStatRow({
  spentTotal,
  essential,
  discretionary,
  moneyLeft,
  onPressMoneyLeftInfo,
}: TodayStatRowProps) {
  const total = Math.max(spentTotal, 1);
  const essentialPct = Math.min(100, Math.round((essential / total) * 100));
  const discretionaryPct = Math.max(0, 100 - essentialPct);

  return (
    <View style={styles.row}>
      <Card style={styles.statCard}>
        <Typography variant="caption" color={COLORS.textSecondary}>
          Spent this month
        </Typography>
        <Typography variant="bodyBold" color={COLORS.primary} style={styles.value}>
          {formatINR(spentTotal)}
        </Typography>

        <View style={styles.splitBar}>
          <View style={[styles.essentialSeg, { width: `${essentialPct}%` }]} />
          <View style={[styles.discretionarySeg, { width: `${discretionaryPct}%` }]} />
        </View>

        <View style={styles.splitLabels}>
          <Typography variant="caption" color={COLORS.textSecondary} style={styles.splitText}>
            Ess {formatINR(essential)}
          </Typography>
          <Typography variant="caption" color={COLORS.textSecondary} style={styles.splitText}>
            Disc {formatINR(discretionary)}
          </Typography>
        </View>
      </Card>

      <Card style={styles.statCard}>
        <Typography variant="caption" color={COLORS.textSecondary}>
          Money left
        </Typography>
        <Typography
          variant="bodyBold"
          color={moneyLeft < 0 ? COLORS.error : COLORS.primary}
          style={styles.value}
        >
          {moneyLeft < 0 ? `−${formatINR(Math.abs(moneyLeft))}` : formatINR(moneyLeft)}
        </Typography>

        <TouchableOpacity
          onPress={onPressMoneyLeftInfo}
          activeOpacity={0.7}
          style={styles.infoLink}
        >
          <HelpCircle size={13} color={COLORS.textSecondary} />
          <Typography variant="caption" color={COLORS.textSecondary} style={styles.infoText}>
            How is this calculated?
          </Typography>
        </TouchableOpacity>
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: SPACING.sm + 4,
    marginBottom: SPACING.md,
  },
  statCard: {
    flex: 1,
    padding: 14,
  },
  value: {
    fontFamily: FONTS.bodyBold,
    fontSize: 20,
    marginTop: 4,
    marginBottom: 10,
  },
  splitBar: {
    flexDirection: 'row',
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    backgroundColor: COLORS.border,
    marginBottom: 6,
  },
  essentialSeg: {
    backgroundColor: COLORS.primary,
    height: '100%',
  },
  discretionarySeg: {
    backgroundColor: COLORS.gold,
    height: '100%',
  },
  splitLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 4,
  },
  splitText: {
    fontSize: 10.5,
  },
  infoLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 'auto',
    paddingTop: 4,
  },
  infoText: {
    fontSize: 11,
    textDecorationLine: 'underline',
  },
});
