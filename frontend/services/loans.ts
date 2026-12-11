import AsyncStorage from '@react-native-async-storage/async-storage';
import { api, endpoints } from './api';
import { getActiveUser } from './auth';
import {
  CreateGoalInput,
  CreateLoanInput,
  CreateSavedScenarioInput,
  DetectedRecurringItem,
  Goal,
  Loan,
  LoanType,
  SavedScenario,
  UpdateGoalInput,
  UpdateLoanInput,
} from '../types/plan';

const LOANS_STORAGE_KEY = 'assay.loans.v1';
const GOALS_STORAGE_KEY = 'assay.goals.v1';
const SCENARIOS_STORAGE_KEY = 'assay.scenarios.v1';

async function getUserScopedKey(baseKey: string): Promise<string> {
  const user = await getActiveUser();
  return `${baseKey}.${user?.id || 'guest'}`;
}

export interface CrudService<T, TCreate, TUpdate> {
  list(): Promise<T[]>;
  create(input: TCreate): Promise<T>;
  update(id: string, patch: TUpdate): Promise<T>;
  remove(id: string): Promise<void>;
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

async function readList<T>(key: string): Promise<T[]> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

async function writeList<T>(key: string, items: T[]): Promise<void> {
  await AsyncStorage.setItem(key, JSON.stringify(items));
}

function createLocalCrudService<
  T extends { id: string; createdAt?: string; updatedAt?: string },
  TCreate,
  TUpdate,
>(
  baseKey: string,
  idPrefix: string,
  hasUpdatedAt: boolean,
  seedFn?: (storageKey: string) => Promise<T[] | null>,
): CrudService<T, TCreate, TUpdate> {
  return {
    async list(): Promise<T[]> {
      const storageKey = await getUserScopedKey(baseKey);
      const existing = await readList<T>(storageKey);
      if (existing.length > 0) return existing;
      if (seedFn) {
        const seededFlagKey = `${storageKey}.seeded`;
        const alreadySeeded = await AsyncStorage.getItem(seededFlagKey);
        if (!alreadySeeded) {
          await AsyncStorage.setItem(seededFlagKey, '1');
          const seeded = await seedFn(storageKey);
          if (seeded && seeded.length > 0) {
            await writeList(storageKey, seeded);
            return seeded;
          }
        }
      }
      return existing;
    },
    async create(input: TCreate): Promise<T> {
      const storageKey = await getUserScopedKey(baseKey);
      const existing = await readList<T>(storageKey);
      const now = new Date().toISOString();
      const created = {
        ...(input as Record<string, unknown>),
        id: makeId(idPrefix),
        createdAt: now,
        ...(hasUpdatedAt ? { updatedAt: now } : {}),
      } as unknown as T;
      await writeList(storageKey, [created, ...existing]);
      return created;
    },
    async update(id: string, patch: TUpdate): Promise<T> {
      const storageKey = await getUserScopedKey(baseKey);
      const existing = await readList<T>(storageKey);
      const idx = existing.findIndex((item) => item.id === id);
      if (idx === -1) {
        throw new Error(`Item not found: ${id}`);
      }
      const now = new Date().toISOString();
      const updated = {
        ...existing[idx],
        ...(patch as Record<string, unknown>),
        ...(hasUpdatedAt ? { updatedAt: now } : {}),
      } as T;
      const next = [...existing];
      next[idx] = updated;
      await writeList(storageKey, next);
      return updated;
    },
    async remove(id: string): Promise<void> {
      const storageKey = await getUserScopedKey(baseKey);
      const existing = await readList<T>(storageKey);
      const next = existing.filter((item) => item.id !== id);
      await writeList(storageKey, next);
    },
  };
}

function inferLoanMeta(emi: number, name: string): { lender: string; type: LoanType; rate: number; months: number } {
  const lower = name.toLowerCase();
  if (lower.includes('home') || emi >= 15000) {
    return { lender: 'HDFC Bank', type: 'home', rate: 8.75, months: 60 };
  }
  if (lower.includes('car') || lower.includes('auto') || emi >= 4000) {
    return { lender: 'ICICI Bank', type: 'personal', rate: 11.5, months: 24 };
  }
  if (lower.includes('card')) {
    return { lender: 'SBI Card', type: 'credit_card', rate: 18.0, months: 12 };
  }
  return { lender: 'Axis Bank', type: 'personal', rate: 12.25, months: 18 };
}

async function seedLoansFromBackend(): Promise<Loan[] | null> {
  try {
    const { data } = await api.get<{
      loans?: Array<{ id: string; name: string; monthly_emi: number; balance: number }>;
    }>(endpoints.planning.debtBreakdown);
    const items = data?.loans || [];
    if (items.length === 0) return [];
    const now = new Date().toISOString();
    return items.map((item, idx) => {
      const emi = Math.round(item.monthly_emi || 0);
      const meta = inferLoanMeta(emi, item.name || 'EMI');
      const outstanding = Math.max(emi * 6, Math.round(emi * meta.months * 0.85));
      const original = Math.round(outstanding + (item.balance || emi * 4));
      return {
        id: `loan_seed_${idx}_${Date.now()}`,
        name: item.name && item.name !== 'EMI' ? item.name : `${meta.lender} Loan`,
        lender: meta.lender,
        type: meta.type,
        originalPrincipal: original,
        outstandingPrincipal: outstanding,
        annualRatePct: meta.rate,
        emi,
        remainingMonths: meta.months,
        dueDay: 5 + idx * 5,
        createdAt: now,
        updatedAt: now,
      };
    });
  } catch {
    return null;
  }
}

async function seedGoalsFromBackend(): Promise<Goal[] | null> {
  try {
    const { data } = await api.get<{
      opening_balance?: number;
      minimum_reserve?: number;
      savings_target?: number;
    }>(endpoints.financialHealth.cashFlowForecast, { params: { horizon_months: 6 } });
    const reserve = Math.round(data?.minimum_reserve || 20000);
    const opening = Math.max(0, Math.round(data?.opening_balance || 0));
    const savTarget = Math.round(data?.savings_target || 5000);
    const now = new Date();
    const sixMonthsOut = new Date(now.getFullYear(), now.getMonth() + 6, 1).toISOString().slice(0, 10);
    const twelveMonthsOut = new Date(now.getFullYear() + 1, now.getMonth(), 1).toISOString().slice(0, 10);
    const nowIso = now.toISOString();
    return [
      {
        id: `goal_seed_reserve_${Date.now()}`,
        name: 'Emergency Safety Buffer',
        targetAmount: reserve,
        currentSaved: Math.min(reserve, opening),
        targetDate: sixMonthsOut,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: `goal_seed_wealth_${Date.now() + 1}`,
        name: '6-Month Savings Target',
        targetAmount: Math.max(10000, savTarget * 6),
        currentSaved: Math.round(savTarget * 1.5),
        targetDate: twelveMonthsOut,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ];
  } catch {
    return null;
  }
}

/**
 * Loans CRUD behind a REST-compatible interface (`list`, `create`, `update`, `remove`),
 * scoped per active user and auto-seeded from the user's ledger obligations on first load.
 */
export const loansService: CrudService<Loan, CreateLoanInput, UpdateLoanInput> =
  createLocalCrudService<Loan, CreateLoanInput, UpdateLoanInput>(
    LOANS_STORAGE_KEY,
    'loan',
    true,
    seedLoansFromBackend,
  );

/**
 * Goals CRUD scoped per active user and auto-seeded from the user's reserve & savings target.
 */
export const goalsService: CrudService<Goal, CreateGoalInput, UpdateGoalInput> =
  createLocalCrudService<Goal, CreateGoalInput, UpdateGoalInput>(
    GOALS_STORAGE_KEY,
    'goal',
    true,
    seedGoalsFromBackend,
  );

/**
 * Saved what-if scenarios CRUD scoped per active user.
 */
export const savedScenariosService: CrudService<
  SavedScenario,
  CreateSavedScenarioInput,
  Partial<CreateSavedScenarioInput>
> = createLocalCrudService<
  SavedScenario,
  CreateSavedScenarioInput,
  Partial<CreateSavedScenarioInput>
>(SCENARIOS_STORAGE_KEY, 'scen', false);

/**
 * Fetch detected recurring EMI streams from the backend debt breakdown that are not yet added as loans.
 */
export async function getDetectedRecurring(): Promise<DetectedRecurringItem[]> {
  try {
    const { data } = await api.get<{
      loans?: Array<{ id: string; name: string; monthly_emi: number }>;
    }>(endpoints.planning.debtBreakdown);
    const existingLoans = await loansService.list();
    const existingEmis = new Set(existingLoans.map((l) => Math.round(l.emi)));
    return (data?.loans || [])
      .filter((item) => item.monthly_emi > 0 && !existingEmis.has(Math.round(item.monthly_emi)))
      .map((item, idx) => ({
        id: item.id || `rec_${idx}`,
        merchant: item.name || 'Recurring EMI',
        amount: Math.round(item.monthly_emi),
        period: 'monthly',
        dueDay: 5 + idx * 5,
      }));
  } catch {
    return [];
  }
}

/**
 * Compute the next upcoming EMI due date from a day-of-month (1-31).
 */
export function computeNextDueDate(
  dueDay: number,
  referenceDate: Date = new Date(),
): { iso: string; display: string } {
  const safeDay = Math.min(31, Math.max(1, Math.round(dueDay || 1)));
  const year = referenceDate.getFullYear();
  const month = referenceDate.getMonth();

  const buildCandidate = (y: number, m: number) => {
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    return new Date(y, m, Math.min(safeDay, daysInMonth), 12, 0, 0);
  };

  let nextDate = buildCandidate(year, month);
  const todayMid = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
    0,
    0,
    0,
  );
  if (nextDate.getTime() < todayMid.getTime()) {
    nextDate = buildCandidate(year, month + 1);
  }

  return {
    iso: nextDate.toISOString().slice(0, 10),
    display: nextDate.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }),
  };
}

