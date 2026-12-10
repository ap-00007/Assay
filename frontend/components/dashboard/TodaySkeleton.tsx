import React from 'react';
import { View, StyleSheet } from 'react-native';
import { COLORS, SIZES, SPACING } from '../../constants/theme';

export function TodaySkeleton() {
  return (
    <View style={styles.container}>
      <View style={[styles.block, styles.hero]} />
      <View style={styles.row}>
        <View style={[styles.block, styles.stat]} />
        <View style={[styles.block, styles.stat]} />
      </View>
      <View style={[styles.block, styles.medium]} />
      <View style={[styles.block, styles.compact]} />
      <View style={[styles.block, styles.medium]} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: SPACING.md,
  },
  block: {
    backgroundColor: COLORS.border,
    borderRadius: SIZES.radius,
    opacity: 0.65,
  },
  hero: {
    height: 150,
  },
  row: {
    flexDirection: 'row',
    gap: SPACING.sm + 4,
  },
  stat: {
    flex: 1,
    height: 112,
  },
  medium: {
    height: 88,
  },
  compact: {
    height: 68,
  },
});
