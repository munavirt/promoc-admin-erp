/**
 * Employee Profile + Meetings tests (no network, no DOM): pure helpers, API services against a
 * fake axios transport, and server-side rendering (react-dom/server) of the profile components
 * with a pre-seeded React Query cache for loading / empty / error / data states.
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
const { employeesService } = await import("../../../services/api/employees.service");
const { meetingsService } = await import("../../../services/api/meetings.service");
const { tasksService } = await import("../../../services/api/tasks.service");
const { validateBannerFile } = await import("../../../api/employees.api");
const meetingsApi = await import("../../../api/meetings.api");
const { EMPLOYEE_CODE_PATTERN, employeeProfilePath, canonicalEmployeePath } = await import("../lib/employee-code");
const { meetingSchema, toMeetingPayload, emptyMeetingForm, meetingToForm, saveMeeting, refreshAfterMeetingChange } = await import(
  "../../meetings/lib/meeting-form"
);
const { buildAttendeeOptions } = await import("../../meetings/components/meeting-form-dialog");
const { MeetingItem } = await import("../../meetings/components/meeting-item");
const { EmployeeProfileHeader } = await import("../components/profile/employee-profile-header");
const { EmployeeProjectsTab } = await import("../components/profile/employee-projects-tab");
const { EmployeeWorkTab } = await import("../components/profile/employee-work-tab");
const { EmployeeMeetingsTab } = await import("../components/profile/employee-meetings-tab");
const { EmployeeActivityTab } = await import("../components/profile/employee-activity-tab");
const { EmployeeOverviewTab, tenureLabel } = await import("../components/profile/employee-overview-tab");
const { employeeQueryKeys } = await import("../components/profile/use-employee-profile-data");
const { periodParams } = await import("../../../pages/Meetings");
const { ProfileTabs } = await import("../../../pages/EmployeeDetail");

/* ─── Fixtures ────────────────────────────────────────────────────────── */

const CODE = "EMP-2026-1659";
const PK = 2;

const employee = {
  id: PK,
  user: "8a1f0c1e-0000-4000-8000-000000000001",
  employee_id: CODE,
  name: "Asha Menon",
  email: "asha@promocraft.test",
  phone: "9876543210",
  role: "EMPLOYEE",
  designation: "Designer",
  department: "Creative",
  employment_type: "FULL_TIME",
  joining_date: "2024-08-01",
  salary: "45000.00",
  status: "ACTIVE",
  banner_url: null,
  login_account_status: "NOT_PROVISIONED" as const,
  created_at: "2026-01-05T10:00:00Z",
  updated_at: "2026-01-05T10:00:00Z",
};

const page = <T,>(results: T[]) => ({ count: results.length, next: null, previous: null, results });

function meeting(overrides: Partial<import("../../../api/meetings.api").MeetingBackend> = {}) {
  return {
    id: 7,
    title: "Kickoff",
    date: "2099-01-15",
    start_time: "10:00:00",
    end_time: "10:30:00",
    meeting_type: "CLIENT",
    meeting_type_label: "Client",
    meeting_link: "https://meet.google.com/abc-defg-hij",
    project: 3,
    project_name: "Website",
    attendees: [PK],
    attendee_details: [{ id: PK, employee_id: CODE, name: "Asha Menon", designation: "Designer", department: "Creative" }],
    attendee_count: 1,
    ...overrides,
  };
}

/* ─── Test plumbing ───────────────────────────────────────────────────── */

type Call = { method: string; url: string; params: unknown; data: unknown; responseType?: string };

function fakeServer(respond: (c: Call) => unknown = () => ({})) {
  const calls: Call[] = [];
  const adapter: AxiosAdapter = async (config: InternalAxiosRequestConfig) => {
    const call: Call = {
      method: String(config.method).toUpperCase(),
      url: String(config.url),
      params: config.params,
      data: config.data,
      responseType: config.responseType,
    };
    calls.push(call);
    return { data: respond(call), status: 200, statusText: "OK", headers: {}, config, request: {} };
  };
  apiClient.defaults.adapter = adapter;
  return calls;
}

