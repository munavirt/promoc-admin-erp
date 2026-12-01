/**
 * Project Details: public project ID URLs and links, API calls against a fake axios transport,
 * and SSR rendering of the profile header and every tab with a seeded React Query cache
 * (data / empty / error states).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import type { AxiosAdapter, InternalAxiosRequestConfig } from "axios";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

process.env.VITE_API_BASE_URL ||= "http://127.0.0.1:8000/api";
(globalThis as unknown as { window: unknown }).window ??= {};

const { apiClient } = await import("../../../infrastructure/apiClient");
const projectsApi = await import("../../../api/projects.api");
const { projectQueryKeys } = await import("../hooks/use-projects");
const { ProjectProfileHeader, ProjectStatusBadge, daysUntil, isArchivedProject } = await import("../components/profile/project-profile-header");
const { ProjectOverviewTab, formatBudget } = await import("../components/profile/project-overview-tab");
const { ProjectMembersTab, memberErrorMessage } = await import("../components/profile/project-members-tab");
const { ProjectTasksTab, filterTasks } = await import("../components/profile/project-tasks-tab");
const { ProjectActivityTab, projectActivityTargetPath, describeChange } = await import("../components/profile/project-activity-tab");
const { ProjectTabs, PROJECT_TABS, isProjectTab } = await import("../../../pages/ProjectDetail");

const CODE = "PR-2026-0004";
const ROOT = process.cwd();

const project = {
  id: 4,
  project_code: CODE,
  project_name: "Website Relaunch",
  client: 7,
  client_name: "Wox Sofa Studio",
  client_code: "CL-2026-0001",
  client_status: "ACTIVE",
  description: "Full redesign of the storefront.",
  status: "IN_PROGRESS",
  is_archived: false,
  priority: "HIGH",
  budget: "250000.00",
  start_date: "2026-11-01",
  deadline: "2026-12-20",
  progress: 45,
  created_by: "u-1",
  created_by_name: "Owner",
  project_manager: { id: 3, employee_code: "EMP-2026-0003", name: "Priya Nair", designation: "Lead" },
  members: [],
  created_at: "2026-11-01T09:00:00Z",
  updated_at: "2026-11-20T10:30:00Z",
  member_count: 2,
  task_count: 5,
  open_task_count: 3,
  completed_task_count: 2,
  overdue_task_count: 1,
};

const page = <T,>(results: T[]) => ({ count: results.length, next: null, previous: null, results });

/* ─── Plumbing ────────────────────────────────────────────────────────── */

type Call = { method: string; url: string; params: Record<string, unknown> | undefined; data: unknown };

