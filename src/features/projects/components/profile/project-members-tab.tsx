import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, Mail, Trash2, UserPlus, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { listAllEmployees } from "@/api/employees.api";
import {
  labelFor,
  PROJECT_ROLE_LABELS,
  type ProjectMemberBackend,
  type ProjectRole,
} from "@/api/projects.api";
import { extractApiErrorMessage } from "@/infrastructure/apiClient";
import { employeeProfilePath } from "@/features/employees/lib/employee-code";
import { getInitials } from "@/features/employees/components/profile/employee-profile-header";
import { Pill, formatShortDate } from "@/features/employees/components/profile/profile-badges";
import { ProfilePanel, TabEmpty, TabError, TabLoading } from "@/features/employees/components/profile/profile-tab-states";
import { useAssignMember, useProjectMembers, useRemoveMember } from "@/features/projects/hooks/use-projects";

const ROLE_OPTIONS = Object.keys(PROJECT_ROLE_LABELS) as ProjectRole[];

/** Backend message for a failed member POST (non_field_errors / employee / detail). */
export function memberErrorMessage(err: unknown): string {
  const { message, fieldErrors } = extractApiErrorMessage(err, "Could not add the member.");
  const fe = fieldErrors as Record<string, string[] | undefined> | undefined;
  return fe?.non_field_errors?.join(" ") || fe?.employee?.join(" ") || fe?.role_in_project?.join(" ") || message;
}