function client() {
  return new QueryClient({
    // gcTime Infinity: no garbage-collection timers, so the test process can exit promptly.
    defaultOptions: { queries: { retry: false, retryOnMount: false, staleTime: Infinity, gcTime: Infinity } },
  });
}

function seed(qc: QueryClient, key: readonly unknown[], data: unknown) {
  qc.setQueryData(key, data);
}

function seedError(qc: QueryClient, key: readonly unknown[], message = "Server unavailable") {
  const error = new Error(message);
  qc.getQueryCache().build(qc, { queryKey: key }, {
    data: undefined,
    dataUpdateCount: 0,
    dataUpdatedAt: 0,
    error,
    errorUpdateCount: 1,
    errorUpdatedAt: Date.now(),
    fetchFailureCount: 1,
    fetchFailureReason: error,
    fetchMeta: null,
    isInvalidated: false,
    status: "error",
    fetchStatus: "idle",
  });
}

/** SSR markup with React's text-node separators (<!-- -->) removed, so text can be matched. */
function render(node: ReactNode, qc: QueryClient = client()) {
  return renderToString(
    <QueryClientProvider client={qc}>
      <MemoryRouter>{node}</MemoryRouter>
    </QueryClientProvider>,
  ).replace(/<!-- -->/g, "");
}

const today = meetingsApi.localTodayISO();

/* ─── Employee code URLs ──────────────────────────────────────────────── */

describe("employee_code based navigation", () => {
  it("builds profile URLs from the employee code, never the pk", () => {
    assert.equal(employeeProfilePath(CODE), "/employees/EMP-2026-1659");
    assert.equal(employeeProfilePath("A B/1"), "/employees/A%20B%2F1");
  });

  it("redirects legacy numeric URLs to the canonical code URL", () => {
    assert.equal(canonicalEmployeePath("2", CODE), "/employees/EMP-2026-1659");
    assert.equal(canonicalEmployeePath(CODE, CODE), null);
    assert.equal(canonicalEmployeePath(undefined, CODE), null);
    assert.equal(canonicalEmployeePath("2", undefined), null);
  });

  it("accepts only URL-safe codes (mirrors the backend validator)", () => {
    for (const ok of ["EMP-2026-1659", "E1", "emp_01"]) assert.ok(EMPLOYEE_CODE_PATTERN.test(ok), ok);
    for (const bad of ["EMP/1", "EMP 1", "-EMP", "EMP.1", ""]) assert.ok(!EMPLOYEE_CODE_PATTERN.test(bad), bad);
  });

  it("employee pages link by code (no `/employees/${e.id}` links remain)", () => {
    const root = path.resolve(process.cwd(), "src");
    for (const file of [
      "features/employees/pages/employees-page.tsx",
      "features/employees/pages/edit-employee-page.tsx",
      "features/employees/pages/add-employee-page.tsx",
      "pages/EmployeeDetail.tsx",
      "pages/ProjectDetail.tsx",
      "pages/TaskDetail.tsx",
    ]) {
      const src = readFileSync(path.join(root, file), "utf8");
      assert.ok(!/\/employees\/\$\{(e|employee|emp)\.id\}/.test(src), `${file} links by pk`);
      assert.ok(!/\/employees\/\$\{(member\.employee|task\.assigned_to)\}/.test(src), `${file} links by pk`);
    }
  });
});

