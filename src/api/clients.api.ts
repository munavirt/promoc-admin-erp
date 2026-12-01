import { clientsAdapter } from "@/adapters/erp.adapters";
import type { Paginated } from "@/infrastructure/apiClient";

/** clients.models.ClientStatus */
export type ClientStatus = "ACTIVE" | "INACTIVE";

export const CLIENT_STATUS_LABELS: Record<ClientStatus, string> = {
  ACTIVE: "Active",
  INACTIVE: "Inactive",
};

/** clients.api.serializers.ClientSerializer */
export interface ClientBackend {
  /** Integer PK: internal only (relationships, filters). Never used in URLs. */
  id: number | string;
  /** Public client ID, e.g. CL-2026-0001 — used in URLs and API detail paths. */
  client_code: string;
  company_name: string;
  contact_person: string;
  email: string;
  phone?: string;
  website?: string;
  address?: string;
  notes?: string;
  status: ClientStatus | string;
  /** User UUID, read-only (set to request.user on create). */
  created_by?: string | null;
  created_by_name?: string | null;
  created_at?: string;
  updated_at?: string;
  /** Detail endpoint only. */
  project_count?: number;
  meeting_count?: number;
  note_count?: number;
}

/** ClientNoteSerializer — GET/POST /clients/{code}/notes/, PATCH/DELETE /clients/{code}/notes/{id}/ */
export interface ClientNote {
  id: number;
  body: string;
  author?: string | null;
  author_name?: string | null;
  created_at: string;
  updated_at: string;
}

/** ClientActivitySerializer — GET /clients/{code}/activity/ */
export interface ClientActivityEvent {
  id: number;
  action_type: string;
  action_label: string;
  description: string;
  actor_name: string | null;
  target_type: string;
  target_id: string;
  occurred_at: string;
}

/** Profile URL for a client: /clients/CL-2026-0001. */
export const clientProfilePath = (code: string) => `/clients/${encodeURIComponent(code)}`;

/**
 * Old links carry the numeric pk (/clients/1). The API still answers GET by pk, so the page
 * loads the client and redirects here. Returns the canonical path when a redirect is needed.
 */
export function canonicalClientPath(routeParam: string | undefined, code: string | undefined | null): string | null {
  if (!routeParam || !code) return null;
  return routeParam === code ? null : clientProfilePath(code);
}

/**
 * Writable fields (ClientCreateSerializer / ClientSerializer).
 * Model limits: company_name 255 (required, unique case-insensitive on create), contact_person 150 (required),
 * email (EmailField, optional), phone 20 (digits only — create only), website (URLField, 200, optional),
 * address/notes (text, optional), status ACTIVE|INACTIVE (default ACTIVE).
 */
export interface ClientWritePayload {
  company_name: string;
  contact_person: string;
  email?: string;
  phone?: string;
  website?: string;
  address?: string;
  notes?: string;
  status?: ClientStatus;
}

/** Legacy alias. */
export type CreateClientPayload = ClientWritePayload;

/** ClientViewSet: search_fields, filterset_fields = [status], ordering_fields = [company_name, created_at]. */
export interface ClientListParams {
  page?: number;
  search?: string;
  status?: ClientStatus | string;
  ordering?: "company_name" | "-company_name" | "created_at" | "-created_at" | string;
}

/** One page (PAGE_SIZE 10). */
export const listClients = (params: ClientListParams = {}, signal?: AbortSignal): Promise<Paginated<ClientBackend>> =>
  clientsAdapter.list(params, signal);

/** Every client matching the filters (walks all pages). Used by pickers, export and dashboard. */
export const listAllClients = (params: Omit<ClientListParams, "page"> = {}, signal?: AbortSignal): Promise<ClientBackend[]> =>
  clientsAdapter.listAll(params, signal);

/** Legacy signature used by the dashboard and project forms. */
export const getClients = (search?: string, signal?: AbortSignal): Promise<ClientBackend[]> =>
  clientsAdapter.listAll(search ? { search } : {}, signal);

export const countClients = async (
  params: Omit<ClientListParams, "page" | "ordering"> = {},
  signal?: AbortSignal,
): Promise<number> => (await clientsAdapter.list(params, signal)).count;

/**
 * Clients created since `since` (inclusive), counted by walking `ordering=-created_at` pages until an
 * older record appears. Exact (ordered, complete), and stops early.
 */
export const countClientsCreatedSince = async (since: Date, signal?: AbortSignal): Promise<number> => {
  let page = 1;
  let total = 0;
  for (;;) {
    const res = await clientsAdapter.list({ page, ordering: "-created_at" }, signal);
    for (const c of res.results) {
      if (!c.created_at || new Date(c.created_at) < since) return total;
      total += 1;
    }
    if (!res.next || page >= 100) return total;
    page += 1;
  }
};

/** GET /clients/{code}/ (a numeric pk also works for reads, for old links). */
export const getClient = (code: string | number, signal?: AbortSignal): Promise<ClientBackend> =>
  clientsAdapter.getById(code, signal);

export const createClient = (data: ClientWritePayload) => clientsAdapter.create(data);

export const updateClient = ({ id, data }: { id: string | number; data: Partial<ClientWritePayload> }): Promise<ClientBackend> =>
  clientsAdapter.update(id, data);

/** DELETE /api/clients/{code}/ — soft delete (status INACTIVE). Inactive clients leave the default list. */
export const deactivateClient = (code: string): Promise<{ message: string }> => clientsAdapter.deactivate(code);

/** POST /api/clients/{code}/activate/ */
export const activateClient = (code: string): Promise<ClientBackend> => clientsAdapter.activate(code);

export const listClientNotes = (code: string, page = 1, signal?: AbortSignal): Promise<Paginated<ClientNote>> =>
  clientsAdapter.listNotes(code, page, signal);
export const addClientNote = (code: string, body: string): Promise<ClientNote> => clientsAdapter.addNote(code, body);
export const updateClientNote = (code: string, id: number, body: string): Promise<ClientNote> =>
  clientsAdapter.updateNote(code, id, body);
export const deleteClientNote = (code: string, id: number): Promise<void> => clientsAdapter.deleteNote(code, id);

export const listClientActivity = (code: string, page = 1, signal?: AbortSignal): Promise<Paginated<ClientActivityEvent>> =>
  clientsAdapter.listActivity(code, page, signal);

/** Legacy name kept for callers; performs the same soft deactivation. */
export const deleteClient = deactivateClient;
