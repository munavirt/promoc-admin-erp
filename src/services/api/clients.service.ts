/**
 * Real Client service — Django `clients` app (ClientViewSet, IsAuthenticated + IsAdmin).
 * Detail paths use the public client ID ({code} = CL-2026-0001).
 *
 *   GET    /api/clients/                 ?page, search (client_code, company_name, contact_person, email, phone),
 *                                        status (default list hides INACTIVE), ordering (company_name, created_at, client_code)
 *   POST   /api/clients/                 → full client incl. id and client_code
 *   GET    /api/clients/{code}/          + project_count, meeting_count, note_count (numeric pk also accepted)
 *   PATCH  /api/clients/{code}/
 *   DELETE /api/clients/{code}/          soft delete: status=INACTIVE → { message }
 *   POST   /api/clients/{code}/activate/ status=ACTIVE → client
 *   GET    /api/clients/{code}/notes/    paginated, newest first;  POST { body }
 *   PATCH  /api/clients/{code}/notes/{id}/ { body };  DELETE
 *   GET    /api/clients/{code}/activity/ paginated timeline, newest first
 */
import type {
  ClientActivityEvent,
  ClientBackend,
  ClientListParams,
  ClientNote,
  ClientWritePayload,
} from "@/api/clients.api";
import { apiClient, cleanParams, isPaginated, type Paginated } from "@/infrastructure/apiClient";

const BASE = "/clients/";
const detailUrl = (id: string | number) => `${BASE}${encodeURIComponent(String(id))}/`;
const MAX_PAGES = 100;

const WRITABLE_FIELDS = [
  "company_name",
  "contact_person",
  "email",
  "phone",
  "website",
  "address",
  "notes",
  "status",
] as const;

function pickWritable(payload: Partial<ClientWritePayload>): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  for (const key of WRITABLE_FIELDS) {
    if (payload[key] !== undefined) body[key] = payload[key];
  }
  return body;
}

export const clientsService = {
  async list(params: ClientListParams = {}, signal?: AbortSignal): Promise<Paginated<ClientBackend>> {
    const { data } = await apiClient.get<Paginated<ClientBackend> | ClientBackend[]>(BASE, {
      params: cleanParams({ ...params }),
      signal,
    });
    if (isPaginated<ClientBackend>(data)) return data;
    const list = Array.isArray(data) ? data : [];
    return { count: list.length, next: null, previous: null, results: list };
  },

  /** Follows DRF `next` links and returns every matching client. */
  async listAll(params: Omit<ClientListParams, "page"> = {}, signal?: AbortSignal): Promise<ClientBackend[]> {
    const first = await clientsService.list(params, signal);
    const all = [...first.results];
    let next = first.next;
    let pages = 1;
    while (next && pages < MAX_PAGES) {
      const { data } = await apiClient.get<Paginated<ClientBackend>>(next, { signal });
      all.push(...data.results);
      next = data.next;
      pages += 1;
    }
    return all;
  },

  async getById(id: string | number, signal?: AbortSignal): Promise<ClientBackend> {
    const { data } = await apiClient.get<ClientBackend>(detailUrl(id), { signal });
    return data;
  },

  /**
   * POST returns ClientCreateSerializer data, which does not include `id`. company_name is unique
   * (case-insensitive, enforced by the serializer), so the created record is resolved by an exact
   * name match via the documented search filter. Returns null for `client` if it cannot be resolved.
   */
  async create(payload: ClientWritePayload): Promise<{ created: Partial<ClientBackend>; client: ClientBackend | null }> {
    const { data } = await apiClient.post<Partial<ClientBackend>>(BASE, pickWritable(payload));
    if (data && data.id !== undefined && data.id !== null) {
      return { created: data, client: data as ClientBackend };
    }
    const name = String(data?.company_name ?? payload.company_name).trim().toLowerCase();
    try {
      const matches = await clientsService.listAll({ search: String(data?.company_name ?? payload.company_name).trim() });
      const client = matches.find((c) => c.company_name.trim().toLowerCase() === name) ?? null;
      return { created: data, client };
    } catch {
      return { created: data, client: null };
    }
  },

  async update(id: string | number, payload: Partial<ClientWritePayload>): Promise<ClientBackend> {
    const { data } = await apiClient.patch<ClientBackend>(detailUrl(id), pickWritable(payload));
    return data;
  },

  /** Soft delete — backend sets status=INACTIVE (hidden from the default list, still viewable by ID). */
  async deactivate(code: string): Promise<{ message: string }> {
    const { data } = await apiClient.delete<{ message: string }>(detailUrl(code));
    return data;
  },

  async activate(code: string): Promise<ClientBackend> {
    const { data } = await apiClient.post<ClientBackend>(`${detailUrl(code)}activate/`);
    return data;
  },

  async listNotes(code: string, page = 1, signal?: AbortSignal): Promise<Paginated<ClientNote>> {
    const { data } = await apiClient.get<Paginated<ClientNote>>(`${detailUrl(code)}notes/`, { params: { page }, signal });
    return data;
  },

  async addNote(code: string, body: string): Promise<ClientNote> {
    const { data } = await apiClient.post<ClientNote>(`${detailUrl(code)}notes/`, { body });
    return data;
  },

  async updateNote(code: string, id: number, body: string): Promise<ClientNote> {
    const { data } = await apiClient.patch<ClientNote>(`${detailUrl(code)}notes/${id}/`, { body });
    return data;
  },

  async deleteNote(code: string, id: number): Promise<void> {
    await apiClient.delete(`${detailUrl(code)}notes/${id}/`);
  },

  async listActivity(code: string, page = 1, signal?: AbortSignal): Promise<Paginated<ClientActivityEvent>> {
    const { data } = await apiClient.get<Paginated<ClientActivityEvent>>(`${detailUrl(code)}activity/`, { params: { page }, signal });
    return data;
  },
};
