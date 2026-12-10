import React from 'react';
import { View, TouchableOpacity, StyleSheet, Text } from 'react-native';
import { Card } from '../Card';
import { Typography } from '../Typography';
import { COLORS, FONTS, SPACING } from '../../constants/theme';

interface RecommendedActionCardProps {
  title: string;
  cta: string;
  onPressCta: () => void;
  onPressWhy: () => void;
}

export function RecommendedActionCard({
  title,
  cta,
  onPressCta,
  onPressWhy,
}: RecommendedActionCardProps) {
  return (
    <Card style={styles.card}>
      <Typography variant="caption" color={COLORS.textSecondary} style={styles.label}>
        RECOMMENDED ACTION
      </Typography>
      <Typography variant="bodyBold" color={COLORS.primary} style={styles.title}>
        {title}
      </Typography>

      <View style={styles.actionsRow}>
        <TouchableOpacity
          style={styles.ctaButton}
          onPress={onPressCta}
          activeOpacity={0.85}
        >
          <Text style={styles.ctaText}>{cta}</Text>
        </TouchableOpacity>

        <TouchableOpacity onPress={onPressWhy} activeOpacity={0.7}>
          <Typography variant="bodySemiBold" color={COLORS.textSecondary} style={styles.whyText}>
            Why?
          </Typography>
        </TouchableOpacity>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: SPACING.md,
    padding: 16,
  },
  label: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: 11,
    letterSpacing: 0.6,
    marginBottom: 6,
  },
  title: {
    fontFamily: FONTS.bodyBold,
    fontSize: 15.5,
    lineHeight: 21,
    marginBottom: 14,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  ctaButton: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
  },
  ctaText: {
    color: COLORS.white,
    fontFamily: FONTS.bodySemiBold,
    fontSize: 13.5,
  },
  whyText: {
    fontSize: 13.5,
    textDecorationLine: 'underline',
  },
});