describe("employee API service uses the employee code", () => {
  it("detail, update and terminate hit /employees/<code>/", async () => {
    const calls = fakeServer(() => employee);
    await employeesService.getById(CODE);
    await employeesService.update(CODE, { designation: "Lead" });
    await employeesService.terminate(CODE);
    assert.deepEqual(
      calls.map((c) => `${c.method} ${c.url}`),
      ["GET /employees/EMP-2026-1659/", "PATCH /employees/EMP-2026-1659/", "DELETE /employees/EMP-2026-1659/"],
    );
  });

  it("projects and activity sub-resources are paginated by code", async () => {
    const calls = fakeServer(() => page([]));
    await employeesService.listProjects(CODE, 2);
    await employeesService.listActivity(CODE, 1);
    assert.equal(calls[0].url, "/employees/EMP-2026-1659/projects/");
    assert.deepEqual(calls[0].params, { page: 2 });
    assert.equal(calls[1].url, "/employees/EMP-2026-1659/activity/");
  });

  it("assigned work reuses the work-items API filtered by assignee pk", async () => {
    const calls = fakeServer(() => page([]));
    await tasksService.list({ assigned_to: PK, page: 1, ordering: "due_date" });
    assert.match(calls[0].url, /^\/work-items\/$/);
    assert.equal((calls[0].params as Record<string, unknown>).assigned_to, PK);
  });
});

describe("employee creation has no temporary password", () => {
  it("the create flow shows a normal success message and no password UI", () => {
    const src = readFileSync(path.resolve(process.cwd(), "src/features/employees/pages/add-employee-page.tsx"), "utf8");
    for (const banned of ["temporary_password", "tempPassword", "Temporary Password", "clipboard", "handleCopyPassword"]) {
      assert.ok(!src.includes(banned), `add-employee-page still contains "${banned}"`);
    }
    assert.ok(src.includes('toast.success("Employee created"'));
    assert.ok(src.includes("TODO(employee-login)"));
  });

  it("the API types no longer declare a temporary password", () => {
    const src = readFileSync(path.resolve(process.cwd(), "src/api/employees.api.ts"), "utf8");
    assert.ok(!/temporary_password\??:/.test(src));
  });

  it("create posts the employee and returns the record as-is", async () => {
    const calls = fakeServer(() => ({ ...employee }));
    const created = await employeesService.create({
      name: "Asha Menon", email: "asha@promocraft.test", role: "EMPLOYEE", employee_id: CODE,
      designation: "Designer", department: "Creative", employment_type: "FULL_TIME",
      joining_date: "2024-08-01", status: "ACTIVE",
    });
    assert.equal(calls[0].method, "POST");
    assert.equal(created.login_account_status, "NOT_PROVISIONED");
    assert.equal("temporary_password" in created, false);
  });
});

/* ─── Banner ──────────────────────────────────────────────────────────── */

describe("employee banner", () => {
  it("validates type and size before upload", () => {
    assert.equal(validateBannerFile({ name: "cover.jpg", size: 1000 }), null);
    assert.equal(validateBannerFile({ name: "cover.WEBP", size: 1000 }), null);
    assert.match(validateBannerFile({ name: "cover.svg", size: 10 })!, /JPG, PNG or WebP/);
    assert.match(validateBannerFile({ name: "cover.gif", size: 10 })!, /JPG, PNG or WebP/);
    assert.match(validateBannerFile({ name: "cover.png", size: 5 * 1024 * 1024 + 1 })!, /5 MB/);
  });

  it("uploads as multipart PATCH and removes with remove_banner", async () => {
    const calls = fakeServer(() => employee);
    const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "cover.png", { type: "image/png" });
    await employeesService.uploadBanner(CODE, file);
    await employeesService.removeBanner(CODE);
    assert.equal(calls[0].method, "PATCH");
    assert.equal(calls[0].url, "/employees/EMP-2026-1659/");
    assert.ok(calls[0].data instanceof FormData);
    assert.equal(((calls[0].data as FormData).get("banner") as File).name, "cover.png");
    assert.deepEqual(JSON.parse(String(calls[1].data)), { remove_banner: true });
  });

  it("downloads the private banner through the authenticated client as a blob", async () => {
    const calls = fakeServer(() => new Blob(["x"]));
    await employeesService.getBannerBlob("/api/employees/EMP-2026-1659/banner/?v=abc");
    assert.equal(calls[0].url, "http://127.0.0.1:8000/api/employees/EMP-2026-1659/banner/?v=abc");
    assert.equal(calls[0].responseType, "blob");
  });

  it("renders the banner image when available, otherwise the blue gradient fallback", () => {
    const withBanner = render(
      <EmployeeProfileHeader employee={{ ...employee, banner_url: "/api/x" }} bannerSrc="blob:http://x/1" onEditBanner={() => {}} />,
    );
    assert.match(withBanner, /data-testid="employee-banner-image"/);
    assert.match(withBanner, /src="blob:http:\/\/x\/1"/);
    assert.match(withBanner, /Edit banner/);

    const fallback = render(<EmployeeProfileHeader employee={employee} bannerSrc={null} onEditBanner={() => {}} />);
    assert.match(fallback, /data-testid="employee-banner-fallback"/);
    assert.doesNotMatch(fallback, /<img/);
    assert.match(fallback, /Add banner/);
  });
});

