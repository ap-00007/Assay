import { api } from './api';
import {
  fetchCashFlowForecast,
  fetchFinancialHealth,
  fetchUpcomingObligations,
  type CashFlowForecast,
  type FinancialHealth,
  type UpcomingObligationItem,
} from './finance';
import { TransactionService, type Transaction } from './transactions';
import { deriveStatus, computeFinancialHealthScore } from '../utils/habitStatus';
import type { Confidence, TodayData } from '../types/today';

function getMonthMetrics(now = new Date()) {
  const year = now.getFullYear();
  const month = now.getMonth();
  const dayOfMonth = now.getDate();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const daysRemaining = Math.max(1, daysInMonth - dayOfMonth + 1);
  return { year, month, dayOfMonth, daysInMonth, daysRemaining };
}

function isSameMonth(dateStr: string, year: number, month: number): boolean {
  const d = new Date(dateStr);
  return !Number.isNaN(d.getTime()) && d.getFullYear() === year && d.getMonth() === month;
}

function computeConfidence(transactions: Transaction[]): Confidence {
  if (transactions.length < 5) return 'low_data';
  const timestamps = transactions
    .map((t) => new Date(t.transaction_date).getTime())
    .filter((ts) => !Number.isNaN(ts));
  if (timestamps.length < 2) return 'low_data';
  const minTs = Math.min(...timestamps);
  const maxTs = Math.max(...timestamps);
  const spanDays = (maxTs - minTs) / (1000 * 60 * 60 * 24);
  return spanDays < 30 ? 'low_data' : 'high';
}

function computeTopCategory(
  transactions: Transaction[],
  year: number,
  month: number,
): { name: string; amount: number; deltaVsAvgPct: number } {
  const currentByCat: Record<string, number> = {};
  const priorByCat: Record<string, number> = {};
  const threeMonthsAgo = new Date(year, month - 3, 1).getTime();
  const thisMonthStart = new Date(year, month, 1).getTime();

  for (const tx of transactions) {
    if (tx.type !== 'debit' || tx.is_internal_transfer) continue;
    const d = new Date(tx.transaction_date);
    const ts = d.getTime();
    if (Number.isNaN(ts)) continue;
    const cat = tx.category || 'Other';
    if (d.getFullYear() === year && d.getMonth() === month) {
      currentByCat[cat] = (currentByCat[cat] || 0) + tx.amount;
    } else if (ts >= threeMonthsAgo && ts < thisMonthStart) {
      priorByCat[cat] = (priorByCat[cat] || 0) + tx.amount;
    }
  }

  const entries = Object.entries(currentByCat).sort((a, b) => b[1] - a[1]);
  if (entries.length === 0) {
    return { name: 'General', amount: 0, deltaVsAvgPct: 0 };
  }

  const [name, amount] = entries[0];
  const priorAvg = (priorByCat[name] || 0) / 3;
  const deltaVsAvgPct =
    priorAvg > 0 ? Math.round(((amount - priorAvg) / priorAvg) * 100) : 0;

  return { name, amount: Math.round(amount), deltaVsAvgPct };
}

function computeAnomalies(
  transactions: Transaction[],
  year: number,
  month: number,
): TodayData['anomalies'] {
  const currentDebits = transactions.filter(
    (t) => t.type === 'debit' && !t.is_internal_transfer && isSameMonth(t.transaction_date, year, month),
  );
  if (currentDebits.length < 3) return [];

  const avg =
    currentDebits.reduce((sum, t) => sum + t.amount, 0) / currentDebits.length;

  return currentDebits
    .filter((t) => t.amount > Math.max(avg * 2.2, 2500))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 3)
    .map((t) => ({
      id: t.id,
      title: t.merchant_name || t.category,
      detail: `${t.category} • Unusual spend`,
      amount: Math.round(t.amount),
    }));
}

