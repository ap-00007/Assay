/**
 * Pure deterministic loan & debt payoff mathematics.
 * No React imports. Intermediate values retain full floating-point precision;
 * callers format/round for display only.
 */

export interface PrepaymentOption {
  month: number;
  amount: number;
}

export interface RateChangeOption {
  month: number;
  newRatePct: number;
}

export interface AmortizationOptions {
  extraMonthly?: number;
  prepayment?: PrepaymentOption;
  rateChange?: RateChangeOption;
  startDate?: Date;
}

export interface AmortizationRow {
  month: number;
  openingBalance: number;
  emi: number;
  interest: number;
  principal: number;
  extraPayment: number;
  prepayment: number;
  totalPayment: number;
  closingBalance: number;
  annualRatePct: number;
}

export interface AmortizationSchedule {
  initialEmi: number;
  months: number;
  totalInterest: number;
  totalPrincipalPaid: number;
  totalPayable: number;
  payoffDateIso: string;
  rows: AmortizationRow[];
}

export interface LoanScenarioComparison {
  base: AmortizationSchedule;
  scenario: AmortizationSchedule;
  interestSaved: number;
  monthsSaved: number;
  totalPayableSaved: number;
}

export interface PayoffLoanInput {
  id: string;
  name: string;
  principal: number;
  annualRatePct: number;
  emi: number;
  remainingMonths?: number;
}

export interface PayoffLoanOrderItem {
  id: string;
  name: string;
  principal: number;
  annualRatePct: number;
  emi: number;
  payoffMonth: number;
  interestPaid: number;
}

export interface PayoffStrategyResult {
  strategy: 'avalanche' | 'snowball';
  orderedLoans: PayoffLoanOrderItem[];
  totalInterestPaid: number;
  baselineTotalInterest: number;
  interestSaved: number;
  totalMonths: number;
  baselineMonths: number;
  monthsSaved: number;
}

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function addMonthsIso(startDate: Date, monthsToAdd: number): string {
  const d = new Date(startDate.getTime());
  const targetMonth = d.getMonth() + monthsToAdd;
  d.setMonth(targetMonth);
  return d.toISOString().slice(0, 10);
}

/**
 * Standard reducing-balance EMI formula.
 * Handles 0% annual interest cleanly without division by zero.
 */
export function computeEmi(
  principal: number,
  annualRatePct: number,
  months: number,
): number {
  if (!Number.isFinite(principal) || !Number.isFinite(annualRatePct) || !Number.isFinite(months)) {
    return 0;
  }
  if (principal <= 0 || months <= 0) {
    return 0;
  }
  if (annualRatePct <= 0) {
    return principal / months;
  }
  const r = annualRatePct / 12 / 100;
  const factor = Math.pow(1 + r, months);
  if (!Number.isFinite(factor) || factor === 1) {
    return principal / months;
  }
  return (principal * r * factor) / (factor - 1);
}

/**
 * Build a month-by-month amortization schedule with optional extra monthly payments,
 * a one-time lump-sum prepayment, and/or an annual rate change starting from a given month.
 */
