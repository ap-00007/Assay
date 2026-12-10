import React from 'react';
import { View, ScrollView, StyleSheet } from 'react-native';
import { Card } from '../Card';
import { Typography } from '../Typography';
import { COLORS, FONTS, SPACING } from '../../constants/theme';
import { formatINR } from '../../services/finance';

interface AnomalyItem {
  id: string;
  title: string;
  detail: string;
  amount?: number;
}

interface AnomaliesRowProps {
  items: AnomalyItem[];
}

export function AnomaliesRow({ items }: AnomaliesRowProps) {
  if (items.length === 0) return null;

  return (
    <View style={styles.wrapper}>
      <Typography variant="caption" color={COLORS.textSecondary} style={styles.sectionLabel}>
        UNUSUAL & RECURRING
      </Typography>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {items.slice(0, 3).map((item) => (
          <Card key={item.id} style={styles.card}>
            <Typography variant="bodySemiBold" color={COLORS.primary} numberOfLines={1}>
              {item.title}
            </Typography>
            <Typography
              variant="caption"
              color={COLORS.textSecondary}
              style={styles.detail}
              numberOfLines={2}
            >
              {item.detail}
            </Typography>
            {typeof item.amount === 'number' && (
              <Typography variant="bodyBold" color={COLORS.primary} style={styles.amount}>
                {formatINR(item.amount)}
              </Typography>
            )}
          </Card>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginBottom: SPACING.md,
  },
  sectionLabel: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: 11,
    letterSpacing: 0.6,
    marginBottom: 8,
  },
  scrollContent: {
    gap: 10,
    paddingRight: 8,
  },
  card: {
    width: 170,
    padding: 14,
  },
  detail: {
    marginTop: 4,
    fontSize: 11.5,
  },
  amount: {
    marginTop: 8,
    fontFamily: FONTS.bodyBold,
    fontSize: 15,
  },
});
