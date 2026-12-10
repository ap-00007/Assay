import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { QueryClientProvider } from '@tanstack/react-query';
import Svg, { Path } from 'react-native-svg';
import { Typography } from '../../components/Typography';
import { ScreenHeader } from '../../components/ui/ScreenHeader';
import { COLORS, SHADOWS, SIZES, SPACING } from '../../constants/theme';
import { planQueryClient, useLoansQuery } from '../../services/queryClient';
import { PlanTabKey } from '../../types/plan';
import { DebtsSegment } from '../../components/plan/DebtsSegment';
import { ForecastSegment } from '../../components/plan/ForecastSegment';
import { ScenariosSegment } from '../../components/plan/ScenariosSegment';
import { GoalsSegment } from '../../components/plan/GoalsSegment';
import { PlanCardSkeleton, PlanHeroSkeleton } from '../../components/plan/PlanSkeleton';
import { Sparkles, ShieldCheck } from 'lucide-react-native';

const SEGMENTS: Array<{ key: PlanTabKey; label: string }> = [
  { key: 'debts', label: 'Debts' },
  { key: 'forecast', label: 'Forecast' },
  { key: 'scenarios', label: 'Scenarios' },
  { key: 'goals', label: 'Goals' },
];

function parseTabParam(raw?: string | string[]): PlanTabKey | null {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (val === 'debts' || val === 'forecast' || val === 'scenarios' || val === 'goals') {
    return val;
  }
  return null;
}

function PlanScreenContent() {
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string }>();
  const loansQuery = useLoansQuery();

  const paramTab = parseTabParam(params.tab);
  const [selectedTab, setSelectedTab] = useState<PlanTabKey | null>(paramTab);

  // Keep local state in sync when another screen deep-links via ?tab=
  useEffect(() => {
    if (paramTab) {
      setSelectedTab(paramTab);
    }
  }, [paramTab]);

  // Default segment: Debts if user has at least one loan, otherwise Forecast
  useEffect(() => {
    if (selectedTab !== null) return;
    if (loansQuery.isSuccess) {
      setSelectedTab(loansQuery.data.length > 0 ? 'debts' : 'forecast');
    } else if (loansQuery.isError) {
      setSelectedTab('forecast');
    }
  }, [selectedTab, loansQuery.isSuccess, loansQuery.isError, loansQuery.data]);

  const handleSelectTab = (next: PlanTabKey) => {
    setSelectedTab(next);
    router.setParams({ tab: next });
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Subtle Background Golden Wave Ribbon Watermarks (preserved from Financial Intelligence) */}
      <View style={styles.watermarkLayer} pointerEvents="none">
        <Svg width="100%" height="100%" viewBox="0 0 390 844" fill="none">
          <Path
            d="M -30 200 C 60 260, 20 420, -10 600"
            stroke="rgba(214, 169, 40, 0.08)"
            strokeWidth="1.5"
          />
          <Path
            d="M 390 320 C 310 400, 340 560, 420 700"
            stroke="rgba(214, 169, 40, 0.08)"
            strokeWidth="1.5"
          />
        </Svg>
      </View>

      <ScreenHeader
        title="Plan"
        subtitle="Plan smarter. Make better financial decisions with AI powered insights."
      />

      {/* Quick AI Copilot & Affordability Entry Bar */}
      <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: SPACING.lg, marginBottom: 12 }}>
        <TouchableOpacity
          style={{
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            backgroundColor: COLORS.primary,
            paddingVertical: 10,
            borderRadius: 12,
          }}
          onPress={() => router.push('/copilot/analysis')}
          activeOpacity={0.85}
        >
          <Sparkles size={16} color={COLORS.gold} />
          <Typography variant="caption" color={COLORS.white} style={{ fontWeight: '700' }}>
            Ask Copilot
          </Typography>
        </TouchableOpacity>

        <TouchableOpacity
          style={{
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            backgroundColor: COLORS.white,
            borderWidth: 1,
            borderColor: COLORS.border,
            paddingVertical: 10,
            borderRadius: 12,
          }}
          onPress={() => router.push('/copilot/affordability')}
          activeOpacity={0.85}
        >
          <ShieldCheck size={16} color={COLORS.gold} />
          <Typography variant="caption" color={COLORS.primary} style={{ fontWeight: '700' }}>
            Can I Afford This?
          </Typography>
        </TouchableOpacity>
      </View>

      {/* Four-Segment Control: Debts · Forecast · Scenarios · Goals */}
      <View style={styles.segmentedWrap}>
        <View style={styles.segmentedContainer}>
          {SEGMENTS.map((seg) => {
            const active = selectedTab === seg.key;
            return (
              <TouchableOpacity
                key={seg.key}
                style={[
                  styles.segmentBtn,
                  active ? styles.segmentBtnActive : styles.segmentBtnInactive,
                ]}
                onPress={() => handleSelectTab(seg.key)}
                activeOpacity={0.8}
              >
                <Typography
                  variant="caption"
                  color={active ? COLORS.white : COLORS.primary}
                  numberOfLines={1}
                >
                  {seg.label}
                </Typography>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      <KeyboardAvoidingView
        style={styles.flexOne}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {selectedTab === null ? (
            <View>
              <PlanHeroSkeleton />
              <PlanCardSkeleton count={2} />
            </View>
          ) : selectedTab === 'debts' ? (
            <DebtsSegment />
          ) : selectedTab === 'forecast' ? (
            <ForecastSegment />
          ) : selectedTab === 'scenarios' ? (
            <ScenariosSegment />
          ) : (
            <GoalsSegment />
          )}

          {/* Clearance for Floating Dock Tab Bar */}
          <View style={styles.bottomSpacer} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export default function PlanTabScreen() {
  return (
    <QueryClientProvider client={planQueryClient}>
      <PlanScreenContent />
    </QueryClientProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FAF9F6',
  },
  flexOne: {
    flex: 1,
  },
  watermarkLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  segmentedWrap: {
    paddingHorizontal: SIZES.padding,
    paddingTop: SPACING.xs,
    paddingBottom: SPACING.md,
  },
  segmentedContainer: {
    flexDirection: 'row',
    backgroundColor: '#F0EFEA',
    borderRadius: SIZES.heroRadius,
    padding: 3,
    gap: 2,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: SPACING.sm + 1,
    borderRadius: SIZES.cardRadius,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentBtnActive: {
    backgroundColor: COLORS.primary,
    ...SHADOWS.soft,
  },
  segmentBtnInactive: {
    backgroundColor: 'transparent',
  },
  scrollContent: {
    paddingHorizontal: SIZES.padding,
    paddingTop: SPACING.xs,
  },
  bottomSpacer: {
    height: 110,
  },
});