export function buildAmortization(
  principal: number,
  annualRatePct: number,
  months: number,
  opts?: AmortizationOptions,
): AmortizationSchedule {
  const startDate = opts?.startDate ?? new Date();
  if (
    !Number.isFinite(principal) ||
    !Number.isFinite(months) ||
    principal <= 0 ||
    months <= 0
  ) {
    return {
      initialEmi: 0,
      months: 0,
      totalInterest: 0,
      totalPrincipalPaid: 0,
      totalPayable: 0,
      payoffDateIso: addMonthsIso(startDate, 0),
      rows: [],
    };
  }

  const baseRate = Math.max(0, Number.isFinite(annualRatePct) ? annualRatePct : 0);
  const scheduledMonths = Math.max(1, Math.round(months));
  const initialEmi = computeEmi(principal, baseRate, scheduledMonths);
  const extraMonthly = Math.max(0, opts?.extraMonthly ?? 0);
  const prepaymentMonth = opts?.prepayment ? Math.max(1, Math.round(opts.prepayment.month)) : null;
  const prepaymentAmount = opts?.prepayment ? Math.max(0, opts.prepayment.amount) : 0;
  const rateChangeMonth = opts?.rateChange ? Math.max(1, Math.round(opts.rateChange.month)) : null;
  const newRatePct = opts?.rateChange ? Math.max(0, opts.rateChange.newRatePct) : baseRate;

  const rows: AmortizationRow[] = [];
  let balance = principal;
  let currentRatePct = baseRate;
  let currentScheduledEmi = initialEmi;
  let totalInterest = 0;
  let totalPrincipalPaid = 0;

  // Guard against degenerate infinite loops if a rate hike exceeds payment.
  const maxIterations = Math.max(scheduledMonths * 4, 1200);

  for (let m = 1; m <= maxIterations && balance > 1e-8; m++) {
    if (rateChangeMonth !== null && m === rateChangeMonth) {
      currentRatePct = newRatePct;
      const remainingScheduled = Math.max(1, scheduledMonths - m + 1);
      currentScheduledEmi = computeEmi(balance, currentRatePct, remainingScheduled);
    }

    const openingBalance = balance;
    const monthlyRate = currentRatePct / 12 / 100;
    const interest = openingBalance * monthlyRate;

    const scheduledPrincipalTarget = Math.max(0, currentScheduledEmi - interest);
    const principalFromEmi = Math.min(openingBalance, scheduledPrincipalTarget);
    let remainingBalance = openingBalance - principalFromEmi;

    const extraApplied = remainingBalance > 0 ? Math.min(remainingBalance, extraMonthly) : 0;
    remainingBalance -= extraApplied;

    const lumpTarget = prepaymentMonth === m ? prepaymentAmount : 0;
    const prepaymentApplied = remainingBalance > 0 ? Math.min(remainingBalance, lumpTarget) : 0;
    remainingBalance -= prepaymentApplied;

    // Clean residual floating-point dust on final scheduled month when no distortion occurred
    if (remainingBalance < 1e-6) {
      remainingBalance = 0;
    }

    const totalPrincipalThisMonth = openingBalance - remainingBalance;
    const totalPayment = interest + totalPrincipalThisMonth;
    const effectiveEmiPaid = interest + principalFromEmi;

    totalInterest += interest;
    totalPrincipalPaid += totalPrincipalThisMonth;

    rows.push({
      month: m,
      openingBalance,
      emi: effectiveEmiPaid,
      interest,
      principal: principalFromEmi,
      extraPayment: extraApplied,
      prepayment: prepaymentApplied,
      totalPayment,
      closingBalance: remainingBalance,
      annualRatePct: currentRatePct,
    });

    balance = remainingBalance;
  }

  return {
    initialEmi,
    months: rows.length,
    totalInterest,
    totalPrincipalPaid,
    totalPayable: totalPrincipalPaid + totalInterest,
    payoffDateIso: addMonthsIso(startDate, rows.length),
    rows,
  };
}

/**
 * Solve annual interest rate (%) given principal, monthly EMI, and tenure (months) via bisection.
 * Returns null if inputs are invalid or total payments are below principal.
 */
export function solveRate(
  principal: number,
  emi: number,
  months: number,
): number | null {
  if (
    !Number.isFinite(principal) ||
    !Number.isFinite(emi) ||
    !Number.isFinite(months) ||
    principal <= 0 ||
    emi <= 0 ||
    months <= 0
  ) {
    return null;
  }

  const zeroRateEmi = principal / months;
  if (emi < zeroRateEmi - 1e-6) {
    return null;
  }
  if (Math.abs(emi - zeroRateEmi) <= 1e-6) {
    return 0;
  }

  let low = 0;
  let high = 200;
  // Expand upper bound if EMI corresponds to an ultra-high rate
  while (computeEmi(principal, high, months) < emi && high < 10000) {
    high *= 2;
  }
  if (computeEmi(principal, high, months) < emi) {
    return null;
  }

  for (let i = 0; i < 100; i++) {
    const mid = (low + high) / 2;
    const guessEmi = computeEmi(principal, mid, months);
    if (guessEmi < emi) {
      low = mid;
    } else {
      high = mid;
    }
  }

  return (low + high) / 2;
}

