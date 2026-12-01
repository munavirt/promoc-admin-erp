import { useState } from "react";
import { Link } from "react-router-dom";
import { CalendarClock, ListChecks } from "lucide-react";
import { labelForTaskPriority, labelForTaskStatus, taskPath } from "@/api/tasks.api";
import { localTodayISO } from "@/api/meetings.api";
import { cn } from "@/lib/utils";
import { useEmployeeWork } from "./use-employee-profile-data";
import { ProfilePanel, TabEmpty, TabError, TabLoading, TabPager } from "./profile-tab-states";
import { formatShortDate, Pill, priorityTone, statusTone } from "./profile-badges";
import { projectPathFromRef } from "@/api/projects.api";

/** Assigned Work tab — existing GET /api/work-items/?assigned_to=<employee pk> (paginated). */
export function EmployeeWorkTab({ employeePk, employeeName }: { employeePk: number | string; employeeName: string }) {
  const [page, setPage] = useState(1);
  const query = useEmployeeWork(employeePk, page);
  const rows = query.data?.results ?? [];
  const today = localTodayISO();

  return (
    <ProfilePanel
      title="Assigned Work"
      description={query.data ? `${query.data.count} work item${query.data.count === 1 ? "" : "s"} assigned to ${employeeName}, by due date` : "Work items assigned to this employee"}
    >
      {query.isLoading ? (
        <TabLoading label="assigned work" />
      ) : query.isError ? (
        <TabError what="Assigned work" error={query.error} onRetry={() => void query.refetch()} />
      ) : rows.length === 0 ? (
        <TabEmpty
          icon={<ListChecks className="h-5 w-5" />}
          title="No assigned work"
          description={`Nothing is assigned to ${employeeName} right now.`}
        />
      ) : (
        <>
          <div className={cn("overflow-x-auto", query.isPlaceholderData && "opacity-60")}>
            <table className="w-full min-w-[620px] text-left text-[13px]">
              <thead>
                <tr className="border-b border-border/60 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                  <th className="py-2 pr-3 font-semibold">Work item</th>
                  <th className="px-3 py-2 font-semibold">Status</th>
                  <th className="px-3 py-2 font-semibold">Priority</th>
                  <th className="py-2 pl-3 text-right font-semibold">Due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {rows.map((t) => {
                  const overdue = t.due_date < today && t.status !== "COMPLETED";
                  return (
                    <tr key={t.id} className="align-middle">
                      <td className="max-w-[320px] py-3 pr-3">
                        <Link to={taskPath(t) ?? "/tasks"} className="block truncate font-semibold text-foreground hover:text-primary">{t.title}</Link>
                        {t.project_name && (
                          <Link to={projectPathFromRef(t.project, t.project_code) ?? "/projects"} className="mt-0.5 block truncate text-[12px] text-muted-foreground hover:text-primary">
                            {t.project_name}
                          </Link>
                        )}
                      </td>
                      <td className="px-3 py-3"><Pill tone={statusTone(t.status)}>{labelForTaskStatus(t.status)}</Pill></td>
                      <td className="px-3 py-3"><Pill tone={priorityTone(t.priority)}>{labelForTaskPriority(t.priority)}</Pill></td>
                      <td className={cn("py-3 pl-3 text-right whitespace-nowrap", overdue ? "font-semibold text-negative" : "text-muted-foreground")}>
                        <span className="inline-flex items-center gap-1.5">
                          <CalendarClock className="h-3.5 w-3.5" />
                          {formatShortDate(t.due_date)}
                          {overdue && <span className="sr-only"> (overdue)</span>}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <TabPager page={page} count={query.data?.count ?? 0} onPageChange={setPage} />
        </>
      )}
    </ProfilePanel>
  );
}
