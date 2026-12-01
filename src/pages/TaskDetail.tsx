import { useEffect, useState, type ComponentType } from "react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle, Archive, ArrowLeft, CheckCircle2, CircleDashed, FileText, History, Info, Loader2, MessageSquare,
  Paperclip, Pencil, RefreshCcw,
} from "lucide-react";
import { AppLayout } from "@/components/layout/app-layout";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { cn } from "@/lib/utils";
import { extractApiErrorMessage } from "@/infrastructure/apiClient";
import { canonicalTaskPath, taskProfilePath, type TaskBackend } from "@/api/tasks.api";
import { taskQueryKeys, useArchiveTask, useTask, useUpdateTaskStatus } from "@/features/tasks/hooks/use-tasks";
import { TaskComments } from "@/features/tasks/components/task-comments";
import { TaskAttachments } from "@/features/tasks/components/task-attachments";
import { TaskStatusMenu } from "@/features/tasks/components/task-board";
import { TaskProfileHeader, isArchivedTask } from "@/features/tasks/components/profile/task-profile-header";
import { TaskOverviewTab, type TaskTabId } from "@/features/tasks/components/profile/task-overview-tab";
import { TaskActivityTab } from "@/features/tasks/components/profile/task-activity-tab";
import { ProfilePanel } from "@/features/employees/components/profile/profile-tab-states";

export const TASK_TABS: { id: TaskTabId; label: string; icon: ComponentType<{ className?: string }> }[] = [
  { id: "overview", label: "Overview", icon: FileText },
  { id: "comments", label: "Comments", icon: MessageSquare },
  { id: "attachments", label: "Attachments", icon: Paperclip },
  { id: "activity", label: "Activity", icon: History },
];
export const isTaskTab = (v: string | null): v is TaskTabId => TASK_TABS.some((t) => t.id === v);

