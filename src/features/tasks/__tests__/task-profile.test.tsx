/**
 * Task Details + Tasks board: public task ID URLs and links, API calls against a fake axios
 * transport, board moves (optimistic update, rollback, duplicate guard, counts with filters), and
 * SSR rendering of the board, header and tabs with a seeded React Query cache.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { AxiosError, type AxiosAdapter, type InternalAxiosRequestConfig } from "axios";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider, type UseQueryResult } from "@tanstack/react-query";

process.env.VITE_API_BASE_URL ||= "http://127.0.0.1:8000/api";
(globalThis as unknown as { window: unknown }).window ??= {};

const { apiClient } = await import("../../../infrastructure/apiClient");
type Paginated<T> = import("../../../infrastructure/apiClient").Paginated<T>;
const tasksApi = await import("../../../api/tasks.api");
type TaskBackend = import("../../../api/tasks.api").TaskBackend;
const { notificationTarget } = await import("../../../api/notifications.api");
const board = await import("../lib/board");
const { formatDue } = await import("../lib/task-display");
const { taskQueryKeys } = await import("../hooks/use-tasks");
const { TaskBoard, KanbanCard } = await import("../components/task-board");
const { TaskProfileHeader, TaskDueDate } = await import("../components/profile/task-profile-header");
const { TaskOverviewTab, formatEstimate } = await import("../components/profile/task-overview-tab");
const { TaskActivityTab } = await import("../components/profile/task-activity-tab");
const { TaskTabs, TASK_TABS, isTaskTab } = await import("../../../pages/TaskDetail");

const CODE = "TK-2026-0007";
const ROOT = process.cwd();

const task = (over: Partial<TaskBackend> = {}): TaskBackend => ({
  id: 7,
  task_code: CODE,
  project: 4,
  project_code: "PR-2026-0004",
  project_name: "Website Relaunch",
  title: "Homepage hero",
  description: "Build the hero section.",
  assigned_to: 3,
  assigned_to_name: "Priya Nair",
  assigned_to_code: "EMP-2026-0003",
  assigned_to_designation: "Lead",
  created_by_name: "Owner",
  priority: "HIGH",
  status: "TODO",
  progress: 20,
  estimated_hours: "6.5",
  due_date: "2026-12-20",
  started_at: null,
  completed_at: null,
  comments: [],
  attachments: [],
  created_at: "2026-11-01T09:00:00Z",
  updated_at: "2026-11-20T10:30:00Z",
  ...over,
});

const page = <T,>(results: T[], count = results.length): Paginated<T> => ({ count, next: null, previous: null, results });

/* ─── Plumbing ────────────────────────────────────────────────────────── */

type Call = { method: string; url: string; params: Record<string, unknown> | undefined; data: unknown };

function fakeServer(respond: (c: Call) => { status?: number; data: unknown } | unknown = () => ({})) {
  const calls: Call[] = [];
  const adapter: AxiosAdapter = async (config: InternalAxiosRequestConfig) => {
    const call = {
      method: String(config.method).toUpperCase(),
      url: String(config.url),
      params: config.params,
      data: config.data ? JSON.parse(String(config.data)) : undefined,
    };
    calls.push(call);
    const out = respond(call) as { status?: number; data?: unknown };
    const status = out && typeof out === "object" && "status" in out && typeof out.status === "number" ? out.status : 200;
    const data = out && typeof out === "object" && "status" in out && "data" in out ? out.data : out;
    const response = { data, status, statusText: String(status), headers: {}, config, request: {} };
    if (status >= 300) throw new AxiosError(`HTTP ${status}`, String(status), config, {}, response);
    return response;
  };
  apiClient.defaults.adapter = adapter;
  return calls;
}

function qc() {
  return new QueryClient({ defaultOptions: { queries: { retry: false, retryOnMount: false, staleTime: Infinity, gcTime: Infinity } } });
}

function seedError(q: QueryClient, key: readonly unknown[]) {
  const error = new Error("Server unavailable");
  q.getQueryCache().build(q, { queryKey: key }, {
    data: undefined, dataUpdateCount: 0, dataUpdatedAt: 0, error, errorUpdateCount: 1, errorUpdatedAt: Date.now(),
    fetchFailureCount: 1, fetchFailureReason: error, fetchMeta: null, isInvalidated: false, status: "error", fetchStatus: "idle",
  });
}

