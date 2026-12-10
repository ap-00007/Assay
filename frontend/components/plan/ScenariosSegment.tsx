import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Typography } from '../Typography';
import { GlassSlider } from '../ui/GlassSlider';
import { COLORS, FONTS, SHADOWS, SIZES, SPACING } from '../../constants/theme';
import {
  AffordabilityResponse,
  checkAffordability,
  formatINR,
  runWhatIfSimulation,
  WhatIfAssumptions,
  WhatIfResponse,
} from '../../services/finance';
import {
  useCreateSavedScenarioMutation,
  useDeleteSavedScenarioMutation,
  useSavedScenariosQuery,
} from '../../services/queryClient';
import { SavedScenario } from '../../types/plan';
import { PlanCardSkeleton, PlanInlineError } from './PlanSkeleton';
import {
  AlertTriangle,
  Bookmark,
  Check,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react-native';

const DATE_PRESETS = [
  { label: 'Today', value: new Date().toISOString().slice(0, 10) },
  {
    label: 'In 3 days',
    value: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
  },
  {
    label: 'In 15 days',
    value: new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10),
  },
  {
    label: 'Next month',
    value: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
  },
];

export function ScenariosSegment() {
  // 1. Affordability state
  const [purchaseType, setPurchaseType] = useState<'onetime' | 'recurring'>('onetime');
  const [purchaseAmountStr, setPurchaseAmountStr] = useState('');
  const [selectedDateIdx, setSelectedDateIdx] = useState(0);
  const [affLoading, setAffLoading] = useState(false);
  const [affError, setAffError] = useState<string | null>(null);
  const [affResult, setAffResult] = useState<AffordabilityResponse | null>(null);
  const [affSheetVisible, setAffSheetVisible] = useState(false);

  // 2. What-If simulator sliders state
  const [simLoading, setSimLoading] = useState(true);
  const [simError, setSimError] = useState(false);
  const [simResult, setSimResult] = useState<WhatIfResponse | null>(null);
  const [monthlyIncome, setMonthlyIncome] = useState(0);
  const [monthlyExpenses, setMonthlyExpenses] = useState(0);
  const [monthlyDebt, setMonthlyDebt] = useState(0);
  const [oneTimeExpense, setOneTimeExpense] = useState(0);
  const [monthlySavings, setMonthlySavings] = useState(0);

  const [baselineIncome, setBaselineIncome] = useState(0);
  const [baselineExpenses, setBaselineExpenses] = useState(0);
  const [baselineDebt, setBaselineDebt] = useState(0);
  const [baselineSavings, setBaselineSavings] = useState(0);
  const seededRef = useRef(false);
  const editedRef = useRef(false);

  // 3. Save scenario state
  const [scenarioName, setScenarioName] = useState('');
  const savedScenariosQuery = useSavedScenariosQuery();
  const createScenario = useCreateSavedScenarioMutation();
  const deleteScenario = useDeleteSavedScenarioMutation();

  const defaultAssumptions: WhatIfAssumptions = useMemo(
    () => ({
      horizon_months: 6,
      discretionary_reduction_pct: 0,
      extra_debt_payment: 0,
      savings_contribution_delta: 0,
      income_change_pct: 0,
      essential_expense_shock: 0,
      minimum_reserve: null,
      savings_target: null,
    }),
    [],
  );

  const runSimulation = useCallback(async (assumptions: WhatIfAssumptions) => {
    try {
      const data = await runWhatIfSimulation(assumptions);
      setSimResult(data);
      setSimError(false);

      if (data.baseline_run_rate) {
        const bInc = Math.round(data.baseline_run_rate.income || 0);
        const bExp = Math.round(
          (data.baseline_run_rate.essential || 0) +
            (data.baseline_run_rate.discretionary || 0),
        );
        const bDebt = Math.round(data.baseline_run_rate.emi || 0);
        const bSav = Math.round(data.baseline_run_rate.savings || 0);

        setBaselineIncome(bInc);
        setBaselineExpenses(bExp);
        setBaselineDebt(bDebt);
        setBaselineSavings(bSav);

        if (!seededRef.current) {
          setMonthlyIncome(bInc);
          setMonthlyExpenses(bExp);
          setMonthlyDebt(bDebt);
          setMonthlySavings(bSav);
          seededRef.current = true;
        }
      }
    } catch {
      setSimError(true);
      setSimResult(null);
    }
  }, []);

  useEffect(() => {
    setSimLoading(true);
    void runSimulation(defaultAssumptions).finally(() => setSimLoading(false));
  }, [defaultAssumptions, runSimulation]);

  useEffect(() => {
    if (!editedRef.current) return;
    const timer = setTimeout(() => {
      const unchanged =
        monthlyIncome === baselineIncome &&
        monthlyExpenses === baselineExpenses &&
        monthlyDebt === baselineDebt &&
        monthlySavings === baselineSavings &&
        oneTimeExpense === 0;
      const assumptions = unchanged
        ? defaultAssumptions
        : {
            ...defaultAssumptions,
            monthly_income: monthlyIncome,
            monthly_spending: monthlyExpenses,
            monthly_debt: monthlyDebt,
            monthly_savings: monthlySavings,
            one_time_expense: oneTimeExpense,
          };
      void runSimulation(assumptions);
    }, 350);
    return () => clearTimeout(timer);
  }, [
    monthlyIncome,
    monthlyExpenses,
    monthlyDebt,
    oneTimeExpense,
    monthlySavings,
    baselineIncome,
    baselineExpenses,
    baselineDebt,
    baselineSavings,
    defaultAssumptions,
    runSimulation,
  ]);

  const handleCheckAffordability = async () => {
    const amount = parseInt(purchaseAmountStr.replace(/[^0-9]/g, ''), 10);
    if (!amount || amount <= 0) {
      setAffError('Enter a valid amount greater than 0.');
      return;
    }
    setAffError(null);
    setAffLoading(true);
    try {
      const res = await checkAffordability({
        purchase_amount: amount,
        purchase_date: DATE_PRESETS[selectedDateIdx].value,
        expense_type: purchaseType,
        recurring_frequency: purchaseType === 'recurring' ? 'monthly' : undefined,
      });
      setAffResult(res);
      setAffSheetVisible(true);
    } catch {
      setAffError('Could not evaluate affordability right now. Try again.');
    } finally {
      setAffLoading(false);
    }
  };

  const baselineClosing = simResult?.status_quo?.ending_balance ?? null;
  const revisedClosing = simResult?.user_plan?.ending_balance ?? null;
  const netChange =
    baselineClosing != null && revisedClosing != null
      ? revisedClosing - baselineClosing
      : null;

  const sliderMax = (base: number, floor: number) =>
    Math.max(floor, Math.round(base * 2));

  const handleSaveScenario = async () => {
    const trimmed = scenarioName.trim();
    if (!trimmed) return;
    await createScenario.mutateAsync({
      name: trimmed,
      monthlyIncome,
      monthlyExpenses,
      monthlyDebt,
      oneTimeExpense,
      monthlySavings,
      baselineEndingBalance: baselineClosing ?? 0,
      revisedEndingBalance: revisedClosing ?? 0,
      horizonMonths: simResult?.horizon_months ?? 6,
    });
    setScenarioName('');
  };

  const loadSavedScenario = (sc: SavedScenario) => {
    editedRef.current = true;
    setMonthlyIncome(sc.monthlyIncome);
    setMonthlyExpenses(sc.monthlyExpenses);
    setMonthlyDebt(sc.monthlyDebt);
    setOneTimeExpense(sc.oneTimeExpense);
    setMonthlySavings(sc.monthlySavings);
  };

  const isAffordable = affResult?.verdict === 'affordable';

  return (
    <View style={styles.container}>
      {/* A. Can I afford this? */}
      <View style={styles.card}>
        <Typography variant="cardHeading" color={COLORS.primary}>
          Can I afford this?
        </Typography>
        <Typography variant="caption" color={COLORS.textSecondary}>
          Test a planned purchase or recurring cost against your cash flow and buffer.
        </Typography>

        <View style={styles.toggleRow}>
          {(['onetime', 'recurring'] as const).map((mode) => {
            const active = purchaseType === mode;
            return (
              <TouchableOpacity
                key={mode}
                style={[styles.pillBtn, active && styles.pillBtnActive]}
                onPress={() => setPurchaseType(mode)}
                activeOpacity={0.8}
              >
                <Typography
                  variant="caption"
                  color={active ? COLORS.white : COLORS.primary}
                >
                  {mode === 'onetime' ? 'One-time' : 'Recurring'}
                </Typography>
              </TouchableOpacity>
            );
          })}
        </View>

        <TextInput
          style={styles.input}
          keyboardType="number-pad"
          value={purchaseAmountStr}
          onChangeText={(t) => setPurchaseAmountStr(t.replace(/[^0-9]/g, ''))}
          placeholder="Amount (₹)"
          placeholderTextColor={COLORS.textSecondary}
        />

        <View style={styles.dateRow}>
          {DATE_PRESETS.map((preset, idx) => {
            const active = selectedDateIdx === idx;
            return (
              <TouchableOpacity
                key={preset.label}
                style={[styles.dateChip, active && styles.dateChipActive]}
                onPress={() => setSelectedDateIdx(idx)}
                activeOpacity={0.8}
              >
                <Typography
                  variant="navigation"
                  color={active ? COLORS.white : COLORS.primary}
                >
                  {preset.label}
                </Typography>
              </TouchableOpacity>
            );
          })}
        </View>

        {affError ? (
          <Typography variant="navigation" color={COLORS.error}>
            {affError}
          </Typography>
        ) : null}

        <TouchableOpacity
          style={styles.primaryBtn}
          onPress={() => void handleCheckAffordability()}
          disabled={affLoading}
          activeOpacity={0.85}
        >
          {affLoading ? (
            <ActivityIndicator size="small" color={COLORS.white} />
          ) : (
            <Typography variant="bodyBold" color={COLORS.white}>
              Check Affordability
            </Typography>
          )}
        </TouchableOpacity>
      </View>

      {/* B. What-If Sliders */}
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Typography variant="cardHeading" color={COLORS.primary}>
            What-If Simulator
          </Typography>
          <TouchableOpacity
            onPress={() => {
              editedRef.current = false;
              setMonthlyIncome(baselineIncome);
              setMonthlyExpenses(baselineExpenses);
              setMonthlyDebt(baselineDebt);
              setOneTimeExpense(0);
              setMonthlySavings(baselineSavings);
              void runSimulation(defaultAssumptions);
            }}
          >
            <Typography variant="navigation" color={COLORS.gold}>
              Reset
            </Typography>
          </TouchableOpacity>
        </View>

        {simLoading ? (
          <PlanCardSkeleton count={1} />
        ) : simError ? (
          <PlanInlineError
            title="Simulator unavailable"
            message="Could not load baseline run rates."
            onRetry={() => void runSimulation(defaultAssumptions)}
          />
        ) : (
          <>
            {[
              {
                label: 'Monthly Income',
                val: monthlyIncome,
                max: sliderMax(baselineIncome, 200000),
                step: 1000,
                onChange: setMonthlyIncome,
              },
              {
                label: 'Monthly Expenses',
                val: monthlyExpenses,
                max: sliderMax(baselineExpenses, 150000),
                step: 1000,
                onChange: setMonthlyExpenses,
              },
              {
                label: 'Monthly Debt Payment',
                val: monthlyDebt,
                max: sliderMax(baselineDebt, 100000),
                step: 500,
                onChange: setMonthlyDebt,
              },
              {
                label: 'One-Time Spend',
                val: oneTimeExpense,
                max: 200000,
                step: 1000,
                onChange: setOneTimeExpense,
              },
              {
                label: 'Monthly Savings',
                val: monthlySavings,
                max: sliderMax(baselineSavings, 100000),
                step: 500,
                onChange: setMonthlySavings,
              },
            ].map((slider) => (
              <View key={slider.label} style={styles.sliderBlock}>
                <View style={styles.rowBetween}>
                  <Typography variant="caption" color={COLORS.textSecondary}>
                    {slider.label}
                  </Typography>
                  <Typography variant="bodyBold" color={COLORS.primary}>
                    {formatINR(slider.val)}
                  </Typography>
                </View>
                <GlassSlider
                  value={slider.val}
                  min={0}
                  max={slider.max}
                  step={slider.step}
                  onValueChange={(v) => {
                    editedRef.current = true;
                    slider.onChange(Math.round(v));
                  }}
                />
              </View>
            ))}

            {/* Baseline vs Changed Outcome */}
            <View style={styles.outcomeBox}>
              <View style={styles.rowBetween}>
                <Typography variant="caption" color={COLORS.textSecondary}>
                  Baseline Expected Cash
                </Typography>
                <Typography variant="bodyBold" color={COLORS.primary}>
                  {baselineClosing != null ? formatINR(baselineClosing) : '—'}
                </Typography>
              </View>
              <View style={styles.rowBetween}>
                <Typography variant="caption" color={COLORS.textSecondary}>
                  Changed Outcome
                </Typography>
                <Typography variant="bodyBold" color={COLORS.primary}>
                  {revisedClosing != null ? formatINR(revisedClosing) : '—'}
                </Typography>
              </View>
              <View style={styles.divider} />
              <View style={styles.rowBetween}>
                <Typography variant="bodyBold" color={COLORS.primary}>
                  Net Difference
                </Typography>
                <Typography
                  variant="bodyBold"
                  color={(netChange ?? 0) >= 0 ? COLORS.success : COLORS.error}
                >
                  {netChange == null
                    ? '—'
                    : netChange >= 0
                      ? `+${formatINR(netChange)}`
                      : `−${formatINR(Math.abs(netChange))}`}
                </Typography>
              </View>
            </View>

            {/* Save Scenario */}
            <View style={styles.saveRow}>
              <TextInput
                style={[styles.input, styles.saveInput]}
                value={scenarioName}
                onChangeText={setScenarioName}
                placeholder="Scenario name (e.g. Bonus + Extra EMI)"
                placeholderTextColor={COLORS.textSecondary}
              />
              <TouchableOpacity
                style={styles.saveIconBtn}
                onPress={() => void handleSaveScenario()}
                disabled={!scenarioName.trim() || createScenario.isPending}
                activeOpacity={0.85}
              >
                <Bookmark size={18} color={COLORS.white} />
              </TouchableOpacity>
            </View>
          </>
        )}
      </View>

      {/* Saved Scenarios List */}
      <View style={styles.card}>
        <Typography variant="cardHeading" color={COLORS.primary}>
          Saved Scenarios ({savedScenariosQuery.data?.length ?? 0})
        </Typography>
        {(savedScenariosQuery.data?.length ?? 0) === 0 ? (
          <Typography variant="caption" color={COLORS.textSecondary}>
            Save a what-if configuration above to compare options later.
          </Typography>
        ) : (
          <View style={styles.savedList}>
            {savedScenariosQuery.data?.map((item) => {
              const delta = item.revisedEndingBalance - item.baselineEndingBalance;
              return (
                <TouchableOpacity
                  key={item.id}
                  style={styles.savedRow}
                  onPress={() => loadSavedScenario(item)}
                  activeOpacity={0.8}
                >
                  <View style={styles.savedInfo}>
                    <Typography variant="bodyBold" color={COLORS.primary}>
                      {item.name}
                    </Typography>
                    <Typography variant="navigation" color={COLORS.textSecondary}>
                      Outcome: {formatINR(item.revisedEndingBalance)} ({delta >= 0 ? '+' : '−'}
                      {formatINR(Math.abs(delta))})
                    </Typography>
                  </View>
                  <TouchableOpacity
                    onPress={() => void deleteScenario.mutateAsync(item.id)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Trash2 size={16} color={COLORS.textSecondary} />
                  </TouchableOpacity>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </View>

      {/* Affordability Bottom Sheet Result */}
      <Modal
        visible={affSheetVisible && Boolean(affResult)}
        transparent
        animationType="slide"
        onRequestClose={() => setAffSheetVisible(false)}
      >
        <View style={styles.sheetOverlay}>
          <View style={styles.resultSheet}>
            <View style={styles.rowBetween}>
              <View style={styles.verdictTitleRow}>
                <View
                  style={[
                    styles.verdictIcon,
                    { backgroundColor: isAffordable ? COLORS.gold : COLORS.error },
                  ]}
                >
                  {isAffordable ? (
                    <Check size={16} color={COLORS.white} />
                  ) : (
                    <AlertTriangle size={16} color={COLORS.white} />
                  )}
                </View>
                <Typography variant="cardHeading" color={COLORS.primary} style={styles.flexOne}>
                  {affResult?.status_headline ||
                    (isAffordable ? 'You can afford this' : 'Affordability warning')}
                </Typography>
              </View>
              <TouchableOpacity onPress={() => setAffSheetVisible(false)}>
                <X size={20} color={COLORS.primary} />
              </TouchableOpacity>
            </View>

            <Typography variant="secondary" color={COLORS.textSecondary}>
              {affResult?.finding_explanation}
            </Typography>

            <View style={styles.outcomeBox}>
              <View style={styles.rowBetween}>
                <Typography variant="caption" color={COLORS.textSecondary}>
                  Balance after purchase
                </Typography>
                <Typography variant="bodyBold" color={COLORS.primary}>
                  {affResult ? formatINR(affResult.post_purchase_balance) : '—'}
                </Typography>
              </View>
              <View style={styles.rowBetween}>
                <Typography variant="caption" color={COLORS.textSecondary}>
                  Safety Buffer
                </Typography>
                <Typography variant="bodyBold" color={COLORS.primary}>
                  {affResult ? formatINR(affResult.minimum_reserve) : '—'}
                </Typography>
              </View>
              <View style={styles.divider} />
              <View style={styles.rowBetween}>
                <View style={styles.verdictTitleRow}>
                  <ShieldCheck size={16} color={COLORS.gold} />
                  <Typography variant="bodyBold" color={COLORS.primary}>
                    Reserve headroom
                  </Typography>
                </View>
                <Typography
                  variant="bodyBold"
                  color={
                    (affResult?.headroom_above_reserve ?? 0) >= 0
                      ? COLORS.success
                      : COLORS.error
                  }
                >
                  {affResult
                    ? `${affResult.headroom_above_reserve < 0 ? '−' : ''}${formatINR(
                        affResult.headroom_above_reserve,
                      )}`
                    : '—'}
                </Typography>
              </View>
            </View>

            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={() => setAffSheetVisible(false)}
              activeOpacity={0.85}
            >
              <Typography variant="bodyBold" color={COLORS.white}>
                Done
              </Typography>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: SPACING.base,
  },
  flexOne: {
    flex: 1,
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
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  toggleRow: {
    flexDirection: 'row',
    backgroundColor: COLORS.background,
    borderRadius: SIZES.heroRadius,
    padding: 3,
    gap: SPACING.xs,
  },
  pillBtn: {
    flex: 1,
    paddingVertical: SPACING.sm,
    borderRadius: SIZES.heroRadius,
    alignItems: 'center',
  },
  pillBtnActive: {
    backgroundColor: COLORS.primary,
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
  dateRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  dateChip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 2,
    borderRadius: SIZES.radius,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.background,
  },
  dateChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  primaryBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: SIZES.heroRadius,
    paddingVertical: SPACING.md + 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sliderBlock: {
    gap: 2,
  },
  outcomeBox: {
    backgroundColor: COLORS.background,
    borderRadius: SIZES.radius,
    padding: SPACING.md,
    gap: SPACING.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.border,
  },
  saveRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    alignItems: 'center',
  },
  saveInput: {
    flex: 1,
  },
  saveIconBtn: {
    width: 44,
    height: 44,
    borderRadius: SIZES.smallRadius,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  savedList: {
    gap: SPACING.sm,
  },
  savedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.background,
    borderRadius: SIZES.smallRadius,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  savedInfo: {
    flex: 1,
    gap: 2,
  },
  sheetOverlay: {
    flex: 1,
    backgroundColor: 'rgba(17, 24, 39, 0.45)',
    justifyContent: 'flex-end',
  },
  resultSheet: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: SIZES.heroRadius,
    borderTopRightRadius: SIZES.heroRadius,
    padding: SPACING.xl,
    gap: SPACING.base,
  },
  verdictTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    flex: 1,
  },
  verdictIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

