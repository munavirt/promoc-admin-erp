/**
 * Finance Overview chart types: Bar (default), Ogive (cumulative income/expenses) and
 * Histogram (distribution of individual transaction amounts).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it, beforeEach } from "node:test";
import { AxiosError, type AxiosAdapter, type InternalAxiosRequestConfig } from "axios";
import { isValidElement, type ReactElement } from "react";
import { renderToString } from "react-dom/server";

process.env.VITE_API_BASE_URL ||= "http://127.0.0.1:8000/api";
const g = globalThis as unknown as { window?: { localStorage?: Storage } };
g.window ??= {};
if (!g.window.localStorage) {
  const mem = new Map<string, string>();
  g.window.localStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, String(v)),
    removeItem: (k: string) => void mem.delete(k),
    clear: () => mem.clear(),
    key: () => null,
    length: 0,
  } as Storage;
}

const { apiClient } = await import("../../../../infrastructure/apiClient");
const { tokenStorage } = await import("../../../../infrastructure/tokenStorage");
const { financeApiService: fin, LIST_EVERY_PAGE_SIZE } = await import("../../../../services/api/finance.service");
const {
  buildCumulativeSeries,
  buildHistogram,
  niceStep,
  DEFAULT_OVERVIEW_CHART_TYPE,
  OVERVIEW_CHART_TYPES,
  HISTOGRAM_MAX_BINS,
} = await import("../overview-chart-data");
const { IncomeVsExpensesChart, ChartTypeSelector } = await import("../../components/income-vs-expenses-chart");

type Point = Parameters<typeof buildCumulativeSeries>[0][number];
const pt = (monthKey: string, totalIncome: number, expenses: number): Point => ({
  monthKey,
  monthLabel: monthKey,
  manualIncome: totalIncome,
  invoicePayments: 0,
  totalIncome,
  expenses,
  netCashMovement: totalIncome - expenses,
});

/* ─── Ogive ─────────────────────────────────────────────────────────────── */

describe("buildCumulativeSeries (ogive)", () => {
  it("running income total: ₹10,000 then ₹20,000 → ₹10,000 then ₹30,000", () => {
    const s = buildCumulativeSeries([pt("2026-11-01", 10000, 0), pt("2026-11-02", 20000, 0)]);
    assert.deepEqual(s.map((p) => p.cumulativeIncome), [10000, 30000]);
  });

  it("accumulates expenses independently of income", () => {
    const s = buildCumulativeSeries([pt("2026-07", 5000, 1200), pt("2026-08", 0, 800), pt("2026-09", 3000, 0)]);
    assert.deepEqual(s.map((p) => p.cumulativeIncome), [5000, 5000, 8000]);
    assert.deepEqual(s.map((p) => p.cumulativeExpenses), [1200, 2000, 2000]);
    // The bucket's own amounts are kept alongside the running totals.
    assert.deepEqual(s.map((p) => p.expenses), [1200, 800, 0]);
  });

  it("orders buckets by date before accumulating", () => {
    const s = buildCumulativeSeries([pt("2026-09", 300, 30), pt("2026-07", 100, 10), pt("2026-08", 200, 20)]);
    assert.deepEqual(s.map((p) => p.key), ["2026-07", "2026-08", "2026-09"]);
    assert.deepEqual(s.map((p) => p.cumulativeIncome), [100, 300, 600]);
    assert.deepEqual(s.map((p) => p.cumulativeExpenses), [10, 30, 60]);
  });

  it("keeps empty buckets so the lines stay continuous and never decrease", () => {
    const s = buildCumulativeSeries([pt("2026-06", 0, 0), pt("2026-07", 500, 0), pt("2026-08", 0, 0), pt("2026-09", 0, 250)]);
    assert.equal(s.length, 4);
    assert.deepEqual(s.map((p) => p.cumulativeIncome), [0, 500, 500, 500]);
    assert.deepEqual(s.map((p) => p.cumulativeExpenses), [0, 0, 0, 250]);
  });

  it("sums money exactly (paise), with no floating-point drift", () => {
    const s = buildCumulativeSeries([pt("2026-01", 0.1, 0.1), pt("2026-02", 0.2, 0.2), pt("2026-03", 1000000.07, 0)]);
    assert.deepEqual(s.map((p) => p.cumulativeIncome), [0.1, 0.3, 1000000.37]);
  });

  it("handles no data and non-finite amounts", () => {
    assert.deepEqual(buildCumulativeSeries([]), []);
    const s = buildCumulativeSeries([pt("2026-01", Number.NaN, 100)]);
    assert.equal(s[0].cumulativeIncome, 0);
    assert.equal(s[0].cumulativeExpenses, 100);
  });

  it("is a cumulative amount, not a cumulative transaction count", () => {
    const s = buildCumulativeSeries([pt("2026-01", 75000, 0), pt("2026-02", 75000, 0)]);
    assert.equal(s[1].cumulativeIncome, 150000);
  });
});

