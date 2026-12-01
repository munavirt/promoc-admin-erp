import { meetingsAdapter } from "@/adapters/erp.adapters";
import type { Paginated } from "@/infrastructure/apiClient";

/** meetings.models.MeetingType */
export type MeetingType = "CLIENT" | "REVIEW" | "INTERNAL";
export const MEETING_TYPES: MeetingType[] = ["CLIENT", "REVIEW", "INTERNAL"];
export const MEETING_TYPE_LABELS: Record<MeetingType, string> = {
  CLIENT: "Client",
  REVIEW: "Review",
  INTERNAL: "Internal",
};
export const labelForMeetingType = (t?: string | null) =>
  (t && (MEETING_TYPE_LABELS as Record<string, string>)[t]) || t || "—";

/** meetings.api.serializers.MeetingAttendeeSerializer — `employee_id` is the public employee code. */
export interface MeetingAttendee {
  id: number;
  employee_id: string;
  name: string;
  designation: string;
  department: string;
}

/**
 * meetings.api.serializers.MeetingSerializer.
 * `date` / `start_time` / `end_time` are the agency's local wall-clock values
 * ("2026-12-01", "10:00:00"); they are not UTC and are shown exactly as stored.
 */
export interface MeetingBackend {
  id: number;
  title: string;
  date: string;
  start_time: string;
  end_time: string;
  meeting_type: MeetingType | string;
  meeting_type_label?: string;
  meeting_link: string;
  /** Client pk (optional). Filled by the backend from the project when a project is set. */
  client?: number | null;
  client_name?: string | null;
  /** Public client ID (CL-2026-0001) for links. */
  client_code?: string | null;
  project: number | null;
  project_name: string | null;
  /** Public project ID (PR-2026-0001) for links. */
  project_code?: string | null;
  /** Attendee Employee pks. */
  attendees: number[];
  attendee_details: MeetingAttendee[];
  attendee_count: number;
  created_by?: string | null;
  created_by_name?: string | null;
  /** SCHEDULED | CANCELLED. Cancelled meetings are kept read-only (no restore yet). */
  status?: MeetingRecordStatus | string;
  status_label?: string;
  /** ISO datetime of the cancellation. */
  cancelled_at?: string | null;
  cancelled_by_name?: string | null;
  cancellation_reason?: string;
  created_at?: string;
  updated_at?: string;
}

/** meetings.models.MeetingStatus (the stored status, as opposed to the derived MeetingStatus below). */
export type MeetingRecordStatus = "SCHEDULED" | "CANCELLED";

export const isMeetingCancelled = (m?: Pick<MeetingBackend, "status"> | null): boolean =>
  String(m?.status || "").toUpperCase() === "CANCELLED";

/** Write fields. Required: title, date, start_time, end_time. attendees may be []. */
export interface MeetingWritePayload {
  title: string;
  date: string;
  start_time: string;
  end_time: string;
  meeting_type: MeetingType;
  meeting_link?: string;
  client?: number | string | null;
  project?: number | string | null;
  attendees?: Array<number | string>;
}

export interface MeetingListParams {
  page?: number;
  meeting_type?: MeetingType | "";
  project?: number | string;
  /** Client pk: meetings linked to the client directly or through its projects. */
  client?: number | string;
  /** Employee pk: meetings that employee attends. */
  employee?: number | string;
  date_from?: string;
  date_to?: string;
  /** upcoming = `today` onwards, past = before `today`. */
  when?: "upcoming" | "past";
  /** The browser's local date (YYYY-MM-DD) used by `when` (meeting dates are local wall-clock dates). */
  today?: string;
  /** SCHEDULED | CANCELLED. Without it, `when` only returns scheduled meetings. */
  status?: MeetingRecordStatus;
  search?: string;
  /** date | start_time | created_at, "-" for descending. */
  ordering?: string;
}

export interface MeetingSummary {
  total: number;
  by_type: Record<MeetingType, number>;
}

export const listMeetings = (params: MeetingListParams = {}, signal?: AbortSignal): Promise<Paginated<MeetingBackend>> =>
  meetingsAdapter.list(params, signal);

export const getMeetingSummary = (
  params: Omit<MeetingListParams, "page" | "ordering" | "meeting_type"> = {},
  signal?: AbortSignal,
): Promise<MeetingSummary> => meetingsAdapter.summary(params, signal);

export const getMeeting = (id: number | string, signal?: AbortSignal): Promise<MeetingBackend> =>
  meetingsAdapter.getById(id, signal);

/** POST /meetings/reminders/today/ — on app open: surface today's meeting notifications (idempotent). */
export const checkTodayMeetingReminders = (): Promise<{ notifications_created: number }> =>
  meetingsAdapter.remindersToday();

export const createMeeting = (data: MeetingWritePayload): Promise<MeetingBackend> => meetingsAdapter.create(data);

export const updateMeeting = (id: number | string, data: Partial<MeetingWritePayload>): Promise<MeetingBackend> =>
  meetingsAdapter.update(id, data);

/** POST /meetings/{id}/cancel/ — admins; idempotent. Attendees are notified. */
export const cancelMeeting = (id: number | string, reason = ""): Promise<MeetingBackend> =>
  meetingsAdapter.cancel(id, reason);

export const deleteMeeting = (id: number | string): Promise<void> => meetingsAdapter.remove(id);

/* ─── Display helpers (pure; unit-tested) ─────────────────────────────── */

/** "10:00:00" → "10:00". */
export const formatMeetingTime = (t?: string | null): string => (t ? t.slice(0, 5) : "—");

/** "2026-12-01" → local Date at midnight (no UTC shift). */
export function parseLocalDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

/** Today's date as YYYY-MM-DD in the browser's local timezone. */
export function localTodayISO(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export type MeetingStatus = "UPCOMING" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
export const MEETING_STATUS_LABELS: Record<MeetingStatus, string> = {
  UPCOMING: "Upcoming",
  IN_PROGRESS: "In progress",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

/** Display status: Cancelled when the backend says so, else derived from the local wall-clock date/times. */
export function meetingStatus(
  m: Pick<MeetingBackend, "date" | "start_time" | "end_time"> & Partial<Pick<MeetingBackend, "status">>,
  now: Date = new Date(),
): MeetingStatus {
  if (isMeetingCancelled(m)) return "CANCELLED";
  const at = (t: string) => {
    const [h, min, s] = t.split(":").map(Number);
    const d = parseLocalDate(m.date);
    d.setHours(h || 0, min || 0, s || 0, 0);
    return d.getTime();
  };
  const ts = now.getTime();
  if (ts < at(m.start_time)) return "UPCOMING";
  if (ts < at(m.end_time)) return "IN_PROGRESS";
  return "COMPLETED";
}

/** Only http(s) links are rendered as clickable "Join" actions. */
export function safeMeetingLink(link?: string | null): string | null {
  if (!link) return null;
  try {
    const url = new URL(link);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

/** Short provider label for the join button ("Google Meet", "Zoom", "Teams", or the host). */
export function meetingProvider(link?: string | null): string | null {
  const safe = safeMeetingLink(link);
  if (!safe) return null;
  const host = new URL(safe).hostname.replace(/^www\./, "");
  if (host === "meet.google.com") return "Google Meet";
  if (host === "zoom.us" || host.endsWith(".zoom.us")) return "Zoom";
  if (host === "teams.microsoft.com" || host === "teams.live.com") return "Teams";
  if (host.endsWith("webex.com")) return "Webex";
  return host;
}
