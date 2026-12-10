import React, { useEffect, useMemo, useState } from 'react';
import {
  Dimensions,
  LayoutAnimation,
  Platform,
  StyleSheet,
  Switch,
  TextInput,
  TouchableOpacity,
  UIManager,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import Svg, {
  Circle,
  Defs,
  G,
  Line,
  LinearGradient,
  Path,
  Stop,
  Text as SvgText,
} from 'react-native-svg';
import { Typography } from '../Typography';
import { AppChip } from '../ui/AppChip';
import { ForecastSummaryCard } from '../fi/ForecastSummaryCard';
import { MonthlyBreakdownCard, MonthlyBreakdownData } from '../fi/MonthlyBreakdownCard';
import { ObligationItem, ObligationRow } from '../fi/ObligationRow';
import { COLORS, FONTS, SHADOWS, SIZES, SPACING } from '../../constants/theme';
import { formatINR } from '../../services/finance';
import { useAAState } from '../../services/aaState';
import { computeNextDueDate } from '../../services/loans';
import {
  useForecastQuery,
  useForecastSettingsQuery,
  useLoansQuery,
  useObligationsQuery,
  useSaveForecastSettingsMutation,
} from '../../services/queryClient';
import { PlanCardSkeleton, PlanInlineError } from './PlanSkeleton';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  BarChart3,
  ChevronDown,
  ChevronUp,
  Settings,
} from 'lucide-react-native';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

const HORIZONS: Array<{ key: 1 | 3 | 6 | 12; label: string }> = [
  { key: 1, label: '1M' },
  { key: 3, label: '3M' },
  { key: 6, label: '6M' },
  { key: 12, label: '12M' },
];