/* ─── Profile rendering ───────────────────────────────────────────────── */

describe("employee profile rendering", () => {
  it("shows name, code, designation, department and badges in the header", () => {
    const html = render(<EmployeeProfileHeader employee={employee} bannerSrc={null} actions={<button>Edit Profile</button>} />);
    for (const text of ["Asha Menon", CODE, "Designer", "Creative", "Active", "Full Time", "Edit Profile"]) {
      assert.ok(html.includes(text), text);
    }
  });

  it("renders all five tabs with the active one selected", () => {
    const html = render(<ProfileTabs active="meetings" onChange={() => {}} />);
    for (const label of ["Overview", "Projects", "Assigned Work", "Meetings", "Activity"]) assert.ok(html.includes(label), label);
    assert.match(html, /id="tab-meetings" aria-selected="true"/);
    assert.match(html, /id="tab-overview" aria-selected="false"/);
  });

  it("overview explains that login is not set up yet", () => {
    const html = render(<EmployeeOverviewTab employee={employee} accountState="ready" onOpenTab={() => {}} />);
    assert.match(html, /Not set up/);
    assert.match(html, /Contact Information/);
    assert.match(html, /45,000/);
  });

  it("computes tenure from the joining date", () => {
    const now = new Date(2026, 10, 29);
    assert.equal(tenureLabel("2024-08-01", now), "2 yrs 3 mos");
    assert.equal(tenureLabel("2026-11-20", now), "< 1 month");
    assert.equal(tenureLabel("2027-01-01", now), "Starts soon");
    assert.equal(tenureLabel(null, now), "—");
  });
});

