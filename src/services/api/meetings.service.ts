/**
 * Real Meetings service — Django `meetings` app (MeetingViewSet).
 * Admins: full CRUD. Employees: read-only, and only meetings they attend.
 *
 *   GET    /api/meetings/            ?page, meeting_type, project, employee (Employee pk),
 *                                     date_from, date_to (YYYY-MM-DD), search, ordering
 *   POST   /api/meetings/            MeetingSerializer
 *   GET    /api/meetings/{id}/
 *   PATCH  /api/meetings/{id}/
 *   DELETE /api/meetings/{id}/       hard delete → 204 (the UI cancels instead)
 *   POST   /api/meetings/{id}/cancel/  { reason? } → MeetingSerializer (status CANCELLED; idempotent)
 *   GET    /api/meetings/summary/    { total, by_type } for the same filters (type ignored)
 *   POST   /api/meetings/reminders/today/  on app open → { notifications_created }
 */
import type {
  MeetingBackend,
  MeetingListParams,
  MeetingSummary,
  MeetingWritePayload,
} from "@/api/meetings.api";
import { apiClient, cleanParams, isPaginated, type Paginated } from "@/infrastructure/apiClient";

const BASE = "/meetings/";
const detailUrl = (id: string | number) => `${BASE}${encodeURIComponent(String(id))}/`;

function body(payload: Partial<MeetingWritePayload>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...payload };
  if (out.meeting_link === undefined || out.meeting_link === null) delete out.meeting_link;
  if (out.project === "" || out.project === undefined) out.project = null;
  return out;
}

export const meetingsService = {
  async list(params: MeetingListParams = {}, signal?: AbortSignal): Promise<Paginated<MeetingBackend>> {
    const { data } = await apiClient.get<Paginated<MeetingBackend> | MeetingBackend[]>(BASE, {
      params: cleanParams({ ...params }),
      signal,
    });
    if (isPaginated<MeetingBackend>(data)) return data;
    const list = Array.isArray(data) ? data : [];
    return { count: list.length, next: null, previous: null, results: list };
  },

  async summary(params: Omit<MeetingListParams, "page" | "ordering" | "meeting_type"> = {}, signal?: AbortSignal): Promise<MeetingSummary> {
    const { data } = await apiClient.get<MeetingSummary>(`${BASE}summary/`, { params: cleanParams({ ...params }), signal });
    return data;
  },

  async getById(id: string | number, signal?: AbortSignal): Promise<MeetingBackend> {
    const { data } = await apiClient.get<MeetingBackend>(detailUrl(id), { signal });
    return data;
  },

  async remindersToday(): Promise<{ notifications_created: number }> {
    const { data } = await apiClient.post<{ notifications_created: number }>(`${BASE}reminders/today/`);
    return data;
  },

  async create(payload: MeetingWritePayload): Promise<MeetingBackend> {
    const { data } = await apiClient.post<MeetingBackend>(BASE, body(payload));
    return data;
  },

  async update(id: string | number, payload: Partial<MeetingWritePayload>): Promise<MeetingBackend> {
    const { data } = await apiClient.patch<MeetingBackend>(detailUrl(id), body(payload));
    return data;
  },

  async cancel(id: string | number, reason = ""): Promise<MeetingBackend> {
    const { data } = await apiClient.post<MeetingBackend>(`${detailUrl(id)}cancel/`, reason.trim() ? { reason: reason.trim() } : {});
    return data;
  },

  async remove(id: string | number): Promise<void> {
    await apiClient.delete(detailUrl(id));
  },
};