/* ─── Histogram ─────────────────────────────────────────────────────────── */

const sumCounts = (bins: Array<{ income: number; expenses: number }>, key: "income" | "expenses") =>
  bins.reduce((n, b) => n + b[key], 0);

describe("buildHistogram", () => {
  it("returns no bins for an empty period", () => {
    const h = buildHistogram([], []);
    assert.deepEqual(h.bins, []);
    assert.equal(h.incomeCount, 0);
    assert.equal(h.expenseCount, 0);
  });

  it("puts all-zero amounts into a single ₹0 bin", () => {
    const h = buildHistogram([0, 0], [0]);
    assert.equal(h.bins.length, 1);
    assert.equal(h.bins[0].income, 2);
    assert.equal(h.bins[0].expenses, 1);
    assert.equal(h.bins[0].label, "₹0");
  });

  it("counts a zero amount in the first bin alongside non-zero amounts", () => {
    const h = buildHistogram([0, 6000, 9000], []); // width ₹5,000: [0, 5,000) holds only the zero
    assert.equal(h.bins[0].lower, 0);
    assert.equal(h.bins[0].income, 1);
    assert.equal(sumCounts(h.bins, "income"), 3);
  });

  it("uses one shared set of bins and keeps income and expenses separate", () => {
    const h = buildHistogram([1000, 2000, 45000], [500, 47000, 48000, 49000]);
    assert.equal(h.incomeCount, 3);
    assert.equal(h.expenseCount, 4);
    assert.equal(sumCounts(h.bins, "income"), 3);
    assert.equal(sumCounts(h.bins, "expenses"), 4);
    // Every bin has both series, so the comparison is on identical ranges.
    for (const b of h.bins) {
      assert.equal(typeof b.income, "number");
      assert.equal(typeof b.expenses, "number");
    }
    const first = h.bins[0];
    const last = h.bins[h.bins.length - 1];
    assert.equal(first.income, 2);
    assert.equal(first.expenses, 1);
    assert.equal(last.expenses, 3);
    assert.equal(last.income, 1);
  });

  it("uses contiguous, equal-width ranges from ₹0 with nice round widths", () => {
    const amounts = [1200, 3400, 5600, 7800, 9900, 12000, 15500, 18000, 21000, 24500];
    const h = buildHistogram(amounts, []);
    assert.equal(h.bins[0].lower, 0);
    for (let i = 0; i < h.bins.length; i++) {
      assert.equal(h.bins[i].lower, i * h.binWidth);
      assert.equal(h.bins[i].upper, (i + 1) * h.binWidth);
    }
    assert.ok([1, 2, 2.5, 5].includes(h.binWidth / 10 ** Math.floor(Math.log10(h.binWidth))));
    // Sturges: 10 observations → ceil(log2 10) + 1 = 5 bins.
    assert.equal(h.bins.length, 5);
    assert.equal(h.binWidth, 5000);
  });

  it("places an amount on a boundary in the higher bin; the maximum stays in the last bin", () => {
    const h = buildHistogram([0, 5000, 10000], []);
    // Width = nice step ≥ ₹10,000 / 3 bins = ₹5,000 → ranges [0, 5,000) and [5,000, 10,000].
    assert.equal(h.binWidth, 5000);
    assert.equal(h.bins.length, 2);
    assert.deepEqual(h.bins.map((b) => b.income), [1, 2]);
    assert.equal(h.bins[1].upperInclusive, true);
    assert.equal(h.bins[0].rangeLabel, "₹0 to under ₹5,000");
    assert.equal(h.bins[1].rangeLabel, "₹5,000 to ₹10,000");
  });

  it("bins on exact paise, never on floating-point error", () => {
    const h = buildHistogram([0.3, 0.1 + 0.2], [], 10);
    assert.equal(sumCounts(h.bins, "income"), 2);
    assert.equal(h.bins.length, 1);
  });

  it("caps the number of bins for large periods", () => {
    const many = Array.from({ length: 5000 }, (_, i) => (i % 997) * 13 + 1);
    const h = buildHistogram(many, many);
    assert.ok(h.bins.length <= HISTOGRAM_MAX_BINS);
    assert.equal(sumCounts(h.bins, "income"), 5000);
    assert.equal(sumCounts(h.bins, "expenses"), 5000);
  });

  it("groups very large outliers into an open-ended last bin instead of squashing everything", () => {
    const typical = [1200, 1800, 2500, 3100, 3900, 4400, 5200, 6100, 7000, 7600, 8200, 9000];
    const h = buildHistogram([...typical, 25000000], [1500, 4000]);
    const last = h.bins[h.bins.length - 1];
    assert.equal(last.upper, null);
    assert.equal(last.income, 1);
    assert.ok(last.label.endsWith("+"));
    assert.ok(last.rangeLabel.endsWith("and above"));
    assert.equal(h.overflowFrom, last.lower);
    // The typical amounts are spread across several bins, not crammed into one.
    assert.ok(h.bins.filter((b) => b.upper !== null && b.income > 0).length >= 3);
    assert.equal(sumCounts(h.bins, "income"), typical.length + 1);
  });

  it("handles a single very large amount without overflow and without breaking", () => {
    const h = buildHistogram([999999999.99], []);
    assert.equal(h.bins.length, 1);
    assert.equal(h.bins[0].income, 1);
    assert.equal(h.overflowFrom, null);
  });

  it("accepts decimal strings from the API and ignores invalid or negative amounts", () => {
    const h = buildHistogram(["1500.00", "abc", -20], ["250.50", undefined]);
    assert.equal(h.incomeCount, 1);
    assert.equal(h.expenseCount, 1);
    assert.equal(h.ignored, 3);
  });

  it("niceStep picks 1/2/2.5/5 × 10^n and never below ₹1", () => {
    assert.equal(niceStep(3333.3), 5000);
    assert.equal(niceStep(1800), 2000);
    assert.equal(niceStep(2100), 2500);
    assert.equal(niceStep(10000), 10000);
    assert.equal(niceStep(0.2), 1);
    assert.equal(niceStep(Number.NaN), 1);
  });
});

