import type { Confidence, HabitStatus } from '../types/today';

// Named thresholds — backend will own these later.
export const PACE_WATCH_RATIO_THRESHOLD = 1.15;
export const DISCRETIONARY_WATCH_SHARE_DELTA = 0.15; // 15 percentage points above baseline
export const DEFAULT_DISCRETIONARY_BASELINE_SHARE = 0.35;

export interface DeriveStatusInput {
  worstCaseProjection: number;
  reserveFloor: number;
  paceRatio: number;
  discretionaryShare?: number;
  baselineDiscretionaryShare?: number;
  confidence?: Confidence;
}

/**
 * Pure status derivation for the Today screen.
 * - `at_risk` if worst-case projection falls below the reserve floor.
 * - `watch` if pace ratio > 1.15 OR discretionary share is well above baseline.
 * - `on_track` otherwise (including `low_data` unless already at risk/watch).
 */
export function deriveStatus({
  worstCaseProjection,
  reserveFloor,
  paceRatio,
  discretionaryShare,
  baselineDiscretionaryShare = DEFAULT_DISCRETIONARY_BASELINE_SHARE,
  confidence = 'high',
}: DeriveStatusInput): HabitStatus {
  if (confidence === 'low_data') {
    return 'on_track';
  }

  if (worstCaseProjection < reserveFloor) {
    return 'at_risk';
  }

  const discretionaryAboveBaseline =
    typeof discretionaryShare === 'number' &&
    discretionaryShare - baselineDiscretionaryShare > DISCRETIONARY_WATCH_SHARE_DELTA;

  if (paceRatio > PACE_WATCH_RATIO_THRESHOLD || discretionaryAboveBaseline) {
    return 'watch';
  }

  return 'on_track';
}

export interface FinancialHealthScoreInput {
  hasTransactions: boolean;
  income: number;
  spent: number;
  fixedExpenses: number;
  dailyBurnRate: number;
  daysInMonth: number;
  hasCategorySpike50Pct: boolean;
}

export function computeFinancialHealthScore({
  hasTransactions,
  income,
  spent,
  fixedExpenses,
  dailyBurnRate,
  daysInMonth,
  hasCategorySpike50Pct,
}: FinancialHealthScoreInput): { score: number; deductions: string[] } {
  if (!hasTransactions) {
    return { score: 0, deductions: ['No transactions yet'] };
  }

  let score = 100;
  const deductions: string[] = [];

  // 1. Savings Rate
  const savingsRate = income > 0 ? (income - spent) / income : -1;
  if (savingsRate < 0) {
    score -= 35;
    deductions.push('Spending exceeds income (-35)');
  } else if (savingsRate < 0.1) {
    score -= 25;
    deductions.push('Savings rate under 10% (-25)');
  } else if (savingsRate < 0.2) {
    score -= 10;
    deductions.push('Savings rate 10–19.9% (-10)');
  }

  // 2. Fixed Bills Load (> 60% of income)
  if (income > 0 && fixedExpenses / income > 0.6) {
    score -= 15;
    deductions.push('Fixed bills over 60% of income (-15)');
  }

  // 3. Month-End Cash Projection (< 0)
  const projectedMonthEnd = income - dailyBurnRate * daysInMonth;
  if (projectedMonthEnd < 0) {
    score -= 25;
    deductions.push('Projected month-end below ₹0 (-25)');
  }

  // 4. Sudden Spending Spike (>= 50% vs last month)
  if (hasCategorySpike50Pct) {
    score -= 10;
    deductions.push('Category spend jumped 50%+ (-10)');
  }

  return {
    score: Math.max(0, Math.min(100, score)),
    deductions,
  };
}