function render(node: ReactNode, q: QueryClient = qc()) {
  return renderToString(
    <QueryClientProvider client={q}>
      <MemoryRouter>{node}</MemoryRouter>
    </QueryClientProvider>,
  ).replace(/<!-- -->/g, "");
}

const okQuery = (data: Paginated<TaskBackend>) => ({ data, isLoading: false, isError: false }) as unknown as UseQueryResult<Paginated<TaskBackend>>;
const notify = () => {
  const msgs = { success: [] as string[], error: [] as string[] };
  return { msgs, notify: { success: (m: string) => msgs.success.push(m), error: (m: string) => msgs.error.push(m) } };
};

/* ─── Public task ID & links ──────────────────────────────────────────── */

describe("public task ID URLs", () => {
  it("builds paths from the task ID, falls back to the pk, and redirects old numeric URLs", () => {
    assert.equal(tasksApi.taskProfilePath(CODE), "/tasks/TK-2026-0007");
    assert.equal(tasksApi.taskPath({ id: 7, task_code: CODE }), "/tasks/TK-2026-0007");
    assert.equal(tasksApi.taskPath({ id: 7 }), "/tasks/7");
    assert.equal(tasksApi.taskPath(null), null);
    assert.equal(tasksApi.taskKey({ id: 7, task_code: CODE }), CODE);
    assert.equal(tasksApi.canonicalTaskPath("7", CODE), "/tasks/TK-2026-0007");
    assert.equal(tasksApi.canonicalTaskPath(CODE, CODE), null);
    assert.equal(tasksApi.employeeTaskPath({ id: 7, task_code: CODE }), "/tasks?task=TK-2026-0007");
  });

  it("notification links accept task IDs and old pks, and reject anything else", () => {
    assert.equal(notificationTarget({ reference_type: "WORK_ITEM", reference_id: CODE }, "ADMIN"), "/tasks/TK-2026-0007");
    assert.equal(notificationTarget({ reference_type: "WORK_ITEM", reference_id: "7" }, "ADMIN"), "/tasks/7");
    assert.equal(notificationTarget({ reference_type: "WORK_ITEM", reference_id: CODE }, "EMPLOYEE"), "/tasks?task=TK-2026-0007");
    assert.equal(notificationTarget({ reference_type: "WORK_ITEM", reference_id: "../x" }, "ADMIN"), null);
    assert.equal(notificationTarget({ reference_type: "PROJECT", reference_id: "PR-2026-0001" }, "ADMIN"), null);
  });

  it("every task link in the app uses the task ID helpers, not the pk", () => {
    const files = [
      "src/features/tasks/pages/tasks-page.tsx",
      "src/features/tasks/pages/create-task-page.tsx",
      "src/features/tasks/pages/edit-task-page.tsx",
      "src/features/tasks/components/task-board.tsx",
      "src/pages/TaskDetail.tsx",
      "src/features/projects/components/profile/project-tasks-tab.tsx",
      "src/features/projects/components/profile/project-activity-tab.tsx",
      "src/features/employees/components/profile/employee-work-tab.tsx",
      "src/features/dashboard/components/dashboard-panels.tsx",
      "src/features/dashboard/components/dashboard-page.tsx",
      "src/features/dashboard/components/employee-dashboard-page.tsx",
      "src/features/employee-portal/pages/my-tasks.tsx",
    ];
    for (const f of files) {
      const src = readFileSync(path.join(ROOT, f), "utf8");
      assert.doesNotMatch(src, /\/tasks\/\$\{[a-zA-Z.]*\.id\}/, f);
      assert.doesNotMatch(src, /(TaskComments|TaskAttachments) taskId=\{task\.id\}/, f);
    }
    // The employee portal has no /tasks/:id route: its links open the drawer.
    const emp = readFileSync(path.join(ROOT, "src/features/dashboard/components/employee-dashboard-page.tsx"), "utf8");
    assert.match(emp, /employeeTaskPath\(/);
  });
});

/* ─── API ─────────────────────────────────────────────────────────────── */

describe("task API", () => {
  it("reads by code (or legacy pk); status, comments and activity use the code", async () => {
    const calls = fakeServer(() => task());
    await tasksApi.getTask(CODE);
    await tasksApi.getTask(7);
    await tasksApi.updateTaskStatus(CODE, "IN_REVIEW");
    await tasksApi.getTaskComments(CODE);
    fakeServer(() => page([]));
    const calls2 = fakeServer(() => page([]));
    await tasksApi.listTaskActivity(CODE, 2);
    assert.deepEqual(calls.map((c) => `${c.method} ${c.url}`), [
      `GET /work-items/${CODE}/`,
      "GET /work-items/7/",
      `PATCH /work-items/${CODE}/update_status/`,
      `GET /work-items/${CODE}/comments/`,
    ]);
    assert.deepEqual(calls[2].data, { status: "IN_REVIEW" });
    assert.equal(calls2[0].url, `/work-items/${CODE}/activity/`);
    assert.equal(calls2[0].params?.page, 2);
  });

  it("create returns the backend's task (with its ID) without a follow-up lookup", async () => {
    const calls = fakeServer(() => ({ status: 201, data: task() }));
    const res = await tasksApi.createTask({ project: 4, title: "Homepage hero", due_date: "2026-12-20" });
    assert.equal(res.task?.task_code, CODE);
    assert.equal(calls.length, 1);
  });
});

/* ─── Board moves ─────────────────────────────────────────────────────── */

describe("board moves", () => {
  const filters = { search: undefined, project: "4", ordering: "due_date" };
  const seed = () => {
    const q = qc();
    q.setQueryData(board.boardQueryKey("TODO", filters), page([task(), task({ id: 8, task_code: "TK-2026-0008", title: "Footer" })], 2));
    q.setQueryData(board.boardQueryKey("IN_PROGRESS", filters), page([task({ id: 9, task_code: "TK-2026-0009", status: "IN_PROGRESS", title: "Nav" })], 1));
    // Another filter set (e.g. a different project) must not be touched.
    q.setQueryData(board.boardQueryKey("TODO", { project: "5" }), page([task({ id: 50 })], 1));
    return q;
  };
  const col = (q: QueryClient, s: string, f: object = filters) => q.getQueryData<Paginated<TaskBackend>>(board.boardQueryKey(s, f as never))!;

  it("validates moves like the backend", () => {
    assert.equal(board.moveBlockReason(task(), "TODO"), "same");
    assert.equal(board.moveBlockReason(task(), "IN_REVIEW"), null);
    assert.match(String(board.moveBlockReason(task({ status: "CANCELLED" }), "TODO")), /archived/);
    assert.match(String(board.moveBlockReason(task(), "CANCELLED")), /board columns/);
  });

  it("moves the card at once, updates both column counts and persists through update_status", async () => {
    const q = seed();
    let resolveSend!: (t: TaskBackend) => void;
    const sent: string[] = [];
    const p = board.moveTaskOnBoard(q, { task: task(), to: "IN_PROGRESS", filters }, (code, s) => {
      sent.push(`${code}→${s}`);
      return new Promise((r) => (resolveSend = r));
    });
    await new Promise((r) => setTimeout(r, 0));
    // Optimistic state, before the server answers.
    assert.deepEqual(col(q, "TODO").results.map((t) => t.id), [8]);
    assert.equal(col(q, "TODO").count, 1);
    assert.deepEqual(col(q, "IN_PROGRESS").results.map((t) => t.id), [7, 9]);
    assert.equal(col(q, "IN_PROGRESS").count, 2);
    assert.equal(col(q, "IN_PROGRESS").results[0].status, "IN_PROGRESS");
    resolveSend(task({ status: "IN_PROGRESS", started_at: "2026-11-30T10:00:00Z" }));
    await p;
    assert.deepEqual(sent, [`${CODE}→IN_PROGRESS`]);
    assert.equal(col(q, "IN_PROGRESS").results[0].started_at, "2026-11-30T10:00:00Z");
    assert.equal(col(q, "TODO", { project: "5" }).count, 1, "other filters untouched");
  });

  it("restores both columns exactly when the API rejects the move", async () => {
    const q = seed();
    const beforeTodo = col(q, "TODO");
    const beforeProgress = col(q, "IN_PROGRESS");
    fakeServer(() => ({ status: 400, data: { status: ["This task is archived. Archived tasks cannot change status."] } }));
    const { msgs, notify: n } = notify();
    const mover = board.createBoardMover(q, { notify: n });
    const ok = await mover.move(task(), "IN_PROGRESS", filters);
    assert.equal(ok, false);
    assert.deepEqual(col(q, "TODO"), beforeTodo);
    assert.deepEqual(col(q, "IN_PROGRESS"), beforeProgress);
    assert.equal(msgs.error.length, 1);
    assert.match(msgs.error[0], /Couldn't move “Homepage hero” to In Progress: This task is archived\..*It is back in To Do\./);
  });

  it("ignores repeated drops while a move is in flight (one request)", async () => {
    const q = seed();
    let release!: () => void;
    const sends: string[] = [];
    const { msgs, notify: n } = notify();
    const pendingSnapshots: number[] = [];
    let settled = 0;
    const mover = board.createBoardMover(q, {
      notify: n,
      send: (code, s) => {
        sends.push(s);
        return new Promise((r) => (release = () => r(task({ status: s }))));
      },
      onPendingChange: (p) => pendingSnapshots.push(p.size),
      afterSettle: () => settled++,
    });
    const first = mover.move(task(), "IN_REVIEW", filters);
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(mover.isPending(7), true);
    assert.equal(await mover.move(task(), "IN_REVIEW", filters), false);
    assert.equal(await mover.move(task(), "BLOCKED", filters), false);
    release();
    assert.equal(await first, true);
    assert.deepEqual(sends, ["IN_REVIEW"]);
    assert.deepEqual(pendingSnapshots, [1, 0]);
    assert.equal(settled, 1, "counts/stats are refreshed after the move");
    assert.equal(msgs.success[0], "Moved “Homepage hero” to In Review.");
  });

  it("dropping on the same column or an archived task sends nothing", async () => {
    const q = seed();
    const calls = fakeServer(() => task());
    const { msgs, notify: n } = notify();
    const mover = board.createBoardMover(q, { notify: n });
    assert.equal(await mover.move(task(), "TODO", filters), false);
    assert.equal(await mover.move(task({ status: "CANCELLED" }), "TODO", filters), false);
    assert.equal(calls.length, 0);
    assert.equal(msgs.error.length, 1);
  });
});

/* ─── Board rendering ─────────────────────────────────────────────────── */

describe("board rendering", () => {
  const cols = board.BOARD_COLUMNS;
  const queries = cols.map((c) =>
    okQuery(c === "TODO" ? page([task(), task({ id: 8, task_code: "TK-2026-0008", title: "Footer", progress: 0 })], 12) : page([], 0)),
  );

  it("shows columns with exact counts, draggable cards with project, due date, progress and a status menu", () => {
    const html = render(<TaskBoard columns={cols} queries={queries} pendingIds={new Set()} onMove={() => undefined} onShowAll={() => undefined} />);
    for (const label of ["To Do", "In Progress", "In Review", "Completed", "Blocked"]) assert.match(html, new RegExp(`${label} column`));
    assert.match(html, /data-testid="count-TODO"[^>]*>12</);
    assert.match(html, /draggable="true"[^>]*data-task-id="7"/);
    assert.match(html, /aria-label="Homepage hero \(TK-2026-0007\)"/);
    assert.match(html, /Website Relaunch/);
    assert.match(html, /TK-2026-0007/);
    assert.match(html, /aria-label="Change status of Homepage hero"/);
    assert.match(html, /width:20%/);
    assert.match(html, /Showing 2 of 12/);
  });

  it("a card being saved is not draggable and shows it is busy", () => {
    const html = render(<KanbanCard task={task()} pending onMove={() => undefined} />);
    assert.match(html, /aria-busy="true"/);
    assert.match(html, /draggable="false"/);
  });

  it("due dates flag overdue and due-soon tasks", () => {
    const today = new Date(2026, 11, 20);
    assert.equal(formatDue("2026-12-18", false, today).state, "overdue");
    assert.equal(formatDue("2026-12-20", false, today).label, "Today");
    assert.equal(formatDue("2026-12-21", false, today).label, "Tomorrow");
    assert.equal(formatDue("2026-12-18", true, today).state, "closed");
  });
});

/* ─── Task Details ────────────────────────────────────────────────────── */

describe("task details", () => {
  it("header: title, ID, status, priority, project and assignee links, due date, actions", () => {
    const html = render(<TaskProfileHeader task={task() as TaskBackend & { task_code: string }} actions={<button>Edit</button>} />);
    assert.match(html, /Homepage hero/);
    assert.match(html, /TK-2026-0007/);
    assert.match(html, /To Do/);
    assert.match(html, /High/);
    assert.match(html, /href="\/projects\/PR-2026-0004"[^>]*>Website Relaunch/);
    assert.match(html, /href="\/employees\/EMP-2026-0003"[^>]*>Priya Nair/);
    assert.match(html, /Due 20 Dec 2026/);
    assert.match(html, /Edit/);
  });

  it("due-date hints for overdue and due-soon, none when closed", () => {
    const today = new Date(2026, 11, 22);
    assert.match(render(<TaskDueDate task={task()} today={today} />), /2d overdue/);
    assert.match(render(<TaskDueDate task={task({ due_date: "2026-12-23" })} today={today} />), /due tomorrow/);
    assert.doesNotMatch(render(<TaskDueDate task={task({ status: "COMPLETED" })} today={today} />), /overdue/);
  });

  it("overview shows stored fields only", () => {
    const html = render(<TaskOverviewTab task={task()} />);
    assert.match(html, /Build the hero section\./);
    assert.match(html, /6\.5h/);
    assert.match(html, /Owner/);
    assert.match(html, /Lead/);
    const empty = render(<TaskOverviewTab task={task({ description: "", estimated_hours: null, assigned_to: null, assigned_to_name: null })} />);
    assert.match(empty, /No description provided/);
    assert.match(empty, /Not estimated/);
    assert.match(empty, /Unassigned/);
    assert.equal(formatEstimate(""), null);
  });

  it("tabs: Overview, Comments, Attachments, Activity; ?tab= values are validated", () => {
    assert.deepEqual(TASK_TABS.map((t) => t.id), ["overview", "comments", "attachments", "activity"]);
    const html = render(<TaskTabs active="comments" onChange={() => undefined} counts={{ comments: 3 }} />);
    assert.match(html, />Comments<span[^>]*>3</);
    assert.ok(isTaskTab("attachments"));
    assert.ok(!isTaskTab("files"));
  });

  it("activity tab renders backend events with changes, newest first", () => {
    const q = qc();
    q.setQueryData(taskQueryKeys.activity(CODE, 1), page([
      { id: 3, action_type: "TASK_STATUS_CHANGED", action_label: "Task status changed", description: "Task “Homepage hero” moved from To Do to In Review", actor_name: "Priya Nair", target_type: "TASK", target_id: CODE, metadata: { from: "TODO", to: "IN_REVIEW" }, occurred_at: "2026-11-21T10:00:00Z" },
      { id: 2, action_type: "TASK_UPDATED", action_label: "Task updated", description: "Task “Homepage hero”: updated priority, due date", actor_name: "Owner", target_type: "TASK", target_id: CODE,
        metadata: { changes: [{ field: "priority", label: "priority", from: "MEDIUM", to: "HIGH" }, { field: "due_date", label: "due date", from: "2026-12-10", to: "2026-12-20" }] }, occurred_at: "2026-11-20T10:00:00Z" },
      { id: 1, action_type: "TASK_CREATED", action_label: "Task created", description: "Task “Homepage hero” created", actor_name: "Owner", target_type: "TASK", target_id: CODE, metadata: {}, occurred_at: "2026-11-01T09:00:00Z" },
    ]));
    const html = render(<TaskActivityTab code={CODE} title="Homepage hero" />, q);
    assert.ok(html.indexOf("moved from To Do to In Review") < html.indexOf("Task “Homepage hero” created"));
    assert.match(html, /Priority: Medium → High/);
    assert.match(html, /Due date: 10 Dec 2026 → 20 Dec 2026/);
    assert.match(html, /by Priya Nair/);
    assert.doesNotMatch(html, /href="\/tasks\//, "rows about this task don't link to itself");
  });

  it("activity tab empty and error states; no timestamp-derived placeholder timeline", () => {
    let q = qc();
    q.setQueryData(taskQueryKeys.activity(CODE, 1), page([]));
    assert.match(render(<TaskActivityTab code={CODE} title="T" />, q), /No activity yet/);
    q = qc();
    seedError(q, taskQueryKeys.activity(CODE, 1));
    assert.match(render(<TaskActivityTab code={CODE} title="T" />, q), /Retry|Try again/i);
    const page_ = readFileSync(path.join(ROOT, "src/pages/TaskDetail.tsx"), "utf8");
    assert.doesNotMatch(page_, /does not keep a full change history|localStorage|mock/i);
  });
});