export async function getToday(totalBalance: number): Promise<TodayData> {
  try {
    const res = await api.get<TodayData>('/today');
    if (res.data && typeof res.data.status === 'string') {
      return res.data;
    }
  } catch {
    // Endpoint not available yet; fall back to composing from existing endpoints.
  }

  const [forecastRes, obligationsRes, txRes, healthRes] = await Promise.allSettled([
    fetchCashFlowForecast(6, {
      include_income: true,
      include_essential: true,
      include_discretionary: true,
      include_debt: true,
      include_obligations: true,
    }),
    fetchUpcomingObligations(6),
    TransactionService.fetchFromBackend().catch(() =>
      TransactionService.getTransactions(),
    ),
    fetchFinancialHealth(),
  ]);

  const forecast: CashFlowForecast | null =
    forecastRes.status === 'fulfilled' ? forecastRes.value : null;
  const backendHealth: FinancialHealth | null =
    healthRes.status === 'fulfilled' ? healthRes.value : null;
  const rawObligations: UpcomingObligationItem[] =
    obligationsRes.status === 'fulfilled'
      ? obligationsRes.value.obligations ?? []
      : [];
  const transactions: Transaction[] =
    txRes.status === 'fulfilled' ? txRes.value : TransactionService.getTransactions();

  const { year, month, dayOfMonth, daysInMonth, daysRemaining } = getMonthMetrics();
  const confidence = computeConfidence(transactions);

  // Current-month spend & income
  let spentTotal = 0;
  let spentEssential = 0;
  let spentDiscretionary = 0;
  let incomeReceived = 0;

  for (const tx of transactions) {
    if (tx.is_internal_transfer || !isSameMonth(tx.transaction_date, year, month)) {
      continue;
    }
    if (tx.type === 'credit') {
      incomeReceived += tx.amount;
    } else {
      spentTotal += tx.amount;
      if (tx.is_discretionary) {
        spentDiscretionary += tx.amount;
      } else {
        spentEssential += tx.amount;
      }
    }
  }

  // Fallback to forecast run-rate if no current-month transactions yet
  if (spentTotal === 0 && forecast) {
    spentEssential = Math.round(forecast.monthly_essential + forecast.monthly_debt);
    spentDiscretionary = Math.round(forecast.monthly_discretionary);
    spentTotal = spentEssential + spentDiscretionary;
  }
  if (incomeReceived === 0 && forecast) {
    incomeReceived = Math.round(forecast.monthly_income);
  }

  // Deduplicate obligations and keep next 7 days (or upcoming)
  const uniqueObligations = rawObligations.filter(
    (item, index, all) => all.findIndex((o) => o.name === item.name) === index,
  );
  const obligationsDue = uniqueObligations.reduce(
    (sum, item) => sum + (Number(item.amount) || 0),
    0,
  );

  const moneyLeft = Math.round(incomeReceived - spentTotal - obligationsDue);
  const safeToSpendToday = Math.max(
    0,
    Math.round((moneyLeft - obligationsDue) / daysRemaining),
  );

  const expectedMonthlySpend =
    forecast != null
      ? forecast.monthly_essential +
        forecast.monthly_discretionary +
        forecast.monthly_debt
      : Math.max(spentTotal, 1);
  const expectedSoFar = (expectedMonthlySpend * dayOfMonth) / daysInMonth;
  const paceRatio =
    expectedSoFar > 0 ? Number((spentTotal / expectedSoFar).toFixed(2)) : 1;

  const firstProj = (forecast as any)?.projections?.[0] as
    | { projected_balance?: number; low?: number; high?: number }
    | undefined;
  const likelyProjection = Math.round(
    firstProj?.projected_balance ?? totalBalance + moneyLeft,
  );
  const reserveFloor = Math.round(
    forecast ? forecast.monthly_essential * 0.5 : 10000,
  );

  // Use forecast low/high band if available; otherwise omit range
  const hasProjectionRange =
    typeof firstProj?.low === 'number' && typeof firstProj?.high === 'number';
  const worstCase = hasProjectionRange ? Math.round(firstProj!.low!) : likelyProjection;
  const bestCase = hasProjectionRange ? Math.round(firstProj!.high!) : likelyProjection;

  const discretionaryShare =
    spentTotal > 0 ? spentDiscretionary / spentTotal : 0;

  const status = deriveStatus({
    worstCaseProjection: worstCase,
    reserveFloor,
    paceRatio,
    discretionaryShare,
    confidence,
  });

  const topCategory = computeTopCategory(transactions, year, month);
  const anomalies = computeAnomalies(transactions, year, month);

  const dailyBurnRate = dayOfMonth > 0 ? spentTotal / dayOfMonth : 0;
  const hasCategorySpike50Pct = topCategory.deltaVsAvgPct >= 50;
  const localHealthScore = computeFinancialHealthScore({
    hasTransactions: transactions.length > 0 || spentTotal > 0 || incomeReceived > 0,
    income: incomeReceived,
    spent: spentTotal,
    fixedExpenses: spentEssential,
    dailyBurnRate,
    daysInMonth,
    hasCategorySpike50Pct,
  });

  // Prefer backend financial-health score (computed on latest active ledger month)
  // and keep the numeric score aligned with the derived status badge.
  let finalScore =
    backendHealth && typeof backendHealth.health_score === 'number'
      ? Math.round(backendHealth.health_score)
      : localHealthScore.score;
  const deductions = [...localHealthScore.deductions];
  if (status === 'at_risk' && finalScore > 58) {
    finalScore = 58;
    deductions.unshift('Projected balance falls below reserve floor');
  } else if (status === 'watch' && finalScore > 84) {
    finalScore = 84;
    deductions.unshift('Spending pace above baseline');
  }
  const healthScore = { score: Math.max(0, Math.min(100, finalScore)), deductions };

  const insight =
    confidence === 'low_data'
      ? 'We are still learning your spending patterns as more transactions sync.'
      : status === 'at_risk'
        ? 'Your worst-case month-end balance dips below your reserve floor.'
        : status === 'watch'
          ? `Your spending pace is ${Math.round(paceRatio * 100)}% of your usual monthly rate.`
          : 'Your spending pace is steady and comfortably within your monthly plan.';

  const action =
    status === 'at_risk'
      ? {
          title: 'Review upcoming bills & trim discretionary spend',
          cta: 'Ask Copilot',
          copilotPrompt:
            'My worst-case month-end projection is below my reserve floor. Where can I cut back this week?',
        }
      : status === 'watch'
        ? {
            title: `Keep an eye on ${topCategory.name} this week`,
            cta: 'Review Pace',
            copilotPrompt: `My spending pace is ${Math.round(paceRatio * 100)}% of normal, led by ${topCategory.name}. What should I adjust?`,
          }
        : {
            title: 'Allocate surplus toward your savings goal',
            cta: 'Optimize',
            copilotPrompt:
              'I am on track this month. How should I allocate my remaining surplus?',
          };

  return {
    status,
    confidence,
    projection: {
      likely: likelyProjection,
      worstCase,
      bestCase,
    },
    reserveFloor,
    spent: {
      total: Math.round(spentTotal),
      essential: Math.round(spentEssential),
      discretionary: Math.round(spentDiscretionary),
    },
    moneyLeft,
    pace: {
      dayOfMonth,
      daysInMonth,
      ratio: paceRatio,
    },
    safeToSpendToday,
    topCategory,
    insight,
    action,
    anomalies,
    obligations: uniqueObligations.slice(0, 3).map((o) => ({
      id: o.id,
      name: o.name,
      amount: Math.round(o.amount),
      dueDate: o.due_date,
    })),
    totalBalance: Math.round(totalBalance),
    healthScore,
    hasProjectionRange,
    moneyLeftBreakdown: {
      incomeReceived: Math.round(incomeReceived),
      spentSoFar: Math.round(spentTotal),
      obligationsDue: Math.round(obligationsDue),
    },
  };
}