/* ─── Selector and card ─────────────────────────────────────────────────── */

const noop = () => {};

describe("chart type selector", () => {
  it("defaults to Bar", () => {
    assert.equal(DEFAULT_OVERVIEW_CHART_TYPE, "bar");
    assert.deepEqual(OVERVIEW_CHART_TYPES.map((t) => t.label), ["Bar", "Ogive", "Histogram"]);
    const html = renderToString(
      <IncomeVsExpensesChart data={[pt("2026-11", 1000, 500)]} onChartTypeChange={noop} />,
    );
    assert.match(html, /<h2[^>]*>Income vs Expenses<\/h2>/);
    assert.match(html, /Financial performance by period\./);
    assert.match(html, /aria-pressed="true"[^>]*>.*?Bar<\/button>/);
    assert.match(html, /aria-pressed="false"[^>]*>.*?Ogive<\/button>/);
  });

  it("calls onChange with the chosen type when a button is clicked", () => {
    const picked: string[] = [];
    const tree = ChartTypeSelector({ value: "bar", onChange: (t) => picked.push(t) });
    const buttons = (tree.props as { children: ReactElement[] }).children;
    for (const b of buttons) {
      assert.ok(isValidElement(b));
      (b.props as { onClick: () => void }).onClick();
    }
    assert.deepEqual(picked, ["bar", "ogive", "histogram"]);
  });

  it("shows a matching title and subtitle for each type", () => {
    const expected: Record<string, [string, string]> = {
      bar: ["Income vs Expenses", "Financial performance by period."],
      ogive: ["Cumulative Income vs Expenses", "How income and expenses accumulate over time."],
      histogram: ["Transaction Distribution", "Number of transactions by amount range."],
    };
    for (const t of OVERVIEW_CHART_TYPES) {
      const html = renderToString(
        <IncomeVsExpensesChart
          data={[pt("2026-11", 1000, 500)]}
          chartType={t.value}
          onChartTypeChange={noop}
          histogram={{ data: buildHistogram([1000], [500]), isLoading: false }}
        />,
      );
      assert.ok(html.includes(`>${expected[t.value][0]}</h2>`), t.value);
      assert.ok(html.includes(expected[t.value][1]), t.value);
    }
  });

  it("has no period control of its own: the page's Financial snapshot header owns the period", () => {
    for (const t of OVERVIEW_CHART_TYPES) {
      const html = renderToString(
        <IncomeVsExpensesChart
          data={[pt("2026-11", 1000, 500)]}
          chartType={t.value}
          onChartTypeChange={noop}
          histogram={{ data: null, isLoading: true }}
        />,
      );
      assert.doesNotMatch(html, /<select|Last 6 months|Last 12 months/, t.value);
    }
  });

  it("uses the existing empty state for bar and ogive, and a matching one for the histogram", () => {
    const empty = [pt("2026-10", 0, 0), pt("2026-11", 0, 0)];
    for (const type of ["bar", "ogive"] as const) {
      const html = renderToString(
        <IncomeVsExpensesChart data={empty} chartType={type} onChartTypeChange={noop} />,
      );
      assert.match(html, /No financial activity for this period/, type);
    }
    const html = renderToString(
      <IncomeVsExpensesChart
        data={empty}
        chartType="histogram"
        onChartTypeChange={noop}
        histogram={{ data: buildHistogram([], []), isLoading: false }}
      />,
    );
    assert.match(html, /No transactions for this period/);
  });

  it("shows a load error with retry for the histogram", () => {
    const html = renderToString(
      <IncomeVsExpensesChart
        data={[]}
        chartType="histogram"
        onChartTypeChange={noop}
        histogram={{ data: null, isLoading: false, errorMessage: "Server unavailable", onRetry: noop }}
      />,
    );
    assert.match(html, /Transactions could not be loaded/);
    assert.match(html, /Server unavailable/);
    assert.match(html, /Retry/);
  });
});

