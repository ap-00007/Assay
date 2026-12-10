import React, { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Typography } from '../Typography';
import { ProgressBar } from '../ui/ProgressBar';
import { COLORS, FONTS, SHADOWS, SIZES, SPACING } from '../../constants/theme';
import { formatINR } from '../../services/finance';
import {
  useCreateGoalMutation,
  useDeleteGoalMutation,
  useForecastQuery,
  useGoalsQuery,
} from '../../services/queryClient';
import { PlanCardSkeleton, PlanInlineError } from './PlanSkeleton';
import { Plus, Target, Trash2, X } from 'lucide-react-native';

function monthsRemainingUntil(targetDateIso: string): number {
  const parsed = new Date(targetDateIso);
  if (Number.isNaN(parsed.getTime())) return 1;
  const now = new Date();
  const months =
    (parsed.getFullYear() - now.getFullYear()) * 12 +
    (parsed.getMonth() - now.getMonth());
  return Math.max(1, months);
}

export function GoalsSegment() {
  const goalsQuery = useGoalsQuery();
  const forecastQuery = useForecastQuery(6);
  const createGoal = useCreateGoalMutation();
  const deleteGoal = useDeleteGoalMutation();

  const [modalVisible, setModalVisible] = useState(false);
  const [name, setName] = useState('');
  const [targetAmountStr, setTargetAmountStr] = useState('');
  const [currentSavedStr, setCurrentSavedStr] = useState('');
  const [targetDateStr, setTargetDateStr] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const monthlySurplus = useMemo(() => {
    const f = forecastQuery.data;
    if (!f) return null;
    const totalOut =
      f.monthly_essential +
      f.monthly_discretionary +
      f.monthly_debt +
      f.monthly_savings;
    return f.monthly_income - totalOut;
  }, [forecastQuery.data]);

  const handleSave = async () => {
    const targetAmount = parseFloat(targetAmountStr.replace(/[^0-9.]/g, ''));
    const currentSaved = parseFloat(currentSavedStr.replace(/[^0-9.]/g, '')) || 0;
    const dateTrimmed = targetDateStr.trim();
    const dateValid = /^\d{4}-\d{2}-\d{2}$/.test(dateTrimmed) && !Number.isNaN(new Date(dateTrimmed).getTime());

    if (!name.trim()) {
      setFormError('Enter a goal name.');
      return;
    }
    if (!Number.isFinite(targetAmount) || targetAmount <= 0) {
      setFormError('Enter a target amount greater than 0.');
      return;
    }
    if (!dateValid) {
      setFormError('Enter target date as YYYY-MM-DD.');
      return;
    }

    setFormError(null);
    await createGoal.mutateAsync({
      name: name.trim(),
      targetAmount,
      currentSaved: Math.max(0, currentSaved),
      targetDate: dateTrimmed,
    });
    setName('');
    setTargetAmountStr('');
    setCurrentSavedStr('');
    setTargetDateStr('');
    setModalVisible(false);
  };

  if (goalsQuery.isLoading) {
    return <PlanCardSkeleton count={2} />;
  }

  if (goalsQuery.isError) {
    return (
      <PlanInlineError
        title="Could not load goals"
        message="Unable to read your saved goals. Try again."
        onRetry={() => void goalsQuery.refetch()}
      />
    );
  }

  const goals = goalsQuery.data ?? [];

  return (
    <View style={styles.container}>
      <TouchableOpacity
        style={styles.addGoalBtn}
        onPress={() => {
          setFormError(null);
          setModalVisible(true);
        }}
        activeOpacity={0.85}
      >
        <Plus size={18} color={COLORS.white} />
        <Typography variant="bodyBold" color={COLORS.white}>
          Add Goal
        </Typography>
      </TouchableOpacity>

      {goals.length === 0 ? (
        <View style={styles.emptyCard}>
          <Target size={26} color={COLORS.gold} />
          <Typography variant="cardHeading" color={COLORS.primary} align="center">
            No goals yet
          </Typography>
          <Typography variant="secondary" color={COLORS.textSecondary} align="center">
            Set a savings goal with a target date to check how much you need monthly and whether it fits your cash forecast.
          </Typography>
        </View>
      ) : (
        <View style={styles.listStack}>
          {goals.map((goal) => {
            const pct =
              goal.targetAmount > 0
                ? Math.min(100, Math.max(0, Math.round((goal.currentSaved / goal.targetAmount) * 100)))
                : 0;
            const remainingAmt = Math.max(0, goal.targetAmount - goal.currentSaved);
            const months = monthsRemainingUntil(goal.targetDate);
            const requiredMonthly = remainingAmt / months;

            let verdictLabel = 'Awaiting forecast';
            let verdictColor = COLORS.textSecondary;
            if (remainingAmt <= 0) {
              verdictLabel = 'Goal reached';
              verdictColor = COLORS.success;
            } else if (monthlySurplus != null) {
              if (monthlySurplus >= requiredMonthly) {
                verdictLabel = 'Feasible on current forecast';
                verdictColor = COLORS.success;
              } else if (monthlySurplus > 0) {
                verdictLabel = 'Stretch · exceeds monthly surplus';
                verdictColor = COLORS.warning;
              } else {
                verdictLabel = 'Tight · negative monthly surplus';
                verdictColor = COLORS.error;
              }
            }

            return (
              <View key={goal.id} style={styles.goalCard}>
                <View style={styles.rowBetween}>
                  <View style={styles.flexOne}>
                    <Typography variant="bodyBold" color={COLORS.primary}>
                      {goal.name}
                    </Typography>
                    <Typography variant="navigation" color={COLORS.textSecondary}>
                      Target {goal.targetDate} · {months} mo left
                    </Typography>
                  </View>
                  <TouchableOpacity
                    onPress={() => void deleteGoal.mutateAsync(goal.id)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Trash2 size={16} color={COLORS.textSecondary} />
                  </TouchableOpacity>
                </View>

                <View style={styles.rowBetween}>
                  <Typography variant="caption" color={COLORS.textSecondary}>
                    {formatINR(goal.currentSaved)} / {formatINR(goal.targetAmount)}
                  </Typography>
                  <Typography variant="caption" color={COLORS.gold}>
                    {pct}%
                  </Typography>
                </View>

                <ProgressBar percent={pct} color={COLORS.gold} height={6} />

                <View style={styles.verdictBox}>
                  <View style={styles.rowBetween}>
                    <Typography variant="navigation" color={COLORS.textSecondary}>
                      Required monthly saving
                    </Typography>
                    <Typography variant="bodyBold" color={COLORS.primary}>
                      {formatINR(Math.ceil(requiredMonthly))}/mo
                    </Typography>
                  </View>
                  <Typography variant="navigation" color={verdictColor}>
                    {verdictLabel}
                  </Typography>
                </View>
              </View>
            );
          })}
        </View>
      )}

      {/* Add Goal Modal */}
      <Modal
        visible={modalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setModalVisible(false)}
      >
        <KeyboardAvoidingView
          style={styles.overlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.sheet}>
            <View style={styles.rowBetween}>
              <Typography variant="h3" color={COLORS.primary}>
                Add Savings Goal
              </Typography>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <X size={20} color={COLORS.primary} />
              </TouchableOpacity>
            </View>

            <View style={styles.fieldGroup}>
              <Typography variant="caption" color={COLORS.textSecondary}>
                Goal Name
              </Typography>
              <TextInput
                style={styles.input}
                value={name}
                onChangeText={setName}
                placeholder="e.g. Emergency Fund"
                placeholderTextColor={COLORS.textSecondary}
              />
            </View>

            <View style={styles.twoColRow}>
              <View style={styles.col}>
                <Typography variant="caption" color={COLORS.textSecondary}>
                  Target Amount (₹)
                </Typography>
                <TextInput
                  style={styles.input}
                  keyboardType="numeric"
                  value={targetAmountStr}
                  onChangeText={setTargetAmountStr}
                  placeholder="Enter target"
                  placeholderTextColor={COLORS.textSecondary}
                />
              </View>
              <View style={styles.col}>
                <Typography variant="caption" color={COLORS.textSecondary}>
                  Current Saved (₹)
                </Typography>
                <TextInput
                  style={styles.input}
                  keyboardType="numeric"
                  value={currentSavedStr}
                  onChangeText={setCurrentSavedStr}
                  placeholder="0"
                  placeholderTextColor={COLORS.textSecondary}
                />
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <Typography variant="caption" color={COLORS.textSecondary}>
                Target Date (YYYY-MM-DD)
              </Typography>
              <TextInput
                style={styles.input}
                value={targetDateStr}
                onChangeText={setTargetDateStr}
                placeholder="2027-06-01"
                placeholderTextColor={COLORS.textSecondary}
              />
            </View>

            {formError ? (
              <Typography variant="navigation" color={COLORS.error}>
                {formError}
              </Typography>
            ) : null}

            <TouchableOpacity
              style={styles.addGoalBtn}
              onPress={() => void handleSave()}
              disabled={createGoal.isPending}
              activeOpacity={0.85}
            >
              <Typography variant="bodyBold" color={COLORS.white}>
                Save Goal
              </Typography>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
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
  addGoalBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.primary,
    borderRadius: SIZES.heroRadius,
    paddingVertical: SPACING.md + 2,
  },
  emptyCard: {
    backgroundColor: COLORS.surface,
    borderRadius: SIZES.cardRadius,
    padding: SPACING.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    gap: SPACING.md,
    ...SHADOWS.soft,
  },
  listStack: {
    gap: SPACING.md,
  },
  goalCard: {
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
  verdictBox: {
    backgroundColor: COLORS.background,
    borderRadius: SIZES.smallRadius,
    padding: SPACING.md,
    gap: 4,
  },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(17, 24, 39, 0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: SIZES.heroRadius,
    borderTopRightRadius: SIZES.heroRadius,
    padding: SPACING.xl,
    gap: SPACING.md,
  },
  fieldGroup: {
    gap: SPACING.xs,
  },
  twoColRow: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  col: {
    flex: 1,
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
});

