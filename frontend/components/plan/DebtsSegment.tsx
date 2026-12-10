import React, { useMemo, useState } from 'react';
import {
  Modal,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { Typography } from '../Typography';
import { MerchantLogo } from '../ui/MerchantLogo';
import { ProgressBar } from '../ui/ProgressBar';
import { COLORS, SHADOWS, SIZES, SPACING } from '../../constants/theme';
import { CreateLoanInput, DetectedRecurringItem, Loan } from '../../types/plan';
import { formatINR } from '../../services/finance';
import { computeNextDueDate } from '../../services/loans';
import {
  useCreateLoanMutation,
  useDeleteLoanMutation,
  useDetectedRecurringQuery,
  useFinancialHealthQuery,
  useLoansQuery,
  useUpdateLoanMutation,
} from '../../services/queryClient';
import { payoffOrder, roundMoney } from '../../utils/loanMath';
import { LoanFormModal, LoanFormPrefill } from './LoanFormModal';
import { LoanCalculatorModal } from './LoanCalculatorModal';
import { PlanCardSkeleton, PlanHeroSkeleton, PlanInlineError } from './PlanSkeleton';
import {
  Calculator,
  Edit3,
  HelpCircle,
  MoreVertical,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react-native';

const LOAN_TYPE_LABELS: Record<Loan['type'], string> = {
  home: 'Home',
  car: 'Car',
  personal: 'Personal',
  credit_card: 'Credit Card',
  education: 'Education',
  other: 'Other',
};

export function DebtsSegment() {
  const loansQuery = useLoansQuery();
  const detectedQuery = useDetectedRecurringQuery();
  const healthQuery = useFinancialHealthQuery();

  const createLoan = useCreateLoanMutation();
  const updateLoan = useUpdateLoanMutation();
  const deleteLoan = useDeleteLoanMutation();

  const [formVisible, setFormVisible] = useState(false);
  const [editingLoan, setEditingLoan] = useState<Loan | null>(null);
  const [formPrefill, setFormPrefill] = useState<LoanFormPrefill | null>(null);

  const [calcVisible, setCalcVisible] = useState(false);
  const [calcLoan, setCalcLoan] = useState<Loan | null>(null);

  const [menuLoan, setMenuLoan] = useState<Loan | null>(null);
  const [confirmDeleteLoan, setConfirmDeleteLoan] = useState<Loan | null>(null);
  const [strategy, setStrategy] = useState<'avalanche' | 'snowball'>('avalanche');
  const [howItWorksTopic, setHowItWorksTopic] = useState<'dti' | 'strategy' | null>(null);

  const loans = loansQuery.data ?? [];
  const detectedItems = detectedQuery.data ?? [];

  const summary = useMemo(() => {
    const totalOutstanding = loans.reduce((sum, l) => sum + l.outstandingPrincipal, 0);
    const totalMonthlyEmi = loans.reduce((sum, l) => sum + l.emi, 0);
    const blendedRate =
      totalOutstanding > 0
        ? loans.reduce((sum, l) => sum + l.outstandingPrincipal * l.annualRatePct, 0) /
          totalOutstanding
        : 0;
    const monthlyIncome = healthQuery.data?.income ?? 0;
    const emiToIncomePct = monthlyIncome > 0 ? (totalMonthlyEmi / monthlyIncome) * 100 : null;
    const annualIncome = monthlyIncome * 12;
    const dtiPct = annualIncome > 0 ? (totalOutstanding / annualIncome) * 100 : null;

    return {
      totalOutstanding,
      totalMonthlyEmi,
      blendedRate,
      monthlyIncome,
      emiToIncomePct,
      dtiPct,
    };
  }, [loans, healthQuery.data?.income]);

  const payoffInputs = useMemo(
    () =>
      loans.map((l) => ({
        id: l.id,
        name: l.name,
        principal: l.outstandingPrincipal,
        annualRatePct: l.annualRatePct,
        emi: l.emi,
        remainingMonths: l.remainingMonths,
      })),
    [loans],
  );

  const avalancheResult = useMemo(
    () => payoffOrder(payoffInputs, 'avalanche'),
    [payoffInputs],
  );
  const snowballResult = useMemo(
    () => payoffOrder(payoffInputs, 'snowball'),
    [payoffInputs],
  );
  const activeStrategyResult =
    strategy === 'avalanche' ? avalancheResult : snowballResult;

  const openAddModal = (prefill?: LoanFormPrefill) => {
    setEditingLoan(null);
    setFormPrefill(prefill ?? null);
    setFormVisible(true);
  };

  const openEditModal = (loan: Loan) => {
    setMenuLoan(null);
    setFormPrefill(null);
    setEditingLoan(loan);
    setFormVisible(true);
  };

  const openAnalyseModal = (loan?: Loan | null) => {
    setMenuLoan(null);
    setCalcLoan(loan ?? null);
    setCalcVisible(true);
  };

  const handleFormSubmit = async (payload: CreateLoanInput) => {
    if (editingLoan) {
      await updateLoan.mutateAsync({ id: editingLoan.id, patch: payload });
    } else {
      await createLoan.mutateAsync(payload);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteLoan) return;
    await deleteLoan.mutateAsync(confirmDeleteLoan.id);
    setConfirmDeleteLoan(null);
  };

  const handleAddDetected = (item: DetectedRecurringItem) => {
    openAddModal({
      name: `${item.merchant} EMI`,
      lender: item.merchant,
      emi: item.amount,
      dueDay: item.dueDay ?? 5,
    });
  };

  if (loansQuery.isLoading) {
    return (
      <View>
        <PlanHeroSkeleton />
        <PlanCardSkeleton count={2} />
      </View>
    );
  }

  if (loansQuery.isError) {
    return (
      <PlanInlineError
        title="Could not load loans"
        message="Unable to read your registered liabilities. Try again."
        onRetry={() => void loansQuery.refetch()}
      />
    );
  }

  return (
    <View style={styles.container}>
      {/* Detected recurring suggestions strip (shown only when backend returns items) */}
      {detectedItems.length > 0 ? (
        <View style={styles.detectedCard}>
          <View style={styles.detectedHeader}>
            <Sparkles size={16} color={COLORS.gold} />
            <Typography variant="bodyBold" color={COLORS.primary}>
              Suggested from your transactions
            </Typography>
          </View>
          {detectedItems.map((item) => (
            <View key={item.id} style={styles.detectedRow}>
              <View style={styles.detectedInfo}>
                <Typography variant="caption" color={COLORS.primary}>
                  {item.merchant}
                </Typography>
                <Typography variant="navigation" color={COLORS.textSecondary}>
                  {formatINR(item.amount)} / {item.period}
                </Typography>
              </View>
              <TouchableOpacity
                style={styles.addSuggestedBtn}
                onPress={() => handleAddDetected(item)}
                activeOpacity={0.8}
              >
                <Typography variant="navigation" color={COLORS.white}>
                  Add as loan
                </Typography>
              </TouchableOpacity>
            </View>
          ))}
        </View>
      ) : null}

      {/* Empty Debts State */}
      {loans.length === 0 ? (
        <View style={styles.emptyCard}>
          <Typography variant="cardHeading" color={COLORS.primary} align="center">
            No loans registered yet
          </Typography>
          <Typography variant="secondary" color={COLORS.textSecondary} align="center">
            Add your home, car, personal, education, or card EMIs to track total liabilities, merge due dates into your cash forecast, and test payoff strategies.
          </Typography>

          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => openAddModal()}
            activeOpacity={0.85}
          >
            <Plus size={18} color={COLORS.white} />
            <Typography variant="bodyBold" color={COLORS.white}>
              Add your first loan
            </Typography>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.secondaryLinkBtn}
            onPress={() => openAnalyseModal(null)}
            activeOpacity={0.8}
          >
            <Calculator size={16} color={COLORS.primary} />
            <Typography variant="caption" color={COLORS.primary}>
              Open standalone loan calculator
            </Typography>
          </TouchableOpacity>
        </View>
      ) : (
        <>
          {/* Summary Hero Card */}
          <View style={styles.heroCard}>
            <View style={styles.heroTopRow}>
              <Typography variant="caption" color="#9CA3AF">
                Total Outstanding Debt
              </Typography>
              {summary.emiToIncomePct != null ? (
                <View
                  style={[
                    styles.ratioBadge,
                    summary.emiToIncomePct > 40 ? styles.ratioBadgeHigh : styles.ratioBadgeOk,
                  ]}
                >
                  <Typography
                    variant="navigation"
                    color={summary.emiToIncomePct > 40 ? '#FCA5A5' : '#4ADE80'}
                  >
                    EMI/Income {Math.round(summary.emiToIncomePct)}%
                    {summary.emiToIncomePct > 40 ? ' · High' : ''}
                  </Typography>
                </View>
              ) : null}
            </View>

            <Typography variant="h1" color={COLORS.white}>
              {formatINR(roundMoney(summary.totalOutstanding))}
            </Typography>

            <View style={styles.heroDivider} />

            <View style={styles.heroBottomRow}>
              <View style={styles.heroStatCol}>
                <Typography variant="navigation" color="#9CA3AF">
                  Monthly EMI
                </Typography>
                <Typography variant="financial" color={COLORS.white}>
                  {formatINR(roundMoney(summary.totalMonthlyEmi))}
                </Typography>
              </View>
              <View style={styles.heroStatDivider} />
              <View style={styles.heroStatCol}>
                <Typography variant="navigation" color="#9CA3AF">
                  Blended Rate
                </Typography>
                <Typography variant="financial" color={COLORS.gold}>
                  {summary.blendedRate.toFixed(1)}% p.a.
                </Typography>
              </View>
              <View style={styles.heroStatDivider} />
              <View style={styles.heroStatCol}>
                <Typography variant="navigation" color="#9CA3AF">
                  EMI / Income
                </Typography>
                <Typography variant="financial" color={COLORS.white}>
                  {summary.emiToIncomePct != null
                    ? `${Math.round(summary.emiToIncomePct)}%`
                    : '—'}
                </Typography>
              </View>
            </View>
          </View>

          {/* Action Bar */}
          <View style={styles.actionRow}>
            <TouchableOpacity
              style={styles.addBtn}
              onPress={() => openAddModal()}
              activeOpacity={0.85}
            >
              <Plus size={16} color={COLORS.white} />
              <Typography variant="caption" color={COLORS.white}>
                Add loan
              </Typography>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.calcBtn}
              onPress={() => openAnalyseModal(null)}
              activeOpacity={0.8}
            >
              <Calculator size={16} color={COLORS.primary} />
              <Typography variant="caption" color={COLORS.primary}>
                Loan calculator
              </Typography>
            </TouchableOpacity>
          </View>

          {/* Registered Loan Cards */}
          <View style={styles.listStack}>
            {loans.map((loan) => {
              const orig = Math.max(loan.originalPrincipal ?? loan.outstandingPrincipal, loan.outstandingPrincipal);
              const repaidPct =
                orig > 0
                  ? Math.max(0, Math.min(100, Math.round(((orig - loan.outstandingPrincipal) / orig) * 100)))
                  : 0;
              const nextDue = computeNextDueDate(loan.dueDay);

              return (
                <View key={loan.id} style={styles.loanCard}>
                  <View style={styles.loanTopRow}>
                    <MerchantLogo name={loan.lender || loan.name} size={42} />
                    <View style={styles.loanTitleCol}>
                      <View style={styles.loanNameRow}>
                        <Typography variant="bodyBold" color={COLORS.primary} numberOfLines={1} style={styles.flexOne}>
                          {loan.name}
                        </Typography>
                        <View style={styles.typeBadge}>
                          <Typography variant="navigation" color={COLORS.primary}>
                            {LOAN_TYPE_LABELS[loan.type]}
                          </Typography>
                        </View>
                        <TouchableOpacity
                          onPress={() => setMenuLoan(loan)}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        >
                          <MoreVertical size={18} color={COLORS.textSecondary} />
                        </TouchableOpacity>
                      </View>
                      <Typography variant="caption" color={COLORS.textSecondary}>
                        {loan.lender} · {loan.annualRatePct.toFixed(2)}% p.a.
                      </Typography>
                    </View>
                  </View>

                  <View style={styles.loanMetricsRow}>
                    <View style={styles.loanMetric}>
                      <Typography variant="navigation" color={COLORS.textSecondary}>
                        Outstanding
                      </Typography>
                      <Typography variant="bodyBold" color={COLORS.primary}>
                        {formatINR(roundMoney(loan.outstandingPrincipal))}
                      </Typography>
                    </View>
                    <View style={styles.loanMetric}>
                      <Typography variant="navigation" color={COLORS.textSecondary}>
                        EMI
                      </Typography>
                      <Typography variant="bodyBold" color={COLORS.primary}>
                        {formatINR(roundMoney(loan.emi))}
                      </Typography>
                    </View>
                    <View style={styles.loanMetric}>
                      <Typography variant="navigation" color={COLORS.textSecondary}>
                        Tenure
                      </Typography>
                      <Typography variant="bodyBold" color={COLORS.primary}>
                        {loan.remainingMonths} mo
                      </Typography>
                    </View>
                    <View style={styles.loanMetric}>
                      <Typography variant="navigation" color={COLORS.textSecondary}>
                        Next Due
                      </Typography>
                      <Typography variant="caption" color={COLORS.primary}>
                        {nextDue.display}
                      </Typography>
                    </View>
                  </View>

                  <View style={styles.progressWrap}>
                    <View style={styles.progressLabels}>
                      <Typography variant="navigation" color={COLORS.textSecondary}>
                        Repayment progress
                      </Typography>
                      <Typography variant="navigation" color={COLORS.textSecondary}>
                        {repaidPct}% repaid
                      </Typography>
                    </View>
                    <ProgressBar percent={repaidPct} color={COLORS.gold} height={6} />
                  </View>

                  <View style={styles.loanFooter}>
                    <TouchableOpacity
                      style={styles.analyseBtn}
                      onPress={() => openAnalyseModal(loan)}
                      activeOpacity={0.8}
                    >
                      <Calculator size={14} color={COLORS.primary} />
                      <Typography variant="caption" color={COLORS.primary}>
                        Analyse
                      </Typography>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })}
          </View>

          {/* Portfolio Insights Card */}
          <View style={styles.insightCard}>
            <View style={styles.insightHeader}>
              <Typography variant="cardHeading" color={COLORS.primary}>
                Portfolio Insights
              </Typography>
              <TouchableOpacity
                style={styles.howLink}
                onPress={() => setHowItWorksTopic('dti')}
                activeOpacity={0.75}
              >
                <HelpCircle size={15} color={COLORS.gold} />
                <Typography variant="navigation" color={COLORS.gold}>
                  How is this calculated?
                </Typography>
              </TouchableOpacity>
            </View>

            {/* DTI & EMI-to-income */}
            <View style={styles.ratioGrid}>
              <View style={styles.ratioBox}>
                <Typography variant="navigation" color={COLORS.textSecondary}>
                  EMI-to-Income
                </Typography>
                <View style={styles.ratioValRow}>
                  <Typography variant="bodyBold" color={COLORS.primary}>
                    {summary.emiToIncomePct != null
                      ? `${Math.round(summary.emiToIncomePct)}%`
                      : 'N/A'}
                  </Typography>
                  {summary.emiToIncomePct != null && summary.emiToIncomePct > 40 ? (
                    <View style={styles.highFlag}>
                      <Typography variant="navigation" color={COLORS.error}>
                        High
                      </Typography>
                    </View>
                  ) : null}
                </View>
              </View>

              <View style={styles.ratioBox}>
                <Typography variant="navigation" color={COLORS.textSecondary}>
                  Debt-to-Annual Income
                </Typography>
                <View style={styles.ratioValRow}>
                  <Typography variant="bodyBold" color={COLORS.primary}>
                    {summary.dtiPct != null ? `${Math.round(summary.dtiPct)}%` : 'N/A'}
                  </Typography>
                  {summary.dtiPct != null && summary.dtiPct > 40 ? (
                    <View style={styles.highFlag}>
                      <Typography variant="navigation" color={COLORS.error}>
                        High
                      </Typography>
                    </View>
                  ) : null}
                </View>
              </View>
            </View>

            {/* Payoff Strategy: Avalanche vs Snowball */}
            <View style={styles.strategySection}>
              <View style={styles.insightHeader}>
                <Typography variant="bodyBold" color={COLORS.primary}>
                  Payoff Order
                </Typography>
                <TouchableOpacity
                  style={styles.howLink}
                  onPress={() => setHowItWorksTopic('strategy')}
                  activeOpacity={0.75}
                >
                  <HelpCircle size={15} color={COLORS.gold} />
                  <Typography variant="navigation" color={COLORS.gold}>
                    How is this calculated?
                  </Typography>
                </TouchableOpacity>
              </View>

              <View style={styles.strategySegment}>
                <TouchableOpacity
                  style={[
                    styles.strategyBtn,
                    strategy === 'avalanche' && styles.strategyBtnActive,
                  ]}
                  onPress={() => setStrategy('avalanche')}
                  activeOpacity={0.8}
                >
                  <Typography
                    variant="caption"
                    color={strategy === 'avalanche' ? COLORS.white : COLORS.primary}
                  >
                    Avalanche · Saves {formatINR(roundMoney(avalancheResult.interestSaved))}
                  </Typography>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.strategyBtn,
                    strategy === 'snowball' && styles.strategyBtnActive,
                  ]}
                  onPress={() => setStrategy('snowball')}
                  activeOpacity={0.8}
                >
                  <Typography
                    variant="caption"
                    color={strategy === 'snowball' ? COLORS.white : COLORS.primary}
                  >
                    Snowball · Saves {formatINR(roundMoney(snowballResult.interestSaved))}
                  </Typography>
                </TouchableOpacity>
              </View>

              <View style={styles.orderList}>
                {activeStrategyResult.orderedLoans.map((item, idx) => (
                  <View key={item.id} style={styles.orderRow}>
                    <View style={styles.orderBadge}>
                      <Typography variant="navigation" color={COLORS.white}>
                        {idx + 1}
                      </Typography>
                    </View>
                    <View style={styles.flexOne}>
                      <Typography variant="caption" color={COLORS.primary}>
                        {item.name}
                      </Typography>
                      <Typography variant="navigation" color={COLORS.textSecondary}>
                        {item.annualRatePct.toFixed(1)}% · Balance {formatINR(item.principal)}
                      </Typography>
                    </View>
                    <Typography variant="navigation" color={COLORS.textSecondary}>
                      {item.payoffMonth} mo
                    </Typography>
                  </View>
                ))}
              </View>
            </View>
          </View>
        </>
      )}

      {/* Card Action Menu Modal */}
      <Modal
        visible={Boolean(menuLoan)}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuLoan(null)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setMenuLoan(null)}
        >
          <View style={styles.menuSheet}>
            <Typography variant="bodyBold" color={COLORS.primary}>
              {menuLoan?.name}
            </Typography>
            <TouchableOpacity
              style={styles.menuRow}
              onPress={() => menuLoan && openAnalyseModal(menuLoan)}
            >
              <Calculator size={18} color={COLORS.primary} />
              <Typography variant="body" color={COLORS.primary}>
                Analyse loan
              </Typography>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.menuRow}
              onPress={() => menuLoan && openEditModal(menuLoan)}
            >
              <Edit3 size={18} color={COLORS.primary} />
              <Typography variant="body" color={COLORS.primary}>
                Edit loan
              </Typography>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.menuRow}
              onPress={() => {
                const target = menuLoan;
                setMenuLoan(null);
                if (target) setConfirmDeleteLoan(target);
              }}
            >
              <Trash2 size={18} color={COLORS.error} />
              <Typography variant="body" color={COLORS.error}>
                Delete loan
              </Typography>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        visible={Boolean(confirmDeleteLoan)}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmDeleteLoan(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.dialogCard}>
            <Typography variant="cardHeading" color={COLORS.primary}>
              Remove loan?
            </Typography>
            <Typography variant="secondary" color={COLORS.textSecondary}>
              This removes {confirmDeleteLoan?.name} from your register and upcoming forecast obligations.
            </Typography>
            <View style={styles.dialogActions}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setConfirmDeleteLoan(null)}
              >
                <Typography variant="caption" color={COLORS.primary}>
                  Cancel
                </Typography>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.deleteBtn}
                onPress={() => void handleConfirmDelete()}
              >
                <Typography variant="caption" color={COLORS.white}>
                  Delete
                </Typography>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* How Is This Calculated Sheet */}
      <Modal
        visible={Boolean(howItWorksTopic)}
        transparent
        animationType="slide"
        onRequestClose={() => setHowItWorksTopic(null)}
      >
        <View style={styles.sheetOverlay}>
          <View style={styles.explainSheet}>
            <View style={styles.insightHeader}>
              <Typography variant="cardHeading" color={COLORS.primary}>
                {howItWorksTopic === 'dti'
                  ? 'Debt & EMI Ratios'
                  : 'Avalanche vs Snowball'}
              </Typography>
              <TouchableOpacity onPress={() => setHowItWorksTopic(null)}>
                <X size={20} color={COLORS.primary} />
              </TouchableOpacity>
            </View>
            <Typography variant="secondary" color={COLORS.textSecondary}>
              {howItWorksTopic === 'dti'
                ? 'EMI-to-income divides your total monthly loan EMIs by your monthly income from your ledger. Debt-to-income compares total outstanding principal with your annualised income. Anything above 40% is flagged High.'
                : 'Avalanche targets the highest annual interest rate first to minimise total interest paid. Snowball targets the smallest balance first to clear individual loans sooner. As each loan finishes, its freed EMI rolls into the next loan in order.'}
            </Typography>
          </View>
        </View>
      </Modal>

      <LoanFormModal
        visible={formVisible}
        editingLoan={editingLoan}
        prefill={formPrefill}
        onClose={() => setFormVisible(false)}
        onSubmit={handleFormSubmit}
      />

      <LoanCalculatorModal
        visible={calcVisible}
        initialLoan={calcLoan}
        onClose={() => setCalcVisible(false)}
      />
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
  detectedCard: {
    backgroundColor: '#FAF5E8',
    borderRadius: SIZES.cardRadius,
    padding: SPACING.base,
    borderWidth: 1,
    borderColor: '#EBDCB4',
    gap: SPACING.sm,
  },
  detectedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  detectedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: SPACING.xs,
  },
  detectedInfo: {
    flex: 1,
  },
  addSuggestedBtn: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 2,
    borderRadius: SIZES.smallRadius,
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
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.primary,
    borderRadius: SIZES.heroRadius,
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.md + 2,
    width: '100%',
  },
  secondaryLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.sm,
  },
  heroCard: {
    backgroundColor: COLORS.primary,
    borderRadius: SIZES.heroRadius,
    padding: SPACING.xl,
    gap: SPACING.sm,
    ...SHADOWS.medium,
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  ratioBadge: {
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: SPACING.xs,
    borderRadius: SIZES.smallRadius,
    borderWidth: 1,
  },
  ratioBadgeOk: {
    backgroundColor: 'rgba(34, 197, 94, 0.14)',
    borderColor: 'rgba(34, 197, 94, 0.3)',
  },
  ratioBadgeHigh: {
    backgroundColor: 'rgba(220, 38, 38, 0.2)',
    borderColor: 'rgba(248, 113, 113, 0.45)',
  },
  heroDivider: {
    height: 1,
    backgroundColor: '#1E293B',
    marginVertical: SPACING.xs,
  },
  heroBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroStatCol: {
    flex: 1,
    gap: 2,
  },
  heroStatDivider: {
    width: 1,
    height: 30,
    backgroundColor: '#1E293B',
    marginHorizontal: SPACING.sm,
  },
  actionRow: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  addBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs + 2,
    backgroundColor: COLORS.primary,
    borderRadius: SIZES.radius,
    paddingVertical: SPACING.md,
  },
  calcBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs + 2,
    backgroundColor: COLORS.surface,
    borderRadius: SIZES.radius,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: SPACING.md,
  },
  listStack: {
    gap: SPACING.md,
  },
  loanCard: {
    backgroundColor: COLORS.surface,
    borderRadius: SIZES.cardRadius,
    padding: SPACING.base,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: SPACING.md,
    ...SHADOWS.soft,
  },
  loanTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  loanTitleCol: {
    flex: 1,
    gap: 2,
  },
  loanNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  typeBadge: {
    backgroundColor: COLORS.background,
    borderRadius: SIZES.smallRadius,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 2,
  },
  loanMetricsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  loanMetric: {
    flex: 1,
    gap: 2,
  },
  progressWrap: {
    gap: SPACING.xs + 2,
  },
  progressLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  loanFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  analyseBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs + 2,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: SIZES.smallRadius,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 2,
  },
  insightCard: {
    backgroundColor: COLORS.surface,
    borderRadius: SIZES.cardRadius,
    padding: SPACING.base,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: SPACING.base,
    ...SHADOWS.soft,
  },
  insightHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  howLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  ratioGrid: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  ratioBox: {
    flex: 1,
    backgroundColor: COLORS.background,
    borderRadius: SIZES.smallRadius,
    padding: SPACING.md,
    gap: SPACING.xs,
  },
  ratioValRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  highFlag: {
    backgroundColor: '#FEE2E2',
    borderRadius: SIZES.smallRadius,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 2,
  },
  strategySection: {
    gap: SPACING.md,
    paddingTop: SPACING.xs,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  strategySegment: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  strategyBtn: {
    flex: 1,
    backgroundColor: COLORS.background,
    borderRadius: SIZES.smallRadius,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: SPACING.sm + 2,
    paddingHorizontal: SPACING.sm,
    alignItems: 'center',
  },
  strategyBtnActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  orderList: {
    gap: SPACING.sm,
  },
  orderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    backgroundColor: COLORS.background,
    borderRadius: SIZES.smallRadius,
    padding: SPACING.md,
  },
  orderBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(17, 24, 39, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.xl,
  },
  menuSheet: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: COLORS.surface,
    borderRadius: SIZES.cardRadius,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  dialogCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: COLORS.surface,
    borderRadius: SIZES.cardRadius,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  dialogActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: SPACING.md,
  },
  cancelBtn: {
    paddingHorizontal: SPACING.base,
    paddingVertical: SPACING.sm,
    borderRadius: SIZES.smallRadius,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  deleteBtn: {
    backgroundColor: COLORS.error,
    paddingHorizontal: SPACING.base,
    paddingVertical: SPACING.sm,
    borderRadius: SIZES.smallRadius,
  },
  sheetOverlay: {
    flex: 1,
    backgroundColor: 'rgba(17, 24, 39, 0.45)',
    justifyContent: 'flex-end',
  },
  explainSheet: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: SIZES.heroRadius,
    borderTopRightRadius: SIZES.heroRadius,
    padding: SPACING.xl,
    gap: SPACING.md,
  },
});

