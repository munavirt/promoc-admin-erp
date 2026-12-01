import { useEffect, useState, type ComponentType } from "react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle, Archive, ArrowLeft, History, Info, LayoutGrid, ListTodo, Loader2, Pencil, RefreshCcw, RotateCcw, Users,
} from "lucide-react";
import { AppLayout } from "@/components/layout/app-layout";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { cn } from "@/lib/utils";
import { canonicalProjectPath, projectProfilePath, type ProjectDetailBackend } from "@/api/projects.api";
import { extractApiErrorMessage } from "@/infrastructure/apiClient";
import { projectQueryKeys, useArchiveProject, useProject, useRestoreProject } from "@/features/projects/hooks/use-projects";
import { ProjectProfileHeader, isArchivedProject } from "@/features/projects/components/profile/project-profile-header";
import { ProjectOverviewTab, type ProjectTabId } from "@/features/projects/components/profile/project-overview-tab";
import { ProjectMembersTab } from "@/features/projects/components/profile/project-members-tab";
import { ProjectTasksTab } from "@/features/projects/components/profile/project-tasks-tab";
import { ProjectActivityTab } from "@/features/projects/components/profile/project-activity-tab";

export const PROJECT_TABS: { id: ProjectTabId; label: string; icon: ComponentType<{ className?: string }> }[] = [
  { id: "overview", label: "Overview", icon: LayoutGrid },
  { id: "members", label: "Members", icon: Users },
  { id: "tasks", label: "Tasks", icon: ListTodo },
  { id: "activity", label: "Activity", icon: History },
];
export const isProjectTab = (v: string | null): v is ProjectTabId => PROJECT_TABS.some((t) => t.id === v);

export function ProjectTabs({ active, onChange, counts }: {
  active: ProjectTabId;
  onChange: (t: ProjectTabId) => void;
  counts?: Partial<Record<ProjectTabId, number | undefined>>;
}) {
  return (
    <nav className="hide-scrollbar -mb-px flex gap-1 overflow-x-auto" role="tablist" aria-label="Project sections">
      {PROJECT_TABS.map(({ id, label, icon: Icon }) => {
        const on = active === id;
        const n = counts?.[id];
        return (
          <button
            key={id}
            type="button"
            role="tab"
            id={`tab-${id}`}
            aria-selected={on}
            aria-controls={`panel-${id}`}
            onClick={() => onChange(id)}
            className={cn(
              "flex items-center gap-2 border-b-2 px-3.5 py-3.5 text-[13px] font-medium whitespace-nowrap transition-colors",
              on ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:border-border hover:text-foreground",
            )}
          >
            <Icon className="h-4 w-4" />
            {label}
            {typeof n === "number" && n > 0 && (
              <span className={cn("rounded-full px-1.5 text-[11px] font-bold", on ? "bg-brand-soft text-primary" : "bg-secondary text-muted-foreground")}>{n}</span>
            )}
          </button>
        );
      })}
    </nav>
  );
}

/** Project profile — route /projects/:projectId where :projectId is the public project ID (PR-2026-0001). */
export default function ProjectDetailsPage() {
  const { projectId: routeCode } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get("tab");
  const activeTab: ProjectTabId = isProjectTab(tabParam) ? tabParam : "overview";
  const [pending, setPending] = useState<"archive" | "restore" | null>(null);

  const setTab = (t: ProjectTabId) => {
    const next = new URLSearchParams(searchParams);
    if (t === "overview") next.delete("tab");
    else next.set("tab", t);
    setSearchParams(next, { replace: true });
  };

  const { data: project, isLoading, isError, error, refetch, isFetching } = useProject(routeCode);
  const archive = useArchiveProject();
  const restore = useRestoreProject();

  // Old numeric URL (/projects/1) → canonical /projects/PR-2026-0001, keeping the tab.
  const canonical = canonicalProjectPath(routeCode, project?.project_code);
  useEffect(() => {
    if (canonical && project) queryClient.setQueryData(projectQueryKeys.detail(project.project_code), project);
  }, [canonical, project, queryClient]);

  if (canonical) {
    return <Navigate to={`${canonical}${searchParams.toString() ? `?${searchParams}` : ""}`} replace />;
  }

  if (isLoading) {
    return (
      <AppLayout>
        <div className="space-y-5" role="status" aria-label="Loading project">
          <div className="h-4 w-28 animate-pulse rounded bg-secondary/70" />
          <div className="h-[300px] animate-pulse rounded-[24px] bg-secondary/60" />
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="h-64 animate-pulse rounded-2xl bg-secondary/60" />
            <div className="h-64 animate-pulse rounded-2xl bg-secondary/60" />
          </div>
        </div>
      </AppLayout>
    );
  }

  if (isError || !project) {
    const status = (error as { status?: number | null } | null)?.status;
    const notFound = status === 404 || !isError;
    return (
      <AppLayout>
        <div className="flex h-[400px] flex-col items-center justify-center gap-3 text-center">
          <AlertTriangle className="h-10 w-10 text-muted-foreground/40" />
          <h2 className="text-[18px] font-semibold text-foreground">
            {notFound ? "Project not found" : status === 403 ? "Access denied" : "Unable to load project"}
          </h2>
          <p className="max-w-sm text-[13px] text-muted-foreground">
            {notFound ? `No project has the ID ${routeCode}.` : extractApiErrorMessage(error, "Please try again.").message}
          </p>
          {!notFound && status !== 403 && (
            <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => void refetch()} disabled={isFetching}>
              <RefreshCcw className={cn("mr-2 h-3.5 w-3.5", isFetching && "animate-spin")} /> Retry
            </Button>
          )}
          <Link to="/projects" className="text-sm text-primary hover:underline">Return to Projects</Link>
        </div>
      </AppLayout>
    );
  }

  return <ProjectProfile project={project} activeTab={activeTab} setTab={setTab} pending={pending} setPending={setPending} archive={archive} restore={restore} navigate={navigate} />;
}

