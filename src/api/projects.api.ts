import { projectsAdapter } from "@/adapters/erp.adapters";
import type { Paginated } from "@/infrastructure/apiClient";

/** projects.models.ProjectStatus (CANCELLED = archived; hidden by the API). */
export type ProjectStatus = "PLANNING" | "IN_PROGRESS" | "ON_HOLD" | "COMPLETED" | "CANCELLED";
export type ProjectPriority = "LOW" | "MEDIUM" | "HIGH" | "URGENT";
export type ProjectRole =
  | "PROJECT_MANAGER" | "FRONTEND" | "BACKEND" | "UI_UX" | "MOBILE"
  | "QA" | "SEO" | "CONTENT" | "DEVOPS" | "OTHER";

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  PLANNING: "Planning",
  IN_PROGRESS: "In Progress",
  ON_HOLD: "On Hold",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};
/** Statuses that can be chosen in forms (CANCELLED is reached only via the archive action). */
export const SELECTABLE_PROJECT_STATUSES: ProjectStatus[] = ["PLANNING", "IN_PROGRESS", "ON_HOLD", "COMPLETED"];

export const PROJECT_PRIORITY_LABELS: Record<ProjectPriority, string> = {
  LOW: "Low",
  MEDIUM: "Medium",
  HIGH: "High",
  URGENT: "Urgent",
};

export const PROJECT_ROLE_LABELS: Record<ProjectRole, string> = {
  PROJECT_MANAGER: "Project Manager",
  FRONTEND: "Frontend Developer",
  BACKEND: "Backend Developer",
  UI_UX: "UI/UX Designer",
  MOBILE: "Mobile Developer",
  QA: "QA Engineer",
  SEO: "SEO Specialist",
  CONTENT: "Content Writer",
  DEVOPS: "DevOps Engineer",
  OTHER: "Other",
};

export const labelFor = <K extends string>(labels: Record<K, string>, value?: string | null): string =>
  (value && (labels as Record<string, string>)[value]) || value || "—";

/** Profile URL for a project: /projects/PR-2026-0001. */
export const projectProfilePath = (code: string) => `/projects/${encodeURIComponent(code)}`;

/**
 * Link to a project from any payload: the public ID when present, else the numeric pk
 * (the detail page loads by pk and redirects to the canonical /projects/<code> URL).
 */
export const projectPath = (p: { project_code?: string | null; id?: number | string | null } | null | undefined): string | null => {
  if (!p) return null;
  if (p.project_code) return projectProfilePath(p.project_code);
  return p.id === null || p.id === undefined || p.id === "" ? null : `/projects/${encodeURIComponent(String(p.id))}`;
};

/** Link for a record that references a project by pk + optional code (tasks, meetings). */
export const projectPathFromRef = (pk?: number | string | null, code?: string | null): string | null =>
  projectPath({ id: pk ?? null, project_code: code ?? null });

/**
 * Old links carry the numeric pk (/projects/1). The API still answers GET by pk, so the page
 * loads the project and redirects here. Returns the canonical path when a redirect is needed.
 */
export function canonicalProjectPath(routeParam: string | undefined, code: string | undefined | null): string | null {
  if (!routeParam || !code) return null;
  return routeParam === code ? null : projectProfilePath(code);
}

/** projects.api.serializers.ProjectMemberSerializer */
export interface ProjectMemberBackend {
  /** ProjectMember PK (used for DELETE). */
  id: number | string;
  /** Employee PK. */
  employee: number | string;
  employee_name?: string;
  employee_designation?: string;
  /** Public employee code — use it for /employees/<code> links. */
  employee_code?: string;
  employee_department?: string;
  employee_email?: string;
  employee_status?: string;
  role_in_project?: ProjectRole | string;
  role_label?: string;
  joined_at?: string;
}

