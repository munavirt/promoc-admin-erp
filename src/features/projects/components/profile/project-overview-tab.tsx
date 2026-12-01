import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle, BadgeCheck, Building2, CalendarClock, CalendarDays, CheckCircle2, Clock, Flag, Hash, IndianRupee,
  ListTodo, TrendingUp, User, UserCog, Users,
} from "lucide-react";
import { clientProfilePath } from "@/api/clients.api";
import {
  labelFor,
  projectClientName,
  PROJECT_PRIORITY_LABELS,
  type ProjectDetailBackend,
} from "@/api/projects.api";
import { cn } from "@/lib/utils";
import { employeeProfilePath } from "@/features/employees/lib/employee-code";
import { Pill, formatDateTime, formatShortDate, priorityTone } from "@/features/employees/components/profile/profile-badges";
import { DueDate, ProjectStatusBadge } from "./project-profile-header";

export type ProjectTabId = "overview" | "members" | "tasks" | "activity";

export function formatBudget(budget: ProjectDetailBackend["budget"]): string | null {
  if (budget === null || budget === undefined || budget === "") return null;
  const n = Number(budget);
  if (Number.isNaN(n)) return String(budget);
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(n);
}

function InfoRow({ icon, label, value }: { icon: ReactNode; label: string; value?: ReactNode }) {
  return (
    <div className="flex items-start gap-3 border-b border-border/40 py-3.5 last:border-0">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-secondary/60 text-muted-foreground">{icon}</div>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-medium tracking-wider text-muted-foreground/70 uppercase">{label}</p>
        <div className="mt-0.5 text-[13px] font-medium break-words text-foreground">{value || "—"}</div>
      </div>
    </div>
  );
}

function DetailCard({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-hidden rounded-2xl border border-border/70 bg-white shadow-sm", className)}>
      <div className="border-b border-border/50 px-5 py-4">
        <h3 className="text-[14px] font-semibold text-foreground">{title}</h3>
      </div>
      <div className="px-5">{children}</div>
    </div>
  );
}

function StatTile({ icon, label, value, hint, onClick }: { icon: ReactNode; label: string; value: ReactNode; hint?: ReactNode; onClick?: () => void }) {
  const body = (
    <>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-brand-soft text-primary">{icon}</span>
      <span className="min-w-0">
        <span className="figure block text-[20px] leading-none font-extrabold text-foreground">{value}</span>
        <span className="mt-1 block text-[12px] font-medium text-muted-foreground">{label}</span>
        {hint && <span className="mt-0.5 block text-[11px] text-muted-foreground">{hint}</span>}
      </span>
    </>
  );
  const cls = "flex items-center gap-3 rounded-2xl border border-border/70 bg-white p-4 text-left shadow-sm";
  return onClick ? (
    <button type="button" onClick={onClick} className={cn(cls, "transition-shadow hover:shadow-md focus:ring-2 focus:ring-primary/20 focus:outline-none")}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
}

const count = (n?: number) => (typeof n === "number" ? n : "—");

/** Overview — fields of GET /api/projects/<code>/ (counts included). Nothing here is computed client-side from other lists. */
export function ProjectOverviewTab({ project, onOpenTab }: { project: ProjectDetailBackend; onOpenTab: (t: ProjectTabId) => void }) {
  const progress = Math.max(0, Math.min(100, Number(project.progress) || 0));
  const budget = formatBudget(project.budget);
  const pm = project.project_manager;
  const overdue = project.overdue_task_count ?? 0;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          icon={<TrendingUp className="h-5 w-5" />}
          label="Progress"
          value={`${progress}%`}
          hint={
            <span className="mt-1.5 block h-1.5 w-24 overflow-hidden rounded-full bg-secondary" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label="Project progress">
              <span className="block h-full rounded-full bg-primary" style={{ width: `${progress}%` }} />
            </span>
          }
        />
        <StatTile icon={<IndianRupee className="h-5 w-5" />} label="Budget" value={budget ?? "—"} hint={budget ? undefined : "Not set"} />
        <StatTile icon={<Users className="h-5 w-5" />} label="Team members" value={count(project.member_count)} onClick={() => onOpenTab("members")} />
        <StatTile
          icon={<ListTodo className="h-5 w-5" />}
          label="Open tasks"
          value={count(project.open_task_count)}
          hint={
            typeof project.task_count === "number"
              ? `${project.completed_task_count ?? 0} of ${project.task_count} completed${overdue ? ` · ${overdue} overdue` : ""}`
              : undefined
          }
          onClick={() => onOpenTab("tasks")}
        />
      </div>

      <section className="overflow-hidden rounded-2xl border border-border/70 bg-white shadow-sm">
        <div className="border-b border-border/50 px-5 py-4">
          <h3 className="text-[14px] font-semibold text-foreground">Description</h3>
        </div>
        <div className="px-5 py-4 text-[13.5px] leading-relaxed whitespace-pre-wrap text-muted-foreground">
          {project.description?.trim() ? project.description : <span className="italic">No description provided.</span>}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <DetailCard title="Delivery">
          <InfoRow icon={<BadgeCheck className="h-4 w-4" />} label="Status" value={<ProjectStatusBadge status={String(project.status)} />} />
          <InfoRow
            icon={<Flag className="h-4 w-4" />}
            label="Priority"
            value={<Pill tone={priorityTone(String(project.priority))}>{labelFor(PROJECT_PRIORITY_LABELS, project.priority)}</Pill>}
          />
          <InfoRow icon={<CalendarDays className="h-4 w-4" />} label="Start date" value={formatShortDate(project.start_date)} />
          <InfoRow icon={<CalendarClock className="h-4 w-4" />} label="Due date" value={<DueDate project={project} />} />
          {overdue > 0 && (
            <InfoRow
              icon={<AlertTriangle className="h-4 w-4 text-red-600" />}
              label="Overdue tasks"
              value={<button type="button" className="text-red-600 hover:underline" onClick={() => onOpenTab("tasks")}>{overdue} open task{overdue === 1 ? "" : "s"} past due</button>}
            />
          )}
          <InfoRow
            icon={<CheckCircle2 className="h-4 w-4" />}
            label="Tasks"
            value={typeof project.task_count === "number" ? `${project.task_count} total · ${project.completed_task_count ?? 0} completed` : null}
          />
        </DetailCard>

        <DetailCard title="Record">
          <InfoRow icon={<Hash className="h-4 w-4" />} label="Project ID" value={<span className="font-mono">{project.project_code}</span>} />
          <InfoRow
            icon={<Building2 className="h-4 w-4" />}
            label="Client"
            value={
              project.client_code ? (
                <Link to={clientProfilePath(project.client_code)} className="text-primary hover:underline">{projectClientName(project)}</Link>
              ) : (
                projectClientName(project)
              )
            }
          />
          <InfoRow
            icon={<UserCog className="h-4 w-4" />}
            label="Project manager"
            value={
              pm ? (
                pm.employee_code ? (
                  <Link to={employeeProfilePath(pm.employee_code)} className="text-primary hover:underline">{pm.name}</Link>
                ) : (
                  pm.name
                )
              ) : (
                <span className="text-muted-foreground">Not assigned</span>
              )
            }
          />
          <InfoRow icon={<User className="h-4 w-4" />} label="Created by" value={project.created_by_name} />
          <InfoRow icon={<CalendarDays className="h-4 w-4" />} label="Created" value={formatDateTime(project.created_at)} />
          <InfoRow icon={<Clock className="h-4 w-4" />} label="Last updated" value={formatDateTime(project.updated_at)} />
        </DetailCard>
      </div>
    </div>
  );
}