export function TaskTabs({ active, onChange, counts }: {
  active: TaskTabId;
  onChange: (t: TaskTabId) => void;
  counts?: Partial<Record<TaskTabId, number | undefined>>;
}) {
  return (
    <nav className="hide-scrollbar -mb-px flex gap-1 overflow-x-auto" role="tablist" aria-label="Task sections">
      {TASK_TABS.map(({ id, label, icon: Icon }) => {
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

/** Task profile — route /tasks/:taskId where :taskId is the public task ID (TK-2026-0001). */
export default function TaskDetailPage() {
  const { taskId: routeCode } = useParams();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get("tab");
  const activeTab: TaskTabId = isTaskTab(tabParam) ? tabParam : "overview";

  const setTab = (t: TaskTabId) => {
    const next = new URLSearchParams(searchParams);
    if (t === "overview") next.delete("tab");
    else next.set("tab", t);
    setSearchParams(next, { replace: true });
  };

  const { data: task, isLoading, isError, error, refetch, isFetching } = useTask(routeCode);

  // Old numeric URL (/tasks/1) → canonical /tasks/TK-2026-0001, keeping ?tab= and other params.
  const canonical = canonicalTaskPath(routeCode, task?.task_code);
  useEffect(() => {
    if (canonical && task?.task_code) queryClient.setQueryData(taskQueryKeys.detail(task.task_code), task);
  }, [canonical, task, queryClient]);

  if (canonical) {
    return <Navigate to={`${canonical}${searchParams.toString() ? `?${searchParams}` : ""}`} replace />;
  }

  if (isLoading) {
    return (
      <AppLayout>
        <div className="space-y-5" role="status" aria-label="Loading task">
          <div className="h-4 w-28 animate-pulse rounded bg-secondary/70" />
          <div className="h-[240px] animate-pulse rounded-[24px] bg-secondary/60" />
          <div className="h-64 animate-pulse rounded-2xl bg-secondary/60" />
        </div>
      </AppLayout>
    );
  }

  if (isError || !task || !task.task_code) {
    const status = (error as { status?: number | null } | null)?.status;
    const notFound = status === 404 || !isError;
    return (
      <AppLayout>
        <div className="flex h-[400px] flex-col items-center justify-center gap-3 text-center">
          <AlertTriangle className="h-10 w-10 text-muted-foreground/40" />
          <h2 className="text-[18px] font-semibold text-foreground">{notFound ? "Task not found" : status === 403 ? "Access denied" : "Unable to load task"}</h2>
          <p className="max-w-sm text-[13px] text-muted-foreground">
            {notFound ? `No task has the ID ${routeCode}.` : extractApiErrorMessage(error, "Please try again.").message}
          </p>
          {!notFound && status !== 403 && (
            <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => void refetch()} disabled={isFetching}>
              <RefreshCcw className={cn("mr-2 h-3.5 w-3.5", isFetching && "animate-spin")} /> Retry
            </Button>
          )}
          <Link to="/tasks" className="text-sm text-primary hover:underline">Return to Tasks</Link>
        </div>
      </AppLayout>
    );
  }

  return <TaskProfile task={task as TaskBackend & { task_code: string }} activeTab={activeTab} setTab={setTab} />;
}

function TaskProfile({ task, activeTab, setTab }: {
  task: TaskBackend & { task_code: string };
  activeTab: TaskTabId;
  setTab: (t: TaskTabId) => void;
}) {
  const navigate = useNavigate();
  const code = task.task_code;
  const updateStatus = useUpdateTaskStatus();
  const archive = useArchiveTask();
  const [confirmArchive, setConfirmArchive] = useState(false);
  const archived = isArchivedTask(task);
  const completed = task.status === "COMPLETED";
  const busy = updateStatus.isPending || archive.isPending;

  const actions = archived ? null : (
    <>
      <Button variant="outline" size="sm" className="h-9 gap-2 rounded-xl text-[13px]" onClick={() => navigate(`${taskProfilePath(code)}/edit`)}>
        <Pencil className="h-3.5 w-3.5" /> Edit
      </Button>
      <div className="flex h-9 items-center rounded-xl border border-border bg-white px-1" title="Change status">
        <TaskStatusMenu task={task} pending={updateStatus.isPending} onMove={(s) => updateStatus.mutate({ id: code, status: s })} />
      </div>
      {completed ? (
        <Button variant="outline" size="sm" className="h-9 gap-2 rounded-xl text-[13px]" onClick={() => updateStatus.mutate({ id: code, status: "IN_PROGRESS" })} disabled={busy}>
          {updateStatus.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CircleDashed className="h-3.5 w-3.5" />} Reopen
        </Button>
      ) : (
        <Button size="sm" className="h-9 gap-2 rounded-xl text-[13px]" onClick={() => updateStatus.mutate({ id: code, status: "COMPLETED" })} disabled={busy}>
          {updateStatus.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />} Mark complete
        </Button>
      )}
      <Button
        variant="outline"
        size="sm"
        className="h-9 gap-2 rounded-xl border-red-200 text-[13px] text-red-600 hover:bg-red-50 hover:text-red-700"
        onClick={() => setConfirmArchive(true)}
        disabled={busy}
      >
        {archive.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Archive className="h-3.5 w-3.5" />} Archive
      </Button>
    </>
  );

  return (
    <AppLayout>
      <Link to="/tasks" className="mb-5 inline-flex items-center gap-1.5 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground">
        <ArrowLeft className="h-4 w-4" />
        Back to Tasks
      </Link>

      {archived && (
        <div className="mb-4 flex items-start gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-[13px] text-slate-700">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <p>This task is archived. It's hidden from task lists, boards and the employee portal; its comments, attachments and history are kept. Archived tasks can't be edited or restored here.</p>
        </div>
      )}

      <TaskProfileHeader
        task={task}
        actions={actions}
        tabs={<TaskTabs active={activeTab} onChange={setTab} counts={{ comments: task.comments?.length, attachments: task.attachments?.length }} />}
      />

      <div role="tabpanel" id={`panel-${activeTab}`} aria-labelledby={`tab-${activeTab}`}>
        {activeTab === "overview" && <TaskOverviewTab task={task} />}
        {activeTab === "comments" && (
          <ProfilePanel title="Comments" description="Discussion on this task">
            <TaskComments taskId={code} />
          </ProfilePanel>
        )}
        {activeTab === "attachments" && (
          <ProfilePanel title="Attachments" description="Files are private and downloaded through the API">
            <TaskAttachments taskId={code} />
          </ProfilePanel>
        )}
        {activeTab === "activity" && <TaskActivityTab code={code} title={task.title} />}
      </div>

      <ConfirmDialog
        open={confirmArchive}
        title={`Archive “${task.title}”?`}
        description={
          <>
            <p>The task is not deleted. It leaves task lists, the board, its project's Tasks tab and the assignee's portal.</p>
            <p>Its comments, attachments and activity are kept. Archived tasks cannot be restored or change status.</p>
          </>
        }
        confirmLabel="Archive"
        pendingLabel="Archiving..."
        pending={archive.isPending}
        onConfirm={() => archive.mutate(code, { onSettled: () => setConfirmArchive(false) })}
        onCancel={() => setConfirmArchive(false)}
      />
    </AppLayout>
  );
}