/** Member type including legacy fields still used by mock-backed modules (tasks, employee portal). */
export interface ProjectMember extends Partial<ProjectMemberBackend> {
  id: number | string;
  name?: string;
  employee_id?: string;
  avatar?: string | null;
  role?: string;
}

/** Legacy client shape used by mock fixtures. */
export interface ClientSummary {
  id: string | number;
  name: string;
}

/** projects.api.serializers.ProjectSerializer */
export interface ProjectBackend {
  /** Internal pk — used for foreign keys (task.project, meeting.project, ?client filters). */
  id: number | string;
  /** Public project ID (PR-2026-0001) — used in URLs and every /api/projects/<code>/ call. */
  project_code?: string;
  project_name: string;
  /** Client PK on the backend (object/string forms only in legacy mock data). */
  client: number | string | ClientSummary;
  client_name?: string;
  /** Public client ID (CL-2026-0001). */
  client_code?: string;
  client_status?: string;
  description?: string;
  status: ProjectStatus | string;
  /** status === CANCELLED. */
  is_archived?: boolean;
  priority: ProjectPriority | string;
  /** DecimalField(12,2) serialized as string, or null. */
  budget: string | number | null;
  start_date: string;
  deadline: string;
  progress: number;
  created_by?: string | null;
  created_by_name?: string | null;
  project_manager?: { id: number | string; employee_code?: string; name: string; designation: string } | null;
  members?: ProjectMember[];
  member_count?: number;
  created_at?: string;
  updated_at?: string;
}

/** GET /api/projects/<code>/ (ProjectDetailSerializer): the list payload plus counts. */
export interface ProjectDetailBackend extends ProjectBackend {
  project_code: string;
  member_count?: number;
  /** Non-cancelled work items. */
  task_count?: number;
  open_task_count?: number;
  completed_task_count?: number;
  overdue_task_count?: number;
}

/** One row of GET /api/projects/<code>/activity/ (persistent log, newest first). */
export interface ProjectActivityEvent {
  id: number;
  action_type: string;
  action_label: string;
  description: string;
  actor_name: string | null;
  /** PROJECT (code), EMPLOYEE (employee code), TASK (work item pk) or "". */
  target_type: string;
  target_id: string;
  metadata?: {
    changes?: { field: string; label: string; from?: unknown; to?: unknown }[];
    [key: string]: unknown;
  };
  occurred_at: string;
}

/**
 * Writable ProjectSerializer fields. Required: project_name (255), client (ACTIVE client PK), start_date, deadline (YYYY-MM-DD).
 * Optional: description, status (default PLANNING), priority (default MEDIUM), budget (decimal ≥ 0, 12 digits / 2 dp, nullable),
 * progress (0–100, default 0). Rule: deadline ≥ start_date.
 */
export interface ProjectWritePayload {
  project_name: string;
  client: number | string;
  description?: string;
  status?: ProjectStatus;
  priority?: ProjectPriority;
  budget?: string | null;
  start_date: string;
  deadline: string;
  progress?: number;
}

export type CreateProjectPayload = ProjectWritePayload;
export type UpdateProjectPayload = Partial<ProjectWritePayload>;

/** POST /api/projects/{id}/members/ (ProjectMemberCreateSerializer). */
export interface AssignMemberPayload {
  employee: number | string;
  role_in_project?: ProjectRole | string;
}

export interface ProjectListParams {
  page?: number;
  /** Exact public ID (PR-2026-0001). */
  project_code?: string;
  search?: string;
  status?: string;
  priority?: string;
  /** Client pk (ProjectViewSet filterset_fields). */
  client?: number | string;
  /** created_at | deadline | start_date | progress, "-" prefix for descending. */
  ordering?: string;
}

/** Subset of work_item.api.serializers.WorkItemSerializer shown on the project detail page. */
export interface ProjectWorkItem {
  id: number | string;
  /** Public task ID (TK-2026-0001) for /tasks/<code> links. */
  task_code?: string;
  project: number | string;
  project_code?: string;
  title: string;
  status: string;
  priority: string;
  progress?: number;
  due_date?: string | null;
  assigned_to?: number | string | null;
  assigned_to_name?: string | null;
  assigned_to_code?: string | null;
  assigned_to_designation?: string | null;
}

