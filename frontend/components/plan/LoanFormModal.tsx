import React, { useEffect, useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Typography } from '../Typography';
import { COLORS, FONTS, SHADOWS, SIZES, SPACING } from '../../constants/theme';
import { CreateLoanInput, Loan, LoanType } from '../../types/plan';
import { computeEmi, roundMoney, solveRate, solveTenure } from '../../utils/loanMath';
import { formatINR } from '../../services/finance';
import { AlertTriangle, Sparkles, X } from 'lucide-react-native';

const LOAN_TYPE_OPTIONS: Array<{ value: LoanType; label: string }> = [
  { value: 'home', label: 'Home' },
  { value: 'car', label: 'Car' },
  { value: 'personal', label: 'Personal' },
  { value: 'credit_card', label: 'Credit Card' },
  { value: 'education', label: 'Education' },
  { value: 'other', label: 'Other' },
];

export interface LoanFormPrefill {
  name?: string;
  lender?: string;
  type?: LoanType;
  outstandingPrincipal?: number;
  annualRatePct?: number;
  emi?: number;
  remainingMonths?: number;
  dueDay?: number;
}

interface LoanFormModalProps {
  visible: boolean;
  editingLoan?: Loan | null;
  prefill?: LoanFormPrefill | null;
  onClose: () => void;
  onSubmit: (data: CreateLoanInput) => Promise<void> | void;
}

function parseNumeric(raw: string): number {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  if (!cleaned) return NaN;
  const val = parseFloat(cleaned);
  return Number.isFinite(val) ? val : NaN;
}

function monthsUntilEndDate(isoYm: string): number | null {
  const match = isoYm.trim().match(/^(\d{4})-(\d{2})$/);
  if (!match) return null;
  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10) - 1;
  if (month < 0 || month > 11) return null;
  const now = new Date();
  const diff = (year - now.getFullYear()) * 12 + (month - now.getMonth());
  return diff;
}

