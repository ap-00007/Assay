import React from 'react';
import { View, TouchableOpacity, StyleSheet } from 'react-native';
import { Card } from '../Card';
import { Typography } from '../Typography';
import { COLORS, FONTS, SPACING } from '../../constants/theme';
import { formatINR } from '../../services/finance';
import { Calendar } from 'lucide-react-native';

interface ObligationItem {
  id: string;
  name: string;
  amount: number;
  dueDate: string;
}

interface UpcomingObligationsCardProps {
  obligations: ObligationItem[];
  onPressSeeAll: () => void;
}

export function UpcomingObligationsCard({
  obligations,
  onPressSeeAll,
}: UpcomingObligationsCardProps) {
  const visible = obligations.slice(0, 3);

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <View>
          <Typography variant="cardHeading" style={styles.title}>
            Upcoming Obligations
          </Typography>
          <Typography variant="caption" color={COLORS.textSecondary}>
            Next 7 days
          </Typography>
        </View>
        <TouchableOpacity onPress={onPressSeeAll} activeOpacity={0.7}>
          <Typography variant="bodySemiBold" color={COLORS.primary} style={styles.seeAll}>
            See all
          </Typography>
        </TouchableOpacity>
      </View>

      {visible.length === 0 ? (
        <Typography variant="caption" color={COLORS.textSecondary} style={styles.empty}>
          No upcoming bills due in the next 7 days.
        </Typography>
      ) : (
        <View style={styles.list}>
          {visible.map((item, idx) => (
            <View key={item.id}>
              {idx > 0 && <View style={styles.divider} />}
              <View style={styles.row}>
                <View style={styles.iconWrap}>
                  <Calendar size={16} color={COLORS.primary} strokeWidth={1.8} />
                </View>
                <View style={styles.info}>
                  <Typography variant="bodySemiBold" color={COLORS.primary} numberOfLines={1}>
                    {item.name}
                  </Typography>
                  <Typography variant="caption" color={COLORS.textSecondary}>
                    Due {item.dueDate}
                  </Typography>
                </View>
                <Typography variant="bodyBold" color={COLORS.primary}>
                  {formatINR(item.amount)}
                </Typography>
              </View>
            </View>
          ))}
        </View>
      )}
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
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  title: {
    fontSize: 16,
  },
  seeAll: {
    fontSize: 13,
    textDecorationLine: 'underline',
  },
  empty: {
    paddingVertical: 4,
  },
  list: {
    gap: 10,
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.border,
    marginBottom: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: COLORS.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  info: {
    flex: 1,
  },
});
