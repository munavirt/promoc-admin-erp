import { employeesAdapter } from "@/adapters/erp.adapters";
import type { Paginated } from "@/infrastructure/apiClient";

export type EmploymentType = "FULL_TIME" | "PART_TIME" | "INTERN" | "FREELANCER";
export type EmployeeStatus = "ACTIVE" | "ON_LEAVE" | "RESIGNED" | "TERMINATED";

/** EmployeeSerializer.login_account_status */
export type LoginAccountStatus = "NOT_PROVISIONED" | "ACTIVE" | "DISABLED";

/**
 * employees.api.serializers.EmployeeSerializer
 * `employee_id` is the PUBLIC employee code (EMP-2026-1659) and the identifier used in
 * every employee URL (/employees/<code>, /api/employees/<code>/).
 * `id` is the internal integer primary key; it is only used where other resources
 * reference employees (project members, work item assignees, meeting attendees).
 * `user` is the linked User UUID.
 * (The union with string keeps legacy mock fixtures used by other modules type-compatible.)
 */
export interface EmployeeBackend {
  id: number | string;
  user?: string;
  employee_id: string;
  name: string;
  email: string;
  phone?: string | null;
  role?: string;
  designation: string;
  department: string;
  employment_type: EmploymentType | string;
  joining_date: string;
  /** DecimalField serialized as a string, e.g. "45000.00", or null. */
  salary?: string | number | null;
  status: EmployeeStatus | string;
  emergency_contact_name?: string;
  emergency_contact_phone?: string;
  address?: string;
  /**
   * Server path of the permission-checked banner endpoint (/api/employees/<code>/banner/?v=…),
   * or null when no banner is set. Private media: fetch it with the API client (see getEmployeeBannerBlob).
   */
  banner_url?: string | null;
  /** NOT_PROVISIONED = no login set up yet (employee login is a future phase). */
  login_account_status?: LoginAccountStatus;
  created_at?: string;
  updated_at?: string;
}

/** employees.api.serializers.EmployeeCreateSerializer (write fields). */
export interface CreateEmployeePayload {
  name: string;
  email: string;
  /** Backend validation: digits only. */
  phone?: string;
  role: "ADMIN" | "EMPLOYEE" | "CLIENT";
  employee_id: string;
  designation: string;
  department: string;
  employment_type: EmploymentType;
  joining_date: string;
  salary?: number | string | null;
  status: EmployeeStatus;
  emergency_contact_name?: string;
  emergency_contact_phone?: string;
  address?: string;
}

/**
 * POST /api/employees/ returns the created employee (EmployeeSerializer).
 * TODO(employee-login): no temporary password is generated or returned any more; login
 * provisioning will be a separate, future endpoint.
 */
export type CreateEmployeeResponse = EmployeeBackend;

/** GET /api/employees/<code>/projects/ — one ProjectMember row with its project. */
export interface EmployeeProjectMembership {
  membership_id: number;
  role_in_project: string;
  role_label: string;
  joined_at: string;
  project: {
    id: number;
    /** Public project ID (PR-2026-0001). */
    project_code?: string;
    project_name: string;
    client_name: string | null;
    status: string;
    priority: string;
    start_date: string;
    deadline: string;
    progress: number;
  };
}

/** GET /api/employees/<code>/activity/ — one derived timeline event. */
export type EmployeeActivityType =
  | "EMPLOYEE_CREATED"
  | "PROFILE_UPDATED"
  | "PROJECT_JOINED"
  | "WORK_ITEM_CREATED"
  | "WORK_ITEM_STARTED"
  | "WORK_ITEM_COMPLETED"
  | "COMMENT_ADDED"
  | "ATTACHMENT_UPLOADED"
  | "MEETING_SCHEDULED";

export interface EmployeeActivityEvent {
  id: string;
  action_type: EmployeeActivityType | string;
  description: string;
  timestamp: string;
  actor_name: string | null;
  target_type: "EMPLOYEE" | "PROJECT" | "WORK_ITEM" | "MEETING" | string | null;
  target_id: string | null;
}

/** Client-side limits mirroring employees/validators.py (the server re-validates). */
export const BANNER_MAX_BYTES = 5 * 1024 * 1024;
export const BANNER_ACCEPT = "image/jpeg,image/png,image/webp";
const BANNER_EXTENSIONS = /\.(jpe?g|png|webp)$/i;

/** Returns an error message, or null when the file may be uploaded. */
export function validateBannerFile(file: { name: string; size: number }): string | null {
  if (!BANNER_EXTENSIONS.test(file.name)) return "Banner must be a JPG, PNG or WebP image.";
  if (file.size > BANNER_MAX_BYTES) return "Banner must be 5 MB or smaller.";
  return null;
}

/** Fields writable through PATCH /api/employees/{employee_code}/. */
export type EmployeeUpdatePayload = Partial<
  Pick<
    EmployeeBackend,
    | "employee_id"
    | "designation"
    | "department"
    | "employment_type"
    | "joining_date"
    | "salary"
    | "status"
    | "emergency_contact_name"
    | "emergency_contact_phone"
    | "address"
  >