function endDateFromMonths(months: number): string {
  const d = new Date();
  d.setMonth(d.getMonth() + Math.max(1, Math.round(months)));
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function LoanFormModal({
  visible,
  editingLoan,
  prefill,
  onClose,
  onSubmit,
}: LoanFormModalProps) {
  const [name, setName] = useState('');
  const [lender, setLender] = useState('');
  const [type, setType] = useState<LoanType>('personal');
  const [principalStr, setPrincipalStr] = useState('');
  const [rateStr, setRateStr] = useState('');
  const [emiStr, setEmiStr] = useState('');
  const [tenureMode, setTenureMode] = useState<'months' | 'end_date'>('months');
  const [tenureStr, setTenureStr] = useState('');
  const [endDateStr, setEndDateStr] = useState('');
  const [dueDayStr, setDueDayStr] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setErrors({});
    if (editingLoan) {
      setName(editingLoan.name);
      setLender(editingLoan.lender);
      setType(editingLoan.type);
      setPrincipalStr(String(Math.round(editingLoan.outstandingPrincipal)));
      setRateStr(String(editingLoan.annualRatePct));
      setEmiStr(String(Math.round(editingLoan.emi)));
      setTenureMode('months');
      setTenureStr(String(editingLoan.remainingMonths));
      setEndDateStr(endDateFromMonths(editingLoan.remainingMonths));
      setDueDayStr(String(editingLoan.dueDay));
    } else if (prefill) {
      setName(prefill.name ?? '');
      setLender(prefill.lender ?? '');
      setType(prefill.type ?? 'personal');
      setPrincipalStr(
        prefill.outstandingPrincipal ? String(Math.round(prefill.outstandingPrincipal)) : '',
      );
      setRateStr(prefill.annualRatePct != null ? String(prefill.annualRatePct) : '');
      setEmiStr(prefill.emi ? String(Math.round(prefill.emi)) : '');
      setTenureMode('months');
      setTenureStr(prefill.remainingMonths ? String(prefill.remainingMonths) : '');
      setEndDateStr(
        prefill.remainingMonths ? endDateFromMonths(prefill.remainingMonths) : '',
      );
      setDueDayStr(prefill.dueDay ? String(prefill.dueDay) : '5');
    } else {
      setName('');
      setLender('');
      setType('personal');
      setPrincipalStr('');
      setRateStr('');
      setEmiStr('');
      setTenureMode('months');
      setTenureStr('');
      setEndDateStr('');
      setDueDayStr('5');
    }
  }, [visible, editingLoan, prefill]);

  const principalVal = parseNumeric(principalStr);
  const rateVal = rateStr.trim() === '' ? NaN : parseNumeric(rateStr);
  const emiVal = parseNumeric(emiStr);
  const tenureVal = useMemo(() => {
    if (tenureMode === 'months') {
      const m = parseNumeric(tenureStr);
      return Number.isFinite(m) ? Math.round(m) : NaN;
    }
    const derived = monthsUntilEndDate(endDateStr);
    return derived != null ? derived : NaN;
  }, [tenureMode, tenureStr, endDateStr]);

  const hasPrincipal = Number.isFinite(principalVal) && principalVal > 0;
  const hasRate = Number.isFinite(rateVal) && rateVal >= 0 && rateVal <= 60;
  const hasEmi = Number.isFinite(emiVal) && emiVal > 0;
  const hasTenure = Number.isFinite(tenureVal) && tenureVal > 0;

  // Detect 3-of-4 auto-estimation opportunity
  const estimateAction = useMemo<{
    label: string;
    apply: () => void;
  } | null>(() => {
    const count = [hasPrincipal, hasRate, hasEmi, hasTenure].filter(Boolean).length;
    if (count !== 3) return null;

    if (!hasEmi && hasPrincipal && hasRate && hasTenure) {
      const computed = roundMoney(computeEmi(principalVal, rateVal, tenureVal));
      if (computed > 0) {
        return {
          label: `Estimate EMI (${formatINR(computed)})`,
          apply: () => setEmiStr(String(Math.round(computed))),
        };
      }
    }

    if (!hasRate && hasPrincipal && hasEmi && hasTenure) {
      const solved = solveRate(principalVal, emiVal, tenureVal);
      if (solved != null && solved >= 0 && solved <= 60) {
        const rounded = Math.round(solved * 100) / 100;
        return {
          label: `Estimate rate (${rounded.toFixed(2)}%)`,
          apply: () => setRateStr(String(rounded)),
        };
      }
    }

    if (!hasTenure && hasPrincipal && hasRate && hasEmi) {
      const solved = solveTenure(principalVal, rateVal, emiVal);
      if (solved != null && solved > 0) {
        return {
          label: `Estimate tenure (${solved} mo)`,
          apply: () => {
            setTenureMode('months');
            setTenureStr(String(solved));
            setEndDateStr(endDateFromMonths(solved));
          },
        };
      }
    }

    if (!hasPrincipal && hasRate && hasEmi && hasTenure) {
      const r = rateVal / 12 / 100;
      const pv =
        r <= 0
          ? emiVal * tenureVal
          : (emiVal * (1 - Math.pow(1 + r, -tenureVal))) / r;
      if (Number.isFinite(pv) && pv > 0) {
        return {
          label: `Estimate principal (${formatINR(pv)})`,
          apply: () => setPrincipalStr(String(Math.round(pv))),
        };
      }
    }

    return null;
  }, [
    hasPrincipal,
    hasRate,
    hasEmi,
    hasTenure,
    principalVal,
    rateVal,
    emiVal,
    tenureVal,
  ]);

  // Non-blocking >3% EMI consistency check when all 4 fields are entered
  const emiMismatchWarning = useMemo(() => {
    if (!hasPrincipal || !hasRate || !hasEmi || !hasTenure) return null;
    const computed = computeEmi(principalVal, rateVal, tenureVal);
    if (computed <= 0) return null;
    const diffPct = Math.abs(emiVal - computed) / computed;
    if (diffPct > 0.03) {
      return `Entered EMI differs by more than 3% from the formula EMI (${formatINR(roundMoney(computed))}/mo). You can still save as entered.`;
    }
    return null;
  }, [hasPrincipal, hasRate, hasEmi, hasTenure, principalVal, rateVal, emiVal, tenureVal]);

  const validate = (): boolean => {
    const nextErrors: Record<string, string> = {};
    if (!name.trim()) nextErrors.name = 'Loan name is required.';
    if (!lender.trim()) nextErrors.lender = 'Lender name is required.';
    if (!hasPrincipal) nextErrors.principal = 'Enter an outstanding principal greater than 0.';
    if (!Number.isFinite(rateVal) || rateVal < 0 || rateVal > 60) {
      nextErrors.rate = 'Annual interest rate must be between 0% and 60%.';
    }
    if (!hasEmi) nextErrors.emi = 'Enter a monthly EMI greater than 0.';
    if (!hasTenure) {
      nextErrors.tenure =
        tenureMode === 'end_date'
          ? 'Enter a future end month as YYYY-MM.'
          : 'Remaining tenure must be greater than 0 months.';
    }
    const due = Math.round(parseNumeric(dueDayStr));
    if (!Number.isFinite(due) || due < 1 || due > 31) {
      nextErrors.dueDay = 'Due day must be between 1 and 31.';
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSave = async () => {
    if (!validate()) return;
    setSubmitting(true);
    try {
      const dueDay = Math.min(31, Math.max(1, Math.round(parseNumeric(dueDayStr))));
      const originalPrincipal = editingLoan?.originalPrincipal
        ? Math.max(editingLoan.originalPrincipal, principalVal)
        : principalVal;

      await onSubmit({
        name: name.trim(),
        lender: lender.trim(),
        type,
        originalPrincipal,
        outstandingPrincipal: principalVal,
        annualRatePct: rateVal,
        emi: emiVal,
        remainingMonths: Math.max(1, Math.round(tenureVal)),
        dueDay,
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.sheet}>
          <View style={styles.headerRow}>
            <Typography variant="h3" color={COLORS.primary}>
              {editingLoan ? 'Edit Loan' : 'Add Loan'}
            </Typography>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn} activeOpacity={0.7}>
              <X size={20} color={COLORS.primary} />
            </TouchableOpacity>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.formBody}
          >
            {/* Loan Type Chips */}
            <Typography variant="caption" color={COLORS.textSecondary}>
              Loan Type
            </Typography>
            <View style={styles.chipRow}>
              {LOAN_TYPE_OPTIONS.map((opt) => {
                const active = type === opt.value;
                return (
                  <TouchableOpacity
                    key={opt.value}
                    style={[styles.typeChip, active && styles.typeChipActive]}
                    onPress={() => setType(opt.value)}
                    activeOpacity={0.8}
                  >
                    <Typography
                      variant="caption"
                      color={active ? COLORS.white : COLORS.primary}
                    >
                      {opt.label}
                    </Typography>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Name & Lender */}
            <View style={styles.fieldGroup}>
              <Typography variant="caption" color={COLORS.textSecondary}>
                Loan Name
              </Typography>
              <TextInput
                style={styles.input}
                value={name}
                onChangeText={setName}
                placeholder="e.g. Home Loan"
                placeholderTextColor={COLORS.textSecondary}
              />
              {errors.name ? (
                <Typography variant="navigation" color={COLORS.error}>
                  {errors.name}
                </Typography>
              ) : null}
            </View>

            <View style={styles.fieldGroup}>
              <Typography variant="caption" color={COLORS.textSecondary}>
                Lender / Bank
              </Typography>
              <TextInput
                style={styles.input}
                value={lender}
                onChangeText={setLender}
                placeholder="e.g. HDFC Bank"
                placeholderTextColor={COLORS.textSecondary}
              />
              {errors.lender ? (
                <Typography variant="navigation" color={COLORS.error}>
                  {errors.lender}
                </Typography>
              ) : null}
            </View>

            {/* Principal & Rate */}
            <View style={styles.twoColRow}>
              <View style={styles.col}>
                <Typography variant="caption" color={COLORS.textSecondary}>
                  Outstanding Principal (₹)
                </Typography>
                <TextInput
                  style={styles.input}
                  keyboardType="numeric"
                  value={principalStr}
                  onChangeText={setPrincipalStr}
                  placeholder="Enter amount"
                  placeholderTextColor={COLORS.textSecondary}
                />
                {errors.principal ? (
                  <Typography variant="navigation" color={COLORS.error}>
                    {errors.principal}
                  </Typography>
                ) : null}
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
                {errors.rate ? (
                  <Typography variant="navigation" color={COLORS.error}>
                    {errors.rate}
                  </Typography>
                ) : null}
              </View>
            </View>

            {/* EMI & Due Day */}
            <View style={styles.twoColRow}>
              <View style={styles.col}>
                <Typography variant="caption" color={COLORS.textSecondary}>
                  Monthly EMI (₹)
                </Typography>
                <TextInput
                  style={styles.input}
                  keyboardType="numeric"
                  value={emiStr}
                  onChangeText={setEmiStr}
                  placeholder="Enter EMI"
                  placeholderTextColor={COLORS.textSecondary}
                />
                {errors.emi ? (
                  <Typography variant="navigation" color={COLORS.error}>
                    {errors.emi}
                  </Typography>
                ) : null}
              </View>

              <View style={styles.col}>
                <Typography variant="caption" color={COLORS.textSecondary}>
                  EMI Due Day (1–31)
                </Typography>
                <TextInput
                  style={styles.input}
                  keyboardType="number-pad"
                  value={dueDayStr}
                  onChangeText={setDueDayStr}
                  placeholder="1 – 31"
                  placeholderTextColor={COLORS.textSecondary}
                />
                {errors.dueDay ? (
                  <Typography variant="navigation" color={COLORS.error}>
                    {errors.dueDay}
                  </Typography>
                ) : null}
              </View>
            </View>

            {/* Remaining Tenure or End Date */}
            <View style={styles.fieldGroup}>
              <View style={styles.tenureHeader}>
                <Typography variant="caption" color={COLORS.textSecondary}>
                  Remaining Tenure
                </Typography>
                <View style={styles.modeToggle}>
                  <TouchableOpacity
                    style={[
                      styles.modeBtn,
                      tenureMode === 'months' && styles.modeBtnActive,
                    ]}
                    onPress={() => setTenureMode('months')}
                  >
                    <Typography
                      variant="navigation"
                      color={tenureMode === 'months' ? COLORS.white : COLORS.primary}
                    >
                      Months
                    </Typography>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.modeBtn,
                      tenureMode === 'end_date' && styles.modeBtnActive,
                    ]}
                    onPress={() => setTenureMode('end_date')}
                  >
                    <Typography
                      variant="navigation"
                      color={tenureMode === 'end_date' ? COLORS.white : COLORS.primary}
                    >
                      End Date
                    </Typography>
                  </TouchableOpacity>
                </View>
              </View>

              {tenureMode === 'months' ? (
                <TextInput
                  style={styles.input}
                  keyboardType="number-pad"
                  value={tenureStr}
                  onChangeText={setTenureStr}
                  placeholder="Remaining months"
                  placeholderTextColor={COLORS.textSecondary}
                />
              ) : (
                <TextInput
                  style={styles.input}
                  value={endDateStr}
                  onChangeText={setEndDateStr}
                  placeholder="YYYY-MM"
                  placeholderTextColor={COLORS.textSecondary}
                />
              )}
              {errors.tenure ? (
                <Typography variant="navigation" color={COLORS.error}>
                  {errors.tenure}
                </Typography>
              ) : null}
            </View>

            {/* 3-of-4 Auto-estimate helper */}
            {estimateAction ? (
              <TouchableOpacity
                style={styles.estimatePill}
                onPress={estimateAction.apply}
                activeOpacity={0.8}
              >
                <Sparkles size={16} color={COLORS.gold} />
                <Typography variant="caption" color={COLORS.primary}>
                  {estimateAction.label}
                </Typography>
              </TouchableOpacity>
            ) : null}

            {/* Non-blocking >3% EMI discrepancy warning */}
            {emiMismatchWarning ? (
              <View style={styles.warningBox}>
                <AlertTriangle size={16} color={COLORS.warning} />
                <Typography variant="navigation" color={COLORS.primary} style={styles.warningText}>
                  {emiMismatchWarning}
                </Typography>
              </View>
            ) : null}

            <TouchableOpacity
              style={[styles.submitBtn, submitting && styles.submitDisabled]}
              onPress={() => void handleSave()}
              disabled={submitting}
              activeOpacity={0.85}
            >
              <Typography variant="bodyBold" color={COLORS.white}>
                {editingLoan ? 'Save Loan Changes' : 'Save Loan'}
              </Typography>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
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
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: SIZES.heroRadius,
    borderTopRightRadius: SIZES.heroRadius,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.xxl,
    maxHeight: '90%',
    ...SHADOWS.medium,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  formBody: {
    gap: SPACING.md,
    paddingBottom: SPACING.xl,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  typeChip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 2,
    borderRadius: SIZES.radius,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.background,
  },
  typeChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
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
  tenureHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modeToggle: {
    flexDirection: 'row',
    backgroundColor: COLORS.background,
    borderRadius: SIZES.smallRadius,
    padding: 2,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  modeBtn: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 4,
    borderRadius: SIZES.smallRadius - 2,
  },
  modeBtnActive: {
    backgroundColor: COLORS.primary,
  },
  estimatePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: '#FAF5E8',
    borderColor: '#EBDCB4',
    borderWidth: 1,
    borderRadius: SIZES.smallRadius,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
    backgroundColor: '#FEF3C7',
    borderColor: '#FDE68A',
    borderWidth: 1,
    borderRadius: SIZES.smallRadius,
    padding: SPACING.md,
  },
  warningText: {
    flex: 1,
  },
  submitBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: SIZES.heroRadius,
    paddingVertical: SPACING.base,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: SPACING.xs,
  },
  submitDisabled: {
    opacity: 0.7,
  },
});

