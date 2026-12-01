import { useState } from "react";
import { Link } from "react-router-dom";
import { CalendarRange, FolderKanban } from "lucide-react";
import { labelFor, projectPath, PROJECT_STATUS_LABELS } from "@/api/projects.api";
import { cn } from "@/lib/utils";
import { useEmployeeProjects } from "./use-employee-profile-data";
import { ProfilePanel, TabEmpty, TabError, TabLoading, TabPager } from "./profile-tab-states";
import { formatShortDate, Pill, statusTone } from "./profile-badges";

/** Projects tab — GET /api/employees/<code>/projects/ (ProjectMember rows). */
export function EmployeeProjectsTab({ code, employeeName }: { code: string; employeeName: string }) {
  const [page, setPage] = useState(1);
  const query = useEmployeeProjects(code, page);
  const rows = query.data?.results ?? [];

  return (
    <ProfilePanel
      title="Projects"
      description={query.data ? `${query.data.count} project${query.data.count === 1 ? "" : "s"} ${employeeName} is a member of` : "Project memberships"}
    >
      {query.isLoading ? (
        <TabLoading label="projects" />
      ) : query.isError ? (
        <TabError what="Projects" error={query.error} onRetry={() => void query.refetch()} />
      ) : rows.length === 0 ? (
        <TabEmpty
          icon={<FolderKanban className="h-5 w-5" />}
          title="No projects yet"
          description={`${employeeName} hasn't been added to any active project. Add members from a project's Team section.`}
        />
      ) : (
        <>
          <ul className={cn("grid gap-3 md:grid-cols-2", query.isPlaceholderData && "opacity-60")}>
            {rows.map((m) => (
              <li key={m.membership_id} className="rounded-[16px] border border-border/70 p-4 transition-shadow hover:shadow-md">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link to={projectPath(m.project) ?? "/projects"} className="block truncate text-[14px] font-semibold text-foreground hover:text-primary">
                      {m.project.project_name}
                    </Link>
                    {m.project.client_name && <p className="mt-0.5 truncate text-[12px] text-muted-foreground">{m.project.client_name}</p>}
                  </div>
                  <Pill tone={statusTone(m.project.status)}>{labelFor(PROJECT_STATUS_LABELS, m.project.status)}</Pill>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Pill tone="info">{m.role_label}</Pill>
                  <span className="text-[11.5px] text-muted-foreground">Joined {formatShortDate(m.joined_at)}</span>
                </div>
                <div className="mt-3">
                  <div className="flex items-center justify-between text-[11.5px] text-muted-foreground">
                    <span className="flex items-center gap-1.5">
                      <CalendarRange className="h-3.5 w-3.5" />
                      {formatShortDate(m.project.start_date)} – {formatShortDate(m.project.deadline)}
                    </span>
                    <span className="font-semibold text-foreground">{m.project.progress}%</span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-secondary" role="progressbar" aria-valuenow={m.project.progress} aria-valuemin={0} aria-valuemax={100}>
                    <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, Math.max(0, m.project.progress))}%` }} />
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <TabPager page={page} count={query.data?.count ?? 0} onPageChange={setPage} />
        </>
      )}
    </ProfilePanel>
  );
}
