import {
  QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  fetchCashFlowForecast,
  fetchFinancialHealth,
  fetchForecastScenarios,
  fetchForecastSettings,
  fetchUpcomingObligations,
  ForecastSettings,
  saveForecastSettings,
} from './finance';
import {
  getDetectedRecurring,
  goalsService,
  loansService,
  savedScenariosService,
} from './loans';
import {
  CreateGoalInput,
  CreateLoanInput,
  CreateSavedScenarioInput,
  UpdateGoalInput,
  UpdateLoanInput,
} from '../types/plan';

export const planQueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
    },
  },
});

export const planQueryKeys = {
  loans: ['plan', 'loans'] as const,
  detectedRecurring: ['plan', 'detectedRecurring'] as const,
  goals: ['plan', 'goals'] as const,
  savedScenarios: ['plan', 'savedScenarios'] as const,
  forecastAll: ['plan', 'forecast'] as const,
  forecast: (horizonMonths: 1 | 3 | 6 | 12) =>
    ['plan', 'forecast', horizonMonths] as const,
  forecastScenariosAll: ['plan', 'forecastScenarios'] as const,
  forecastScenarios: (horizonMonths: 1 | 3 | 6 | 12) =>
    ['plan', 'forecastScenarios', horizonMonths] as const,
  obligationsAll: ['plan', 'obligations'] as const,
  obligations: (horizonMonths: 6 | 12) =>
    ['plan', 'obligations', horizonMonths] as const,
  forecastSettings: ['plan', 'forecastSettings'] as const,
  financialHealth: ['plan', 'financialHealth'] as const,
};

export function useLoansQuery() {
  return useQuery({
    queryKey: planQueryKeys.loans,
    queryFn: () => loansService.list(),
  });
}

export function useDetectedRecurringQuery() {
  return useQuery({
    queryKey: planQueryKeys.detectedRecurring,
    queryFn: () => getDetectedRecurring(),
  });
}

function invalidateLoanDependents(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: planQueryKeys.loans });
  void queryClient.invalidateQueries({ queryKey: planQueryKeys.forecastAll });
  void queryClient.invalidateQueries({ queryKey: planQueryKeys.obligationsAll });
  void queryClient.invalidateQueries({ queryKey: planQueryKeys.forecastScenariosAll });
}

export function useCreateLoanMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateLoanInput) => loansService.create(input),
    onSuccess: () => invalidateLoanDependents(queryClient),
  });
}

export function useUpdateLoanMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: UpdateLoanInput }) =>
      loansService.update(id, patch),
    onSuccess: () => invalidateLoanDependents(queryClient),
  });
}

export function useDeleteLoanMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => loansService.remove(id),
    onSuccess: () => invalidateLoanDependents(queryClient),
  });
}

export function useGoalsQuery() {
  return useQuery({
    queryKey: planQueryKeys.goals,
    queryFn: () => goalsService.list(),
  });
}

export function useCreateGoalMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateGoalInput) => goalsService.create(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: planQueryKeys.goals });
    },
  });
}

export function useUpdateGoalMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: UpdateGoalInput }) =>
      goalsService.update(id, patch),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: planQueryKeys.goals });
    },
  });
}

export function useDeleteGoalMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => goalsService.remove(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: planQueryKeys.goals });
    },
  });
}

export function useSavedScenariosQuery() {
  return useQuery({
    queryKey: planQueryKeys.savedScenarios,
    queryFn: () => savedScenariosService.list(),
  });
}

export function useCreateSavedScenarioMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateSavedScenarioInput) => savedScenariosService.create(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: planQueryKeys.savedScenarios });
    },
  });
}

export function useDeleteSavedScenarioMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => savedScenariosService.remove(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: planQueryKeys.savedScenarios });
    },
  });
}

export function useForecastQuery(
  horizonMonths: 1 | 3 | 6 | 12,
  enabled = true,
) {
  return useQuery({
    queryKey: planQueryKeys.forecast(horizonMonths),
    queryFn: () => fetchCashFlowForecast(horizonMonths),
    enabled,
  });
}

export function useForecastScenariosQuery(
  horizonMonths: 1 | 3 | 6 | 12,
  enabled = true,
) {
  return useQuery({
    queryKey: planQueryKeys.forecastScenarios(horizonMonths),
    queryFn: () => fetchForecastScenarios(horizonMonths),
    enabled,
  });
}

export function useObligationsQuery(horizonMonths: 6 | 12 = 6, enabled = true) {
  return useQuery({
    queryKey: planQueryKeys.obligations(horizonMonths),
    queryFn: () => fetchUpcomingObligations(horizonMonths),
    enabled,
  });
}

export function useForecastSettingsQuery(enabled = true) {
  return useQuery({
    queryKey: planQueryKeys.forecastSettings,
    queryFn: () => fetchForecastSettings(),
    enabled,
  });
}

export function useSaveForecastSettingsMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (settings: Partial<ForecastSettings>) => saveForecastSettings(settings),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: planQueryKeys.forecastSettings });
      void queryClient.invalidateQueries({ queryKey: planQueryKeys.forecastAll });
      void queryClient.invalidateQueries({ queryKey: planQueryKeys.forecastScenariosAll });
    },
  });
}

export function useFinancialHealthQuery(enabled = true) {
  return useQuery({
    queryKey: planQueryKeys.financialHealth,
    queryFn: () => fetchFinancialHealth(),
    enabled,
  });
}

