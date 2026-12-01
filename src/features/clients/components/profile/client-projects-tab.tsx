import { Link, useNavigate } from "react-router-dom";
import { CalendarDays, FolderKanban, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { labelFor, projectPath, PROJECT_STATUS_LABELS, PROJECT_PRIORITY_LABELS } from "@/api/projects.api";
import { Pill, formatShortDate, priorityTone, statusTone } from "@/features/employees/components/profile/profile-badges";
import { ProfilePanel, TabEmpty, TabError, TabLoading } from "@/features/employees/components/profile/profile-tab-states";
import { useClientProjects } from "./use-client-profile-data";

/** Projects tab — GET /api/projects/?client=<pk> (archived projects are hidden by the API). */
export function ClientProjectsTab({ code, clientPk, clientName, canCreate }: {
  code: string;
  clientPk: number | string;
  clientName: string;
  canCreate: boolean;
}) {
  const navigate = useNavigate();
  const query = useClientProjects(code, clientPk);
  const rows = query.data ?? [];

  return (
    <ProfilePanel
      title="Projects"
      description={query.isSuccess ? `${rows.length} project${rows.length === 1 ? "" : "s"} for ${clientName} · archived projects aren't shown` : `Projects for ${clientName}`}
      action={
        canCreate ? (
          <Button size="sm" className="h-9 gap-1.5 rounded-xl text-[13px]" onClick={() => navigate(`/projects/new?client=${clientPk}`)}>
            <Plus className="h-3.5 w-3.5" /> New project
          </Button>
        ) : undefined
      }
    >
      {query.isLoading ? (
        <TabLoading label="projects" />
      ) : query.isError ? (
        <TabError what="Projects" error={query.error} onRetry={() => void query.refetch()} />
      ) : rows.length === 0 ? (
        <TabEmpty icon={<FolderKanban className="h-5 w-5" />} title="No projects yet" description={`Projects created for ${clientName} will appear here.`} />
      ) : (
        <ul className="space-y-2">
          {rows.map((p) => {
            const progress = Math.max(0, Math.min(100, Number(p.progress) || 0));
            return (
              <li key={p.id}>
                <Link
                  to={projectPath(p) ?? "/projects"}
                  className="group flex flex-col gap-3 rounded-[16px] border border-border/60 bg-white px-4 py-3.5 transition-shadow hover:shadow-md sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[14px] font-semibold text-foreground group-hover:text-primary">{p.project_name}</p>
                    {p.project_code && <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">{p.project_code}</p>}
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-[12px] text-muted-foreground">
                      <span className="inline-flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5" /> Due {formatShortDate(p.deadline)}</span>
                      <Pill tone={priorityTone(String(p.priority))}>{labelFor(PROJECT_PRIORITY_LABELS, p.priority)}</Pill>
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-4">
                    <div className="w-32">
                      <div className="mb-1 flex items-center justify-between text-[11px]">
                        <span className="text-muted-foreground">Progress</span>
                        <span className="font-semibold text-foreground">{progress}%</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-secondary" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
                        <div className="h-full rounded-full bg-primary" style={{ width: `${progress}%` }} />
                      </div>
                    </div>
                    <Pill tone={statusTone(String(p.status))}>{labelFor(PROJECT_STATUS_LABELS, p.status)}</Pill>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </ProfilePanel>
  );
}
