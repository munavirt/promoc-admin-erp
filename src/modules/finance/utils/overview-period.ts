/**
 * Reporting periods shared by the Finance Overview and the dashboard's Financial snapshot.
 *
 * Each option maps to a backend period code. Django's parse_date_range turns that code into
 * an inclusive start/end date in the server's configured timezone, the same window for the
 * summary, trends and recent-transactions endpoints:
 *   7d  – last 7 days incl. today          30d – last 30 days incl. today
 *   3m  – current month + 2 before it      6m  – current month + 5 before it
 *   fy  – 1 April of the current Indian financial year → today
 * The histogram then lists records for the trends response's own period_start/period_end,
 * so every view on the page covers exactly the same records.
 */
import type { OverviewPeriod, OverviewQuery } from "../types/api-contracts";
import { DEFAULT_OVERVIEW_CHART_TYPE, type OverviewChartType } from "./overview-chart-data";

export type OverviewPeriodKey = "7d" | "30d" | "3m" | "6m" | "fy";

export const OVERVIEW_PERIOD_OPTIONS: ReadonlyArray<{ value: OverviewPeriodKey; label: string }> = [
  { value: "7d", label: "7D" },
  { value: "30d", label: "30D" },
  { value: "3m", label: "3M" },
  { value: "6m", label: "6M" },
  { value: "fy", label: "FY" },
];

export const OVERVIEW_PERIOD_CAPTION: Record<OverviewPeriodKey, string> = {
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "3m": "Last 3 months",
  "6m": "Last 6 months",
  fy: "This financial year",
};

/** The one query every period-dependent request on the page is built from. */
export function overviewPeriodQuery(key: OverviewPeriodKey): OverviewQuery {
  return { period: key satisfies OverviewPeriod };
}

/** Axis/tooltip label for a trends bucket: "25 Nov" for days, "Nov 26" for months. */
export function trendBucketLabel(key: string, grouping: "day" | "month"): string {
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(key);
  if (!m) return key;
  const [y, mo, d] = [Number(m[1]), Number(m[2]) - 1, Number(m[3] ?? 1)];
  const date = new Date(y, mo, d);
  return grouping === "day" && m[3]
    ? date.toLocaleDateString("en-IN", { day: "numeric", month: "short" })
    : date.toLocaleDateString("en-IN", { month: "short", year: "2-digit" });
}

/* ─── Page selection: period and chart type change independently ───────── */

export interface OverviewControls {
  period: OverviewPeriodKey;
  chartType: OverviewChartType;
}

export type OverviewControlsAction =
  | { type: "period"; period: OverviewPeriodKey }
  | { type: "chartType"; chartType: OverviewChartType };

export const DEFAULT_OVERVIEW_PERIOD: OverviewPeriodKey = "6m";

export const initialOverviewControls: OverviewControls = {
  period: DEFAULT_OVERVIEW_PERIOD,
  chartType: DEFAULT_OVERVIEW_CHART_TYPE,
};

export function overviewControlsReducer(state: OverviewControls, action: OverviewControlsAction): OverviewControls {
  switch (action.type) {
    case "period":
      return state.period === action.period ? state : { ...state, period: action.period };
    case "chartType":
      return state.chartType === action.chartType ? state : { ...state, chartType: action.chartType };
    default:
      return state;
  }
}
