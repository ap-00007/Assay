import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  CreateGoalInput,
  CreateLoanInput,
  CreateSavedScenarioInput,
  DetectedRecurringItem,
  Goal,
  Loan,
  SavedScenario,
  UpdateGoalInput,
  UpdateLoanInput,
} from '../types/plan';

const LOANS_STORAGE_KEY = 'assay.loans.v1';
const GOALS_STORAGE_KEY = 'assay.goals.v1';
const SCENARIOS_STORAGE_KEY = 'assay.scenarios.v1';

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
>(storageKey: string, idPrefix: string, hasUpdatedAt: boolean): CrudService<T, TCreate, TUpdate> {
  return {
    async list(): Promise<T[]> {
      return readList<T>(storageKey);
    },
    async create(input: TCreate): Promise<T> {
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
      const existing = await readList<T>(storageKey);
      const next = existing.filter((item) => item.id !== id);
      await writeList(storageKey, next);
    },
  };
}

/**
 * Loans CRUD behind a REST-compatible interface (`list`, `create`, `update`, `remove`).
 * Backed by AsyncStorage (`assay.loans.v1`) until `/api/v1/loans` endpoints exist.
 */
export const loansService: CrudService<Loan, CreateLoanInput, UpdateLoanInput> =
  createLocalCrudService<Loan, CreateLoanInput, UpdateLoanInput>(
    LOANS_STORAGE_KEY,
    'loan',
    true,
  );

/**
 * Goals CRUD behind the same storage-swappable interface.
 */
export const goalsService: CrudService<Goal, CreateGoalInput, UpdateGoalInput> =
  createLocalCrudService<Goal, CreateGoalInput, UpdateGoalInput>(
    GOALS_STORAGE_KEY,
    'goal',
    true,
  );

/**
 * Saved what-if scenarios CRUD behind the same storage-swappable interface.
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
 * Placeholder hook for backend detected recurring loan/EMI suggestions.
 * Returns an empty array while no dedicated recurring-loan suggestion endpoint exists.
 */
export async function getDetectedRecurring(): Promise<DetectedRecurringItem[]> {
  return [];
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

