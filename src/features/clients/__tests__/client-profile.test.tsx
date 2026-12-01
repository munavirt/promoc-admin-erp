/**
 * Client Details: public client ID URLs, API calls (detail, status, notes, activity, projects,
 * meetings) against a fake axios transport, and SSR rendering of the profile header and every
 * tab with a seeded React Query cache (data / empty / error states).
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
const clientsApi = await import("../../../api/clients.api");
const meetingsApi = await import("../../../api/meetings.api");
const { emptyMeetingForm, toMeetingPayload, meetingToForm } = await import("../../meetings/lib/meeting-form");
const { ClientProfileHeader, displayWebsite, websiteHref } = await import("../components/profile/client-profile-header");
const { ClientOverviewTab } = await import("../components/profile/client-overview-tab");
const { ClientProjectsTab } = await import("../components/profile/client-projects-tab");
const { ClientMeetingsTab } = await import("../components/profile/client-meetings-tab");
const { ClientNotesTab, validateNoteBody } = await import("../components/profile/client-notes-tab");
const { ClientActivityTab, activityTargetPath } = await import("../components/profile/client-activity-tab");
const { clientQueryKeys } = await import("../components/profile/use-client-profile-data");
const { ClientTabs, CLIENT_TABS } = await import("../../../pages/ClientDetail");

const CODE = "CL-2026-0001";
const ROOT = process.cwd();

const client = {
  id: 7,
  client_code: CODE,
  company_name: "Wox Sofa Studio",
  contact_person: "Ann Thomas",
  email: "ann@wox.test",
  phone: "9876543210",
  website: "https://www.wox.test/",
  address: "12 MG Road\nKochi",
  notes: "Prefers invoices on the 1st.",
  status: "ACTIVE",
  created_by: "u-1",
  created_by_name: "Owner",
  created_at: "2026-01-05T10:00:00Z",
  updated_at: "2026-02-01T09:30:00Z",
  project_count: 2,
  meeting_count: 3,
  note_count: 1,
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

/* ─── Public client ID ────────────────────────────────────────────────── */

describe("public client ID URLs", () => {
  it("builds profile paths from the client ID", () => {
    assert.equal(clientsApi.clientProfilePath(CODE), "/clients/CL-2026-0001");
  });

  it("redirects old numeric URLs to the canonical client ID URL", () => {
    assert.equal(clientsApi.canonicalClientPath("7", CODE), "/clients/CL-2026-0001");
    assert.equal(clientsApi.canonicalClientPath(CODE, CODE), null);
    assert.equal(clientsApi.canonicalClientPath(undefined, CODE), null);
  });

  it("every client link in the app uses the client ID, not the pk", () => {
    const files = [
      "src/features/clients/pages/clients-page.tsx",
      "src/features/clients/pages/add-client-page.tsx",
      "src/features/clients/pages/edit-client-page.tsx",
      "src/pages/ClientDetail.tsx",
      "src/pages/ProjectDetail.tsx",
      "src/features/projects/components/profile/project-profile-header.tsx",
      "src/features/projects/components/profile/project-overview-tab.tsx",
    ];
    for (const f of files) {
      const src = readFileSync(path.join(ROOT, f), "utf8");
      assert.doesNotMatch(src, /\/clients\/\$\{(c|client)\.id\}/, f);
    }
    const header = readFileSync(path.join(ROOT, "src/features/projects/components/profile/project-profile-header.tsx"), "utf8");
    assert.match(header, /clientProfilePath\(project\.client_code\)/);
  });
});

/* ─── API service ─────────────────────────────────────────────────────── */

describe("client API service", () => {
  it("reads, edits and changes status by client ID", async () => {
    const calls = fakeServer((c) => (c.method === "DELETE" ? { message: "ok" } : client));
    await clientsApi.getClient(CODE);
    await clientsApi.updateClient({ id: CODE, data: { phone: "123" } });
    await clientsApi.deactivateClient(CODE);
    await clientsApi.activateClient(CODE);
    assert.deepEqual(calls.map((c) => `${c.method} ${c.url}`), [
      "GET /clients/CL-2026-0001/",
      "PATCH /clients/CL-2026-0001/",
      "DELETE /clients/CL-2026-0001/",
      "POST /clients/CL-2026-0001/activate/",
    ]);
  });

  it("notes: list, add, edit, delete", async () => {
    const calls = fakeServer((c) => (c.method === "GET" ? page([]) : { id: 3, body: "x" }));
    await clientsApi.listClientNotes(CODE, 2);
    await clientsApi.addClientNote(CODE, "Prefers email");
    await clientsApi.updateClientNote(CODE, 3, "Prefers phone");
    await clientsApi.deleteClientNote(CODE, 3);
    assert.deepEqual(calls.map((c) => `${c.method} ${c.url}`), [
      "GET /clients/CL-2026-0001/notes/",
      "POST /clients/CL-2026-0001/notes/",
      "PATCH /clients/CL-2026-0001/notes/3/",
      "DELETE /clients/CL-2026-0001/notes/3/",
    ]);
    assert.deepEqual(calls[0].params, { page: 2 });
    assert.deepEqual(calls[1].data, { body: "Prefers email" });
  });

  it("activity is read from the client's timeline endpoint", async () => {
    const calls = fakeServer(() => page([]));
    await clientsApi.listClientActivity(CODE);
    assert.equal(calls[0].url, "/clients/CL-2026-0001/activity/");
  });

  it("meetings are filtered by the client pk", async () => {
    const calls = fakeServer(() => page([]));
    await meetingsApi.listMeetings({ client: 7, when: "upcoming", today: "2026-11-30" });
    assert.equal(calls[0].url, "/meetings/");
    assert.equal(calls[0].params?.client, 7);
  });
});