/**
 * Solve remaining tenure in months given principal, annual interest rate (%), and monthly EMI.
 * Returns null if EMI is not enough to cover the first month's interest.
 */
export function solveTenure(
  principal: number,
  annualRatePct: number,
  emi: number,
): number | null {
  if (
    !Number.isFinite(principal) ||
    !Number.isFinite(annualRatePct) ||
    !Number.isFinite(emi) ||
    principal <= 0 ||
    emi <= 0
  ) {
    return null;
  }

  const rate = Math.max(0, annualRatePct);
  if (rate === 0) {
    const exact = principal / emi;
    const rounded = Math.round(exact);
    return Math.abs(exact - rounded) < 1e-6 ? rounded : Math.ceil(exact);
  }

  const r = rate / 12 / 100;
  const firstMonthInterest = principal * r;
  if (emi <= firstMonthInterest + 1e-8) {
    return null;
  }

  const exact = Math.log(emi / (emi - firstMonthInterest)) / Math.log(1 + r);
  if (!Number.isFinite(exact) || exact <= 0) {
    return null;
  }
  const rounded = Math.round(exact);
  return Math.abs(exact - rounded) < 1e-6 ? rounded : Math.ceil(exact);
}

/**
 * Compare a baseline amortization schedule against an altered scenario.
 */
export function compareScenarios(
  base: AmortizationSchedule,
  scenario: AmortizationSchedule,
): LoanScenarioComparison {
  return {
    base,
    scenario,
    interestSaved: base.totalInterest - scenario.totalInterest,
    monthsSaved: base.months - scenario.months,
    totalPayableSaved: base.totalPayable - scenario.totalPayable,
  };
}

function simulateIndividualBaseline(loan: PayoffLoanInput) {
  let balance = Math.max(0, loan.principal);
  const r = Math.max(0, loan.annualRatePct) / 12 / 100;
  const effectiveEmi =
    loan.emi > 0
      ? loan.emi
      : computeEmi(balance, loan.annualRatePct, loan.remainingMonths ?? 12);

  let interestPaid = 0;
  let months = 0;
  const maxMonths = 1200;

  while (balance > 1e-6 && months < maxMonths) {
    months++;
    const interest = balance * r;
    const payment = Math.min(balance + interest, effectiveEmi);
    if (payment <= interest + 1e-9 && r > 0) {
      // Cannot amortize at this EMI; fall back to remainingMonths schedule if supplied
      const fallback = buildAmortization(
        loan.principal,
        loan.annualRatePct,
        loan.remainingMonths ?? 12,
      );
      return {
        interestPaid: fallback.totalInterest,
        months: fallback.months,
      };
    }
    const principalPaid = payment - interest;
    balance = Math.max(0, balance - principalPaid);
    if (balance < 1e-6) balance = 0;
    interestPaid += interest;
  }

  return { interestPaid, months };
}

/**
 * Rank loans by avalanche (highest rate first) or snowball (smallest balance first),
 * and simulate month-by-month EMI rollover against baseline minimum-only payments.
 */
