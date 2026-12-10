export type PlanTabKey = 'debts' | 'forecast' | 'scenarios' | 'goals';

export type LoanType =
  | 'home'
  | 'car'
  | 'personal'
  | 'credit_card'
  | 'education'
  | 'other';

export interface Loan {
  id: string;
  name: string;
  lender: string;
  type: LoanType;
  /** Original principal if known (used to compute repayment progress). Defaults to outstandingPrincipal when omitted. */
  originalPrincipal?: number;
  outstandingPrincipal: number;
  annualRatePct: number;
  emi: number;
  remainingMonths: number;
  /** Day of month (1-31) when EMI is due */
  dueDay: number;
  createdAt: string;
  updatedAt: string;
}

export type CreateLoanInput = Omit<Loan, 'id' | 'createdAt' | 'updatedAt'>;
export type UpdateLoanInput = Partial<CreateLoanInput>;

export interface DetectedRecurringItem {
  id: string;
  merchant: string;
  amount: number;
  period: 'monthly' | 'quarterly' | 'weekly' | string;
  dueDay?: number;
}

export interface Goal {
  id: string;
  name: string;
  targetAmount: number;
  currentSaved: number;
  /** ISO date string YYYY-MM-DD */
  targetDate: string;
  createdAt: string;
  updatedAt: string;
}

export type CreateGoalInput = Omit<Goal, 'id' | 'createdAt' | 'updatedAt'>;
export type UpdateGoalInput = Partial<CreateGoalInput>;

export interface SavedScenario {
  id: string;
  name: string;
  monthlyIncome: number;
  monthlyExpenses: number;
  monthlyDebt: number;
  oneTimeExpense: number;
  monthlySavings: number;
  baselineEndingBalance: number;
  revisedEndingBalance: number;
  horizonMonths: number;
  createdAt: string;
}

export type CreateSavedScenarioInput = Omit<SavedScenario, 'id' | 'createdAt'>;

export interface LoanScenarioResult {
  principal: number;
  annualRatePct: number;
  months: number;
  extraMonthly: number;
  prepayment?: { month: number; amount: number };
  rateChange?: { month: number; newRatePct: number };
  baseEmi: number;
  baseTotalInterest: number;
  baseTotalPayable: number;
  basePayoffDateIso: string;
  scenarioTotalInterest: number;
  scenarioTotalPayable: number;
  scenarioPayoffDateIso: string;
  monthsSaved: number;
  interestSaved: number;
}

