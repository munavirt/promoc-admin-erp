import { useMemo, useState } from "react";
import { AlertCircle, BarChart3, ChartColumnBig, ChartLine, RefreshCcw } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { MonthlyPerformancePoint } from "../types/finance.types";
import { formatINR } from "../utils/money";
import { expensesDwarfedByIncome, minVisibleBarSize } from "../utils/chart-scale";
import {
  OVERVIEW_CHART_TYPES,
  buildCumulativeSeries,
  type CumulativePoint,
  type HistogramBin,
  type HistogramResult,
  type OverviewChartType,
} from "../utils/overview-chart-data";
import { ExpenseScaleNotice } from "./expense-scale-notice";

const SERIES_COLORS = {
  income: "#0062ff",
  expenses: "var(--chart-expense)",
};

const CHART_TYPE_ICONS: Record<OverviewChartType, typeof BarChart3> = {
  bar: BarChart3,
  ogive: ChartLine,
  histogram: ChartColumnBig,
};

/** Histogram input: individual transactions for the selected period, loaded on demand. */
export interface HistogramState {
  data: HistogramResult | null;
  isLoading: boolean;
  errorMessage?: string | null;
  onRetry?: () => void;
  /** True when fewer records arrived than the server reported (records changed while loading). */
  truncated?: boolean;
}

interface IncomeVsExpensesChartProps {
  /** Trend buckets for the page's selected period (the period selector lives in the Financial snapshot header). */
  data: MonthlyPerformancePoint[];
  isLoading?: boolean;
  chartType?: OverviewChartType;
  onChartTypeChange?: (type: OverviewChartType) => void;
  histogram?: HistogramState;
}

function TooltipRows({ entries }: { entries: Array<[string, string, string]> }) {
  return (
    <div className="space-y-1">
      {entries.map(([name, value, color]) => (
        <div key={name} className="flex items-center justify-between gap-5">
          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
            <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: color }} />
            {name}
          </span>
          <span className="font-semibold text-foreground tabular-nums">{value}</span>
        </div>
      ))}
    </div>
  );
}

function CustomChartTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{
    name?: string;
    value?: number;
    color?: string;
    payload?: MonthlyPerformancePoint;
  }>;
  label?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;
  // Read exact amounts from the data row so both series are listed even when one is hidden.
  const entries: Array<[string, number, string]> = [
    ["Income", row.totalIncome, SERIES_COLORS.income],
    ["Expenses", row.expenses, SERIES_COLORS.expenses],
  ];

  return (
    <div className="rounded-xl border border-border/70 bg-white px-3.5 py-2.5 shadow-md text-[12px]">
      <p className="font-semibold text-foreground mb-1.5">{label}</p>
      <div className="space-y-1">
        {entries.map(([name, value, color]) => (
          <div key={name} className="flex items-center justify-between gap-5">
            <span className="inline-flex items-center gap-1.5 text-muted-foreground">
              <span
                className="h-2 w-2 rounded-full shrink-0"
                style={{ backgroundColor: color }}
              />
              {name}
            </span>
            <span className="font-semibold text-foreground tabular-nums">
              {formatINR(Number(value) || 0)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function CumulativeTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload?: CumulativePoint }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;
  return (
    <div className="rounded-xl border border-border/70 bg-white px-3.5 py-2.5 shadow-md text-[12px]">
      <p className="font-semibold text-foreground mb-1.5">Up to {row.label}</p>
      <TooltipRows
        entries={[
          ["Cumulative income", formatINR(row.cumulativeIncome), SERIES_COLORS.income],
          ["Cumulative expenses", formatINR(row.cumulativeExpenses), SERIES_COLORS.expenses],
        ]}
      />
    </div>
  );
}

const countLabel = (n: number, kind = "") => `${n} ${kind}transaction${n === 1 ? "" : "s"}`;

export function HistogramTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload?: HistogramBin }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const bin = payload[0]?.payload;
  if (!bin) return null;
  return (
    <div className="rounded-xl border border-border/70 bg-white px-3.5 py-2.5 shadow-md text-[12px]">
      <p className="font-semibold text-foreground mb-1.5">{bin.rangeLabel}</p>
      <TooltipRows
        entries={[
          ["Income", countLabel(bin.income), SERIES_COLORS.income],
          ["Expenses", countLabel(bin.expenses), SERIES_COLORS.expenses],
        ]}
      />
    </div>
  );
}

export function ChartTypeSelector({
  value,
  onChange,
}: {
  value: OverviewChartType;
  onChange: (type: OverviewChartType) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Chart type"
      className="inline-flex h-10 items-center gap-0.5 rounded-xl border border-border/70 bg-white p-1"
    >
      {OVERVIEW_CHART_TYPES.map((t) => {
        const Icon = CHART_TYPE_ICONS[t.value];
        const active = t.value === value;
        return (
          <button
            key={t.value}
            type="button"
            aria-pressed={active}
            title={t.title}
            onClick={() => onChange(t.value)}
            className={cn(
              "inline-flex h-full items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-primary/20 cursor-pointer",
              active
                ? "bg-primary/10 text-primary"
                : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
            )}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

function ChartEmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div className="flex h-[260px] flex-col items-center justify-center text-center gap-2">
      <div className="flex h-11 w-11 items-center justify-center rounded-full bg-secondary">
        <BarChart3 className="h-5 w-5 text-muted-foreground" />
      </div>
      <p className="text-[14px] font-medium text-foreground">{title}</p>
      <p className="text-[12px] text-muted-foreground max-w-sm">{description}</p>
    </div>
  );
}

const ChartSkeleton = () => (
  <div className="h-[280px] sm:h-[320px] w-full rounded-xl bg-secondary/40 animate-pulse" />
);

const NO_ACTIVITY = {
  title: "No financial activity for this period",
  description:
    "Recorded income, received client payments, and active expenses will appear here once logged.",
};

const AXIS_TICK = { fill: "#929db0", fontSize: 12 };
const LEGEND_PROPS = {
  verticalAlign: "top" as const,
  align: "right" as const,
  iconType: "circle" as const,
  iconSize: 8,
  wrapperStyle: { paddingBottom: 16, fontSize: 12 },
};

function OgiveChart({ data }: { data: MonthlyPerformancePoint[] }) {
  const series = useMemo(() => buildCumulativeSeries(data), [data]);
  return (
    <div className="h-[280px] sm:h-[320px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={series} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edf1f7" />
          <XAxis dataKey="label" axisLine={false} tickLine={false} tickMargin={10} tick={AXIS_TICK} />
          <YAxis
            axisLine={false}
            tickLine={false}
            width={68}
            tick={AXIS_TICK}
            tickFormatter={(value) => formatINR(Number(value), { compact: true })}
          />
          <Tooltip cursor={{ stroke: "#d5deeb", strokeDasharray: "3 3" }} content={<CumulativeTooltip />} />
          <Legend {...LEGEND_PROPS} />
          <Line
            type="linear"
            dataKey="cumulativeIncome"
            name="Income"
            stroke={SERIES_COLORS.income}
            strokeWidth={2.25}
            dot={{ r: 3, strokeWidth: 0, fill: SERIES_COLORS.income }}
            activeDot={{ r: 5 }}
          />
          <Line
            type="linear"
            dataKey="cumulativeExpenses"
            name="Expenses"
            stroke={SERIES_COLORS.expenses}
            strokeWidth={2.25}
            dot={{ r: 3, strokeWidth: 0, fill: SERIES_COLORS.expenses }}
            activeDot={{ r: 5 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function HistogramChart({ state }: { state?: HistogramState }) {
  if (!state || state.isLoading) return <ChartSkeleton />;
  if (state.errorMessage) {
    return (
      <div className="flex h-[260px] flex-col items-center justify-center gap-2 text-center">
        <AlertCircle className="h-6 w-6 text-red-400" />
        <p className="text-[14px] font-medium text-foreground">Transactions could not be loaded</p>
        <p className="text-[12px] text-muted-foreground">{state.errorMessage}</p>
        {state.onRetry && (
          <Button size="sm" variant="outline" className="mt-1 h-8 gap-1.5 text-xs" onClick={state.onRetry}>
            <RefreshCcw className="h-3.5 w-3.5" /> Retry
          </Button>
        )}
      </div>
    );
  }
  const result = state.data;
  if (!result || result.bins.length === 0) {
    return (
      <ChartEmptyState
        title="No transactions for this period"
        description="Individual income and expense records will be grouped by amount here once logged."
      />
    );
  }
  return (
    <>
      <div className="h-[280px] sm:h-[320px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={result.bins} margin={{ top: 8, right: 8, left: 4, bottom: 0 }} barGap={2} barCategoryGap="14%">
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edf1f7" />
            <XAxis
              dataKey="label"
              axisLine={false}
              tickLine={false}
              tickMargin={10}
              tick={{ fill: "#929db0", fontSize: 11 }}
            />
            <YAxis
              axisLine={false}
              tickLine={false}
              width={40}
              allowDecimals={false}
              tick={AXIS_TICK}
              label={{ value: "Transactions", angle: -90, position: "insideLeft", offset: 10, fill: "#929db0", fontSize: 11 }}
            />
            <Tooltip cursor={{ fill: "#f2f7ff" }} content={<HistogramTooltip />} />
            <Legend {...LEGEND_PROPS} />
            <Bar dataKey="income" name="Income" fill={SERIES_COLORS.income} radius={[4, 4, 0, 0]} minPointSize={minVisibleBarSize} />
            <Bar dataKey="expenses" name="Expenses" fill={SERIES_COLORS.expenses} radius={[4, 4, 0, 0]} minPointSize={minVisibleBarSize} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-3 text-[11.5px] text-muted-foreground">
        {countLabel(result.incomeCount, "income ")} · {countLabel(result.expenseCount, "expense ")} · amount
        ranges of{" "}
        {formatINR(result.binWidth)}
        {result.overflowFrom !== null && <> · amounts of {formatINR(result.overflowFrom)} and above are grouped together</>}
        {state.truncated && <> · showing the first records loaded; some transactions in this period are not included</>}
      </p>
    </>
  );
}

export function IncomeVsExpensesChart({
  data,
  isLoading = false,
  chartType = "bar",
  onChartTypeChange,
  histogram,
}: IncomeVsExpensesChartProps) {
  const hasActivity = data.some((point) => point.totalIncome > 0 || point.expenses > 0);
  const [expenseFocus, setExpenseFocus] = useState(false);
  const dwarfed = useMemo(
    () => expensesDwarfedByIncome(data.map((p) => p.totalIncome), data.map((p) => p.expenses)),
    [data],
  );
  const meta = OVERVIEW_CHART_TYPES.find((t) => t.value === chartType) ?? OVERVIEW_CHART_TYPES[0];

  return (
    <div className="rounded-2xl border border-border/70 bg-white shadow-sm overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-border/60">
        <div>
          <h2 className="text-[15px] font-semibold text-foreground">{meta.title}</h2>
          <p className="text-[12px] text-muted-foreground mt-0.5">{meta.subtitle}</p>
        </div>

        {onChartTypeChange && <ChartTypeSelector value={chartType} onChange={onChartTypeChange} />}
      </div>

      <div className="p-6">
        {chartType === "histogram" ? (
          isLoading ? <ChartSkeleton /> : <HistogramChart state={histogram} />
        ) : isLoading ? (
          <ChartSkeleton />
        ) : !hasActivity ? (
          <ChartEmptyState {...NO_ACTIVITY} />
        ) : chartType === "ogive" ? (
          <OgiveChart data={data} />
        ) : (
          <div className="h-[280px] sm:h-[320px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data}
                margin={{ top: 8, right: 8, left: 4, bottom: 0 }}
                barGap={6}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edf1f7" />
                <XAxis
                  dataKey="monthLabel"
                  axisLine={false}
                  tickLine={false}
                  tickMargin={10}
                  tick={{ fill: "#929db0", fontSize: 12 }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  width={68}
                  tick={{ fill: "#929db0", fontSize: 12 }}
                  tickFormatter={(value) => formatINR(Number(value), { compact: true })}
                />
                <Tooltip
                  cursor={{ fill: "#f2f7ff" }}
                  content={<CustomChartTooltip />}
                />
                <Legend
                  verticalAlign="top"
                  align="right"
                  iconType="circle"
                  iconSize={8}
                  wrapperStyle={{ paddingBottom: 16, fontSize: 12 }}
                />
                <Bar
                  dataKey="totalIncome"
                  name="Income"
                  fill={SERIES_COLORS.income}
                  radius={[6, 6, 0, 0]}
                  maxBarSize={26}
                  minPointSize={minVisibleBarSize}
                  hide={expenseFocus}
                />
                <Bar
                  dataKey="expenses"
                  name="Expenses"
                  fill={SERIES_COLORS.expenses}
                  radius={[6, 6, 0, 0]}
                  maxBarSize={26}
                  minPointSize={minVisibleBarSize}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
        {chartType === "bar" && !isLoading && hasActivity && (
          <ExpenseScaleNotice dwarfed={dwarfed} expenseFocus={expenseFocus} onExpenseFocusChange={setExpenseFocus} />
        )}
      </div>
    </div>
  );
}