/* ─── Meeting form: client link ───────────────────────────────────────── */

describe("meeting form with a client", () => {
  it("scheduling from a client profile presets the client and the Client type", () => {
    const v = emptyMeetingForm("2026-12-01", 7);
    assert.equal(v.client, "7");
    assert.equal(v.meeting_type, "CLIENT");
    const p = toMeetingPayload({ ...v, title: "Intro" });
    assert.equal(p.client, 7);
    assert.equal(p.project, null);
    assert.deepEqual(p.attendees, []);
  });

  it("no client → null (the backend fills it from the project)", () => {
    assert.equal(toMeetingPayload({ ...emptyMeetingForm("2026-12-01"), title: "x", project: "4" }).client, null);
  });

  it("edit prefill keeps the meeting's client", () => {
    const form = meetingToForm({
      id: 1, title: "x", date: "2026-12-01", start_time: "10:00:00", end_time: "11:00:00", meeting_type: "CLIENT",
      meeting_link: "", client: 7, client_name: "Wox", client_code: CODE, project: null, project_name: null,
      attendees: [], attendee_details: [], attendee_count: 0,
    });
    assert.equal(form.client, "7");
  });
});

/* ─── Rendering ───────────────────────────────────────────────────────── */

describe("client profile header", () => {
  it("shows company, status, client ID, contact and actions", () => {
    const html = render(<ClientProfileHeader client={client} actions={<button>Edit</button>} />);
    assert.match(html, /Wox Sofa Studio/);
    assert.match(html, />WS</); // initials avatar
    assert.match(html, /Active/);
    assert.match(html, /CL-2026-0001/);
    assert.match(html, /Ann Thomas/);
    assert.match(html, /wox\.test/);
    assert.match(html, />Edit</);
  });

  it("marks inactive clients", () => {
    const html = render(<ClientProfileHeader client={{ ...client, status: "INACTIVE" }} />);
    assert.match(html, /Inactive/);
  });

  it("formats websites safely", () => {
    assert.equal(displayWebsite("https://www.wox.test/"), "wox.test");
    assert.equal(websiteHref("wox.test"), "https://wox.test");
    assert.equal(websiteHref(""), null);
  });

  it("tabs: Overview, Projects, Meetings, Notes, Activity with counts", () => {
    assert.deepEqual(CLIENT_TABS.map((t) => t.label), ["Overview", "Projects", "Meetings", "Notes", "Activity"]);
    const html = render(<ClientTabs active="notes" onChange={() => undefined} counts={{ projects: 2, meetings: 0 }} />);
    assert.match(html, /aria-selected="true"[^>]*>.*Notes/);
    assert.match(html, /Projects<span[^>]*>2</);
    assert.doesNotMatch(html, /Meetings<span/);
  });
});

describe("overview tab", () => {
  it("lists every client field", () => {
    const html = render(<ClientOverviewTab client={client} onOpenTab={() => undefined} />);
    for (const text of ["Company name", "Contact person", "ann@wox.test", "9876543210", "12 MG Road", "CL-2026-0001", "Created by", "Owner", "Last updated"]) {
      assert.match(html, new RegExp(text), text);
    }
    assert.match(html, />2<\/span><span[^>]*>Active projects/);
  });
});