function fakeServer(respond: (c: Call) => unknown = () => ({})) {
  const calls: Call[] = [];
  const adapter: AxiosAdapter = async (config: InternalAxiosRequestConfig) => {
    const call = {
      method: String(config.method).toUpperCase(),
      url: String(config.url),
      params: config.params,
      data: config.data ? JSON.parse(String(config.data)) : undefined,
    };
    calls.push(call);
    return { data: respond(call), status: 200, statusText: "OK", headers: {}, config, request: {} };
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

/* ─── Public project ID ───────────────────────────────────────────────── */

describe("public project ID URLs", () => {
  it("builds profile paths from the project ID and redirects old numeric URLs", () => {
    assert.equal(projectsApi.projectProfilePath(CODE), "/projects/PR-2026-0004");
    assert.equal(projectsApi.canonicalProjectPath("4", CODE), "/projects/PR-2026-0004");
    assert.equal(projectsApi.canonicalProjectPath(CODE, CODE), null);
    assert.equal(projectsApi.canonicalProjectPath(undefined, CODE), null);
  });

  it("every project link in the app uses the project ID helpers, not the pk", () => {
    const files = [
      "src/features/projects/pages/projects-page.tsx",
      "src/features/projects/pages/create-project-page.tsx",
      "src/features/projects/pages/edit-project-page.tsx",
      "src/pages/ProjectDetail.tsx",
      "src/pages/TaskDetail.tsx",
      "src/features/clients/components/profile/client-projects-tab.tsx",
      "src/features/employees/components/profile/employee-projects-tab.tsx",
      "src/features/employees/components/profile/employee-work-tab.tsx",
      "src/features/meetings/components/meeting-item.tsx",
      "src/features/dashboard/components/dashboard-panels.tsx",
      "src/features/employee-portal/pages/dashboard.tsx",
      "src/features/employee-portal/pages/my-projects.tsx",
    ];
    for (const f of files) {
      const src = readFileSync(path.join(ROOT, f), "utf8");
      assert.doesNotMatch(src, /\/projects\/\$\{(p|project|m\.project|task|t)\.(id|project)\}/, f);
      assert.doesNotMatch(src, /\/projects\/\$\{(task|t|m)\.project\}/, f);
    }
  });

  it("the detail route keeps the :projectId param that carries the code", () => {
    const routes = readFileSync(path.join(ROOT, "src/features/dashboard/components/admin-routes.tsx"), "utf8");
    assert.match(routes, /path="\/projects\/:projectId"/);
    assert.match(routes, /path="\/projects\/:projectId\/edit"/);
  });
});

/* ─── API ─────────────────────────────────────────────────────────────── */

describe("project API", () => {
  it("reads by code (or legacy pk) and writes by code", async () => {
    const calls = fakeServer(() => project);
    await projectsApi.getProject(CODE);
    await projectsApi.getProject(4);
    await projectsApi.updateProject(CODE, { project_name: "New" });
    assert.deepEqual(calls.map((c) => `${c.method} ${c.url}`), [
      `GET /projects/${CODE}/`,
      "GET /projects/4/",
      `PATCH /projects/${CODE}/`,
    ]);
    assert.deepEqual(calls[2].data, { project_name: "New" });
  });

  it("members: list, add, remove", async () => {
    const calls = fakeServer((c) => (c.method === "GET" ? [] : { id: 9 }));
    await projectsApi.getProjectMembers(CODE);
    await projectsApi.assignMember(CODE, { employee: 3, role_in_project: "QA" });
    await projectsApi.removeMember(CODE, 9);
    assert.deepEqual(calls.map((c) => `${c.method} ${c.url}`), [
      `GET /projects/${CODE}/members/`,
      `POST /projects/${CODE}/members/`,
      `DELETE /projects/${CODE}/members/9/`,
    ]);
    assert.deepEqual(calls[1].data, { employee: 3, role_in_project: "QA" });
  });

  it("activity is read from the project's timeline endpoint; archived list uses ?status=CANCELLED", async () => {
    const calls = fakeServer(() => page([]));
    await projectsApi.listProjectActivity(CODE, 3);
    await projectsApi.listProjects({ status: "CANCELLED" });
    assert.equal(calls[0].url, `/projects/${CODE}/activity/`);
    assert.equal(calls[0].params?.page, 3);
    assert.equal(calls[1].params?.status, "CANCELLED");
  });

  it("surfaces backend validation messages for member errors", () => {
    const err = { message: "Bad request", fieldErrors: { non_field_errors: ["Employee already assigned."] } };
    assert.equal(memberErrorMessage(err), "Employee already assigned.");
    assert.equal(memberErrorMessage({ message: "Only active employees can be assigned to a project." }), "Only active employees can be assigned to a project.");
  });
});

/* ─── Header + tabs ───────────────────────────────────────────────────── */

describe("profile header", () => {
  it("shows name, project ID, client link, status, due date, created date and actions", () => {
    const html = render(<ProjectProfileHeader project={project} actions={<button>Edit Details</button>} />);
    assert.match(html, /Website Relaunch/);
    assert.match(html, /PR-2026-0004/);
    assert.match(html, /href="\/clients\/CL-2026-0001"[^>]*>Wox Sofa Studio/);
    assert.match(html, /In Progress/);
    assert.match(html, /Due 20 Dec 2026/);
    assert.match(html, /Created 01 Nov 2026/);
    assert.match(html, /Edit Details/);
  });

  it("marks archived projects", () => {
    assert.ok(isArchivedProject({ status: "CANCELLED" }));
    assert.ok(!isArchivedProject({ status: "COMPLETED" }));
    assert.match(render(<ProjectStatusBadge status="CANCELLED" />), /Archived/);
  });

  it("counts days to the due date in local time", () => {
    const today = new Date(2026, 10, 30);
    assert.equal(daysUntil("2026-12-02", today), 2);
    assert.equal(daysUntil("2026-11-28", today), -2);
    assert.equal(daysUntil(null, today), null);
  });

  it("tabs: Overview, Members, Tasks, Activity with counts; ?tab= values are validated", () => {
    assert.deepEqual(PROJECT_TABS.map((t) => t.id), ["overview", "members", "tasks", "activity"]);
    const html = render(<ProjectTabs active="tasks" onChange={() => undefined} counts={{ members: 2, tasks: 3 }} />);
    assert.match(html, /aria-selected="true"[^>]*>.*Tasks/);
    assert.match(html, />Members<span[^>]*>2</);
    assert.ok(isProjectTab("activity"));
    assert.ok(!isProjectTab("files"));
    assert.ok(!isProjectTab(null));
  });
});

/* ─── Overview ────────────────────────────────────────────────────────── */

describe("overview tab", () => {
  it("shows the project's real fields and counts", () => {
    const html = render(<ProjectOverviewTab project={project} onOpenTab={() => undefined} />);
    assert.match(html, /Full redesign of the storefront\./);
    assert.match(html, /45%/);
    assert.match(html, /₹2,50,000/);
    assert.match(html, /2 of 5 completed · 1 overdue/);
    assert.match(html, /href="\/employees\/EMP-2026-0003"[^>]*>Priya Nair/);
    assert.match(html, /01 Nov 2026/);
    assert.match(html, /Owner/);
    assert.match(html, /PR-2026-0004/);
  });

  it("shows placeholders, not invented values, when fields are empty", () => {
    const html = render(
      <ProjectOverviewTab project={{ ...project, budget: null, description: "", project_manager: null, overdue_task_count: 0 }} onOpenTab={() => undefined} />,
    );
    assert.match(html, /No description provided/);
    assert.match(html, /Not set/);
    assert.match(html, /Not assigned/);
    assert.doesNotMatch(html, /Overdue tasks/);
    assert.equal(formatBudget(""), null);
  });
});

/* ─── Members ─────────────────────────────────────────────────────────── */

describe("members tab", () => {
  const members = [
    { id: 1, employee: 3, employee_name: "Priya Nair", employee_code: "EMP-2026-0003", employee_designation: "Lead", employee_department: "Engineering", employee_email: "priya@x.test", employee_status: "ACTIVE", role_in_project: "PROJECT_MANAGER", role_label: "Project Manager", joined_at: "2026-11-02T10:00:00Z" },
    { id: 2, employee: 5, employee_name: "Sam Roy", employee_code: "EMP-2026-0005", employee_designation: "Designer", employee_status: "ON_LEAVE", role_in_project: "UI_UX", role_label: "UI/UX Designer", joined_at: "2026-11-03T10:00:00Z" },
  ];

  it("lists employees with profile links, roles and status", () => {
    const q = qc();
    q.setQueryData(projectQueryKeys.members(CODE), members);
    const html = render(<ProjectMembersTab code={CODE} projectName="Website Relaunch" canManage />, q);
    assert.match(html, /href="\/employees\/EMP-2026-0003"[^>]*>Priya Nair/);
    assert.match(html, /Project Manager/);
    assert.match(html, /Lead · Engineering/);
    assert.match(html, /On leave/);
    assert.match(html, /Add member/);
    assert.match(html, /aria-label="Remove Sam Roy"/);
  });

  it("hides management actions when the project can't be changed", () => {
    const q = qc();
    q.setQueryData(projectQueryKeys.members(CODE), members);
    const html = render(<ProjectMembersTab code={CODE} projectName="Website Relaunch" canManage={false} />, q);
    assert.doesNotMatch(html, /Add member/);
    assert.doesNotMatch(html, /aria-label="Remove/);
  });

  it("empty and error states", () => {
    let q = qc();
    q.setQueryData(projectQueryKeys.members(CODE), []);
    assert.match(render(<ProjectMembersTab code={CODE} projectName="W" canManage />, q), /No team members yet/);
    q = qc();
    seedError(q, projectQueryKeys.members(CODE));
    assert.match(render(<ProjectMembersTab code={CODE} projectName="W" canManage />, q), /Retry|Try again/i);
  });
});

/* ─── Tasks ───────────────────────────────────────────────────────────── */

describe("tasks tab", () => {
  const tasks = [
    { id: 21, project: 4, project_code: CODE, title: "Homepage hero", status: "IN_PROGRESS", priority: "URGENT", progress: 60, due_date: "2020-01-01", assigned_to: 3, assigned_to_name: "Priya Nair", assigned_to_code: "EMP-2026-0003" },
    { id: 22, project: 4, project_code: CODE, title: "Logo files", status: "COMPLETED", priority: "LOW", progress: 100, due_date: "2026-11-10", assigned_to: null, assigned_to_name: null },
    { id: 23, project: 4, project_code: CODE, title: "Copy review", status: "TODO", priority: "MEDIUM", progress: 0, due_date: "2099-01-01", assigned_to: null, assigned_to_name: null },
  ];

  it("shows open tasks with status, priority, assignee, due date and task links", () => {
    const q = qc();
    q.setQueryData(projectQueryKeys.workItems(CODE), tasks);
    const html = render(<ProjectTasksTab code={CODE} projectPk={4} projectName="Website Relaunch" canCreate />, q);
    assert.match(html, /href="\/tasks\/21"[^>]*>Homepage hero/);
    assert.match(html, /href="\/employees\/EMP-2026-0003"/);
    assert.match(html, /Urgent/);
    assert.match(html, /In Progress/);
    assert.match(html, /Overdue · 01 Jan 2020/);
    assert.match(html, /Unassigned/);
    assert.doesNotMatch(html, /Logo files/, "completed tasks are under the Completed filter");
    assert.match(html, /3 tasks · 2 open/);
    assert.match(html, /New task/);
  });

  it("filters tasks by completion", () => {
    assert.deepEqual(filterTasks(tasks, "completed").map((t) => t.id), [22]);
    assert.deepEqual(filterTasks(tasks, "open").map((t) => t.id), [21, 23]);
    assert.equal(filterTasks(tasks, "all").length, 3);
  });

  it("empty and error states", () => {
    let q = qc();
    q.setQueryData(projectQueryKeys.workItems(CODE), []);
    assert.match(render(<ProjectTasksTab code={CODE} projectPk={4} projectName="W" canCreate={false} />, q), /No tasks yet/);
    q = qc();
    seedError(q, projectQueryKeys.workItems(CODE));
    assert.match(render(<ProjectTasksTab code={CODE} projectPk={4} projectName="W" canCreate />, q), /Retry|Try again/i);
  });
});

/* ─── Activity ────────────────────────────────────────────────────────── */

describe("activity tab", () => {
  it("renders the backend timeline newest first with actor, changes and links", () => {
    const q = qc();
    q.setQueryData(projectQueryKeys.activity(CODE, 1), page([
      { id: 3, action_type: "PROJECT_UPDATED", action_label: "Details updated", description: "Updated budget, due date", actor_name: "Owner", target_type: "", target_id: "",
        metadata: { changes: [{ field: "budget", label: "budget", from: null, to: "5000.00" }, { field: "deadline", label: "due date", from: "2026-12-01", to: "2026-12-20" }] },
        occurred_at: "2026-11-20T10:00:00Z" },
      { id: 2, action_type: "MEMBER_ADDED", action_label: "Member added", description: "Priya Nair added to the team as Project Manager", actor_name: "Owner", target_type: "EMPLOYEE", target_id: "EMP-2026-0003", metadata: {}, occurred_at: "2026-11-02T10:00:00Z" },
      { id: 1, action_type: "TASK_COMPLETED", action_label: "Task completed", description: "Task “Logo files” completed", actor_name: null, target_type: "TASK", target_id: "22", metadata: {}, occurred_at: "2026-11-01T10:00:00Z" },
    ]));
    const html = render(<ProjectActivityTab code={CODE} projectName="Website Relaunch" />, q);
    assert.ok(html.indexOf("Updated budget") < html.indexOf("Priya Nair added"));
    assert.match(html, /Budget: none → ₹5,000/);
    assert.match(html, /Due date: 01 Dec 2026 → 20 Dec 2026/);
    assert.match(html, /href="\/employees\/EMP-2026-0003"/);
    assert.match(html, /href="\/tasks\/22"/);
    assert.match(html, /by Owner/);
  });

  it("links only to records that have a page and formats changes", () => {
    assert.equal(projectActivityTargetPath({ target_type: "TASK", target_id: "5" }), "/tasks/5");
    assert.equal(projectActivityTargetPath({ target_type: "EMPLOYEE", target_id: "EMP-2026-0001" }), "/employees/EMP-2026-0001");
    assert.equal(projectActivityTargetPath({ target_type: "PROJECT", target_id: CODE }), null);
    assert.equal(projectActivityTargetPath({ target_type: "TASK", target_id: "" }), null);
    assert.equal(describeChange({ field: "description", label: "description" }), "Description edited");
    assert.equal(describeChange({ field: "priority", label: "priority", from: "MEDIUM", to: "HIGH" }), "Priority: Medium → High");
    assert.equal(describeChange({ field: "client", label: "client", from: "Acme Corp", to: "Wox" }), "Client: Acme Corp → Wox");
  });

  it("empty and error states; no 'pending integration' placeholder", () => {
    let q = qc();
    q.setQueryData(projectQueryKeys.activity(CODE, 1), page([]));
    const empty = render(<ProjectActivityTab code={CODE} projectName="W" />, q);
    assert.match(empty, /No activity yet/);
    assert.doesNotMatch(empty, /Not connected|pending/i);
    q = qc();
    seedError(q, projectQueryKeys.activity(CODE, 1));
    assert.match(render(<ProjectActivityTab code={CODE} projectName="W" />, q), /Retry|Try again/i);
  });

  it("project data is never kept in browser storage", () => {
    for (const f of [
      "src/pages/ProjectDetail.tsx",
      "src/features/projects/components/profile/project-members-tab.tsx",
      "src/features/projects/components/profile/project-tasks-tab.tsx",
      "src/features/projects/components/profile/project-activity-tab.tsx",
      "src/features/projects/components/profile/project-overview-tab.tsx",
    ]) {
      const src = readFileSync(path.join(ROOT, f), "utf8");
      assert.doesNotMatch(src, /localStorage|sessionStorage|mock/i, f);
    }
  });
});