export function payoffOrder(
  loans: PayoffLoanInput[],
  strategy: 'avalanche' | 'snowball',
): PayoffStrategyResult {
  const validLoans = loans.filter((l) => l.principal > 0);
  if (validLoans.length === 0) {
    return {
      strategy,
      orderedLoans: [],
      totalInterestPaid: 0,
      baselineTotalInterest: 0,
      interestSaved: 0,
      totalMonths: 0,
      baselineMonths: 0,
      monthsSaved: 0,
    };
  }

  const sorted = [...validLoans].sort((a, b) => {
    if (strategy === 'avalanche') {
      if (b.annualRatePct !== a.annualRatePct) {
        return b.annualRatePct - a.annualRatePct;
      }
      return a.principal - b.principal;
    }
    if (a.principal !== b.principal) {
      return a.principal - b.principal;
    }
    return b.annualRatePct - a.annualRatePct;
  });

  // Baseline: each loan paid independently with its own EMI (no rollover)
  let baselineTotalInterest = 0;
  let baselineMonths = 0;
  for (const loan of sorted) {
    const baseRes = simulateIndividualBaseline(loan);
    baselineTotalInterest += baseRes.interestPaid;
    if (baseRes.months > baselineMonths) {
      baselineMonths = baseRes.months;
    }
  }

  // Strategy simulation with freed-EMI rollover
  const state = sorted.map((loan) => {
    const fallbackEmi =
      loan.emi > 0
        ? loan.emi
        : computeEmi(loan.principal, loan.annualRatePct, loan.remainingMonths ?? 12);
    const minMonthly = Math.max(fallbackEmi, loan.principal * (Math.max(0, loan.annualRatePct) / 12 / 100) + 1);
    return {
      id: loan.id,
      name: loan.name,
      initialPrincipal: loan.principal,
      annualRatePct: Math.max(0, loan.annualRatePct),
      balance: loan.principal,
      emi: loan.emi > 0 ? loan.emi : minMonthly,
      interestPaid: 0,
      payoffMonth: 0,
    };
  });

  const totalMonthlyBudget = state.reduce((sum, l) => sum + l.emi, 0);
  let month = 0;
  const maxMonths = 1200;

  while (state.some((l) => l.balance > 1e-6) && month < maxMonths) {
    month++;
    let remainingBudget = totalMonthlyBudget;

    // 1. Accrue interest and pay scheduled minimum EMI on each active loan
    for (const item of state) {
      if (item.balance <= 1e-6) continue;
      const monthlyRate = item.annualRatePct / 12 / 100;
      const interest = item.balance * monthlyRate;
      const due = item.balance + interest;
      const payment = Math.min(due, item.emi, remainingBudget);
      remainingBudget -= payment;
      const principalPaid = payment - interest;
      item.interestPaid += interest;
      item.balance = Math.max(0, item.balance - principalPaid);
      if (item.balance < 1e-6) {
        item.balance = 0;
        if (item.payoffMonth === 0) item.payoffMonth = month;
      }
    }

    // 2. Roll over any freed budget in priority order
    if (remainingBudget > 1e-6) {
      for (const item of state) {
        if (item.balance <= 1e-6 || remainingBudget <= 1e-6) continue;
        const extra = Math.min(item.balance, remainingBudget);
        item.balance -= extra;
        remainingBudget -= extra;
        if (item.balance < 1e-6) {
          item.balance = 0;
          if (item.payoffMonth === 0) item.payoffMonth = month;
        }
      }
    }
  }

  const totalInterestPaid = state.reduce((sum, l) => sum + l.interestPaid, 0);
  const totalMonths = state.reduce((max, l) => Math.max(max, l.payoffMonth || month), 0);

  return {
    strategy,
    orderedLoans: state.map((s) => ({
      id: s.id,
      name: s.name,
      principal: s.initialPrincipal,
      annualRatePct: s.annualRatePct,
      emi: s.emi,
      payoffMonth: s.payoffMonth || month,
      interestPaid: s.interestPaid,
    })),
    totalInterestPaid,
    baselineTotalInterest,
    interestSaved: Math.max(0, baselineTotalInterest - totalInterestPaid),
    totalMonths,
    baselineMonths,
    monthsSaved: Math.max(0, baselineMonths - totalMonths),
  };
}

