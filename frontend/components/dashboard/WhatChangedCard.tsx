import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Card } from '../Card';
import { Typography } from '../Typography';
import { COLORS, FONTS, SPACING } from '../../constants/theme';
import { Sparkles } from 'lucide-react-native';

interface WhatChangedCardProps {
  insight: string;
}

export function WhatChangedCard({ insight }: WhatChangedCardProps) {
  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <Sparkles size={14} color={COLORS.gold} />
        <Typography variant="caption" color={COLORS.textSecondary} style={styles.label}>
          WHAT CHANGED
        </Typography>
      </View>
      <Typography variant="bodyMedium" color={COLORS.primary} style={styles.text}>
        {insight}
      </Typography>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: SPACING.md,
    padding: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  label: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: 11,
    letterSpacing: 0.6,
  },
  text: {
    fontFamily: FONTS.bodyMedium,
    fontSize: 14,
    lineHeight: 20,
  },
});