>;

/** Query params supported by EmployeeViewSet (filterset_fields, search_fields, ordering_fields). */
export interface EmployeeListParams {
  page?: number;
  search?: string;
  department?: string;
  designation?: string;
  status?: string;
  employment_type?: string;
  /** employee_id | joining_date | created_at, prefixed with "-" for descending. */
  ordering?: string;
}

/** accounts.api.serializers.UserSerializer for the employee's login account. */
export interface EmployeeAccount {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  role: string;
  is_active: boolean;
  is_staff: boolean;
  is_verified: boolean;
  date_joined?: string;
  created_at?: string;
  updated_at?: string;
}

/** One page of employees (backend PageNumberPagination, PAGE_SIZE = 10). */
export const listEmployees = async (
  params: EmployeeListParams = {},
  signal?: AbortSignal,
): Promise<Paginated<EmployeeBackend>> => {
  return employeesAdapter.list(params, signal);
};

/** Every employee across all pages — used by pickers and dashboard counts in other modules. */
export const getEmployees = async (search?: string, signal?: AbortSignal): Promise<EmployeeBackend[]> => {
  return employeesAdapter.listAll(search ? { search } : {}, signal);
};

/** Every employee matching the given filters/ordering (walks all pages) — used by CSV export. */
export const listAllEmployees = async (
  params: Omit<EmployeeListParams, "page"> = {},
  signal?: AbortSignal,
): Promise<EmployeeBackend[]> => {
  return employeesAdapter.listAll(params, signal);
};

/** Total matching a filter, read from the paginated `count` (one request, no full download). */
export const countEmployees = async (
  params: Omit<EmployeeListParams, "page" | "ordering"> = {},
  signal?: AbortSignal,
): Promise<number> => {
  const page = await employeesAdapter.list(params, signal);
  return page.count;
};

/** GET /api/employees/<code>/ (a legacy numeric id also resolves, for redirects). */
export const getEmployee = async (code: string, signal?: AbortSignal): Promise<EmployeeBackend> => {
  return employeesAdapter.getById(code, signal);
};

export const createEmployee = async (data: CreateEmployeePayload): Promise<CreateEmployeeResponse> => {
  return employeesAdapter.create(data);
};

/** PATCH /api/employees/<code>/ — `id` is the employee code. */
export const updateEmployee = async ({
  id,
  data,
}: {
  id: string;
  data: EmployeeUpdatePayload;
}): Promise<EmployeeBackend> => {
  return employeesAdapter.update(id, data);
};

/** DELETE /api/employees/<code>/ — soft delete (status TERMINATED + login account deactivated). */
export const terminateEmployee = async (code: string): Promise<{ message: string }> => {
  return employeesAdapter.terminate(code);
};

/** PATCH /api/employees/<code>/ (multipart) with a new banner image. */
export const uploadEmployeeBanner = async (code: string, file: File): Promise<EmployeeBackend> => {
  return employeesAdapter.uploadBanner(code, file);
};

/** PATCH /api/employees/<code>/ with remove_banner=true. */
export const removeEmployeeBanner = async (code: string): Promise<EmployeeBackend> => {
  return employeesAdapter.removeBanner(code);
};

/** Downloads the private banner image (Bearer auth) for display through an object URL. */
export const getEmployeeBannerBlob = async (bannerUrl: string, signal?: AbortSignal): Promise<Blob> => {
  return employeesAdapter.getBannerBlob(bannerUrl, signal);
};

export const listEmployeeProjects = async (
  code: string,
  page = 1,
  signal?: AbortSignal,
): Promise<Paginated<EmployeeProjectMembership>> => {
  return employeesAdapter.listProjects(code, page, signal);
};

export const listEmployeeActivity = async (
  code: string,
  page = 1,
  signal?: AbortSignal,
): Promise<Paginated<EmployeeActivityEvent>> => {
  return employeesAdapter.listActivity(code, page, signal);
};

export const getEmployeeAccount = async (userId: string, signal?: AbortSignal): Promise<EmployeeAccount> => {
  return employeesAdapter.getAccount(userId, signal);
};

export const updateEmployeeAccount = async (
  userId: string,
  patch: { name?: string; phone?: string; is_active?: boolean },
): Promise<EmployeeAccount> => {
  return employeesAdapter.updateAccount(userId, patch);
};

/**
 * Reactivation = PATCH employee status back to ACTIVE, then re-enable the login account.
 * Two real backend calls (no single endpoint exists); not atomic.
 */
export const reactivateEmployee = async (employee: EmployeeBackend): Promise<EmployeeBackend> => {
  // Only leave-the-company statuses are reset; e.g. ON_LEAVE is preserved.
  const updated =
    employee.status === "TERMINATED" || employee.status === "RESIGNED"
      ? await employeesAdapter.update(employee.employee_id, { status: "ACTIVE" })
      : employee;
  if (employee.user) {
    await employeesAdapter.updateAccount(employee.user, { is_active: true });
  }
  return updated;
};