function ProjectProfile({ project, activeTab, setTab, pending, setPending, archive, restore, navigate }: {
  project: ProjectDetailBackend;
  activeTab: ProjectTabId;
  setTab: (t: ProjectTabId) => void;
  pending: "archive" | "restore" | null;
  setPending: (p: "archive" | "restore" | null) => void;
  archive: ReturnType<typeof useArchiveProject>;
  restore: ReturnType<typeof useRestoreProject>;
  navigate: ReturnType<typeof useNavigate>;
}) {
  const code = project.project_code;
  const archived = isArchivedProject(project);
  const busy = archive.isPending || restore.isPending;

  const actions = (
    <>
      <Button variant="outline" size="sm" className="h-9 gap-2 rounded-xl text-[13px]" onClick={() => navigate(`${projectProfilePath(code)}/edit`)}>
        <Pencil className="h-3.5 w-3.5" /> Edit Details
      </Button>
      {archived ? (
        <Button
          variant="outline"
          size="sm"
          className="h-9 gap-2 rounded-xl border-emerald-200 text-[13px] text-emerald-700 hover:bg-emerald-50"
          onClick={() => setPending("restore")}
          disabled={busy}
        >
          {restore.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />} Restore
        </Button>
      ) : (
        <Button
          variant="outline"
          size="sm"
          className="h-9 gap-2 rounded-xl border-red-200 text-[13px] text-red-600 hover:bg-red-50 hover:text-red-700"
          onClick={() => setPending("archive")}
          disabled={busy}
        >
          {archive.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Archive className="h-3.5 w-3.5" />} Archive
        </Button>
      )}
    </>
  );

  return (
    <AppLayout>
      <Link to="/projects" className="mb-5 inline-flex items-center gap-1.5 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground">
        <ArrowLeft className="h-4 w-4" />
        Back to Projects
      </Link>

      {archived && (
        <div className="mb-4 flex items-start gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-[13px] text-slate-700">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <p>This project is archived. It's hidden from the project list and the employee portal; its team, tasks and history are kept. Restore it to change its team.</p>
        </div>
      )}

      <ProjectProfileHeader
        project={project}
        actions={actions}
        tabs={
          <ProjectTabs
            active={activeTab}
            onChange={setTab}
            counts={{ members: project.member_count, tasks: project.open_task_count }}
          />
        }
      />

      <div role="tabpanel" id={`panel-${activeTab}`} aria-labelledby={`tab-${activeTab}`}>
        {activeTab === "overview" && <ProjectOverviewTab project={project} onOpenTab={setTab} />}
        {activeTab === "members" && <ProjectMembersTab code={code} projectName={project.project_name} canManage={!archived} />}
        {activeTab === "tasks" && <ProjectTasksTab code={code} projectPk={project.id} projectName={project.project_name} canCreate={!archived} />}
        {activeTab === "activity" && <ProjectActivityTab code={code} projectName={project.project_name} />}
      </div>

      <ConfirmDialog
        open={pending === "archive"}
        title={`Archive ${project.project_name}?`}
        description={
          <>
            <p>The project is not deleted. It leaves the default project list and the employee portal.</p>
            <p>Its team, tasks and activity are kept, and you can restore it from this page at any time.</p>
          </>
        }
        confirmLabel="Archive"
        pendingLabel="Archiving..."
        pending={archive.isPending}
        onConfirm={() => archive.mutate(code, { onSettled: () => setPending(null) })}
        onCancel={() => setPending(null)}
      />
      <ConfirmDialog
        open={pending === "restore"}
        tone="default"
        title={`Restore ${project.project_name}?`}
        description={<p>The project returns to the project list with the status it had before it was archived.</p>}
        confirmLabel="Restore"
        pendingLabel="Restoring..."
        pending={restore.isPending}
        onConfirm={() => restore.mutate(code, { onSettled: () => setPending(null) })}
        onCancel={() => setPending(null)}
      />
    </AppLayout>
  );
}
