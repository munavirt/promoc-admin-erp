import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { CalendarDays, CheckCircle2, CircleDashed, ListTodo, Plus, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { labelForTaskPriority, labelForTaskStatus, taskPath } from "@/api/tasks.api";
import type { ProjectWorkItem } from "@/api/projects.api";
import { cn } from "@/lib/utils";
import { employeeProfilePath } from "@/features/employees/lib/employee-code";
import { Pill, formatShortDate, priorityTone, statusTone } from "@/features/employees/components/profile/profile-badges";
import { ProfilePanel, TabEmpty, TabError, TabLoading } from "@/features/employees/components/profile/profile-tab-states";
import { useProjectWorkItems } from "@/features/projects/hooks/use-projects";
import { daysUntil } from "./project-profile-header";

type TaskFilter = "open" | "completed" | "all";
const FILTERS: { id: TaskFilter; label: string }[] = [
  { id: "open", label: "Open" },
  { id: "completed", label: "Completed" },
  { id: "all", label: "All" },
];

export const isTaskDone = (t: Pick<ProjectWorkItem, "status">) => t.status === "COMPLETED";

export function filterTasks(rows: ProjectWorkItem[], filter: TaskFilter): ProjectWorkItem[] {
  if (filter === "all") return rows;
  return rows.filter((t) => (filter === "completed" ? isTaskDone(t) : !isTaskDone(t)));
}

function TaskRow({ task }: { task: ProjectWorkItem }) {
  const done = isTaskDone(task);
  const days = daysUntil(task.due_date);
  const overdue = !done && days !== null && days < 0;
  const progress = Math.max(0, Math.min(100, Number(task.progress) || 0));
  return (
    <li className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        {done ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" /> : <CircleDashed className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />}
        <div className="min-w-0">
          <Link to={taskPath(task) ?? "/tasks"} className="block truncate text-[14px] font-semibold text-foreground hover:text-primary hover:underline">
            {task.title}
          </Link>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <UserRound className="h-3.5 w-3.5" />
              {task.assigned_to_name ? (
                task.assigned_to_code ? (
                  <Link to={employeeProfilePath(task.assigned_to_code)} className="hover:text-primary hover:underline">{task.assigned_to_name}</Link>
                ) : (
                  task.assigned_to_name
                )
              ) : (
                <span className="italic">Unassigned</span>
              )}
            </span>
            <span className={cn("inline-flex items-center gap-1", overdue && "font-semibold text-red-600")}>
              <CalendarDays className="h-3.5 w-3.5" /> {overdue ? "Overdue · " : "Due "}{formatShortDate(task.due_date)}
            </span>
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2 pl-7 sm:pl-0">
        <span className="w-10 text-right text-[11px] font-semibold text-muted-foreground">{progress}%</span>
        <Pill tone={priorityTone(task.priority)}>{labelForTaskPriority(task.priority)}</Pill>
        <Pill tone={statusTone(task.status)}>{labelForTaskStatus(task.status)}</Pill>
      </div>
    </li>
  );
}

/** Tasks tab — GET /api/work-items/?project__project_code=<code> (filtered by the backend; cancelled tasks excluded). */
export function ProjectTasksTab({ code, projectPk, projectName, canCreate }: {
  code: string;
  projectPk: number | string;
  projectName: string;
  canCreate: boolean;
}) {
  const navigate = useNavigate();
  const query = useProjectWorkItems(code);
  const [filter, setFilter] = useState<TaskFilter>("open");
  const all = query.data ?? [];
  const rows = filterTasks(all, filter);
  const openCount = all.filter((t) => !isTaskDone(t)).length;

  return (
    <ProfilePanel
      title="Tasks"
      description={query.isSuccess ? `${all.length} task${all.length === 1 ? "" : "s"} · ${openCount} open` : `Tasks in ${projectName}`}
      action={
        canCreate ? (
          // Existing task workflow; the form preselects this project (by its internal id).
          <Button size="sm" className="h-9 gap-1.5 rounded-xl text-[13px]" onClick={() => navigate(`/tasks/new?project=${encodeURIComponent(String(projectPk))}`)}>
            <Plus className="h-3.5 w-3.5" /> New task
          </Button>
        ) : undefined
      }
    >
      {query.isLoading ? (
        <TabLoading label="tasks" />
      ) : query.isError ? (
        <TabError what="Tasks" error={query.error} onRetry={() => void query.refetch()} />
      ) : all.length === 0 ? (
        <TabEmpty icon={<ListTodo className="h-5 w-5" />} title="No tasks yet" description={`Tasks created for ${projectName} will appear here.`} />
      ) : (
        <>
          <div className="mb-2 flex gap-1" role="group" aria-label="Filter tasks">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={cn(
                  "rounded-full px-3 py-1 text-[12px] font-semibold transition-colors",
                  filter === f.id ? "bg-brand-soft text-primary" : "text-muted-foreground hover:bg-secondary",
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
          {rows.length === 0 ? (
            <p className="py-8 text-center text-[13px] text-muted-foreground">
              {filter === "open" ? "Every task in this project is completed." : "No completed tasks yet."}
            </p>
          ) : (
            <ul className="divide-y divide-border/50">
              {rows.map((t) => (
                <TaskRow key={t.id} task={t} />
              ))}
            </ul>
          )}
        </>
      )}
    </ProfilePanel>
  );
}