describe("projects tab", () => {
  it("renders the client's projects with status and progress", () => {
    const q = qc();
    q.setQueryData(clientQueryKeys.projects(CODE), [
      { id: 11, project_code: "PR-2026-0011", project_name: "Website relaunch", client: 7, status: "IN_PROGRESS", priority: "HIGH", progress: 40, deadline: "2026-12-20", start_date: "2026-11-01" },
    ]);
    const html = render(<ClientProjectsTab code={CODE} clientPk={7} clientName="Wox" canCreate />, q);
    assert.match(html, /Website relaunch/);
    assert.match(html, /href="\/projects\/PR-2026-0011"/);
    assert.match(html, /PR-2026-0011/);
    assert.match(html, /40%/);
    assert.match(html, /In Progress/);
    assert.match(html, /New project/);
  });

  it("empty and error states", () => {
    let q = qc();
    q.setQueryData(clientQueryKeys.projects(CODE), []);
    assert.match(render(<ClientProjectsTab code={CODE} clientPk={7} clientName="Wox" canCreate={false} />, q), /No projects yet/);
    q = qc();
    seedError(q, clientQueryKeys.projects(CODE));
    assert.match(render(<ClientProjectsTab code={CODE} clientPk={7} clientName="Wox" canCreate={false} />, q), /couldn&#x27;t load/);
  });
});

describe("meetings tab", () => {
  it("renders meetings without attendees and offers scheduling", () => {
    const q = qc();
    q.setQueryData(clientQueryKeys.meetings(CODE, "upcoming", 1), page([{
      id: 5, title: "Intro call", date: "2099-01-15", start_time: "10:00:00", end_time: "10:30:00", meeting_type: "CLIENT",
      meeting_type_label: "Client", meeting_link: "", client: 7, client_name: "Wox", client_code: CODE,
      project: null, project_name: null, attendees: [], attendee_details: [], attendee_count: 0,
    }]));
    const html = render(<ClientMeetingsTab code={CODE} client={client} canSchedule />, q);
    assert.match(html, /Intro call/);
    assert.match(html, /No attendees/);
    assert.match(html, /Schedule/);
  });

  it("empty state", () => {
    const q = qc();
    q.setQueryData(clientQueryKeys.meetings(CODE, "upcoming", 1), page([]));
    assert.match(render(<ClientMeetingsTab code={CODE} client={client} canSchedule={false} />, q), /No upcoming meetings/);
  });
});

describe("notes tab", () => {
  it("renders backend notes and the client record's general note", () => {
    const q = qc();
    q.setQueryData(clientQueryKeys.notes(CODE, 1), page([
      { id: 1, body: "Call before 5pm.", author_name: "Owner", created_at: "2026-11-01T10:00:00Z", updated_at: "2026-11-01T10:00:00Z" },
    ]));
    const html = render(<ClientNotesTab code={CODE} clientName="Wox" generalNote="Prefers invoices on the 1st." />, q);
    assert.match(html, /Call before 5pm\./);
    assert.match(html, /Owner/);
    assert.match(html, /Prefers invoices on the 1st\./);
    assert.match(html, /Add note/);
    assert.match(html, /Never shared with Wox/);
  });

  it("validates note text like the backend", () => {
    assert.equal(validateNoteBody("   "), "Write something first.");
    assert.ok(validateNoteBody("x".repeat(5001)));
    assert.equal(validateNoteBody(" ok "), null);
  });

  it("does not store notes in the browser", () => {
    const src = readFileSync(path.join(ROOT, "src/features/clients/components/profile/client-notes-tab.tsx"), "utf8");
    assert.doesNotMatch(src, /localStorage/);
  });
});

describe("activity tab", () => {
  it("renders the timeline newest first with actor", () => {
    const q = qc();
    q.setQueryData(clientQueryKeys.activity(CODE, 1), page([
      { id: 2, action_type: "PROJECT_CREATED", action_label: "Project created", description: "Project “Website” created", actor_name: "Owner", target_type: "PROJECT", target_id: "PR-2026-0011", occurred_at: "2026-11-02T10:00:00Z" },
      { id: 1, action_type: "CLIENT_CREATED", action_label: "Client created", description: "Client Wox added", actor_name: null, target_type: "CLIENT", target_id: CODE, occurred_at: "2026-11-01T10:00:00Z" },
    ]));
    const html = render(<ClientActivityTab code={CODE} clientName="Wox" />, q);
    assert.ok(html.indexOf("Website") < html.indexOf("Client Wox added"));
    assert.match(html, /href="\/projects\/PR-2026-0011"/);
    assert.match(html, /by Owner/);
  });

  it("links only to records that have a page", () => {
    assert.equal(activityTargetPath({ target_type: "PROJECT", target_id: "PR-2026-0003" }), "/projects/PR-2026-0003");
    // Rows written before project IDs: the pk, which the project page redirects.
    assert.equal(activityTargetPath({ target_type: "PROJECT", target_id: "3" }), "/projects/3");
    assert.equal(activityTargetPath({ target_type: "PROJECT", target_id: "../x" }), null);
    assert.equal(activityTargetPath({ target_type: "NOTE", target_id: "3" }), null);
    assert.equal(activityTargetPath({ target_type: "CLIENT", target_id: CODE }), null);
  });

  it("empty and error states", () => {
    let q = qc();
    q.setQueryData(clientQueryKeys.activity(CODE, 1), page([]));
    assert.match(render(<ClientActivityTab code={CODE} clientName="Wox" />, q), /No activity yet/);
    q = qc();
    seedError(q, clientQueryKeys.activity(CODE, 1));
    assert.match(render(<ClientActivityTab code={CODE} clientName="Wox" />, q), /Retry|Try again/i);
  });
});
