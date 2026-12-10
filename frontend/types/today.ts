export type HabitStatus = 'on_track' | 'watch' | 'at_risk';
export type Confidence = 'high' | 'low_data';

export interface TodayData {
  status: HabitStatus;
  confidence: Confidence;
  projection: { likely: number; worstCase: number; bestCase: number };
  reserveFloor: number;
  spent: { total: number; essential: number; discretionary: number };
  moneyLeft: number;
  pace: { dayOfMonth: number; daysInMonth: number; ratio: number }; // spentSoFar / expectedSoFar
  safeToSpendToday: number;
  topCategory: { name: string; amount: number; deltaVsAvgPct: number };
  insight: string | null;
  action: { title: string; cta: string; copilotPrompt: string } | null;
  anomalies: { id: string; title: string; detail: string; amount?: number }[];
  obligations: { id: string; name: string; amount: number; dueDate: string }[];
  totalBalance: number;
  healthScore: {
    score: number;
    deductions: string[];
  };
  /** True when projection range (worstCase/bestCase) is available and meaningful. */
  hasProjectionRange?: boolean;
  /** Optional breakdown for the "How is this calculated?" modal. */
  moneyLeftBreakdown?: {
    incomeReceived: number;
    spentSoFar: number;
    obligationsDue: number;
  };
}
