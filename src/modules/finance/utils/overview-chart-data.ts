/**
 * Data shaping for the Finance Overview chart's Ogive and Histogram views.
 *
 * Pure functions over real API data only:
 * - the Ogive runs over the trend buckets from GET /finance/overview/trends/ (the same
 *   buckets the bar chart plots);
 * - the Histogram runs over individual income/expense records from
 *   GET /finance/income/ and /finance/expenses/ for the trend response's exact date range.
 *
 * Money is summed and binned in whole paise so floating-point error never moves a
 * running total or pushes an amount into the wrong bin.
 */
import type { MonthlyPerformancePoint } from "../types/finance.types";
import { formatINR } from "./money";

export type OverviewChartType = "bar" | "ogive" | "histogram";

export const OVERVIEW_CHART_TYPES: ReadonlyArray<{ value: OverviewChartType; label: string; title: string; subtitle: string }> = [
  { value: "bar", label: "Bar", title: "Income vs Expenses", subtitle: "Financial performance by period." },
  { value: "ogive", label: "Ogive", title: "Cumulative Income vs Expenses", subtitle: "How income and expenses accumulate over time." },
  { value: "histogram", label: "Histogram", title: "Transaction Distribution", subtitle: "Number of transactions by amount range." },
];

export const DEFAULT_OVERVIEW_CHART_TYPE: OverviewChartType = "bar";

const toPaise = (value: unknown): number => {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
};

/* ─── Ogive (cumulative income and expenses) ─────────────────────────────── */

export interface CumulativePoint {
  key: string;
  label: string;
  /** This bucket's own amounts (for reference). */
  income: number;
  expenses: number;
  /** Running totals from the start of the selected period up to and including this bucket. */
  cumulativeIncome: number;
  cumulativeExpenses: number;
}

/**
 * Running income and expense totals in chronological order. Bucket keys are ISO
 * (YYYY-MM or YYYY-MM-DD), so string order is date order. Empty buckets carry the
 * running total forward, keeping both lines continuous. Income and expenses are
 * accumulated independently; transaction counts play no part.
 */
export function buildCumulativeSeries(points: ReadonlyArray<MonthlyPerformancePoint>): CumulativePoint[] {
  const sorted = [...points].sort((a, b) => (a.monthKey < b.monthKey ? -1 : a.monthKey > b.monthKey ? 1 : 0));
  let incomePaise = 0;
  let expensePaise = 0;
  return sorted.map((p) => {
    const inc = toPaise(p.totalIncome);
    const exp = toPaise(p.expenses);
    incomePaise += inc;
    expensePaise += exp;
    return {
      key: p.monthKey,
      label: p.monthLabel,
      income: inc / 100,
      expenses: exp / 100,
      cumulativeIncome: incomePaise / 100,
      cumulativeExpenses: expensePaise / 100,
    };
  });
}

/* ─── Histogram (distribution of individual transaction amounts) ────────── */

export interface HistogramBin {
  /** Inclusive lower bound (₹). */
  lower: number;
  /** Upper bound (₹): exclusive, except on the last bin when `upperInclusive`. Null when open-ended. */
  upper: number | null;
  upperInclusive: boolean;
  /** Short axis label, e.g. "₹5K–₹10K" or "₹50K+". */
  label: string;
  /** Full tooltip label, e.g. "₹5,000 to under ₹10,000". */
  rangeLabel: string;
  income: number;
  expenses: number;
}

export interface HistogramResult {
  bins: HistogramBin[];
  incomeCount: number;
  expenseCount: number;
  /** Bin width in ₹ (0 when every amount is zero or there is no data). */
  binWidth: number;
  /** Lower bound of the open-ended "and above" bin used for outliers, or null. */
  overflowFrom: number | null;
  /** Values skipped because they were not finite, non-negative amounts. */
  ignored: number;
}

export const HISTOGRAM_MAX_BINS = 10;
/**
 * An amount above OUTLIER_FACTOR × the 90th percentile goes to an open-ended last bin. (The 90th, not
 * the 95th: with nearest rank and under 20 transactions the 95th percentile is the maximum itself.)
 */
export const OUTLIER_FACTOR = 4;
const OUTLIER_MIN_SAMPLES = 10;

/** Smallest "nice" step (1, 2, 2.5 or 5 × 10^n rupees, at least ₹1) that is ≥ raw. */
export function niceStep(raw: number): number {
  if (!Number.isFinite(raw) || raw <= 1) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  for (const m of [1, 2, 2.5, 5, 10]) {
    const step = m * magnitude;
    if (step >= raw - 1e-9) return step;
  }
  return 10 * magnitude;
}

const compact = (rupees: number) => formatINR(rupees, { compact: true });
const full = (rupees: number) => formatINR(rupees);

