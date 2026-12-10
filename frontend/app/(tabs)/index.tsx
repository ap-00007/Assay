import React, { useState } from 'react';
import {
  View,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  Text,
  RefreshControl,
  Modal,
  Pressable,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Typography } from '../../components/Typography';
import { Card } from '../../components/Card';
import { ScreenHeader } from '../../components/ui/ScreenHeader';
import { COLORS, SIZES, SPACING, FONTS } from '../../constants/theme';
import { useAAState } from '../../services/aaState';
import { getActiveUser } from '../../services/auth';
import { formatINR } from '../../services/finance';
import { getToday } from '../../services/today';
import { TodayHeroCard } from '../../components/dashboard/TodayHeroCard';
import { TodayStatRow } from '../../components/dashboard/TodayStatRow';
import { PaceBarCard } from '../../components/dashboard/PaceBarCard';
import { SafeToSpendCard } from '../../components/dashboard/SafeToSpendCard';
import { TopCategoryCard } from '../../components/dashboard/TopCategoryCard';
import { WhatChangedCard } from '../../components/dashboard/WhatChangedCard';
import { RecommendedActionCard } from '../../components/dashboard/RecommendedActionCard';
import { AnomaliesRow } from '../../components/dashboard/AnomaliesRow';
import { UpcomingObligationsCard } from '../../components/dashboard/UpcomingObligationsCard';
import { TotalBalanceCard } from '../../components/dashboard/TotalBalanceCard';
import { TodaySkeleton } from '../../components/dashboard/TodaySkeleton';
import { AlertCircle, RefreshCw } from 'lucide-react-native';

