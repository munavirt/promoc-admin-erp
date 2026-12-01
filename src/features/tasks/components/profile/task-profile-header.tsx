import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { CalendarClock, FolderKanban, Hash, UserRound } from "lucide-react";
import { projectPathFromRef } from "@/api/projects.api";
import type { TaskBackend } from "@/api/tasks.api";
import { cn } from "@/lib/utils";
import { employeeProfilePath } from "@/features/employees/lib/employee-code";
import { BannerBackdrop } from "@/features/employees/components/profile/employee-profile-header";
import { PriorityBadge, TaskStatusBadge, formatDue, initialsOf, parseLocalDate } from "../../lib/task-display";

export const isArchivedTask = (t: Pick<TaskBackend, "status">) => t.status === "CANCELLED";

/** "Due 12 Dec 2026" + an overdue / due-today / due-soon hint for open tasks. */
export function TaskDueDate({ task, today }: { task: Pick<TaskBackend, "due_date" | "status">; today?: Date }) {
  const d = parseLocalDate(task.due_date);
  if (!d) return <span>No due date</span>;
  const closed = task.status === "COMPLETED" || task.status === "CANCELLED";
  const due = formatDue(task.due_date, closed, today);
  const full = d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
  const hint = due.state === "overdue" ? due.label : due.state === "today" ? "due today" : due.state === "soon" ? (due.label === "Tomorrow" ? "due tomorrow" : "due soon") : null;
  return (
    <span>
      Due {full}
      {hint && <span className={cn("ml-1.5 font-semibold", due.state === "overdue" ? "text-red-600" : "text-amber-600")}>({hint})</span>}
    </span>
  );
}

interface TaskProfileHeaderProps {
  task: TaskBackend & { task_code: string };
  actions?: ReactNode;
  tabs?: ReactNode;
}

/** Task profile card: banner, title + ID, status/priority, project and assignee links, due date, actions, tabs. */
export function TaskProfileHeader({ task, actions, tabs }: TaskProfileHeaderProps) {
  const archived = isArchivedTask(task);
  const completed = task.status === "COMPLETED";
  const progress = Math.max(0, Math.min(100, Number(task.progress) || 0));
  const projectHref = projectPathFromRef(task.project, task.project_code);

  return (
    <section className="mb-6 overflow-hidden rounded-[24px] border border-border/70 bg-white shadow-sm" aria-label="Task profile">
      <div className="relative h-20 sm:h-24">
        <BannerBackdrop src={null} className={cn(archived && "grayscale-[60%]")} />
      </div>

      <div className="px-5 pb-5 sm:px-7">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-end sm:gap-5">
            <div className="relative z-10 -mt-10 w-fit shrink-0 self-start">
              <div
                className="flex h-20 w-20 items-center justify-center rounded-[20px] border-4 border-white bg-gradient-to-br from-[#0b5cff] to-[#5b8cff] text-[22px] font-bold text-white shadow-lg"
                aria-hidden
              >
                {initialsOf(task.title)}
              </div>
            </div>

            <div className="min-w-0 sm:pb-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className={cn("min-w-0 text-[22px] leading-tight font-bold tracking-tight break-words text-foreground sm:text-[24px]", completed && "text-muted-foreground")}>
                  {task.title}
                </h1>
                <TaskStatusBadge status={String(task.status)} className="text-[12px]" />
                <PriorityBadge priority={String(task.priority)} className="py-1 text-[12px]" />
              </div>
              <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13.5px] text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <FolderKanban className="h-3.5 w-3.5" />
                  {projectHref ? (
                    <Link to={projectHref} className="font-medium text-primary hover:underline">{task.project_name || "Project"}</Link>
                  ) : (
                    <span>{task.project_name || "—"}</span>
                  )}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <UserRound className="h-3.5 w-3.5" />
                  {task.assigned_to && task.assigned_to_code ? (
                    <Link to={employeeProfilePath(task.assigned_to_code)} className="font-medium text-primary hover:underline">
                      {task.assigned_to_name || "Assignee"}
                    </Link>
                  ) : task.assigned_to ? (
                    <span className="font-medium text-foreground">{task.assigned_to_name}</span>
                  ) : (
                    <span className="italic">Unassigned</span>
                  )}
                </span>
              </p>
            </div>
          </div>

          {actions && <div className="flex shrink-0 flex-wrap items-center gap-2 lg:pb-1">{actions}</div>}
        </div>

        <dl className="mt-5 grid grid-cols-1 gap-x-6 gap-y-2 border-t border-border/50 pt-4 text-[12.5px] sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center">
          <Meta icon={<Hash className="h-3.5 w-3.5" />} label="Task ID">
            <span className="font-mono font-semibold text-foreground">{task.task_code}</span>
          </Meta>
          <Meta icon={<CalendarClock className="h-3.5 w-3.5" />} label="Due date">
            <TaskDueDate task={task} />
          </Meta>
          <div className="flex min-w-[180px] items-center gap-2 lg:ml-auto" aria-label={`Progress ${progress}%`}>
            <span className="text-muted-foreground">Progress</span>
            <span className="h-1.5 w-28 overflow-hidden rounded-full bg-secondary" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
              <span className={cn("block h-full rounded-full", progress === 100 ? "bg-emerald-500" : "bg-primary")} style={{ width: `${progress}%` }} />
            </span>
            <span className="font-semibold text-foreground">{progress}%</span>
          </div>
        </dl>
      </div>

      {tabs && <div className="border-t border-border/60 px-3 sm:px-5">{tabs}</div>}
    </section>
  );
}

function Meta({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-2 text-muted-foreground">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-secondary/70">{icon}</span>
      <dt className="sr-only">{label}</dt>
      <dd className="min-w-0 truncate">{children}</dd>
    </div>
  );
}