function cleanAmounts(values: ReadonlyArray<unknown>): { paise: number[]; ignored: number } {
  const paise: number[] = [];
  let ignored = 0;
  for (const v of values) {
    const n = typeof v === "number" ? v : Number(v);
    if (!Number.isFinite(n) || n < 0) {
      ignored += 1;
      continue;
    }
    paise.push(Math.round(n * 100));
  }
  return { paise, ignored };
}

/** Nearest-rank percentile of an ascending array. */
function percentile(sortedAsc: number[], p: number): number {
  const rank = Math.max(1, Math.ceil(p * sortedAsc.length));
  return sortedAsc[rank - 1];
}

/**
 * Bins individual income and expense amounts on one shared set of ranges so the two
 * distributions are directly comparable.
 *
 * - Bin count follows Sturges' rule on the number of transactions in the selected
 *   period (ceil(log2 n) + 1), capped at HISTOGRAM_MAX_BINS.
 * - Bin width is a "nice" round amount covering the data range from ₹0.
 * - Bins are [lower, upper); the last regular bin also includes its upper bound.
 * - Very large outliers (above OUTLIER_FACTOR × the 90th percentile, with at least
 *   10 transactions) go to an open-ended "₹X+" bin so they don't squash every other
 *   transaction into the first bin.
 * - Zero amounts count in the first bin; if every amount is zero there is one "₹0" bin.
 */
export function buildHistogram(
  incomeAmounts: ReadonlyArray<unknown>,
  expenseAmounts: ReadonlyArray<unknown>,
  maxBins: number = HISTOGRAM_MAX_BINS,
): HistogramResult {
  const inc = cleanAmounts(incomeAmounts);
  const exp = cleanAmounts(expenseAmounts);
  const ignored = inc.ignored + exp.ignored;
  const incomeCount = inc.paise.length;
  const expenseCount = exp.paise.length;
  const all = [...inc.paise, ...exp.paise].sort((a, b) => a - b);
  const n = all.length;

  if (n === 0) return { bins: [], incomeCount, expenseCount, binWidth: 0, overflowFrom: null, ignored };

  const maxPaise = all[n - 1];
  if (maxPaise === 0) {
    return {
      bins: [{ lower: 0, upper: 0, upperInclusive: true, label: full(0), rangeLabel: full(0), income: incomeCount, expenses: expenseCount }],
      incomeCount,
      expenseCount,
      binWidth: 0,
      overflowFrom: null,
      ignored,
    };
  }

  const binLimit = Math.max(2, Math.floor(maxBins));
  const p90 = percentile(all, 0.9);
  const useOverflow = n >= OUTLIER_MIN_SAMPLES && p90 > 0 && maxPaise > OUTLIER_FACTOR * p90;
  const capPaise = useOverflow ? p90 : maxPaise;
  const regularLimit = useOverflow ? binLimit - 1 : binLimit;
  const sturges = Math.ceil(Math.log2(n)) + 1;
  const target = Math.min(Math.max(1, sturges), regularLimit);

  const widthPaise = Math.round(niceStep(capPaise / 100 / target) * 100);
  const regularCount = Math.max(1, Math.ceil(capPaise / widthPaise));
  const overflowFromPaise = useOverflow ? regularCount * widthPaise : null;
  // With overflow, amounts up to the last regular bin's upper edge still fall in regular bins.
  const hasOverflowBin = overflowFromPaise !== null && maxPaise >= overflowFromPaise;

  const incomeBins = new Array(regularCount + (hasOverflowBin ? 1 : 0)).fill(0);
  const expenseBins = new Array(incomeBins.length).fill(0);
  const place = (v: number, counts: number[]) => {
    let idx = Math.floor(v / widthPaise);
    if (idx >= regularCount) idx = hasOverflowBin ? regularCount : regularCount - 1;
    counts[idx] += 1;
  };
  inc.paise.forEach((v) => place(v, incomeBins));
  exp.paise.forEach((v) => place(v, expenseBins));

  const bins: HistogramBin[] = incomeBins.map((_, i) => {
    const isOverflow = hasOverflowBin && i === regularCount;
    const lower = (i * widthPaise) / 100;
    if (isOverflow) {
      return {
        lower,
        upper: null,
        upperInclusive: false,
        label: `${compact(lower)}+`,
        rangeLabel: `${full(lower)} and above`,
        income: incomeBins[i],
        expenses: expenseBins[i],
      };
    }
    const upper = ((i + 1) * widthPaise) / 100;
    const lastRegular = i === regularCount - 1 && !hasOverflowBin;
    return {
      lower,
      upper,
      upperInclusive: lastRegular,
      label: `${compact(lower)}–${compact(upper)}`,
      rangeLabel: lastRegular ? `${full(lower)} to ${full(upper)}` : `${full(lower)} to under ${full(upper)}`,
      income: incomeBins[i],
      expenses: expenseBins[i],
    };
  });

  return {
    bins,
    incomeCount,
    expenseCount,
    binWidth: widthPaise / 100,
    overflowFrom: hasOverflowBin && overflowFromPaise !== null ? overflowFromPaise / 100 : null,
    ignored,
  };
}
