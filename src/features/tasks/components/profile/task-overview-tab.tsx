import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { BadgeCheck, CalendarClock, CalendarDays, CheckCircle2, Clock, Clock3, Flag, FolderKanban, Hash, PlayCircle, User, UserRound } from "lucide-react";
import { projectPathFromRef } from "@/api/projects.api";
import type { TaskBackend } from "@/api/tasks.api";
import { employeeProfilePath } from "@/features/employees/lib/employee-code";
import { formatDateTime } from "@/features/employees/components/profile/profile-badges";
import { PriorityBadge, TaskStatusBadge } from "../../lib/task-display";
import { TaskDueDate } from "./task-profile-header";

export type TaskTabId = "overview" | "comments" | "attachments" | "activity";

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

function DetailCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-border/70 bg-white shadow-sm">
      <div className="border-b border-border/50 px-5 py-4">
        <h3 className="text-[14px] font-semibold text-foreground">{title}</h3>
      </div>
      <div className="px-5">{children}</div>
    </div>
  );
}

/** "6.5h" from the DecimalField string, or null when not set. */
export function formatEstimate(v: TaskBackend["estimated_hours"]): string | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isNaN(n) ? String(v) : `${n}h`;
}

/** Overview — fields of GET /api/work-items/<code>/. Only stored values are shown. */
export function TaskOverviewTab({ task }: { task: TaskBackend }) {
  const projectHref = projectPathFromRef(task.project, task.project_code);
  const estimate = formatEstimate(task.estimated_hours);
  return (
    <div className="space-y-5">
      <section className="overflow-hidden rounded-2xl border border-border/70 bg-white shadow-sm">
        <div className="border-b border-border/50 px-5 py-4">
          <h3 className="text-[14px] font-semibold text-foreground">Description</h3>
        </div>
        <div className="px-5 py-4 text-[13.5px] leading-relaxed whitespace-pre-wrap text-muted-foreground">
          {task.description?.trim() ? task.description : <span className="italic">No description provided.</span>}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <DetailCard title="Task details">
          <InfoRow
            icon={<FolderKanban className="h-4 w-4" />}
            label="Project"
            value={projectHref ? <Link to={projectHref} className="text-primary hover:underline">{task.project_name || "Project"}</Link> : task.project_name}
          />
          <InfoRow
            icon={<UserRound className="h-4 w-4" />}
            label="Assignee"
            value={
              task.assigned_to ? (
                task.assigned_to_code ? (
                  <Link to={employeeProfilePath(task.assigned_to_code)} className="text-primary hover:underline">
                    {task.assigned_to_name}
                    {task.assigned_to_designation && <span className="font-normal text-muted-foreground"> · {task.assigned_to_designation}</span>}
                  </Link>
                ) : (
                  task.assigned_to_name
                )
              ) : (
                <span className="text-muted-foreground">Unassigned</span>
              )
            }
          />
          <InfoRow icon={<BadgeCheck className="h-4 w-4" />} label="Status" value={<TaskStatusBadge status={String(task.status)} />} />
          <InfoRow icon={<Flag className="h-4 w-4" />} label="Priority" value={<PriorityBadge priority={String(task.priority)} />} />
          <InfoRow icon={<CalendarClock className="h-4 w-4" />} label="Due date" value={<TaskDueDate task={task} />} />
          <InfoRow icon={<Clock3 className="h-4 w-4" />} label="Estimated time" value={estimate ?? <span className="text-muted-foreground">Not estimated</span>} />
        </DetailCard>

        <DetailCard title="Record">
          <InfoRow icon={<Hash className="h-4 w-4" />} label="Task ID" value={<span className="font-mono">{task.task_code}</span>} />
          <InfoRow icon={<User className="h-4 w-4" />} label="Created by" value={task.created_by_name} />
          <InfoRow icon={<CalendarDays className="h-4 w-4" />} label="Created" value={formatDateTime(task.created_at)} />
          <InfoRow icon={<Clock className="h-4 w-4" />} label="Last updated" value={formatDateTime(task.updated_at)} />
          {task.started_at && <InfoRow icon={<PlayCircle className="h-4 w-4" />} label="Started" value={formatDateTime(task.started_at)} />}
          {task.completed_at && <InfoRow icon={<CheckCircle2 className="h-4 w-4" />} label="Completed" value={formatDateTime(task.completed_at)} />}
        </DetailCard>
      </div>
    </div>
  );
}