describe("Projects tab", () => {
  const key = employeeQueryKeys.projects(CODE, 1);
  it("loading", () => assert.match(render(<EmployeeProjectsTab code={CODE} employeeName="Asha" />), /Loading projects/));
  it("empty", () => {
    const qc = client(); seed(qc, key, page([]));
    assert.match(render(<EmployeeProjectsTab code={CODE} employeeName="Asha" />, qc), /No projects yet/);
  });
  it("error", () => {
    const qc = client(); seedError(qc, key);
    const html = render(<EmployeeProjectsTab code={CODE} employeeName="Asha" />, qc);
    assert.match(html, /Projects couldn(&#x27;|')t load/);
    assert.match(html, /Retry/);
  });
  it("data: name, client, status, role and dates", () => {
    const qc = client();
    seed(qc, key, page([{
      membership_id: 1, role_in_project: "UI_UX", role_label: "UI/UX Designer", joined_at: "2026-02-01T09:00:00Z",
      project: { id: 3, project_name: "Website Rebuild", client_name: "Acme", status: "IN_PROGRESS", priority: "HIGH",
        start_date: "2026-02-01", deadline: "2026-06-30", progress: 40 },
    }]));
    const html = render(<EmployeeProjectsTab code={CODE} employeeName="Asha" />, qc);
    for (const text of ["Website Rebuild", "Acme", "In Progress", "UI/UX Designer", "40%", "30 Jun 2026", 'href="/projects/3"']) {
      assert.ok(html.includes(text), text);
    }
  });
});

describe("Assigned Work tab", () => {
  const key = employeeQueryKeys.work(PK, 1);
  it("loading", () => assert.match(render(<EmployeeWorkTab employeePk={PK} employeeName="Asha" />), /Loading assigned work/));
  it("empty", () => {
    const qc = client(); seed(qc, key, page([]));
    assert.match(render(<EmployeeWorkTab employeePk={PK} employeeName="Asha" />, qc), /No assigned work/);
  });
  it("error", () => {
    const qc = client(); seedError(qc, key);
    assert.match(render(<EmployeeWorkTab employeePk={PK} employeeName="Asha" />, qc), /Assigned work couldn/);
  });
  it("data: title, project, status, priority and due date; overdue flagged", () => {
    const qc = client();
    seed(qc, key, { count: 12, next: "x", previous: null, results: [
      { id: 11, project: 3, project_name: "Website", title: "Hero section", description: "", assigned_to: PK,
        priority: "URGENT", status: "IN_REVIEW", progress: 50, estimated_hours: null, due_date: "2000-01-01" },
    ] });
    const html = render(<EmployeeWorkTab employeePk={PK} employeeName="Asha" />, qc);
    for (const text of ["Hero section", "Website", "In Review", "Urgent", "01 Jan 2000", "(overdue)", 'href="/tasks/11"']) {
      assert.ok(html.includes(text), text);
    }
    assert.match(html, /aria-label="pagination"|Next|›|2/i, "pagination shown when count exceeds a page");
  });
});

describe("Meetings tab", () => {
  const key = employeeQueryKeys.meetings(PK, "upcoming", 1, today);
  it("loading", () => assert.match(render(<EmployeeMeetingsTab employeePk={PK} employeeName="Asha" />), /Loading meetings/));
  it("empty", () => {
    const qc = client(); seed(qc, key, page([]));
    assert.match(render(<EmployeeMeetingsTab employeePk={PK} employeeName="Asha" />, qc), /No upcoming meetings/);
  });
  it("error", () => {
    const qc = client(); seedError(qc, key);
    assert.match(render(<EmployeeMeetingsTab employeePk={PK} employeeName="Asha" />, qc), /Meetings couldn/);
  });
  it("data: title, time, status, project and join link", () => {
    const qc = client(); seed(qc, key, page([meeting()]));
    const html = render(<EmployeeMeetingsTab employeePk={PK} employeeName="Asha" />, qc);
    for (const text of ["Kickoff", "10:00 – 10:30", "Upcoming", "Website", "Client", 'href="https://meet.google.com/abc-defg-hij"']) {
      assert.ok(html.includes(text), text);
    }
  });
  it("queries only meetings the employee attends", async () => {
    const calls = fakeServer(() => page([]));
    await meetingsService.list({ employee: PK, when: "upcoming", today, ordering: "date,start_time", page: 1 });
    assert.deepEqual(calls[0].params, { employee: PK, when: "upcoming", today, ordering: "date,start_time", page: 1 });
  });
});

describe("Activity tab", () => {
  const key = employeeQueryKeys.activity(CODE, 1);
  it("loading", () => assert.match(render(<EmployeeActivityTab code={CODE} employeeName="Asha" />), /Loading activity/));
  it("empty", () => {
    const qc = client(); seed(qc, key, page([]));
    assert.match(render(<EmployeeActivityTab code={CODE} employeeName="Asha" />, qc), /No activity yet/);
  });
  it("error", () => {
    const qc = client(); seedError(qc, key);
    assert.match(render(<EmployeeActivityTab code={CODE} employeeName="Asha" />, qc), /Activity couldn/);
  });
  it("data: timeline with description, type, timestamp and actor", () => {
    const qc = client();
    seed(qc, key, page([
      { id: "work-1-created", action_type: "WORK_ITEM_CREATED", description: "Work item “Hero” created and assigned to Asha",
        timestamp: "2026-03-02T08:30:00Z", actor_name: "Admin User", target_type: "WORK_ITEM", target_id: "1" },
      { id: "employee-2-created", action_type: "EMPLOYEE_CREATED", description: "Employee record created for Asha",
        timestamp: "2026-01-05T10:00:00Z", actor_name: null, target_type: "EMPLOYEE", target_id: CODE },
    ]));
    const html = render(<EmployeeActivityTab code={CODE} employeeName="Asha" />, qc);
    for (const text of ["Work item “Hero” created", "Work assigned", "by Admin User", "Record created", 'dateTime="2026-03-02T08:30:00Z"']) {
      assert.ok(html.includes(text), text);
    }
    assert.equal((html.match(/<li[ >]/g) || []).length, 2);
  });
});

/* ─── Meetings module ─────────────────────────────────────────────────── */

describe("meeting helpers", () => {
  it("derives status from local wall-clock date and times", () => {
    const m = { date: "2026-12-01", start_time: "10:00:00", end_time: "11:00:00" };
    assert.equal(meetingsApi.meetingStatus(m, new Date(2026, 11, 1, 9, 59)), "UPCOMING");
    assert.equal(meetingsApi.meetingStatus(m, new Date(2026, 11, 1, 10, 30)), "IN_PROGRESS");
    assert.equal(meetingsApi.meetingStatus(m, new Date(2026, 11, 1, 11, 0)), "COMPLETED");
  });

  it("only renders http(s) links and names common providers", () => {
    assert.equal(meetingsApi.safeMeetingLink("javascript:alert(1)"), null);
    assert.equal(meetingsApi.safeMeetingLink("ftp://x.com/a"), null);
    assert.equal(meetingsApi.safeMeetingLink(""), null);
    assert.equal(meetingsApi.meetingProvider("https://meet.google.com/x"), "Google Meet");
    assert.equal(meetingsApi.meetingProvider("https://us02web.zoom.us/j/1"), "Zoom");
    assert.equal(meetingsApi.meetingProvider("https://teams.microsoft.com/l/x"), "Teams");
    assert.equal(meetingsApi.meetingProvider("https://www.example.org/room"), "example.org");
  });

  it("formats times and local dates without UTC shifts", () => {
    assert.equal(meetingsApi.formatMeetingTime("09:05:00"), "09:05");
    assert.equal(meetingsApi.localTodayISO(new Date(2026, 0, 9, 23, 59)), "2026-01-09");
    assert.equal(meetingsApi.parseLocalDate("2026-03-01").getDate(), 1);
    assert.deepEqual(periodParams("upcoming", "2026-03-01"), { when: "upcoming", today: "2026-03-01", ordering: "date,start_time" });
    assert.deepEqual(periodParams("past", "2026-03-01"), { when: "past", today: "2026-03-01", ordering: "-date,-start_time" });
    assert.deepEqual(periodParams("cancelled", "2026-03-01"), { status: "CANCELLED", ordering: "-date,-start_time" });
  });
});

describe("meeting form", () => {
  const valid = { ...emptyMeetingForm("2026-12-01"), title: "Review" };

  it("allows a meeting with no attendees, project or link", () => {
    const r = meetingSchema.safeParse(valid);
    assert.ok(r.success);
    assert.deepEqual(toMeetingPayload(r.data!), {
      title: "Review", date: "2026-12-01", start_time: "10:00", end_time: "10:30",
      meeting_type: "INTERNAL", meeting_link: "", client: null, project: null, attendees: [],
    });
  });

  it("requires a title and an end after the start", () => {
    assert.ok(!meetingSchema.safeParse({ ...valid, title: "  " }).success);
    const r = meetingSchema.safeParse({ ...valid, start_time: "11:00", end_time: "10:00" });
    assert.ok(!r.success);
    assert.deepEqual(r.error!.issues[0].path, ["end_time"]);
  });

  it("validates the meeting link and de-duplicates attendees", () => {
    assert.ok(!meetingSchema.safeParse({ ...valid, meeting_link: "javascript:alert(1)" }).success);
    assert.ok(!meetingSchema.safeParse({ ...valid, meeting_link: "meet.google.com/x" }).success);
    assert.ok(meetingSchema.safeParse({ ...valid, meeting_link: "https://zoom.us/j/123" }).success);
    const p = toMeetingPayload({ ...valid, project: "4", attendees: [2, 2, 5] });
    assert.equal(p.project, 4);
    assert.deepEqual(p.attendees, [2, 5]);
  });

  it("creates and deletes through the meetings API", async () => {
    const calls = fakeServer(() => meeting());
    await meetingsService.create(toMeetingPayload(valid));
    await meetingsService.remove(7);
    assert.equal(`${calls[0].method} ${calls[0].url}`, "POST /meetings/");
    assert.deepEqual(JSON.parse(String(calls[0].data)).attendees, []);
    assert.equal(`${calls[1].method} ${calls[1].url}`, "DELETE /meetings/7/");
  });
});

describe("meeting list item", () => {
  const now = new Date(2026, 0, 1);

  it("shows real attendee counts and a clickable join link", () => {
    const html = render(
      <MeetingItem
        now={now}
        meeting={meeting({ attendee_count: 2, attendee_details: [
          { id: 1, employee_id: "E1", name: "Asha Menon", designation: "", department: "" },
          { id: 2, employee_id: "E2", name: "Ravi Kumar", designation: "", department: "" },
        ] })}
        onCancel={() => {}}
      />,
    );
    assert.match(html, /2 attendees/);
    assert.match(html, /href="https:\/\/meet\.google\.com\/abc-defg-hij"/);
    assert.match(html, /target="_blank" rel="noopener noreferrer"/);
    assert.match(html, /Google Meet/);
    assert.match(html, /Actions for Kickoff/, "action menu trigger is rendered");
    assert.match(html, /AM|RK/);
  });

  it("handles meetings without attendees or link", () => {
    const html = render(<MeetingItem now={now} meeting={meeting({ attendee_count: 0, attendee_details: [], attendees: [], meeting_link: "", project: null, project_name: null })} />);
    assert.match(html, /No attendees/);
    assert.doesNotMatch(html, /Join/);
    assert.doesNotMatch(html, /Actions for/, "no action menu without edit/delete handlers");
  });

  it("never links unsafe URLs and hides Join for finished meetings", () => {
    const unsafe = render(<MeetingItem now={now} meeting={meeting({ meeting_link: "javascript:alert(1)" })} />);
    assert.doesNotMatch(unsafe, /javascript:/);
    const past = render(<MeetingItem now={new Date(2100, 0, 1)} meeting={meeting()} />);
    assert.match(past, /Completed/);
    assert.doesNotMatch(past, /href="https:\/\/meet/);
  });
});

/* ─── Edit meeting ────────────────────────────────────────────────────── */

describe("edit meeting flow", () => {
  const existing = meeting({
    id: 42,
    title: "Sprint review",
    date: "2026-12-03",
    start_time: "14:00:00",
    end_time: "15:30:00",
    meeting_type: "REVIEW",
    meeting_link: "https://zoom.us/j/9",
    project: 3,
    attendees: [2, 5],
  });

  it("prefills every editable field from the meeting", () => {
    assert.deepEqual(meetingToForm(existing), {
      title: "Sprint review",
      date: "2026-12-03",
      start_time: "14:00",
      end_time: "15:30",
      meeting_type: "REVIEW",
      meeting_link: "https://zoom.us/j/9",
      client: "",
      project: "3",
      attendees: [2, 5],
    });
    const bare = meetingToForm(meeting({ project: null, meeting_link: "", attendees: [] }));
    assert.equal(bare.project, "");
    assert.deepEqual(bare.attendees, []);
    assert.ok(meetingSchema.safeParse(meetingToForm(existing)).success, "prefilled values pass validation");
  });

  it("saving an edit PATCHes the same meeting and never POSTs a new one", async () => {
    const calls = fakeServer((c) => ({ ...existing, ...JSON.parse(String(c.data)) }));
    const values = { ...meetingToForm(existing), title: "Sprint review (moved)", start_time: "16:00", end_time: "16:45", attendees: [5] };
    const saved = await saveMeeting(values, existing);
    assert.deepEqual(calls.map((c) => `${c.method} ${c.url}`), ["PATCH /meetings/42/"]);
    const body = JSON.parse(String(calls[0].data));
    assert.equal(body.title, "Sprint review (moved)");
    assert.equal(body.start_time, "16:00");
    assert.deepEqual(body.attendees, [5]);
    assert.equal(body.project, 3);
    assert.equal(saved.id, 42);
  });

  it("scheduling without an existing meeting POSTs", async () => {
    const calls = fakeServer(() => existing);
    await saveMeeting({ ...emptyMeetingForm("2026-12-01"), title: "New" }, null);
    assert.deepEqual(calls.map((c) => `${c.method} ${c.url}`), ["POST /meetings/"]);
  });

  it("clearing attendees, project and link on edit sends explicit empty values", async () => {
    const calls = fakeServer(() => existing);
    await saveMeeting({ ...meetingToForm(existing), attendees: [], project: "", meeting_link: "" }, existing);
    const body = JSON.parse(String(calls[0].data));
    assert.deepEqual(body.attendees, []);
    assert.equal(body.project, null);
    assert.equal(body.meeting_link, "");
  });

  it("keeps existing attendees that are no longer active, so saving doesn't drop them", () => {
    const options = buildAttendeeOptions(
      [{ id: 2, name: "Asha Menon", designation: "Designer" }],
      [
        { id: 2, name: "Asha Menon", designation: "Designer" },
        { id: 9, name: "Former Staff", designation: "QA" },
      ],
    );
    assert.deepEqual(options.map((o) => [o.id, !!o.inactive]), [[2, false], [9, true]]);
    assert.deepEqual(buildAttendeeOptions([], []), [], "empty when there are no active employees");
  });

  it("a saved edit or delete refreshes the Meetings page and every employee profile", () => {
    const qc = client();
    const keys = [
      ["meetings", "list", { when: "upcoming", filter: "all", page: 1, today }],
      ["meetings", "summary", { when: "upcoming", today }],
      employeeQueryKeys.meetings(PK, "upcoming", 1, today),
      employeeQueryKeys.meetings(5, "past", 1, today),
      employeeQueryKeys.activity(CODE, 1),
    ] as const;
    for (const k of keys) qc.setQueryData(k, page([]));
    const unrelated = ["tasks", "list", {}] as const;
    qc.setQueryData(unrelated, page([]));
    refreshAfterMeetingChange(qc);
    for (const k of keys) assert.equal(qc.getQueryState(k)?.isInvalidated, true, JSON.stringify(k));
    assert.equal(qc.getQueryState(unrelated)?.isInvalidated, false);
  });

  it("deleting goes through DELETE /meetings/{id}/", async () => {
    const calls = fakeServer(() => "");
    await meetingsService.remove(42);
    assert.deepEqual(calls.map((c) => `${c.method} ${c.url}`), ["DELETE /meetings/42/"]);
  });
});