/** Client PK of a project, regardless of legacy shape. */
export const projectClientId = (p: Pick<ProjectBackend, "client">): string =>
  typeof p.client === "object" && p.client !== null ? String(p.client.id) : String(p.client);

/** Client display name of a project. */
export const projectClientName = (p: Pick<ProjectBackend, "client" | "client_name">): string =>
  p.client_name || (typeof p.client === "object" && p.client !== null ? p.client.name : "") || "—";

export const listProjects = (params: ProjectListParams = {}, signal?: AbortSignal): Promise<Paginated<ProjectBackend>> =>
  projectsAdapter.list(params, signal);

export const listAllProjects = (params: Omit<ProjectListParams, "page"> = {}, signal?: AbortSignal): Promise<ProjectBackend[]> =>
  projectsAdapter.listAll(params, signal);

/** Every visible project (legacy signature used by dashboard, reports and task forms). */
export const getProjects = (signal?: AbortSignal): Promise<ProjectBackend[]> => projectsAdapter.listAll({}, signal);

export const countProjects = async (
  params: Omit<ProjectListParams, "page" | "ordering"> = {},
  signal?: AbortSignal,
): Promise<number> => (await projectsAdapter.list(params, signal)).count;

/** Every (non-archived) project of one client: GET /api/projects/?client=<pk>. */
export const getClientProjects = async (
  client: { id: number | string },
  signal?: AbortSignal,
): Promise<ProjectBackend[]> => projectsAdapter.listAll({ client: client.id, ordering: "-created_at" }, signal);

/** Public client ID for /clients/<code> links (falls back to the pk for old payloads). */
export const projectClientCode = (p: Pick<ProjectBackend, "client"> & { client_code?: string | null }): string =>
  p.client_code || projectClientId(p);

/** GET /api/projects/<code>/ — a numeric pk also works here (GET only), for old links. */
export const getProject = (code: string | number, signal?: AbortSignal): Promise<ProjectDetailBackend> =>
  projectsAdapter.getById(code, signal);

export const createProject = (data: ProjectWritePayload): Promise<ProjectBackend> => projectsAdapter.create(data);

/** Every write and sub-resource takes the public project ID (the API rejects a pk there). */
export const updateProject = (code: string, data: UpdateProjectPayload): Promise<ProjectBackend> =>
  projectsAdapter.update(code, data);

/** DELETE /api/projects/<code>/ — soft delete (status CANCELLED, hidden from lists). */
export const archiveProject = (code: string): Promise<{ message: string }> => projectsAdapter.archive(code);
export const deleteProject = archiveProject;

/** POST /api/projects/<code>/restore/ — back to the status it had before archiving. */
export const restoreProject = (code: string): Promise<ProjectBackend> => projectsAdapter.restore(code);

export const listProjectActivity = (code: string, page = 1, signal?: AbortSignal): Promise<Paginated<ProjectActivityEvent>> =>
  projectsAdapter.listActivity(code, page, signal);

export const getProjectMembers = (code: string, signal?: AbortSignal): Promise<ProjectMemberBackend[]> =>
  projectsAdapter.getMembers(code, signal);

export const assignMember = (code: string, data: AssignMemberPayload): Promise<ProjectMemberBackend> =>
  projectsAdapter.assignMember(code, data);

export const removeMember = (code: string, memberId: string | number): Promise<{ message: string }> =>
  projectsAdapter.removeMember(code, memberId);

/** GET /api/work-items/?project__project_code=<code> — filtered by the backend. */
export const getProjectWorkItems = (code: string, signal?: AbortSignal): Promise<ProjectWorkItem[]> =>
  projectsAdapter.listWorkItems(code, signal);
