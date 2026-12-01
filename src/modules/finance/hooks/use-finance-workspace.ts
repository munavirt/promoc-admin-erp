import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { financeApiService } from "@/services/api/finance.service";
import { extractApiErrorMessage } from "@/infrastructure/apiClient";
import type { AgencySettingsPatch, CategoryType, OverviewPeriod, OverviewQuery } from "../types/api-contracts";

/** Agency settings and Finance Overview — real API only (Phase 4). */
export const workspaceKeys = {
  agencySettings: ["finance", "agency-settings"] as const,
  overviewSummary: (q: OverviewQuery) => ["finance", "overview", "summary", q] as const,
  overviewTrends: (q: OverviewQuery) => ["finance", "overview", "trends", q] as const,
  recent: (limit: number, type?: CategoryType, period?: OverviewPeriod) =>
    ["finance", "overview", "recent", limit, type ?? "all", period ?? "all-time"] as const,
  transactions: (range: OverviewTransactionsRange) =>
    ["finance", "overview", "transactions", range.start_date, range.end_date] as const,
};

export interface OverviewTransactionsRange {
  start_date: string;
  end_date: string;
}

/** `data === null` means the singleton has not been configured yet (GET /api/settings/ → 404). */
export function useAgencySettings() {
  return useQuery({
    queryKey: workspaceKeys.agencySettings,
    queryFn: ({ signal }) => financeApiService.getAgencySettings(signal),
  });
}

export function useUpdateAgencySettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: AgencySettingsPatch) => financeApiService.updateAgencySettings(patch),
    onSuccess: (data) => {
      qc.setQueryData(workspaceKeys.agencySettings, data);
      toast.success("Agency settings saved.");
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "Could not save agency settings.").message),
  });
}

/** POST /api/settings/ — one-time initialisation of the singleton. */
export function useCreateAgencySettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: AgencySettingsPatch) => financeApiService.createAgencySettings(payload),
    onSuccess: (data) => {
      qc.setQueryData(workspaceKeys.agencySettings, data);
      toast.success("Agency settings created.");
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "Could not create agency settings.").message),
  });
}

export function useOverviewSummary(q: OverviewQuery, enabled = true) {
  return useQuery({
    queryKey: workspaceKeys.overviewSummary(q),
    queryFn: ({ signal }) => financeApiService.getOverviewSummary(q, signal),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useOverviewTrends(q: OverviewQuery, enabled = true) {
  return useQuery({
    queryKey: workspaceKeys.overviewTrends(q),
    queryFn: ({ signal }) => financeApiService.getOverviewTrends(q, signal),
    placeholderData: keepPreviousData,
    enabled,
  });
}

/** Latest transactions; with `period`, only those inside that overview period. */
export function useRecentTransactions(limit = 8, type?: CategoryType, enabled = true, period?: OverviewPeriod) {
  return useQuery({
    queryKey: workspaceKeys.recent(limit, type, period),
    queryFn: ({ signal }) => financeApiService.getRecentTransactions({ limit, type, period }, signal),
    enabled,
  });
}

/**
 * Individual income and expense records for the overview's selected period, for the
 * histogram. `range` is the trends response's period_start/period_end, so the records
 * are exactly the ones the bar and ogive views total. Only fetched when enabled.
 */
export function useOverviewTransactions(range: OverviewTransactionsRange | null, enabled = true) {
  return useQuery({
    queryKey: range ? workspaceKeys.transactions(range) : ["finance", "overview", "transactions", "none"],
    queryFn: async ({ signal }) => {
      const r = range as OverviewTransactionsRange;
      const [income, expenses] = await Promise.all([
        financeApiService.listAllIncomeInRange(r, signal),
        financeApiService.listAllExpensesInRange(r, signal),
      ]);
      return {
        incomeAmounts: income.results.map((rec) => rec.amount),
        expenseAmounts: expenses.results.map((rec) => rec.amount),
        truncated: income.truncated || expenses.truncated,
      };
    },
    enabled: enabled && range !== null,
  });
}
