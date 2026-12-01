/**
 * Finance Overview reporting period: 7D / 30D / 3M / 6M / FY drive the Financial snapshot, the
 * three chart types and recent activity together. The date math itself lives in Django
 * (parse_date_range, covered by finance.tests.OverviewPeriodRangeTests); these tests check
 * that every request on the page carries the same period, and the selector's behaviour.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, it } from "node:test";
import { type AxiosAdapter, type InternalAxiosRequestConfig } from "axios";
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
const { financeApiService: fin } = await import("../../../../services/api/finance.service");
const { SegmentedControl } = await import("../../../../components/shared/segmented-control");
const {
  OVERVIEW_PERIOD_OPTIONS,
  OVERVIEW_PERIOD_CAPTION,
  DEFAULT_OVERVIEW_PERIOD,
  initialOverviewControls,
  overviewControlsReducer,
  overviewPeriodQuery,
  trendBucketLabel,
} = await import("../overview-period");
const { buildCumulativeSeries } = await import("../overview-chart-data");

type Key = (typeof OVERVIEW_PERIOD_OPTIONS)[number]["value"];
const KEYS: Key[] = ["7d", "30d", "3m", "6m", "fy"];

describe("period options", () => {
  it("offers 7D, 30D, 3M, 6M and FY, in that order, as backend period codes", () => {
    assert.deepEqual(OVERVIEW_PERIOD_OPTIONS.map((o) => o.label), ["7D", "30D", "3M", "6M", "FY"]);
    assert.deepEqual(OVERVIEW_PERIOD_OPTIONS.map((o) => o.value), KEYS);
  });

  it("maps every option to exactly one backend period code, with no client-side dates", () => {
    for (const key of KEYS) {
      const q = overviewPeriodQuery(key);
      assert.deepEqual(q, { period: key });
      // No browser-clock dates: the server resolves the window in its configured timezone.
      assert.equal("start_date" in q || "end_date" in q, false);
    }
  });

  it("has a caption for every period", () => {
    assert.deepEqual(
      KEYS.map((k) => OVERVIEW_PERIOD_CAPTION[k]),
      ["Last 7 days", "Last 30 days", "Last 3 months", "Last 6 months", "This financial year"],
    );
  });
});

describe("selection state", () => {
  it("defaults to 6M and the Bar chart", () => {
    assert.equal(DEFAULT_OVERVIEW_PERIOD, "6m");
    assert.deepEqual(initialOverviewControls, { period: "6m", chartType: "bar" });
  });

  it("switching periods keeps the chart type", () => {
    let state = overviewControlsReducer(initialOverviewControls, { type: "chartType", chartType: "histogram" });
    for (const key of KEYS) {
      state = overviewControlsReducer(state, { type: "period", period: key });
      assert.deepEqual(state, { period: key, chartType: "histogram" });
    }
  });

  it("switching chart type keeps the period", () => {
    let state = overviewControlsReducer(initialOverviewControls, { type: "period", period: "fy" });
    for (const chartType of ["ogive", "histogram", "bar"] as const) {
      state = overviewControlsReducer(state, { type: "chartType", chartType });
      assert.deepEqual(state, { period: "fy", chartType });
    }
  });

  it("re-selecting the current value is a no-op (no re-render, no refetch)", () => {
    const s = initialOverviewControls;
    assert.equal(overviewControlsReducer(s, { type: "period", period: "6m" }), s);
    assert.equal(overviewControlsReducer(s, { type: "chartType", chartType: "bar" }), s);
  });
});

describe("period selector", () => {
  const render = (value: Key) =>
    renderToString(
      <SegmentedControl<Key> aria-label="Reporting period" value={value} onChange={() => {}} options={[...OVERVIEW_PERIOD_OPTIONS]} />,
    );

  it("renders a pill segmented control with the selected period highlighted", () => {
    const html = render("30d");
    assert.match(html, /role="tablist" aria-label="Reporting period"/);
    assert.match(html, /rounded-full bg-secondary p-1/); // light neutral track
    const selected = html.match(/<button[^>]*aria-selected="true"[^>]*>([^<]*)</);
    assert.equal(selected?.[1], "30D");
    assert.match(selected?.[0] ?? "", /bg-card text-primary-deep shadow-/); // white, blue text, subtle shadow
    assert.equal((html.match(/aria-selected="false"[^>]*text-muted-foreground/g) ?? []).length, 4);
    assert.match(html, /transition-\[background-color,color,box-shadow\] duration-200/);
  });

  it("stays inside narrow screens: never wider than its container, scrolls rather than overflowing", () => {
    const html = render("fy");
    assert.match(html, /inline-flex max-w-full items-center[^"]*overflow-x-auto/);
    assert.equal((html.match(/shrink-0[^"]*whitespace-nowrap/g) ?? []).length, 5);
  });

  it("selecting an option reports that period", () => {
    const picked: string[] = [];
    const tree = SegmentedControl<Key>({ value: "6m", onChange: (k) => picked.push(k), options: [...OVERVIEW_PERIOD_OPTIONS] });
    const buttons = (tree.props as { children: ReactElement[] }).children;
    for (const b of buttons) {
      assert.ok(isValidElement(b));
      (b.props as { onClick: () => void }).onClick();
    }
    assert.deepEqual(picked, KEYS);
  });
});

describe("bucket labels", () => {
  it("labels daily buckets by day and monthly buckets by month", () => {
    assert.equal(trendBucketLabel("2026-11-25", "day"), "25 Nov");
    assert.equal(trendBucketLabel("2026-04", "month"), "Apr 26");
    assert.equal(trendBucketLabel("2026-12", "month"), "Dec 26");
    assert.equal(trendBucketLabel("nonsense", "day"), "nonsense");
  });
});

describe("ogive restarts at the beginning of each period", () => {
  it("cumulative totals start from the selected period's first bucket only", () => {
    const point = (k: string, inc: number) => ({
      monthKey: k, monthLabel: k, manualIncome: inc, invoicePayments: 0, totalIncome: inc, expenses: 0, netCashMovement: inc,
    });
    // 6M then 3M: the 3M series must not carry July–September forward.
    const six = buildCumulativeSeries(["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"].map((k) => point(k, 100)));
    const three = buildCumulativeSeries(["2026-10", "2026-11", "2026-12"].map((k) => point(k, 100)));
    assert.equal(six.at(-1)?.cumulativeIncome, 600);
    assert.deepEqual(three.map((p) => p.cumulativeIncome), [100, 200, 300]);
  });
});

/* ─── Every request on the page carries the same period ─────────────────── */

