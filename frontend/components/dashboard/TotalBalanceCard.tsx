import React from 'react';
import { View, TouchableOpacity, StyleSheet } from 'react-native';
import { Card } from '../Card';
import { Typography } from '../Typography';
import { COLORS, FONTS, SPACING } from '../../constants/theme';
import { formatINR } from '../../services/finance';
import { Eye, EyeOff } from 'lucide-react-native';

interface TotalBalanceCardProps {
  totalBalance: number;
  showBalance: boolean;
  onToggleBalance: () => void;
  hasConnectedAccounts: boolean;
}

export function TotalBalanceCard({
  totalBalance,
  showBalance,
  onToggleBalance,
  hasConnectedAccounts,
}: TotalBalanceCardProps) {
  return (
    <Card style={styles.card}>
      <View style={styles.row}>
        <View>
          <Typography variant="caption" color={COLORS.textSecondary}>
            Total balance across linked accounts
          </Typography>
          <Typography variant="bodyBold" color={COLORS.primary} style={styles.amount}>
            {hasConnectedAccounts
              ? showBalance
                ? formatINR(totalBalance)
                : '••••••'
              : '—'}
          </Typography>
        </View>

        {hasConnectedAccounts && (
          <TouchableOpacity
            onPress={onToggleBalance}
            activeOpacity={0.7}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            style={styles.eyeButton}
          >
            {showBalance ? (
              <Eye size={18} color={COLORS.textSecondary} />
            ) : (
              <EyeOff size={18} color={COLORS.textSecondary} />
            )}
          </TouchableOpacity>
        )}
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
  amount: {
    fontFamily: FONTS.bodyBold,
    fontSize: 18,
    marginTop: 2,
  },
  eyeButton: {
    padding: 4,
  },
});
