/// <reference types="jest" />
import {
  buildAmortization,
  compareScenarios,
  computeEmi,
  payoffOrder,
  roundMoney,
  solveRate,
  solveTenure,
} from '../loanMath';

describe('loanMath', () => {
  const fixedStart = new Date('2026-01-01T00:00:00.000Z');

  describe('computeEmi', () => {
    it('computes reference EMI for 10,00,000 at 9% over 120 months', () => {
      const emi = computeEmi(1000000, 9, 120);
      expect(Math.round(emi)).toBe(12668);
      expect(roundMoney(emi)).toBeCloseTo(12667.58, 2);
    });

    it('handles 0% interest rate without division by zero', () => {
      expect(computeEmi(120000, 0, 12)).toBe(10000);
    });

    it('returns 0 for non-positive principal or months', () => {
      expect(computeEmi(0, 9, 12)).toBe(0);
      expect(computeEmi(100000, 9, 0)).toBe(0);
      expect(computeEmi(-5000, 9, 12)).toBe(0);
    });
  });

  describe('buildAmortization & compareScenarios', () => {
    it('builds full 120-month schedule with zero closing balance', () => {
      const schedule = buildAmortization(1000000, 9, 120, { startDate: fixedStart });
      expect(schedule.months).toBe(120);
      expect(schedule.rows).toHaveLength(120);
      expect(schedule.rows[119].closingBalance).toBe(0);
      expect(schedule.totalPrincipalPaid).toBeCloseTo(1000000, 4);
      expect(schedule.totalInterest).toBeCloseTo(520109.26, 1);
      expect(schedule.payoffDateIso).toBe('2036-01-01');
    });

    it('handles 0% interest amortization cleanly', () => {
      const schedule = buildAmortization(120000, 0, 12, { startDate: fixedStart });
      expect(schedule.months).toBe(12);
      expect(schedule.totalInterest).toBe(0);
      expect(schedule.totalPayable).toBeCloseTo(120000, 6);
      expect(schedule.rows[11].closingBalance).toBe(0);
    });

    it('caps prepayment larger than remaining balance without negative closing balance', () => {
      const schedule = buildAmortization(100000, 10, 24, {
        prepayment: { month: 3, amount: 500000 },
        startDate: fixedStart,
      });

      expect(schedule.months).toBe(3);
      const lastRow = schedule.rows[schedule.rows.length - 1];
      expect(lastRow.closingBalance).toBe(0);
      expect(lastRow.prepayment).toBeLessThan(100000);
      expect(lastRow.prepayment).toBeGreaterThan(80000);
      expect(schedule.totalPrincipalPaid).toBeCloseTo(100000, 4);
    });

    it('clears loan early when extra monthly payment is provided and computes savings', () => {
      const base = buildAmortization(1000000, 9, 120, { startDate: fixedStart });
      const withExtra = buildAmortization(1000000, 9, 120, {
        extraMonthly: 5000,
        startDate: fixedStart,
      });

      const cmp = compareScenarios(base, withExtra);
      expect(withExtra.months).toBeLessThan(85);
      expect(cmp.monthsSaved).toBeGreaterThan(35);
      expect(cmp.interestSaved).toBeGreaterThan(150000);
      expect(cmp.totalPayableSaved).toBeCloseTo(cmp.interestSaved, 2);
    });

    it('applies rate change starting from the specified month', () => {
      const base = buildAmortization(500000, 10, 60, { startDate: fixedStart });
      const rateDrop = buildAmortization(500000, 10, 60, {
        rateChange: { month: 13, newRatePct: 7.5 },
        startDate: fixedStart,
      });

      expect(rateDrop.rows[11].annualRatePct).toBe(10);
      expect(rateDrop.rows[12].annualRatePct).toBe(7.5);
      expect(rateDrop.totalInterest).toBeLessThan(base.totalInterest);
    });
  });

  describe('solveRate & solveTenure', () => {
    it('solves annual interest rate from principal, EMI, and months', () => {
      const emi = computeEmi(1000000, 9, 120);
      const solved = solveRate(1000000, emi, 120);
      expect(solved).not.toBeNull();
      expect(solved!).toBeCloseTo(9, 4);
    });

    it('returns 0% when EMI equals principal / months and null when EMI is too low', () => {
      expect(solveRate(120000, 10000, 12)).toBe(0);
      expect(solveRate(120000, 9000, 12)).toBeNull();
    });

    it('solves tenure from principal, annual rate, and EMI', () => {
      const emi = computeEmi(1000000, 9, 120);
      expect(solveTenure(1000000, 9, emi)).toBe(120);
      expect(solveTenure(120000, 0, 10000)).toBe(12);
    });

    it('returns null when EMI does not cover monthly interest', () => {
      expect(solveTenure(1000000, 12, 9000)).toBeNull();
    });
  });

  describe('payoffOrder', () => {
    const loans = [
      { id: '1', name: 'Home Loan', principal: 500000, annualRatePct: 8.5, emi: 12000 },
      { id: '2', name: 'Credit Card', principal: 80000, annualRatePct: 24, emi: 5000 },
      { id: '3', name: 'Personal Loan', principal: 150000, annualRatePct: 14, emi: 7000 },
    ];

    it('orders avalanche by highest rate first and saves at least as much interest as snowball', () => {
      const avalanche = payoffOrder(loans, 'avalanche');
      const snowball = payoffOrder(loans, 'snowball');

      expect(avalanche.orderedLoans.map((l) => l.id)).toEqual(['2', '3', '1']);
      expect(snowball.orderedLoans.map((l) => l.id)).toEqual(['2', '3', '1']);

      // Test divergence when smallest balance has lower rate
      const divergent = [
        { id: 'a', name: 'Small Low Rate', principal: 40000, annualRatePct: 7, emi: 4000 },
        { id: 'b', name: 'Medium High Rate', principal: 120000, annualRatePct: 18, emi: 6000 },
        { id: 'c', name: 'Large Mid Rate', principal: 300000, annualRatePct: 11, emi: 10000 },
      ];
      const avDiv = payoffOrder(divergent, 'avalanche');
      const snDiv = payoffOrder(divergent, 'snowball');

      expect(avDiv.orderedLoans.map((l) => l.id)).toEqual(['b', 'c', 'a']);
      expect(snDiv.orderedLoans.map((l) => l.id)).toEqual(['a', 'b', 'c']);
      expect(avDiv.interestSaved).toBeGreaterThanOrEqual(snDiv.interestSaved);
      expect(avDiv.totalInterestPaid).toBeLessThanOrEqual(snDiv.totalInterestPaid);
    });

    it('handles empty loan list gracefully', () => {
      const empty = payoffOrder([], 'avalanche');
      expect(empty.orderedLoans).toEqual([]);
      expect(empty.interestSaved).toBe(0);
    });
  });
});