/* ─── Real API: individual records for the selected period ──────────────── */

interface Call { url: string; params?: Record<string, unknown> }
function fakeServer(handler: (c: Call) => { status: number; data: unknown }): Call[] {
  const calls: Call[] = [];
  apiClient.defaults.adapter = (async (config: InternalAxiosRequestConfig) => {
    const call: Call = { url: String(config.url), params: config.params };
    calls.push(call);
    const { status, data } = handler(call);
    const response = { data, status, statusText: String(status), headers: {}, config, request: {} };
    if (status < 300) return response;
    throw new AxiosError(`HTTP ${status}`, String(status), config, {}, response);
  }) as AxiosAdapter;
  return calls;
}

/**
 * A paginated list of `total` records as FinanceRecordPagination serves it: 10 per page by
 * default, ?page_size honoured up to 500 (unless `ignorePageSize`, like the default paginator).
 */
function pagedRecords(total: number, dateField: string, opts: { ignorePageSize?: boolean; available?: number } = {}) {
  const available = opts.available ?? total;
  return (c: Call) => {
    const requested = Number(c.params?.page_size);
    const size = !opts.ignorePageSize && requested > 0 ? Math.min(requested, 500) : 10;
    const pageNo = Number(c.params?.page ?? 1);
    const start = (pageNo - 1) * size;
    const results = Array.from({ length: Math.max(0, Math.min(size, available - start)) }, (_, i) => ({
      id: start + i + 1,
      amount: `${(start + i + 1) * 100}.00`,
      [dateField]: "2026-11-01",
    }));
    const next = start + size < total ? `http://x/api${c.url}?page=${pageNo + 1}` : null;
    return { status: 200, data: { count: total, next, previous: null, results } };
  };
}

beforeEach(() => tokenStorage.setTokens({ access: "A", refresh: "R" }));

