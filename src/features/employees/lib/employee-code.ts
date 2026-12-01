/**
 * Employee profile URLs use the public employee code (EMP-2026-1659), never the
 * database integer id. Mirrors employees/validators.py on the backend.
 */
export const EMPLOYEE_CODE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

/** `/employees/<code>` — the canonical employee profile path. */
export function employeeProfilePath(code: string): string {
  return `/employees/${encodeURIComponent(code)}`;
}

/**
 * Old links (before codes were used in URLs) carry the numeric pk, e.g. `/employees/2`.
 * The backend still resolves those for plain reads; the profile page then replaces the
 * URL with the canonical code. Returns the canonical path when a redirect is needed.
 */
export function canonicalEmployeePath(routeParam: string | undefined, employeeCode: string | undefined): string | null {
  if (!routeParam || !employeeCode) return null;
  if (routeParam === employeeCode) return null;
  return employeeProfilePath(employeeCode);
}