interface Call { url: string; params?: Record<string, unknown> }
function fakeServer(handler: (c: Call) => unknown): Call[] {
  const calls: Call[] = [];
  apiClient.defaults.adapter = (async (config: InternalAxiosRequestConfig) => {
    const call: Call = { url: String(config.url), params: config.params };
    calls.push(call);
    return { data: handler(call), status: 200, statusText: "200", headers: {}, config, request: {} };
  }) as AxiosAdapter;
  return calls;
}

beforeEach(() => tokenStorage.setTokens({ access: "A", refresh: "R" }));

describe("one period for the snapshot, the charts and recent activity", () => {
  it("summary, trends, recent and histogram requests all use the selected period's window", async () => {
    // A stand-in for Django's parse_date_range so the test can check the window is passed through.
    const windows: Record<string, [string, string, "day" | "month"]> = {
      "7d": ["2026-11-25", "2026-12-01", "day"],
      "30d": ["2026-11-02", "2026-12-01", "day"],
      "3m": ["2026-10-01", "2026-12-01", "month"],
      "6m": ["2026-07-01", "2026-12-01", "month"],
      fy: ["2026-04-01", "2026-12-01", "month"],
    };
    for (const key of KEYS) {
      const [start, end, grouping] = windows[key];
      const calls = fakeServer((c) => {
        if (c.url.endsWith("/trends/")) return { period: c.params?.period, grouping, period_start: start, period_end: end, results: [] };
        if (c.url.endsWith("/recent-transactions/")) return { count: 0, limit: 8, results: [] };
        if (c.url === "/finance/overview/") return { period_start: start, period_end: end };
        return { count: 0, next: null, previous: null, results: [] };
      });
      const q = overviewPeriodQuery(key);
      await fin.getOverviewSummary(q);
      const trends = await fin.getOverviewTrends(q);
      await fin.getRecentTransactions({ limit: 8, period: q.period });
      const range = { start_date: trends.period_start, end_date: trends.period_end };
      await fin.listAllIncomeInRange(range);
      await fin.listAllExpensesInRange(range);

      const byUrl = Object.fromEntries(calls.map((c) => [c.url, c.params]));
      assert.equal(byUrl["/finance/overview/"]?.period, key);
      assert.equal(byUrl["/finance/overview/trends/"]?.period, key);
      assert.equal(byUrl["/finance/overview/recent-transactions/"]?.period, key);
      for (const url of ["/finance/income/", "/finance/expenses/"]) {
        assert.equal(byUrl[url]?.start_date, start, `${key} ${url}`);
        assert.equal(byUrl[url]?.end_date, end, `${key} ${url}`);
        assert.equal(byUrl[url]?.page_size, 500, `${key} ${url}`);
      }
    }
  });
});

