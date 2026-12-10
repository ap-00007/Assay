import {
  deriveStatus,
  PACE_WATCH_RATIO_THRESHOLD,
  computeFinancialHealthScore,
} from '../habitStatus';

describe('deriveStatus', () => {
  it('returns at_risk when worstCaseProjection is below reserveFloor', () => {
    expect(
      deriveStatus({
        worstCaseProjection: 8000,
        reserveFloor: 10000,
        paceRatio: 0.9,
      }),
    ).toBe('at_risk');
  });

  it('returns watch when paceRatio exceeds threshold', () => {
    expect(
      deriveStatus({
        worstCaseProjection: 20000,
        reserveFloor: 10000,
        paceRatio: PACE_WATCH_RATIO_THRESHOLD + 0.05,
      }),
    ).toBe('watch');
  });

  it('returns watch when discretionary share is well above baseline', () => {
    expect(
      deriveStatus({
        worstCaseProjection: 20000,
        reserveFloor: 10000,
        paceRatio: 1.0,
        discretionaryShare: 0.6,
        baselineDiscretionaryShare: 0.35,
      }),
    ).toBe('watch');
  });

  it('returns on_track when projection is healthy and pace is normal', () => {
    expect(
      deriveStatus({
        worstCaseProjection: 25000,
        reserveFloor: 10000,
        paceRatio: 0.95,
        discretionaryShare: 0.3,
        baselineDiscretionaryShare: 0.35,
      }),
    ).toBe('on_track');
  });

  it('returns on_track for low_data confidence', () => {
    expect(
      deriveStatus({
        worstCaseProjection: 2000,
        reserveFloor: 10000,
        paceRatio: 1.5,
        confidence: 'low_data',
      }),
    ).toBe('on_track');
  });
});

describe('computeFinancialHealthScore', () => {
  it('returns 0 when there are no transactions', () => {
    expect(
      computeFinancialHealthScore({
        hasTransactions: false,
        income: 0,
        spent: 0,
        fixedExpenses: 0,
        dailyBurnRate: 0,
        daysInMonth: 30,
        hasCategorySpike50Pct: false,
      }).score,
    ).toBe(0);
  });

  it('returns 100 for a healthy month', () => {
    expect(
      computeFinancialHealthScore({
        hasTransactions: true,
        income: 100000,
        spent: 78000,
        fixedExpenses: 45000,
        dailyBurnRate: 2600,
        daysInMonth: 30,
        hasCategorySpike50Pct: false,
      }).score,
    ).toBe(100);
  });

  it('returns 80 for a tight month (12% savings + 60% category spike)', () => {
    expect(
      computeFinancialHealthScore({
        hasTransactions: true,
        income: 100000,
        spent: 88000,
        fixedExpenses: 50000,
        dailyBurnRate: 2900,
        daysInMonth: 30,
        hasCategorySpike50Pct: true,
      }).score,
    ).toBe(80);
  });

  it('returns 40 for a risky month (overspending + negative projection)', () => {
    expect(
      computeFinancialHealthScore({
        hasTransactions: true,
        income: 100000,
        spent: 110000,
        fixedExpenses: 50000,
        dailyBurnRate: 4000,
        daysInMonth: 30,
        hasCategorySpike50Pct: false,
      }).score,
    ).toBe(40);
  });
});