function AddMemberDialog({ open, onClose, code, members }: {
  open: boolean;
  onClose: () => void;
  code: string;
  members: ProjectMemberBackend[];
}) {
  const [employee, setEmployee] = useState("");
  const [role, setRole] = useState<ProjectRole>("OTHER");
  const [error, setError] = useState<string | null>(null);
  const assign = useAssignMember();

  // Only ACTIVE employees can be assigned (ProjectMemberCreateSerializer); same cache key as the project form.
  const employeesQuery = useQuery({
    queryKey: ["employees", "active"],
    queryFn: ({ signal }) => listAllEmployees({ status: "ACTIVE" }, signal),
    enabled: open,
  });
  const assigned = useMemo(() => new Set(members.map((m) => String(m.employee))), [members]);
  const available = (employeesQuery.data ?? []).filter((e) => !assigned.has(String(e.id)));
  const hasManager = members.some((m) => m.role_in_project === "PROJECT_MANAGER");

  const reset = () => {
    setEmployee("");
    setRole("OTHER");
    setError(null);
  };

  const submit = () => {
    if (!employee) {
      setError("Choose an employee.");
      return;
    }
    setError(null);
    assign.mutate(
      { projectId: code, data: { employee: Number(employee), role_in_project: role } },
      {
        onSuccess: (m) => {
          toast.success(`${m.employee_name || "Employee"} added to the team.`);
          reset();
          onClose();
        },
        onError: (err) => setError(memberErrorMessage(err)),
      },
    );
  };

  const selectClass = "h-10 w-full rounded-xl border border-border bg-white px-3 text-[13px] focus:ring-2 focus:ring-primary/20 focus:outline-none";

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !assign.isPending) { reset(); onClose(); } }}>
      <DialogContent className="sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle>Add team member</DialogTitle>
          <DialogDescription>Only active employees who aren't on this project yet are listed.</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <label className="block space-y-1.5">
            <span className="text-[12px] font-medium text-foreground">Employee</span>
            <select aria-label="Employee" className={selectClass} value={employee} onChange={(e) => setEmployee(e.target.value)} disabled={employeesQuery.isLoading}>
              <option value="">{employeesQuery.isLoading ? "Loading employees..." : available.length ? "Select employee..." : "No employees available"}</option>
              {available.map((e) => (
                <option key={e.id} value={String(e.id)}>
                  {e.name}{e.designation ? ` · ${e.designation}` : ""} ({e.employee_id})
                </option>
              ))}
            </select>
          </label>
          {employeesQuery.isError && (
            <p className="text-[12px] text-red-600">Employees could not be loaded: {extractApiErrorMessage(employeesQuery.error).message}</p>
          )}
          <label className="block space-y-1.5">
            <span className="text-[12px] font-medium text-foreground">Role in project</span>
            <select aria-label="Role in project" className={selectClass} value={role} onChange={(e) => setRole(e.target.value as ProjectRole)}>
              {ROLE_OPTIONS.map((r) => (
                <option key={r} value={r} disabled={r === "PROJECT_MANAGER" && hasManager}>
                  {PROJECT_ROLE_LABELS[r]}{r === "PROJECT_MANAGER" && hasManager ? " (already assigned)" : ""}
                </option>
              ))}
            </select>
          </label>
          {error && <p role="alert" className="text-[12.5px] font-medium text-red-600">{error}</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" className="rounded-xl" onClick={() => { reset(); onClose(); }} disabled={assign.isPending}>Cancel</Button>
          <Button className="rounded-xl" onClick={submit} disabled={assign.isPending || !employee}>
            {assign.isPending && <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />} Add member
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Members tab — GET/POST /api/projects/<code>/members/, DELETE …/members/<id>/ (admin). */
export function ProjectMembersTab({ code, projectName, canManage }: { code: string; projectName: string; canManage: boolean }) {
  const query = useProjectMembers(code);
  const remove = useRemoveMember();
  const [adding, setAdding] = useState(false);
  const [toRemove, setToRemove] = useState<ProjectMemberBackend | null>(null);
  const rows = query.data ?? [];

  return (
    <ProfilePanel
      title="Team members"
      description={query.isSuccess ? `${rows.length} employee${rows.length === 1 ? "" : "s"} on ${projectName}` : `Employees assigned to ${projectName}`}
      action={
        canManage ? (
          <Button size="sm" className="h-9 gap-1.5 rounded-xl text-[13px]" onClick={() => setAdding(true)} disabled={!query.isSuccess}>
            <UserPlus className="h-3.5 w-3.5" /> Add member
          </Button>
        ) : undefined
      }
    >
      {query.isLoading ? (
        <TabLoading label="members" />
      ) : query.isError ? (
        <TabError what="Members" error={query.error} onRetry={() => void query.refetch()} />
      ) : rows.length === 0 ? (
        <TabEmpty
          icon={<Users className="h-5 w-5" />}
          title="No team members yet"
          description={canManage ? "Add employees to this project to build its team." : "No employees are assigned to this project."}
        />
      ) : (
        <ul className="divide-y divide-border/50">
          {rows.map((m) => {
            const inactive = m.employee_status && m.employee_status !== "ACTIVE";
            return (
              <li key={m.id} className="flex items-center justify-between gap-3 py-3.5">
                <div className="flex min-w-0 items-center gap-3.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-secondary text-[12px] font-bold text-foreground">
                    {getInitials(m.employee_name)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {m.employee_code ? (
                        <Link to={employeeProfilePath(m.employee_code)} className="truncate text-[14px] font-semibold text-foreground hover:text-primary hover:underline">
                          {m.employee_name || "Unknown employee"}
                        </Link>
                      ) : (
                        <span className="truncate text-[14px] font-semibold text-foreground">{m.employee_name || "Unknown employee"}</span>
                      )}
                      <Pill tone={m.role_in_project === "PROJECT_MANAGER" ? "info" : "neutral"}>
                        {m.role_label || labelFor(PROJECT_ROLE_LABELS, m.role_in_project)}
                      </Pill>
                      {inactive && <Pill tone="caution">{labelFor({ ON_LEAVE: "On leave", RESIGNED: "Resigned", TERMINATED: "Terminated" }, m.employee_status)}</Pill>}
                    </div>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[12px] text-muted-foreground">
                      {m.employee_code && <span className="font-mono">{m.employee_code}</span>}
                      {[m.employee_designation, m.employee_department].filter(Boolean).length > 0 && (
                        <span>{[m.employee_designation, m.employee_department].filter(Boolean).join(" · ")}</span>
                      )}
                      {m.employee_email && (
                        <a href={`mailto:${m.employee_email}`} className="inline-flex items-center gap-1 hover:text-primary">
                          <Mail className="h-3 w-3" /> {m.employee_email}
                        </a>
                      )}
                      {m.joined_at && <span>Since {formatShortDate(m.joined_at)}</span>}
                    </p>
                  </div>
                </div>
                {canManage && (
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Remove ${m.employee_name || "member"}`}
                    className="shrink-0 text-red-600 hover:bg-red-50 hover:text-red-700"
                    onClick={() => setToRemove(m)}
                    disabled={remove.isPending}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {canManage && <AddMemberDialog open={adding} onClose={() => setAdding(false)} code={code} members={rows} />}

      <ConfirmDialog
        open={!!toRemove}
        title={`Remove ${toRemove?.employee_name || "this member"} from the project?`}
        description={<p>The membership is deleted and the employee loses access to this project in the employee portal. The employee record itself is not changed.</p>}
        confirmLabel="Remove"
        pendingLabel="Removing..."
        pending={remove.isPending}
        onConfirm={() => toRemove && remove.mutate({ projectId: code, memberId: toRemove.id }, { onSettled: () => setToRemove(null) })}
        onCancel={() => setToRemove(null)}
      />
    </ProfilePanel>
  );
}