describe("page wiring", () => {
  const read = (rel: string) => readFileSync(path.resolve(process.cwd(), rel), "utf8");
  const page = read("src/modules/finance/pages/finance-overview-page.tsx");

  it("builds the summary, trends and recent requests from the one selected period", () => {
    assert.match(page, /const periodQuery = useMemo\(\(\) => overviewPeriodQuery\(period\), \[period\]\)/);
    assert.match(page, /useOverviewSummary\(periodQuery\)/);
    assert.match(page, /useOverviewTrends\(periodQuery\)/);
    assert.match(page, /useRecentTransactions\(8, undefined, true, periodQuery\.period\)/);
    // The histogram uses the trends response's own dates, and only once they are current.
    assert.match(page, /trendsQ\.data && !trendsQ\.isPlaceholderData/);
    assert.match(page, /start_date: trendsQ\.data\.period_start, end_date: trendsQ\.data\.period_end/);
    assert.match(page, /useOverviewTransactions\(trendRange, chartType === "histogram"\)/);
  });

  it("puts the period selector in the Financial snapshot header, not in the chart card", () => {
    assert.match(page, /Financial snapshot<\/h2>[\s\S]*?<SegmentedControl<OverviewPeriodKey>/);
    const chart = read("src/modules/finance/components/income-vs-expenses-chart.tsx");
    assert.doesNotMatch(chart, /FinanceFilterSelect|onPeriodChange|SegmentedControl/);
  });

  it("never shows the previous period's figures while a new period loads", () => {
    assert.match(page, /summaryQ\.isLoading \|\| summaryQ\.isPlaceholderData/);
    assert.match(page, /trendsQ\.isLoading \|\| trendsQ\.isPlaceholderData/);
    assert.match(page, /loading=\{summaryLoading\}/);
    assert.match(page, /isLoading=\{trendsLoading\}/);
  });

  it("the dashboard snapshot uses the same period definitions (no browser-computed FY)", () => {
    const dash = read("src/features/dashboard/components/dashboard-page.tsx");
    assert.match(dash, /const periodQuery = overviewPeriodQuery;/);
    assert.match(dash, /options=\{\[\.\.\.OVERVIEW_PERIOD_OPTIONS\]\}/);
    assert.doesNotMatch(dash, /-04-01/);
  });
});