export function ForecastSegment() {
  const router = useRouter();
  const aaState = useAAState();
  const [horizonMonths, setHorizonMonths] = useState<1 | 3 | 6 | 12>(6);
  const [selectedPointIndex, setSelectedPointIndex] = useState<number | null>(null);
  const [breakdownExpanded, setBreakdownExpanded] = useState(true);
  const [settingsExpanded, setSettingsExpanded] = useState(false);

  const forecastQuery = useForecastQuery(horizonMonths);
  const obligationsQuery = useObligationsQuery(horizonMonths === 12 ? 12 : 6);
  const loansQuery = useLoansQuery();
  const settingsQuery = useForecastSettingsQuery();
  const saveSettingsMutation = useSaveForecastSettingsMutation();

  // Collapsible Forecast Settings local form state
  const [minReserveStr, setMinReserveStr] = useState('');
  const [includeIncome, setIncludeIncome] = useState(true);
  const [includeEssential, setIncludeEssential] = useState(true);
  const [includeDiscretionary, setIncludeDiscretionary] = useState(true);
  const [includeDebt, setIncludeDebt] = useState(true);
  const [includeObligations, setIncludeObligations] = useState(true);
  const [settingsFeedback, setSettingsFeedback] = useState<string | null>(null);

  useEffect(() => {
    const s = settingsQuery.data;
    if (!s) return;
    setMinReserveStr(s.minimum_reserve != null ? String(Math.round(s.minimum_reserve)) : '');
    setIncludeIncome(s.include_income ?? true);
    setIncludeEssential(s.include_essential ?? true);
    setIncludeDiscretionary(s.include_discretionary ?? true);
    setIncludeDebt(s.include_debt ?? true);
    setIncludeObligations(s.include_obligations ?? true);
  }, [settingsQuery.data]);

  const activeAccounts = aaState.connected_accounts.filter(
    (a) => a.status !== 'disconnected',
  );
  const hasConnectedAccounts = aaState.aa_connected && activeAccounts.length > 0;

  const forecastData = forecastQuery.data ?? null;
  const isLowData = Boolean(
    forecastData &&
      (!forecastData.data_quality?.sufficient_history ||
        (forecastData.data_quality?.transaction_count ?? 0) < 30),
  );

  const chartPoints = useMemo(() => {
    if (!forecastData?.periods || forecastData.periods.length === 0) return [];
    return [
      {
        label: 'Now',
        balance: forecastData.opening_balance,
        low: forecastData.opening_balance,
        high: forecastData.opening_balance,
      },
      ...forecastData.periods.map((p) => ({
        label: p.period_label.slice(0, 3),
        balance: p.closing_balance,
        low: p.balance_low,
        high: p.balance_high,
      })),
    ];
  }, [forecastData]);

  const minReserve = forecastData?.minimum_reserve ?? null;
  const lowestBalance = forecastData?.minimum_balance ?? null;
  const troughPeriod = useMemo(() => {
    if (!forecastData?.periods || forecastData.periods.length === 0) return null;
    return forecastData.periods.reduce(
      (min, p) => (p.closing_balance < min.closing_balance ? p : min),
      forecastData.periods[0],
    );
  }, [forecastData]);

  const expectedIncome = forecastData?.monthly_income ?? null;
  const expectedExpenses =
    forecastData != null
      ? forecastData.monthly_essential +
        forecastData.monthly_discretionary +
        forecastData.monthly_debt +
        forecastData.monthly_savings
      : null;
  const projectedSurplus =
    expectedIncome != null && expectedExpenses != null
      ? expectedIncome - expectedExpenses
      : null;

  // Chart geometry
  const screenWidth = Dimensions.get('window').width;
  const cardW = screenWidth - SIZES.padding * 2;
  const chartH = 190;
  const padL = 46;
  const padR = 20;
  const padTop = 18;
  const padBottom = 28;
  const plotW = Math.max(cardW - padL - padR, 180);
  const plotH = chartH - padTop - padBottom;
  const baseY = padTop + plotH;

  const maxVal = useMemo(() => {
    const highestVal = Math.max(
      0,
      ...chartPoints.map((p) => Math.max(p.balance, p.high)),
      minReserve ?? 0,
    );
    if (highestVal <= 0) return 1;
    const magnitude = Math.pow(10, Math.floor(Math.log10(highestVal)));
    const step = magnitude / 4;
    return Math.ceil(highestVal / step) * step;
  }, [chartPoints, minReserve]);

  const getY = (val: number) =>
    Math.min(padTop + (1 - Math.max(0, Math.min(val / maxVal, 1))) * plotH, baseY);
  const getX = (index: number) =>
    padL + (index / Math.max(chartPoints.length - 1, 1)) * plotW;

  const { linePath, rangePath } = useMemo(() => {
    if (chartPoints.length < 2) return { linePath: '', rangePath: '' };
    const pts = chartPoints.map((pt, idx) => ({
      x: getX(idx),
      y: getY(pt.balance),
      yLow: getY(pt.low),
      yHigh: getY(pt.high),
    }));

    let path = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const dx = p2.x - p1.x;
      path += ` C ${(p1.x + dx * 0.35).toFixed(1)} ${p1.y.toFixed(1)}, ${(p2.x - dx * 0.35).toFixed(1)} ${p2.y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    }

    const lastPt = pts[pts.length - 1];
    let upperPath = `M ${pts[0].x.toFixed(1)} ${pts[0].yHigh.toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const dx = p2.x - p1.x;
      upperPath += ` C ${(p1.x + dx * 0.35).toFixed(1)} ${p1.yHigh.toFixed(1)}, ${(p2.x - dx * 0.35).toFixed(1)} ${p2.yHigh.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.yHigh.toFixed(1)}`;
    }

    let lowerPath = `L ${lastPt.x.toFixed(1)} ${lastPt.yLow.toFixed(1)}`;
    for (let i = pts.length - 1; i > 0; i--) {
      const p1 = pts[i];
      const p2 = pts[i - 1];
      const dx = p2.x - p1.x;
      lowerPath += ` C ${(p1.x + dx * 0.35).toFixed(1)} ${p1.yLow.toFixed(1)}, ${(p2.x - dx * 0.35).toFixed(1)} ${p2.yLow.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.yLow.toFixed(1)}`;
    }

    return { linePath: path, rangePath: `${upperPath} ${lowerPath} Z` };
  }, [chartPoints, plotW, plotH, maxVal]);

  const breakdownRows: MonthlyBreakdownData[] = useMemo(() => {
    if (!forecastData?.periods) return [];
    return forecastData.periods.map((p) => ({
      month: p.period_label,
      openingBalance: p.opening_balance,
      income: p.income,
      expenses: p.essential_expenses + p.discretionary_spending,
      debtPayments: p.mandatory_debt,
      closingBalance: p.closing_balance,
      isTrough: p.reserve_violated || p.closing_balance === forecastData.minimum_balance,
    }));
  }, [forecastData]);

  // Merge backend obligations + registered loans sorted by due date
  const mergedObligations = useMemo(() => {
    const apiItems = (obligationsQuery.data?.obligations ?? []).map((ob) => ({
      item: {
        id: ob.id,
        name: ob.name,
        dueDate: ob.due_date,
        amount: ob.amount,
        type: (ob.type as ObligationItem['type']) || 'emi',
        recurrence: ob.recurrence,
      } satisfies ObligationItem,
      sortKey: ob.due_date_iso || ob.due_date || '9999-12-31',
    }));

    const loanItems = (loansQuery.data ?? []).map((loan) => {
      const due = computeNextDueDate(loan.dueDay);
      return {
        item: {
          id: `loan-ob-${loan.id}`,
          name: `${loan.name} (${loan.lender})`,
          dueDate: due.display,
          amount: loan.emi,
          type: loan.type === 'credit_card' ? 'credit_card' : 'emi',
          recurrence: 'Monthly · Registered loan',
        } satisfies ObligationItem,
        sortKey: due.iso,
      };
    });

    return [...apiItems, ...loanItems]
      .sort((a, b) => a.sortKey.localeCompare(b.sortKey))
      .map((entry) => entry.item);
  }, [obligationsQuery.data?.obligations, loansQuery.data]);

  const activePoint = selectedPointIndex != null ? chartPoints[selectedPointIndex] : null;

  const handleSaveSettings = async () => {
    setSettingsFeedback(null);
    const parsedReserve = parseFloat(minReserveStr.replace(/[^0-9.]/g, ''));
    try {
      await saveSettingsMutation.mutateAsync({
        horizon_months: horizonMonths,
        minimum_reserve: Number.isFinite(parsedReserve) ? parsedReserve : 0,
        include_income: includeIncome,
        include_essential: includeEssential,
        include_discretionary: includeDiscretionary,
        include_debt: includeDebt,
        include_obligations: includeObligations,
      });
      setSettingsFeedback('Preferences updated');
    } catch {
      setSettingsFeedback('Could not save preferences');
    }
  };

  return (
    <View style={styles.container}>
      {/* No Bank Connected Notice */}
      {!aaState.accounts_loading && !hasConnectedAccounts ? (
        <View style={styles.limitedBanner}>
          <View style={styles.limitedIconWrap}>
            <AlertCircle size={18} color={COLORS.warning} />
          </View>
          <View style={styles.limitedTextCol}>
            <Typography variant="caption" color={COLORS.primary}>
              Financial insights are limited
            </Typography>
            <Typography variant="navigation" color={COLORS.textSecondary}>
              Connect your bank account to automate cash-flow projections.
            </Typography>
          </View>
          <TouchableOpacity
            style={styles.connectPill}
            onPress={() => router.push('/connect')}
            activeOpacity={0.8}
          >
            <Typography variant="navigation" color={COLORS.white}>
              Connect
            </Typography>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Horizon Chips */}
      <View style={styles.chipRow}>
        {HORIZONS.map((opt) => (
          <AppChip
            key={opt.key}
            label={opt.label}
            active={horizonMonths === opt.key}
            onPress={() => {
              setSelectedPointIndex(null);
              setHorizonMonths(opt.key);
            }}
          />
        ))}
      </View>

      {forecastQuery.isLoading ? (
        <PlanCardSkeleton count={3} />
      ) : forecastQuery.isError ? (
        <PlanInlineError
          title="Forecast unavailable"
          message="We couldn't load your cash flow forecast. Check your connection and try again."
          onRetry={() => void forecastQuery.refetch()}
        />
      ) : !forecastData ? (
        <PlanInlineError
          title="No forecast yet"
          message="Add transactions or connect an account to build your projection."
          onRetry={() => void forecastQuery.refetch()}
        />
      ) : (
        <>
          {/* Low data banner (<30 days / insufficient history) */}
          {isLowData ? (
            <View style={styles.lowDataCard}>
              <View style={styles.lowDataBadge}>
                <Typography variant="navigation" color={COLORS.primary}>
                  Low data
                </Typography>
              </View>
              <View style={styles.limitedTextCol}>
                <Typography variant="bodyBold" color={COLORS.primary}>
                  Learning your patterns
                </Typography>
                <Typography variant="caption" color={COLORS.textSecondary}>
                  With under 30 days of history, likely and worst-case ranges are still calibrating.
                </Typography>
              </View>
            </View>
          ) : null}

          <ForecastSummaryCard
            message={
              lowestBalance != null && minReserve != null
                ? lowestBalance >= minReserve
                  ? 'Likely cash stays above your Safety Buffer.'
                  : 'Worst case or likely cash falls below your Safety Buffer in an upcoming month.'
                : 'Not enough transaction history to assess your Safety Buffer.'
            }
          />

          {/* Lowest Projected Balance & Safety Buffer */}
          <View style={styles.twoMetricsCard}>
            <View style={styles.metricCol}>
              <Typography variant="navigation" color={COLORS.textSecondary}>
                Lowest Projected
              </Typography>
              <Typography variant="cardHeading" color={COLORS.primary}>
                {lowestBalance != null ? formatINR(lowestBalance) : '—'}
              </Typography>
              <Typography variant="navigation" color={COLORS.textSecondary}>
                {troughPeriod ? `In ${troughPeriod.period_label}` : 'No projection'}
              </Typography>
            </View>
            <View style={styles.metricDivider} />
            <View style={styles.metricCol}>
              <Typography variant="navigation" color={COLORS.textSecondary}>
                Safety Buffer
              </Typography>
              <Typography variant="cardHeading" color={COLORS.primary}>
                {minReserve != null ? formatINR(minReserve) : '—'}
              </Typography>
              <Typography variant="navigation" color={COLORS.textSecondary}>
                {lowestBalance != null && minReserve != null
                  ? `Headroom ${lowestBalance - minReserve < 0 ? '−' : ''}${formatINR(lowestBalance - minReserve)}`
                  : 'Target reserve'}
              </Typography>
            </View>
          </View>

          {/* Balance Curve + Likely Range Band + Reserve Line */}
          <View style={styles.card}>
            <View style={styles.cardTitleRow}>
              <Typography variant="cardHeading" color={COLORS.primary}>
                Projected Cash Balance
              </Typography>
              {isLowData ? (
                <View style={styles.lowDataBadge}>
                  <Typography variant="navigation" color={COLORS.primary}>
                    Learning
                  </Typography>
                </View>
              ) : null}
            </View>

            {chartPoints.length < 2 ? (
              <Typography variant="caption" color={COLORS.textSecondary}>
                No forecast periods returned for this horizon.
              </Typography>
            ) : (
              <>
                <Svg height={chartH} width={cardW - 32}>
                  <Defs>
                    <LinearGradient id="planRangeGrad" x1="0" y1="0" x2="0" y2="1">
                      <Stop offset="0" stopColor={COLORS.gold} stopOpacity="0.18" />
                      <Stop offset="1" stopColor={COLORS.gold} stopOpacity="0.03" />
                    </LinearGradient>
                  </Defs>

                  {[maxVal, Math.round(maxVal * 0.67), Math.round(maxVal * 0.33), 0].map(
                    (val, idx) => {
                      const y = getY(val);
                      const label =
                        val >= 100000
                          ? `₹${(val / 100000).toFixed(1).replace('.0', '')}L`
                          : val >= 1000
                            ? `₹${Math.round(val / 1000)}K`
                            : '₹0';
                      return (
                        <G key={`y-${idx}`}>
                          <Line
                            x1={padL}
                            y1={y}
                            x2={cardW - 32 - padR}
                            y2={y}
                            stroke="#F0F0EE"
                            strokeWidth={1}
                          />
                          <SvgText
                            x={padL - 8}
                            y={y + 4}
                            fill={COLORS.textSecondary}
                            fontSize={10}
                            fontFamily={FONTS.body}
                            textAnchor="end"
                          >
                            {label}
                          </SvgText>
                        </G>
                      );
                    },
                  )}

                  {minReserve != null ? (
                    <Line
                      x1={padL}
                      y1={getY(minReserve)}
                      x2={cardW - 32 - padR}
                      y2={getY(minReserve)}
                      stroke={COLORS.gold}
                      strokeDasharray="4 4"
                      strokeWidth={1.5}
                    />
                  ) : null}

                  {!isLowData && rangePath ? (
                    <Path d={rangePath} fill="url(#planRangeGrad)" />
                  ) : null}

                  {linePath ? (
                    <Path
                      d={linePath}
                      fill="none"
                      stroke={COLORS.primary}
                      strokeWidth={2.5}
                      strokeLinecap="round"
                    />
                  ) : null}

                  {chartPoints.map((pt, idx) => {
                    const cx = getX(idx);
                    const cy = getY(pt.balance);
                    const isSelected = selectedPointIndex === idx;
                    return (
                      <G key={`pt-${idx}`}>
                        <Circle
                          cx={cx}
                          cy={cy}
                          r={isSelected ? 6 : 4}
                          fill={isSelected ? COLORS.gold : COLORS.primary}
                          stroke={COLORS.white}
                          strokeWidth={2}
                          onPress={() => setSelectedPointIndex(idx)}
                        />
                        <SvgText
                          x={cx}
                          y={baseY + 16}
                          fill={COLORS.textSecondary}
                          fontSize={10}
                          fontFamily={FONTS.body}
                          textAnchor="middle"
                        >
                          {pt.label}
                        </SvgText>
                      </G>
                    );
                  })}
                </Svg>

                {activePoint ? (
                  <View style={styles.tooltipBox}>
                    <Typography variant="caption" color={COLORS.primary}>
                      {activePoint.label}: Likely {formatINR(activePoint.balance)}
                    </Typography>
                    {!isLowData ? (
                      <Typography variant="navigation" color={COLORS.textSecondary}>
                        Worst case to best case: {formatINR(Math.round(activePoint.low))} –{' '}
                        {formatINR(Math.round(activePoint.high))}
                      </Typography>
                    ) : null}
                  </View>
                ) : null}

                <View style={styles.legendRow}>
                  <View style={styles.legendItem}>
                    <View style={[styles.legendDot, { backgroundColor: COLORS.primary }]} />
                    <Typography variant="navigation" color={COLORS.textSecondary}>
                      Likely cash
                    </Typography>
                  </View>
                  {!isLowData ? (
                    <View style={styles.legendItem}>
                      <View style={[styles.legendDot, { backgroundColor: '#EADBB4' }]} />
                      <Typography variant="navigation" color={COLORS.textSecondary}>
                        Likely range
                      </Typography>
                    </View>
                  ) : null}
                  <View style={styles.legendItem}>
                    <View style={[styles.legendDash, { borderColor: COLORS.gold }]} />
                    <Typography variant="navigation" color={COLORS.textSecondary}>
                      Safety buffer
                    </Typography>
                  </View>
                </View>
              </>
            )}
          </View>

          {/* Monthly Income / Spending / Surplus */}
          <View style={styles.summaryMetricsCard}>
            <View style={styles.summaryCol}>
              <View style={styles.summaryLabelRow}>
                <ArrowUp size={14} color={COLORS.primary} />
                <Typography variant="navigation" color={COLORS.textSecondary}>
                  Income
                </Typography>
              </View>
              <Typography variant="caption" color={COLORS.primary}>
                {expectedIncome != null ? formatINR(expectedIncome) : '—'}
              </Typography>
            </View>
            <View style={styles.summaryDivider} />
            <View style={styles.summaryCol}>
              <View style={styles.summaryLabelRow}>
                <ArrowDown size={14} color={COLORS.primary} />
                <Typography variant="navigation" color={COLORS.textSecondary}>
                  Outflows
                </Typography>
              </View>
              <Typography variant="caption" color={COLORS.primary}>
                {expectedExpenses != null ? formatINR(expectedExpenses) : '—'}
              </Typography>
            </View>
            <View style={styles.summaryDivider} />
            <View style={styles.summaryCol}>
              <View style={styles.summaryLabelRow}>
                <BarChart3 size={14} color={COLORS.gold} />
                <Typography variant="navigation" color={COLORS.textSecondary}>
                  Monthly Surplus
                </Typography>
              </View>
              <Typography variant="caption" color={COLORS.primary}>
                {projectedSurplus != null
                  ? `${projectedSurplus < 0 ? '−' : ''}${formatINR(projectedSurplus)}`
                  : '—'}
              </Typography>
            </View>
          </View>

          {/* Expandable Monthly Breakdown */}
          <View style={styles.card}>
            <TouchableOpacity
              style={styles.collapseHeader}
              onPress={() => {
                LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                setBreakdownExpanded((prev) => !prev);
              }}
              activeOpacity={0.75}
            >
              <Typography variant="cardHeading" color={COLORS.primary}>
                Monthly Breakdown ({breakdownRows.length})
              </Typography>
              {breakdownExpanded ? (
                <ChevronUp size={18} color={COLORS.primary} />
              ) : (
                <ChevronDown size={18} color={COLORS.primary} />
              )}
            </TouchableOpacity>

            {breakdownExpanded ? (
              breakdownRows.length === 0 ? (
                <Typography variant="caption" color={COLORS.textSecondary}>
                  No monthly breakdown periods available.
                </Typography>
              ) : (
                <View style={styles.breakdownList}>
                  {breakdownRows.map((m, idx) => (
                    <MonthlyBreakdownCard
                      key={`${m.month}-${idx}`}
                      data={m}
                      initiallyExpanded={idx === 0}
                    />
                  ))}
                </View>
              )
            ) : null}
          </View>

          {/* Upcoming Obligations (backend + registered loans merged by due date) */}
          <View style={styles.card}>
            <Typography variant="cardHeading" color={COLORS.primary}>
              Upcoming Obligations ({mergedObligations.length})
            </Typography>
            {obligationsQuery.isLoading ? (
              <Typography variant="caption" color={COLORS.textSecondary}>
                Loading upcoming obligations…
              </Typography>
            ) : mergedObligations.length === 0 ? (
              <Typography variant="caption" color={COLORS.textSecondary}>
                No recurring bills or registered loan EMIs yet.
              </Typography>
            ) : (
              <View>
                {mergedObligations.map((item) => (
                  <ObligationRow key={item.id} item={item} />
                ))}
              </View>
            )}
          </View>

          {/* Collapsible Forecast Settings */}
          <View style={styles.card}>
            <TouchableOpacity
              style={styles.collapseHeader}
              onPress={() => {
                LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                setSettingsExpanded((prev) => !prev);
              }}
              activeOpacity={0.75}
            >
              <View style={styles.settingsTitleRow}>
                <Settings size={18} color={COLORS.gold} />
                <Typography variant="cardHeading" color={COLORS.primary}>
                  Forecast Settings
                </Typography>
              </View>
              {settingsExpanded ? (
                <ChevronUp size={18} color={COLORS.primary} />
              ) : (
                <ChevronDown size={18} color={COLORS.primary} />
              )}
            </TouchableOpacity>

            {settingsExpanded ? (
              <View style={styles.settingsBody}>
                <View style={styles.fieldGroup}>
                  <Typography variant="caption" color={COLORS.textSecondary}>
                    Safety Buffer (₹)
                  </Typography>
                  <TextInput
                    style={styles.input}
                    keyboardType="numeric"
                    value={minReserveStr}
                    onChangeText={setMinReserveStr}
                    placeholder="Enter reserve amount"
                    placeholderTextColor={COLORS.textSecondary}
                  />
                </View>

                {[
                  { label: 'Monthly Income', value: includeIncome, set: setIncludeIncome },
                  { label: 'Essential Expenses', value: includeEssential, set: setIncludeEssential },
                  {
                    label: 'Discretionary Spending',
                    value: includeDiscretionary,
                    set: setIncludeDiscretionary,
                  },
                  { label: 'Debt Payments (EMI)', value: includeDebt, set: setIncludeDebt },
                  {
                    label: 'Upcoming Obligations',
                    value: includeObligations,
                    set: setIncludeObligations,
                  },
                ].map((row) => (
                  <View key={row.label} style={styles.toggleRow}>
                    <Typography variant="secondary" color={COLORS.primary}>
                      {row.label}
                    </Typography>
                    <Switch
                      value={row.value}
                      onValueChange={row.set}
                      trackColor={{ false: '#E2E8F0', true: COLORS.primary }}
                      thumbColor={row.value ? COLORS.gold : COLORS.white}
                    />
                  </View>
                ))}

                {settingsFeedback ? (
                  <Typography variant="navigation" color={COLORS.textSecondary}>
                    {settingsFeedback}
                  </Typography>
                ) : null}

                <TouchableOpacity
                  style={styles.saveBtn}
                  onPress={() => void handleSaveSettings()}
                  disabled={saveSettingsMutation.isPending}
                  activeOpacity={0.85}
                >
                  <Typography variant="caption" color={COLORS.white}>
                    {saveSettingsMutation.isPending ? 'Saving…' : 'Save Preferences'}
                  </Typography>
                </TouchableOpacity>
              </View>
            ) : null}
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: SPACING.base,
  },
  limitedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF3C7',
    borderRadius: SIZES.cardRadius,
    borderWidth: 1,
    borderColor: '#FDE68A',
    padding: SPACING.md,
    gap: SPACING.md,
  },
  limitedIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  limitedTextCol: {
    flex: 1,
    gap: 2,
  },
  connectPill: {
    backgroundColor: COLORS.primary,
    borderRadius: SIZES.smallRadius,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 2,
  },
  chipRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    flexWrap: 'wrap',
  },
  lowDataCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.md,
    backgroundColor: '#FAF5E8',
    borderRadius: SIZES.cardRadius,
    borderWidth: 1,
    borderColor: '#EBDCB4',
    padding: SPACING.base,
  },
  lowDataBadge: {
    backgroundColor: COLORS.gold,
    borderRadius: SIZES.smallRadius,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 2,
  },
  twoMetricsCard: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderRadius: SIZES.cardRadius,
    padding: SPACING.base,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOWS.soft,
  },
  metricCol: {
    flex: 1,
    gap: 2,
  },
  metricDivider: {
    width: 1,
    backgroundColor: COLORS.border,
    marginHorizontal: SPACING.md,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: SIZES.cardRadius,
    padding: SPACING.base,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: SPACING.md,
    ...SHADOWS.soft,
  },
  cardTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  tooltipBox: {
    backgroundColor: '#FCFAF4',
    padding: SPACING.sm,
    borderRadius: SIZES.smallRadius,
    borderWidth: 1,
    borderColor: '#EFE5CC',
    gap: 2,
  },
  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs + 2,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  legendDash: {
    width: 12,
    height: 0,
    borderTopWidth: 2,
    borderStyle: 'dashed',
  },
  summaryMetricsCard: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderRadius: SIZES.cardRadius,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOWS.soft,
  },
  summaryCol: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
  },
  summaryDivider: {
    width: 1,
    backgroundColor: COLORS.border,
    marginHorizontal: SPACING.xs,
  },
  summaryLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  collapseHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  settingsTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  breakdownList: {
    gap: SPACING.xs,
  },
  settingsBody: {
    gap: SPACING.md,
    paddingTop: SPACING.xs,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  fieldGroup: {
    gap: SPACING.xs,
  },
  input: {
    fontFamily: FONTS.bodyBold,
    fontSize: 16,
    color: COLORS.primary,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: SIZES.smallRadius,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
  },
  toggleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: SPACING.xs,
  },
  saveBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: SIZES.smallRadius,
    paddingVertical: SPACING.md,
    alignItems: 'center',
  },
});