export default function Dashboard() {
  const router = useRouter();
  const aaState = useAAState();
  const [hasUnreadNotification, setHasUnreadNotification] = useState(true);
  const [showBalance, setShowBalance] = useState(true);
  const [showMoneyLeftInfo, setShowMoneyLeftInfo] = useState(false);
  const [userName, setUserName] = useState('Rajesh');

  React.useEffect(() => {
    getActiveUser().then((u) => {
      if (u?.name) {
        setUserName(u.name.split(' ')[0]);
      }
    });
  }, []);

  const activeAccounts = aaState.connected_accounts.filter(
    (a) => a.status !== 'disconnected',
  );
  const hasConnectedAccounts = aaState.aa_connected && activeAccounts.length > 0;
  const totalBankBalance = activeAccounts.reduce(
    (sum, acc) => sum + (Number(acc.balance) || 0),
    0,
  );

  const {
    data,
    isLoading,
    isError,
    refetch,
    isRefetching,
  } = useQuery({
    queryKey: ['today', totalBankBalance, hasConnectedAccounts],
    queryFn: () => getToday(totalBankBalance),
    staleTime: 1000 * 60 * 2,
  });

  const handleNotificationPress = () => {
    setHasUnreadNotification(false);
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* 1. Header */}
      <ScreenHeader
        greeting="Good Morning,"
        userName={userName}
        showNotification
        hasUnreadNotification={hasUnreadNotification}
        onNotificationPress={handleNotificationPress}
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => {
              void refetch();
            }}
            tintColor={COLORS.primary}
          />
        }
      >
        {/* Limited insights banner when no bank is connected */}
        {!hasConnectedAccounts && (
          <View style={styles.limitedBanner}>
            <View style={styles.limitedBannerLeft}>
              <View style={styles.limitedIconWrap}>
                <AlertCircle size={18} color="#D97706" />
              </View>
              <View style={styles.limitedTextWrap}>
                <Typography
                  variant="bodySemiBold"
                  color={COLORS.primary}
                  style={{ fontSize: 13.5 }}
                >
                  Financial insights are limited
                </Typography>
                <Typography variant="caption" color={COLORS.textSecondary}>
                  Connect your bank account to automate cash-flow analysis.
                </Typography>
              </View>
            </View>
            <TouchableOpacity
              style={styles.connectPill}
              onPress={() => router.push('/connect')}
              activeOpacity={0.8}
            >
              <Text style={styles.connectPillText}>Connect</Text>
            </TouchableOpacity>
          </View>
        )}

        {isLoading ? (
          <TodaySkeleton />
        ) : isError || !data ? (
          <Card style={styles.errorCard}>
            <Typography variant="bodyBold" color={COLORS.primary}>
              Unable to load today's summary
            </Typography>
            <Typography
              variant="caption"
              color={COLORS.textSecondary}
              style={styles.errorSub}
            >
              Check your connection and try again.
            </Typography>
            <TouchableOpacity
              style={styles.retryButton}
              onPress={() => refetch()}
              activeOpacity={0.8}
            >
              <RefreshCw size={14} color={COLORS.white} />
              <Text style={styles.retryText}>Retry</Text>
            </TouchableOpacity>
          </Card>
        ) : (
          <>
            {/* 2. Hero card */}
            <TodayHeroCard
              status={data.status}
              confidence={data.confidence}
              healthScore={data.healthScore?.score ?? 0}
              likely={data.projection.likely}
              worstCase={data.projection.worstCase}
              bestCase={data.projection.bestCase}
              hasProjectionRange={data.hasProjectionRange}
              onPress={() => router.push('/cashflow-detail')}
            />

            {/* 3. Two-up stat row */}
            <TodayStatRow
              spentTotal={data.spent.total}
              essential={data.spent.essential}
              discretionary={data.spent.discretionary}
              moneyLeft={data.moneyLeft}
              onPressMoneyLeftInfo={() => setShowMoneyLeftInfo(true)}
            />

            {/* 4. Pace bar */}
            <PaceBarCard
              dayOfMonth={data.pace.dayOfMonth}
              daysInMonth={data.pace.daysInMonth}
              ratio={data.pace.ratio}
              status={data.status}
            />

            {/* 5. Safe to spend today */}
            <SafeToSpendCard amount={data.safeToSpendToday} />

            {/* 6. Top spending category */}
            <TopCategoryCard
              name={data.topCategory.name}
              amount={data.topCategory.amount}
              deltaVsAvgPct={data.topCategory.deltaVsAvgPct}
              onPress={() => router.push('/(tabs)/transactions')}
            />

            {/* 7. What changed */}
            {data.insight ? <WhatChangedCard insight={data.insight} /> : null}

            {/* 8. Recommended action */}
            {data.action ? (
              <RecommendedActionCard
                title={data.action.title}
                cta={data.action.cta}
                onPressCta={() =>
                  router.push({
                    pathname: '/copilot/analysis',
                    params: { q: data.action!.copilotPrompt },
                  })
                }
                onPressWhy={() =>
                  router.push({
                    pathname: '/copilot/analysis',
                    params: { q: data.action!.copilotPrompt },
                  })
                }
              />
            ) : null}

            {/* 9. Anomaly / recurring cards (hidden when empty) */}
            <AnomaliesRow items={data.anomalies} />

            {/* 10. Upcoming obligations */}
            <UpcomingObligationsCard
              obligations={data.obligations}
              onPressSeeAll={() => router.push('/recurring')}
            />

            {/* 11. Total balance */}
            <TotalBalanceCard
              totalBalance={data.totalBalance}
              showBalance={showBalance}
              onToggleBalance={() => setShowBalance((prev) => !prev)}
              hasConnectedAccounts={hasConnectedAccounts}
            />
          </>
        )}

        <View style={{ height: 120 }} />
      </ScrollView>

      {/* "How is this calculated?" modal */}
      <Modal
        visible={showMoneyLeftInfo}
        transparent
        animationType="fade"
        onRequestClose={() => setShowMoneyLeftInfo(false)}
      >
        <Pressable
          style={styles.modalOverlay}
          onPress={() => setShowMoneyLeftInfo(false)}
        >
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
            <Typography variant="cardHeading" style={styles.modalTitle}>
              How Money Left is calculated
            </Typography>
            <Typography
              variant="secondary"
              color={COLORS.textSecondary}
              style={styles.modalBody}
            >
              Money left = income received − spent so far − obligations still due this month.
            </Typography>
            {data?.moneyLeftBreakdown && (
              <View style={styles.breakdownBox}>
                <View style={styles.breakdownRow}>
                  <Typography variant="caption" color={COLORS.textSecondary}>
                    Income received
                  </Typography>
                  <Typography variant="bodySemiBold" color={COLORS.primary}>
                    {formatINR(data.moneyLeftBreakdown.incomeReceived)}
                  </Typography>
                </View>
                <View style={styles.breakdownRow}>
                  <Typography variant="caption" color={COLORS.textSecondary}>
                    Spent so far
                  </Typography>
                  <Typography variant="bodySemiBold" color={COLORS.primary}>
                    −{formatINR(data.moneyLeftBreakdown.spentSoFar)}
                  </Typography>
                </View>
                <View style={styles.breakdownRow}>
                  <Typography variant="caption" color={COLORS.textSecondary}>
                    Obligations due
                  </Typography>
                  <Typography variant="bodySemiBold" color={COLORS.primary}>
                    −{formatINR(data.moneyLeftBreakdown.obligationsDue)}
                  </Typography>
                </View>
              </View>
            )}
            <TouchableOpacity
              style={styles.modalCloseBtn}
              onPress={() => setShowMoneyLeftInfo(false)}
            >
              <Text style={styles.modalCloseText}>Got it</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  scrollContent: {
    paddingHorizontal: SIZES.padding,
    paddingTop: 8,
  },
  limitedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: SIZES.radius,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 16,
  },
  limitedBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    paddingRight: 10,
  },
  limitedIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(217, 119, 6, 0.12)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  limitedTextWrap: {
    flex: 1,
    gap: 1,
  },
  connectPill: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  connectPillText: {
    color: COLORS.white,
    fontFamily: FONTS.bodySemiBold,
    fontSize: 12,
  },
  errorCard: {
    padding: 20,
    alignItems: 'flex-start',
    marginBottom: SPACING.md,
  },
  errorSub: {
    marginTop: 4,
    marginBottom: 14,
  },
  retryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  retryText: {
    color: COLORS.white,
    fontFamily: FONTS.bodySemiBold,
    fontSize: 13,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(17, 24, 39, 0.5)',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  modalCard: {
    backgroundColor: COLORS.surface,
    borderRadius: SIZES.radius,
    padding: 20,
  },
  modalTitle: {
    marginBottom: 8,
  },
  modalBody: {
    lineHeight: 20,
    marginBottom: 14,
  },
  breakdownBox: {
    backgroundColor: COLORS.background,
    borderRadius: 10,
    padding: 12,
    gap: 8,
    marginBottom: 16,
  },
  breakdownRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modalCloseBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  modalCloseText: {
    color: COLORS.white,
    fontFamily: FONTS.bodySemiBold,
    fontSize: 14,
  },
});
