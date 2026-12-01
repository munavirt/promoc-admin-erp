/**
 * Meeting notifications (frontend): navigation to the meeting details page, the meeting
 * notification filter, the on-open meeting-day check and the details page itself.
 * No network, no DOM: fake axios transport and SSR rendering.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AxiosAdapter, InternalAxiosRequestConfig } from "axios";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

process.env.VITE_API_BASE_URL ||= "http://127.0.0.1:8000/api";
const g = globalThis as unknown as Record<string, unknown>;
g.window ??= {};

const { apiClient } = await import("../../../infrastructure/apiClient");
const notificationsApi = await import("../../../api/notifications.api");
const meetingsApi = await import("../../../api/meetings.api");
const { typeFilterParams, MEETINGS_FILTER } = await import("../../notifications/pages/notifications-page");
const { notificationDestination } = await import("../../notifications/pages/notification-open-page");
const { NotificationCard } = await import("../../notifications/components/notification-card");
const { shouldCheckMeetingDay, MEETING_DAY_RECHECK_MS } = await import("../hooks/use-meeting-day-check");
const { MeetingDetails, MeetingDetailsView, meetingDetailKey, formatMeetingDate } = await import("../components/meeting-details");
const { useStore } = await import("../../../store");
const { MeetingItem } = await import("../components/meeting-item");
const { CancelMeetingDialog } = await import("../components/cancel-meeting-dialog");

function fakeServer(respond: (url: string, method: string) => unknown) {
  const calls: { method: string; url: string }[] = [];
  const adapter: AxiosAdapter = async (config: InternalAxiosRequestConfig) => {
    const call = { method: String(config.method).toUpperCase(), url: String(config.url) };
    calls.push(call);
    return { data: respond(call.url, call.method), status: 200, statusText: "OK", headers: {}, config, request: {} };
  };
  apiClient.defaults.adapter = adapter;
  return calls;
}

function client() {
  return new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity, gcTime: Infinity } } });
}

function render(node: ReactNode, qc: QueryClient = client()) {
  return renderToString(
    <QueryClientProvider client={qc}>
      <MemoryRouter>{node}</MemoryRouter>
    </QueryClientProvider>,
  ).replace(/<!-- -->/g, "");
}

const reminder = {
  id: 77,
  title: "Meeting in 30 minutes",
  message: "Northwind launch review · 10:00 AM",
  notification_type: "MEETING_REMINDER",
  priority: "HIGH",
  is_read: false,
  read_at: null,
  reference_id: "5",
  reference_type: "MEETING",
  created_at: new Date().toISOString(),
};

const meeting = {
  id: 5,
  title: "Northwind launch review",
  date: "2099-12-07",
  start_time: "10:00:00",
  end_time: "11:00:00",
  meeting_type: "INTERNAL",
  meeting_type_label: "Internal",
  meeting_link: "https://meet.google.com/abc-defg-hij",
  client: 3,
  client_name: "Northwind",
  client_code: "CL-2026-0003",
  project: 9,
  project_name: "Launch",
  project_code: "PR-2026-0009",
  attendees: [1],
  attendee_details: [{ id: 1, employee_id: "EMP-2026-0001", name: "Alice Doe", designation: "Designer", department: "Creative" }],
  attendee_count: 1,
  created_by_name: "Asha Admin",
};

describe("meeting notification navigation", () => {
  it("links meeting notifications to the meeting details page in both workspaces", () => {
    assert.equal(notificationsApi.notificationTarget(reminder, "ADMIN"), "/meetings/5");
    assert.equal(notificationsApi.notificationTarget(reminder, "EMPLOYEE"), "/meetings/5");
    assert.equal(notificationDestination(reminder as never, "EMPLOYEE"), "/meetings/5");
  });

  it("ignores malformed meeting references", () => {
    assert.equal(notificationsApi.notificationTarget({ reference_type: "MEETING", reference_id: "../x" }), null);
    assert.equal(notificationsApi.notificationTarget({ reference_type: "MEETING", reference_id: "" }), null);
  });

  it("renders a meeting reminder card as a link with its message", () => {
    useStore.setState({ currentUser: { id: "u1", role: "EMPLOYEE", name: "Alice" } as never });
    const html = render(<NotificationCard notification={reminder} isDropdown />);
    assert.match(html, /role="link"/);
    assert.match(html, /Meeting in 30 minutes/);
    assert.match(html, /Northwind launch review · 10:00 AM/);
  });
});

describe("meeting notification filter", () => {
  it("the Meetings chip selects every meeting notification type", () => {
    assert.deepEqual(typeFilterParams(MEETINGS_FILTER), {
      notification_type__in: "MEETING_CREATED,MEETING_UPDATED,MEETING_TODAY,MEETING_REMINDER,MEETING_CANCELLED",
    });
    assert.deepEqual(typeFilterParams("GENERAL"), { notification_type: "GENERAL" });
    assert.deepEqual(typeFilterParams(""), { notification_type: undefined });
  });
});

describe("meeting-day check on open", () => {
  it("checks on first load, after the recheck interval and when the date changes", () => {
    const now = new Date(2026, 11, 7, 9, 0);
    const day = meetingsApi.localTodayISO(now);
    assert.equal(shouldCheckMeetingDay(null, now), true);
    assert.equal(shouldCheckMeetingDay({ at: now.getTime() - 60_000, day }, now), false);
    assert.equal(shouldCheckMeetingDay({ at: now.getTime() - MEETING_DAY_RECHECK_MS, day }, now), true);
    assert.equal(shouldCheckMeetingDay({ at: now.getTime() - 60_000, day: "2026-12-06" }, now), true);
  });

  it("posts to the idempotent reminders endpoint", async () => {
    const calls = fakeServer(() => ({ notifications_created: 1 }));
    const res = await meetingsApi.checkTodayMeetingReminders();
    assert.equal(res.notifications_created, 1);
    assert.deepEqual(calls, [{ method: "POST", url: "/meetings/reminders/today/" }]);
  });
});

describe("meeting details page", () => {
  it("shows the meeting, its links and attendees (admin)", () => {
    const html = render(
      <MeetingDetails meeting={meeting} isAdmin backTo="/meetings" backLabel="All meetings" now={new Date(2099, 11, 1)} />,
    );
    assert.match(html, /Northwind launch review/);
    assert.match(html, new RegExp(formatMeetingDate("2099-12-07")));
    assert.match(html, /10:00 – 11:00/);
    assert.match(html, /href="https:\/\/meet.google.com\/abc-defg-hij"/);
    assert.match(html, /href="\/clients\/CL-2026-0003"/);
    assert.match(html, /href="\/employees\/EMP-2026-0001"/);
    assert.match(html, /Scheduled by/);
    assert.match(html, /Upcoming/);
  });

  it("employees see no admin-only links", () => {
    const html = render(
      <MeetingDetails meeting={meeting} isAdmin={false} backTo="/notifications" backLabel="Notifications" now={new Date(2099, 11, 1)} />,
    );
    assert.doesNotMatch(html, /href="\/clients\//);
    assert.doesNotMatch(html, /href="\/employees\//);
    assert.match(html, /Alice Doe/);
  });

  it("loads the meeting by id, and explains a missing one", () => {
    const qc = client();
    qc.setQueryData(meetingDetailKey("5"), meeting);
    assert.match(render(<MeetingDetailsView meetingId="5" isAdmin={false} backTo="/" backLabel="Back" />, qc), /Northwind launch review/);
    assert.match(
      render(<MeetingDetailsView meetingId="abc" isAdmin={false} backTo="/" backLabel="Back" />),
      /This meeting isn&#x27;t available/,
    );
  });
});

const cancelled = {
  ...meeting,
  status: "CANCELLED",
  status_label: "Cancelled",
  cancelled_at: "2099-11-30T12:35:00Z",
  cancelled_by_name: "Asha Admin",
  cancellation_reason: "Client asked to postpone",
};

describe("cancelled meetings", () => {
  it("derives the Cancelled status from the backend", () => {
    assert.equal(meetingsApi.meetingStatus(cancelled, new Date(2099, 11, 1)), "CANCELLED");
    assert.equal(meetingsApi.meetingStatus(meeting, new Date(2099, 11, 1)), "UPCOMING");
    assert.equal(meetingsApi.isMeetingCancelled(cancelled), true);
  });

  it("cancel posts the optional reason to the cancel endpoint", async () => {
    const calls = fakeServer(() => cancelled);
    await meetingsApi.cancelMeeting(5, "  Client asked to postpone ");
    await meetingsApi.cancelMeeting(5);
    assert.deepEqual(calls, [
      { method: "POST", url: "/meetings/5/cancel/" },
      { method: "POST", url: "/meetings/5/cancel/" },
    ]);
  });

  it("details page shows the cancellation, keeps the details and hides active actions", () => {
    const html = render(
      <MeetingDetails
        meeting={cancelled}
        isAdmin
        backTo="/meetings"
        backLabel="All meetings"
        now={new Date(2099, 11, 1)}
        actions={<button>Edit</button>}
      />,
    );
    assert.match(html, /This meeting was cancelled/);
    assert.match(html, /by Asha Admin/);
    assert.match(html, /Client asked to postpone/);
    assert.match(html, /Cancelled<\/span>/);
    // Details stay for reference...
    assert.match(html, /Northwind launch review/);
    assert.match(html, /Alice Doe/);
    assert.match(html, /href="\/clients\/CL-2026-0003"/);
    // ...but nothing implies it is still on.
    assert.doesNotMatch(html, /<button>Edit<\/button>/);
    assert.doesNotMatch(html, /Join/);
  });

  it("list item shows the Cancelled badge and no actions", () => {
    const html = render(<MeetingItem meeting={cancelled} now={new Date(2099, 11, 1)} onEdit={() => {}} onCancel={() => {}} />);
    assert.match(html, /Cancelled/);
    assert.match(html, /line-through/);
    assert.doesNotMatch(html, /Actions for/);
    assert.doesNotMatch(html, /Join/);
    const active = render(<MeetingItem meeting={meeting} now={new Date(2099, 11, 1)} onEdit={() => {}} onCancel={() => {}} />);
    assert.match(active, /Actions for Northwind launch review/);
    assert.match(active, /href="\/meetings\/5"/);
  });

  it("cancel dialog is closed without a meeting", () => {
    assert.doesNotMatch(render(<CancelMeetingDialog meeting={null} onClose={() => {}} />), /Cancel this meeting/);
  });

  it("cancelled notifications link to the meeting page", () => {
    assert.equal(
      notificationsApi.notificationTarget({ reference_type: "MEETING", reference_id: "5" }, "EMPLOYEE"),
      "/meetings/5",
    );
  });
});
