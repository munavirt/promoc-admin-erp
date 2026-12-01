import * as z from "zod";
import type { QueryClient } from "@tanstack/react-query";
import { createMeeting, updateMeeting, type MeetingBackend, type MeetingType, type MeetingWritePayload } from "@/api/meetings.api";

/** Mirrors meetings.api.serializers.MeetingSerializer validation (the server re-validates). */
export const meetingSchema = z
  .object({
    title: z.string().trim().min(1, "Give the meeting a title.").max(255, "Max 255 characters"),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date."),
    start_time: z.string().regex(/^\d{2}:\d{2}$/, "Pick a start time."),
    end_time: z.string().regex(/^\d{2}:\d{2}$/, "Pick an end time."),
    meeting_type: z.enum(["CLIENT", "REVIEW", "INTERNAL"]),
    meeting_link: z
      .string()
      .trim()
      .max(500, "Max 500 characters")
      .refine((v) => v === "" || /^https?:\/\/[^\s]+\.[^\s]+/i.test(v), "Use a full http(s) link, e.g. https://meet.google.com/…"),
    client: z.string(),
    project: z.string(),
    attendees: z.array(z.number()),
  })
  .refine((v) => !v.start_time || !v.end_time || v.end_time > v.start_time, {
    path: ["end_time"],
    message: "End time must be after the start time.",
  });

export type MeetingFormValues = z.infer<typeof meetingSchema>;

/** `client` presets the client (e.g. scheduling from a Client profile → a Client meeting). */
export const emptyMeetingForm = (date: string, client?: number | string | null): MeetingFormValues => ({
  title: "",
  date,
  start_time: "10:00",
  end_time: "10:30",
  meeting_type: client ? "CLIENT" : "INTERNAL",
  meeting_link: "",
  client: client ? String(client) : "",
  project: "",
  attendees: [],
});

/** Prefill for "Edit meeting": API values → form values ("10:00:00" → "10:00"). */
export function meetingToForm(m: MeetingBackend): MeetingFormValues {
  const type = (["CLIENT", "REVIEW", "INTERNAL"] as const).includes(m.meeting_type as MeetingType)
    ? (m.meeting_type as MeetingType)
    : "INTERNAL";
  return {
    title: m.title,
    date: m.date,
    start_time: (m.start_time || "").slice(0, 5),
    end_time: (m.end_time || "").slice(0, 5),
    meeting_type: type,
    meeting_link: m.meeting_link || "",
    client: m.client ? String(m.client) : "",
    project: m.project ? String(m.project) : "",
    attendees: (m.attendees ?? []).map(Number),
  };
}

export function toMeetingPayload(v: MeetingFormValues): MeetingWritePayload {
  return {
    title: v.title.trim(),
    date: v.date,
    start_time: v.start_time,
    end_time: v.end_time,
    meeting_type: v.meeting_type as MeetingType,
    meeting_link: v.meeting_link.trim(),
    // Empty with a project: the backend uses the project's client.
    client: v.client ? Number(v.client) : null,
    project: v.project ? Number(v.project) : null,
    // A meeting may have no attendees.
    attendees: Array.from(new Set(v.attendees)),
  };
}

/** Backend field → form field (all names match; anything else is shown as a toast). */
export const MEETING_FORM_FIELDS: ReadonlyArray<keyof MeetingFormValues> = [
  "title",
  "date",
  "start_time",
  "end_time",
  "meeting_type",
  "meeting_link",
  "client",
  "project",
  "attendees",
];

/**
 * Schedule (POST) or, when `existing` is given, update that meeting in place (PATCH) —
 * editing never creates a second meeting.
 */
export function saveMeeting(values: MeetingFormValues, existing?: Pick<MeetingBackend, "id"> | null): Promise<MeetingBackend> {
  const payload = toMeetingPayload(values);
  return existing ? updateMeeting(existing.id, payload) : createMeeting(payload);
}

/**
 * After a meeting is created, edited or deleted: "meetings" covers the Meetings page,
 * its summary counts, the employee dashboard and every Employee Profile → Meetings tab;
 * "employee" covers profile activity timelines (which list meeting events); "client" covers
 * Client profiles (meetings tab, counts, activity).
 */
export function refreshAfterMeetingChange(queryClient: QueryClient): void {
  queryClient.invalidateQueries({ queryKey: ["meetings"] });
  queryClient.invalidateQueries({ queryKey: ["employee"] });
  // Client profiles: Meetings tab, header counts and activity timeline.
  queryClient.invalidateQueries({ queryKey: ["client"] });
}