describe("histogram data source", () => {
  const range = { start_date: "2026-06-05", end_date: "2026-12-01" };
  const ids = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

  it("asks for 500 records per request, filtered to the selected period", async () => {
    assert.equal(LIST_EVERY_PAGE_SIZE, 500);
    const calls = fakeServer(pagedRecords(37, "received_date"));
    const res = await fin.listAllIncomeInRange(range);
    assert.deepEqual(res.results.map((r) => r.id), ids(37));
    assert.equal(res.count, 37);
    assert.equal(res.truncated, false);
    // One request instead of four at the old default of 10 per page.
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "/finance/income/");
    assert.equal(calls[0].params?.page, 1);
    assert.equal(calls[0].params?.page_size, 500);
    assert.equal(calls[0].params?.start_date, range.start_date);
    assert.equal(calls[0].params?.end_date, range.end_date);
  });

  it("loads every record past 1,000, with no page cap, in a handful of requests", async () => {
    const calls = fakeServer(pagedRecords(2345, "received_date"));
    const res = await fin.listAllIncomeInRange(range);
    assert.equal(res.results.length, 2345);
    assert.equal(res.count, 2345);
    assert.equal(res.truncated, false);
    assert.deepEqual(res.results.map((r) => r.id), ids(2345)); // server order kept
    assert.equal(calls.length, 5); // ceil(2345 / 500); was 235 at 10 per page
    assert.deepEqual(calls.map((c) => c.params?.page).sort(), [1, 2, 3, 4, 5]);
    for (const c of calls) {
      assert.equal(c.params?.page_size, 500);
      assert.equal(c.params?.start_date, range.start_date);
      assert.equal(c.params?.end_date, range.end_date);
    }
  });

  it("still loads everything if the server ignores page_size (10 per page)", async () => {
    const calls = fakeServer(pagedRecords(37, "expense_date", { ignorePageSize: true }));
    const res = await fin.listAllExpensesInRange(range);
    assert.deepEqual(res.results.map((r) => r.id), ids(37));
    assert.equal(calls.length, 4);
  });

  it("loads expenses from the expenses endpoint with the same period", async () => {
    const calls = fakeServer(pagedRecords(3, "expense_date"));
    const res = await fin.listAllExpensesInRange(range);
    assert.equal(res.results.length, 3);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "/finance/expenses/");
    assert.equal(calls[0].params?.page_size, 500);
    assert.equal(calls[0].params?.start_date, range.start_date);
    assert.equal(calls[0].params?.end_date, range.end_date);
  });

  it("returns nothing (not sample data) for an empty period", async () => {
    const calls = fakeServer(() => ({ status: 200, data: { count: 0, next: null, previous: null, results: [] } }));
    const res = await fin.listAllIncomeInRange(range);
    assert.deepEqual(res.results, []);
    assert.equal(res.truncated, false);
    assert.equal(calls.length, 1);
  });

  it("flags records that disappeared while loading instead of hiding the gap", async () => {
    fakeServer(pagedRecords(1200, "received_date", { available: 1150 }));
    const res = await fin.listAllIncomeInRange(range);
    assert.equal(res.results.length, 1150);
    assert.equal(res.count, 1200);
    assert.equal(res.truncated, true);
  });

  it("propagates API errors", async () => {
    fakeServer(() => ({ status: 500, data: { detail: "boom" } }));
    await assert.rejects(fin.listAllExpensesInRange(range));
  });
});

describe("no mock data", () => {
  const root = path.resolve(process.cwd(), "src/modules/finance");
  const files = [
    "components/income-vs-expenses-chart.tsx",
    "utils/overview-chart-data.ts",
    "pages/finance-overview-page.tsx",
    "hooks/use-finance-workspace.ts",
  ];

  it("chart, data helpers, hooks and page never import mock or demo data", () => {
    for (const f of files) {
      const src = readFileSync(path.join(root, f), "utf8");
      const imports = src.match(/from\s+["'][^"']+["']/g) ?? [];
      for (const imp of imports) assert.doesNotMatch(imp, /mock|demo|fixture|sample/i, `${f}: ${imp}`);
    }
  });

  it("the histogram uses the trends response's own period, so all three charts cover the same records", () => {
    const src = readFileSync(path.join(root, "pages/finance-overview-page.tsx"), "utf8");
    assert.match(src, /start_date:\s*trendsQ\.data\.period_start/);
    assert.match(src, /end_date:\s*trendsQ\.data\.period_end/);
    assert.match(src, /useOverviewTransactions\(trendRange,\s*chartType === "histogram"\)/);
  });
});
