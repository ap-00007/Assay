import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Dimensions,
  Modal,
  ScrollView,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Svg, { G, Line, Rect, Text as SvgText } from 'react-native-svg';
import { Typography } from '../Typography';
import { COLORS, FONTS, SIZES, SPACING } from '../../constants/theme';
import { Loan } from '../../types/plan';
import { buildAmortization, compareScenarios, roundMoney } from '../../utils/loanMath';
import { formatINR } from '../../services/finance';
import { formatINRPrecise } from './PlanSkeleton';
import { ChevronDown, ChevronUp, X } from 'lucide-react-native';

interface LoanCalculatorModalProps {
  visible: boolean;
  initialLoan?: Loan | null;
  onClose: () => void;
}

function parseNum(raw: string): number {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  if (!cleaned) return 0;
  const v = parseFloat(cleaned);
  return Number.isFinite(v) ? v : 0;
}

export function LoanCalculatorModal({
  visible,
  initialLoan,
  onClose,
}: LoanCalculatorModalProps) {
  const [principalStr, setPrincipalStr] = useState('');
  const [rateStr, setRateStr] = useState('');
  const [tenureUnit, setTenureUnit] = useState<'months' | 'years'>('months');
  const [tenureStr, setTenureStr] = useState('');

  const [extraMonthlyStr, setExtraMonthlyStr] = useState('');
  const [prepayAmountStr, setPrepayAmountStr] = useState('');
  const [prepayMonthStr, setPrepayMonthStr] = useState('');
  const [newRateStr, setNewRateStr] = useState('');
  const [rateChangeMonthStr, setRateChangeMonthStr] = useState('');

  const [tableExpanded, setTableExpanded] = useState(false);
  const [calcError, setCalcError] = useState<string | null>(null);
  const scrollRef = useRef<any>(null);
  const resultsYRef = useRef<number>(0);

  useEffect(() => {
    if (!visible) return;
    setTableExpanded(false);
    if (initialLoan) {
      setPrincipalStr(String(Math.round(initialLoan.outstandingPrincipal)));
      setRateStr(String(initialLoan.annualRatePct));
      setTenureUnit('months');
      setTenureStr(String(initialLoan.remainingMonths));
    } else {
      setPrincipalStr('');
      setRateStr('');
      setTenureUnit('months');
      setTenureStr('');
    }
    setExtraMonthlyStr('');
    setPrepayAmountStr('');
    setPrepayMonthStr('');
    setNewRateStr('');
    setRateChangeMonthStr('');
  }, [visible, initialLoan]);

  const principal = parseNum(principalStr);
  const annualRate = Math.min(60, Math.max(0, parseNum(rateStr)));
  const rawTenure = parseNum(tenureStr);
  const months = Math.round(tenureUnit === 'years' ? rawTenure * 12 : rawTenure);

  const extraMonthly = parseNum(extraMonthlyStr);
  const prepayAmount = parseNum(prepayAmountStr);
  const prepayMonth = Math.round(parseNum(prepayMonthStr));
  const rateChangeMonth = Math.round(parseNum(rateChangeMonthStr));
  const newRate = parseNum(newRateStr);

  const hasExtras =
    extraMonthly > 0 ||
    (prepayAmount > 0 && prepayMonth > 0) ||
    (newRateStr.trim() !== '' && rateChangeMonth > 0);

  const comparison = useMemo(() => {
    const base = buildAmortization(principal, annualRate, months);
    const scenario = buildAmortization(principal, annualRate, months, {
      extraMonthly: extraMonthly > 0 ? extraMonthly : undefined,
      prepayment:
        prepayAmount > 0 && prepayMonth > 0
          ? { month: prepayMonth, amount: prepayAmount }
          : undefined,
      rateChange:
        newRateStr.trim() !== '' && rateChangeMonth > 0
          ? { month: rateChangeMonth, newRatePct: Math.min(60, Math.max(0, newRate)) }
          : undefined,
    });
    return compareScenarios(base, scenario);
  }, [
    principal,
    annualRate,
    months,
    extraMonthly,
    prepayAmount,
    prepayMonth,
    newRateStr,
    rateChangeMonth,
    newRate,
  ]);

  // Aggregate principal vs interest by year (or bucket) for compact stacked bar chart
  const chartBuckets = useMemo(() => {
    const rows = comparison.scenario.rows;
    if (rows.length === 0) return [];
    const step = rows.length <= 12 ? 1 : Math.ceil(rows.length / 8);
    const buckets: Array<{ label: string; principal: number; interest: number }> = [];
    for (let i = 0; i < rows.length; i += step) {
      const slice = rows.slice(i, i + step);
      const pSum = slice.reduce(
        (sum, r) => sum + r.principal + r.extraPayment + r.prepayment,
        0,
      );
      const iSum = slice.reduce((sum, r) => sum + r.interest, 0);
      const startM = slice[0].month;
      const endM = slice[slice.length - 1].month;
      buckets.push({
        label: startM === endM ? `M${startM}` : `M${startM}-${endM}`,
        principal: pSum,
        interest: iSum,
      });
    }
    return buckets;
  }, [comparison.scenario.rows]);

  const chartMax = useMemo(
    () =>
      Math.max(
        1,
        ...chartBuckets.map((b) => b.principal + b.interest),
      ),
    [chartBuckets],
  );

  const screenWidth = Dimensions.get('window').width;
  const chartW = Math.max(240, screenWidth - SPACING.lg * 4);
  const chartH = 150;
  const plotH = 105;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.headerRow}>
            <View style={styles.headerText}>
              <Typography variant="h3" color={COLORS.primary}>
                {initialLoan ? `Analyse: ${initialLoan.name}` : 'Loan Calculator'}
              </Typography>
              <Typography variant="caption" color={COLORS.textSecondary}>
                Explore repayments, prepayments, and interest savings
              </Typography>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn} activeOpacity={0.7}>
              <X size={20} color={COLORS.primary} />
            </TouchableOpacity>
          </View>

          <ScrollView
            ref={scrollRef}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.scrollBody}
          >
            {/* Core Inputs */}
            <View style={styles.sectionCard}>
              <Typography variant="bodyBold" color={COLORS.primary}>
                Loan Terms
              </Typography>
              <View style={styles.twoColRow}>
                <View style={styles.col}>
                  <Typography variant="caption" color={COLORS.textSecondary}>
                    Principal (₹)
                  </Typography>
                  <TextInput
                    style={styles.input}
                    keyboardType="numeric"
                    value={principalStr}
                    onChangeText={setPrincipalStr}
                    placeholder="Enter principal"
                    placeholderTextColor={COLORS.textSecondary}
                  />
                </View>
                <View style={styles.col}>
                  <Typography variant="caption" color={COLORS.textSecondary}>
                    Annual Rate (%)
                  </Typography>
                  <TextInput
                    style={styles.input}
                    keyboardType="decimal-pad"
                    value={rateStr}
                    onChangeText={setRateStr}
                    placeholder="0 – 60"
                    placeholderTextColor={COLORS.textSecondary}
                  />
                </View>
              </View>

              <View style={styles.tenureRow}>
                <View style={styles.col}>
                  <Typography variant="caption" color={COLORS.textSecondary}>
                    Tenure ({tenureUnit === 'months' ? 'Months' : 'Years'})
                  </Typography>
                  <TextInput
                    style={styles.input}
                    keyboardType="decimal-pad"
                    value={tenureStr}
                    onChangeText={setTenureStr}
                    placeholder={tenureUnit === 'months' ? 'Months' : 'Years'}
                    placeholderTextColor={COLORS.textSecondary}
                  />
                </View>
                <View style={styles.unitToggleWrap}>
                  <TouchableOpacity
                    style={[
                      styles.unitBtn,
                      tenureUnit === 'months' && styles.unitBtnActive,
                    ]}
                    onPress={() => {
                      if (tenureUnit === 'years' && rawTenure > 0) {
                        setTenureStr(String(Math.round(rawTenure * 12)));
                      }
                      setTenureUnit('months');
                    }}
                  >
                    <Typography
                      variant="navigation"
                      color={tenureUnit === 'months' ? COLORS.white : COLORS.primary}
                    >
                      Mo
                    </Typography>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.unitBtn,
                      tenureUnit === 'years' && styles.unitBtnActive,
                    ]}
                    onPress={() => {
                      if (tenureUnit === 'months' && rawTenure > 0) {
                        setTenureStr(String(Math.round((rawTenure / 12) * 10) / 10));
                      }
                      setTenureUnit('years');
                    }}
                  >
                    <Typography
                      variant="navigation"
                      color={tenureUnit === 'years' ? COLORS.white : COLORS.primary}
                    >
                      Yr
                    </Typography>
                  </TouchableOpacity>
                </View>
              </View>
            </View>

            {/* Optional Extra / Prepayment / Rate Change */}
            <View style={styles.sectionCard}>
              <Typography variant="bodyBold" color={COLORS.primary}>
                Extra Payments & Rate Changes (Optional)
              </Typography>

              <View style={styles.fieldGroup}>
                <Typography variant="caption" color={COLORS.textSecondary}>
                  Extra Monthly Payment (₹)
                </Typography>
                <TextInput
                  style={styles.input}
                  keyboardType="numeric"
                  value={extraMonthlyStr}
                  onChangeText={setExtraMonthlyStr}
                  placeholder="Optional"
                  placeholderTextColor={COLORS.textSecondary}
                />
              </View>

              <View style={styles.twoColRow}>
                <View style={styles.col}>
                  <Typography variant="caption" color={COLORS.textSecondary}>
                    One-time Prepayment (₹)
                  </Typography>
                  <TextInput
                    style={styles.input}
                    keyboardType="numeric"
                    value={prepayAmountStr}
                    onChangeText={setPrepayAmountStr}
                    placeholder="Amount"
                    placeholderTextColor={COLORS.textSecondary}
                  />
                </View>
                <View style={styles.col}>
                  <Typography variant="caption" color={COLORS.textSecondary}>
                    At Month #
                  </Typography>
                  <TextInput
                    style={styles.input}
                    keyboardType="number-pad"
                    value={prepayMonthStr}
                    onChangeText={setPrepayMonthStr}
                    placeholder="Month"
                    placeholderTextColor={COLORS.textSecondary}
                  />
                </View>
              </View>

              <View style={styles.twoColRow}>
                <View style={styles.col}>
                  <Typography variant="caption" color={COLORS.textSecondary}>
                    New Annual Rate (%)
                  </Typography>
                  <TextInput
                    style={styles.input}
                    keyboardType="decimal-pad"
                    value={newRateStr}
                    onChangeText={setNewRateStr}
                    placeholder="Optional"
                    placeholderTextColor={COLORS.textSecondary}
                  />
                </View>
                <View style={styles.col}>
                  <Typography variant="caption" color={COLORS.textSecondary}>
                    From Month #
                  </Typography>
                  <TextInput
                    style={styles.input}
                    keyboardType="number-pad"
                    value={rateChangeMonthStr}
                    onChangeText={setRateChangeMonthStr}
                    placeholder="Month"
                    placeholderTextColor={COLORS.textSecondary}
                  />
                </View>
              </View>
            </View>

            {calcError ? (
              <Typography variant="caption" color={COLORS.error} style={{ paddingHorizontal: 4 }}>
                {calcError}
              </Typography>
            ) : null}

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TouchableOpacity
                style={styles.calcBtn}
                activeOpacity={0.85}
                onPress={() => {
                  if (principal <= 0 || months <= 0) {
                    setCalcError('Enter a valid Principal (> 0) and Tenure (> 0).');
                    return;
                  }
                  setCalcError(null);
                  scrollRef.current?.scrollTo({
                    y: Math.max(0, resultsYRef.current - 12),
                    animated: true,
                  });
                }}
              >
                <Typography variant="bodyBold" color={COLORS.white}>
                  Calculate Repayment
                </Typography>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.resetBtn}
                activeOpacity={0.8}
                onPress={() => {
                  setCalcError(null);
                  setExtraMonthlyStr('');
                  setPrepayAmountStr('');
                  setPrepayMonthStr('');
                  setNewRateStr('');
                  setRateChangeMonthStr('');
                }}
              >
                <Typography variant="bodyBold" color={COLORS.primary}>
                  Reset
                </Typography>
              </TouchableOpacity>
            </View>

            {/* Live Outputs */}
            {comparison.base.months > 0 ? (
              <View
                style={{ gap: SPACING.md }}
                onLayout={(e) => {
                  resultsYRef.current = e.nativeEvent.layout.y;
                }}
              >
                <View style={styles.heroResultCard}>
                  <Typography variant="caption" color="#9CA3AF">
                    Monthly EMI
                  </Typography>
                  <Typography variant="h2" color={COLORS.white}>
                    {formatINRPrecise(roundMoney(comparison.base.initialEmi), 2)}
                  </Typography>
                  <View style={styles.heroStatsRow}>
                    <View style={styles.heroStatItem}>
                      <Typography variant="navigation" color="#9CA3AF">
                        Total Interest
                      </Typography>
                      <Typography variant="bodyBold" color={COLORS.white}>
                        {formatINR(roundMoney(comparison.base.totalInterest))}
                      </Typography>
                    </View>
                    <View style={styles.heroStatItem}>
                      <Typography variant="navigation" color="#9CA3AF">
                        Total Payable
                      </Typography>
                      <Typography variant="bodyBold" color={COLORS.white}>
                        {formatINR(roundMoney(comparison.base.totalPayable))}
                      </Typography>
                    </View>
                    <View style={styles.heroStatItem}>
                      <Typography variant="navigation" color="#9CA3AF">
                        Payoff Date
                      </Typography>
                      <Typography variant="bodyBold" color={COLORS.gold}>
                        {comparison.base.payoffDateIso}
                      </Typography>
                    </View>
                  </View>
                </View>

                {/* Side-by-side Current vs Scenario */}
                <View style={styles.sectionCard}>
                  <Typography variant="bodyBold" color={COLORS.primary}>
                    Current vs Scenario
                  </Typography>
                  {hasExtras ? (
                    <View style={styles.savingsBanner}>
                      <Typography variant="caption" color={COLORS.primary}>
                        Saves {comparison.monthsSaved} months &{' '}
                        {formatINR(roundMoney(Math.max(0, comparison.interestSaved)))} in interest
                      </Typography>
                    </View>
                  ) : null}
                  <View style={styles.compareRow}>
                    <View style={styles.compareCol}>
                      <Typography variant="navigation" color={COLORS.textSecondary}>
                        Current Plan
                      </Typography>
                      <Typography variant="bodyBold" color={COLORS.primary}>
                        {comparison.base.months} mo
                      </Typography>
                      <Typography variant="caption" color={COLORS.textSecondary}>
                        Interest: {formatINR(roundMoney(comparison.base.totalInterest))}
                      </Typography>
                      <Typography variant="navigation" color={COLORS.textSecondary}>
                        Ends {comparison.base.payoffDateIso}
                      </Typography>
                    </View>
                    <View style={styles.compareDivider} />
                    <View style={styles.compareCol}>
                      <Typography variant="navigation" color={COLORS.gold}>
                        With Changes
                      </Typography>
                      <Typography variant="bodyBold" color={COLORS.primary}>
                        {comparison.scenario.months} mo
                      </Typography>
                      <Typography variant="caption" color={COLORS.textSecondary}>
                        Interest: {formatINR(roundMoney(comparison.scenario.totalInterest))}
                      </Typography>
                      <Typography variant="navigation" color={COLORS.textSecondary}>
                        Ends {comparison.scenario.payoffDateIso}
                      </Typography>
                    </View>
                  </View>
                </View>

                {/* Amortization Chart (Principal vs Interest over time) */}
                {chartBuckets.length > 0 ? (
                  <View style={styles.sectionCard}>
                    <Typography variant="bodyBold" color={COLORS.primary}>
                      Principal vs Interest Over Time
                    </Typography>
                    <View style={styles.legendRow}>
                      <View style={styles.legendItem}>
                        <View style={[styles.legendDot, { backgroundColor: COLORS.primary }]} />
                        <Typography variant="navigation" color={COLORS.textSecondary}>
                          Principal
                        </Typography>
                      </View>
                      <View style={styles.legendItem}>
                        <View style={[styles.legendDot, { backgroundColor: COLORS.gold }]} />
                        <Typography variant="navigation" color={COLORS.textSecondary}>
                          Interest
                        </Typography>
                      </View>
                    </View>

                    <Svg width={chartW} height={chartH}>
                      <Line
                        x1={8}
                        y1={plotH + 14}
                        x2={chartW - 8}
                        y2={plotH + 14}
                        stroke={COLORS.border}
                        strokeWidth={1}
                      />
                      {chartBuckets.map((bucket, idx) => {
                        const slotW = (chartW - 16) / chartBuckets.length;
                        const barW = Math.min(24, Math.max(8, slotW * 0.55));
                        const x = 8 + idx * slotW + (slotW - barW) / 2;
                        const pH = (bucket.principal / chartMax) * plotH;
                        const iH = (bucket.interest / chartMax) * plotH;
                        const pY = 14 + plotH - pH;
                        const iY = pY - iH;
                        return (
                          <G key={bucket.label}>
                            <Rect
                              x={x}
                              y={iY}
                              width={barW}
                              height={Math.max(0, iH)}
                              rx={2}
                              fill={COLORS.gold}
                            />
                            <Rect
                              x={x}
                              y={pY}
                              width={barW}
                              height={Math.max(0, pH)}
                              rx={2}
                              fill={COLORS.primary}
                            />
                            <SvgText
                              x={x + barW / 2}
                              y={chartH - 8}
                              fontSize={9}
                              fontFamily={FONTS.body}
                              fill={COLORS.textSecondary}
                              textAnchor="middle"
                            >
                              {bucket.label}
                            </SvgText>
                          </G>
                        );
                      })}
                    </Svg>
                  </View>
                ) : null}

                {/* Collapsible Month-by-Month Schedule */}
                <View style={styles.sectionCard}>
                  <TouchableOpacity
                    style={styles.tableToggle}
                    onPress={() => setTableExpanded((prev) => !prev)}
                    activeOpacity={0.75}
                  >
                    <Typography variant="bodyBold" color={COLORS.primary}>
                      Month-by-Month Schedule ({comparison.scenario.rows.length} mo)
                    </Typography>
                    {tableExpanded ? (
                      <ChevronUp size={18} color={COLORS.primary} />
                    ) : (
                      <ChevronDown size={18} color={COLORS.primary} />
                    )}
                  </TouchableOpacity>

                  {tableExpanded ? (
                    <View style={styles.tableList}>
                      <View style={[styles.tableRow, styles.tableHeader]}>
                        <Typography variant="navigation" color={COLORS.textSecondary} style={styles.colMo}>
                          Mo
                        </Typography>
                        <Typography variant="navigation" color={COLORS.textSecondary} style={styles.colAmt}>
                          Principal
                        </Typography>
                        <Typography variant="navigation" color={COLORS.textSecondary} style={styles.colAmt}>
                          Interest
                        </Typography>
                        <Typography variant="navigation" color={COLORS.textSecondary} style={styles.colAmt}>
                          Balance
                        </Typography>
                      </View>
                      {comparison.scenario.rows.map((row) => (
                        <View key={row.month} style={styles.tableRow}>
                          <Typography variant="navigation" color={COLORS.primary} style={styles.colMo}>
                            {row.month}
                          </Typography>
                          <Typography variant="navigation" color={COLORS.primary} style={styles.colAmt}>
                            {formatINRPrecise(
                              roundMoney(row.principal + row.extraPayment + row.prepayment),
                              0,
                            )}
                          </Typography>
                          <Typography variant="navigation" color={COLORS.textSecondary} style={styles.colAmt}>
                            {formatINRPrecise(roundMoney(row.interest), 0)}
                          </Typography>
                          <Typography variant="navigation" color={COLORS.primary} style={styles.colAmt}>
                            {formatINRPrecise(roundMoney(row.closingBalance), 0)}
                          </Typography>
                        </View>
                      ))}
                    </View>
                  ) : null}
                </View>
              </View>
            ) : (
              <View style={styles.sectionCard}>
                <Typography variant="caption" color={COLORS.textSecondary} align="center">
                  Enter principal, interest rate, and tenure to calculate EMI and payoff details.
                </Typography>
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(17, 24, 39, 0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: COLORS.background,
    borderTopLeftRadius: SIZES.heroRadius,
    borderTopRightRadius: SIZES.heroRadius,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.xl,
    maxHeight: '92%',
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: SPACING.md,
  },
  headerText: {
    flex: 1,
    paddingRight: SPACING.sm,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollBody: {
    gap: SPACING.md,
    paddingBottom: SPACING.xxl,
  },
  sectionCard: {
    backgroundColor: COLORS.surface,
    borderRadius: SIZES.cardRadius,
    padding: SPACING.base,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: SPACING.md,
  },
  twoColRow: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  tenureRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: SPACING.md,
  },
  col: {
    flex: 1,
    gap: SPACING.xs,
  },
  fieldGroup: {
    gap: SPACING.xs,
  },
  input: {
    fontFamily: FONTS.body,
    fontSize: 16,
    color: COLORS.primary,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: SIZES.smallRadius,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
  },
  unitToggleWrap: {
    flexDirection: 'row',
    backgroundColor: COLORS.background,
    borderRadius: SIZES.smallRadius,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 2,
  },
  unitBtn: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: SIZES.smallRadius - 2,
  },
  unitBtnActive: {
    backgroundColor: COLORS.primary,
  },
  calcBtn: {
    flex: 1,
    backgroundColor: COLORS.primary,
    borderRadius: SIZES.smallRadius,
    paddingVertical: SPACING.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetBtn: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: SIZES.smallRadius,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroResultCard: {
    backgroundColor: COLORS.primary,
    borderRadius: SIZES.heroRadius,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  heroStatsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: SPACING.sm,
    paddingTop: SPACING.md,
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
    gap: SPACING.sm,
  },
  heroStatItem: {
    flex: 1,
    gap: 2,
  },
  savingsBanner: {
    backgroundColor: '#FAF5E8',
    borderWidth: 1,
    borderColor: '#EBDCB4',
    borderRadius: SIZES.smallRadius,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  compareRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  compareCol: {
    flex: 1,
    gap: SPACING.xs,
  },
  compareDivider: {
    width: 1,
    backgroundColor: COLORS.border,
    marginHorizontal: SPACING.md,
  },
  legendRow: {
    flexDirection: 'row',
    gap: SPACING.base,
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
  tableToggle: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  tableList: {
    gap: SPACING.xs,
  },
  tableRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: SPACING.xs + 2,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  tableHeader: {
    borderBottomColor: COLORS.border,
  },
  colMo: {
    width: 36,
  },
  colAmt: {
    flex: 1,
    textAlign: 'right',
  },
});

