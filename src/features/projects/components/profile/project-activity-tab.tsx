import { useState, type ComponentType } from "react";
import { Link } from "react-router-dom";
import {
  Archive, ArrowRightLeft, CheckCircle2, FolderPlus, History, ListPlus, ListTodo, PencilLine, RefreshCw, RotateCcw, Undo2,
  UserMinus, UserPlus,
} from "lucide-react";
import type { ProjectActivityEvent } from "@/api/projects.api";
import { TASK_REF_RE, taskProfilePath } from "@/api/tasks.api";
import { cn } from "@/lib/utils";
import { employeeProfilePath } from "@/features/employees/lib/employee-code";
import { formatDateTime, formatShortDate } from "@/features/employees/components/profile/profile-badges";
import { ProfilePanel, TabEmpty, TabError, TabLoading, TabPager } from "@/features/employees/components/profile/profile-tab-states";
import { useProjectActivity } from "@/features/projects/hooks/use-projects";
import { formatBudget } from "./project-overview-tab";

const ACTION_META: Record<string, { icon: ComponentType<{ className?: string }>; tone: string }> = {
  PROJECT_CREATED: { icon: FolderPlus, tone: "bg-brand-soft text-primary" },
  PROJECT_UPDATED: { icon: PencilLine, tone: "bg-secondary text-muted-foreground" },
  STATUS_CHANGED: { icon: RefreshCw, tone: "bg-info-soft text-info" },
  PROJECT_ARCHIVED: { icon: Archive, tone: "bg-negative-soft text-negative" },
  PROJECT_RESTORED: { icon: RotateCcw, tone: "bg-positive-soft text-positive" },
  MEMBER_ADDED: { icon: UserPlus, tone: "bg-mint text-[#1f8a60]" },
  MEMBER_REMOVED: { icon: UserMinus, tone: "bg-caution-soft text-caution" },
  TASK_CREATED: { icon: ListPlus, tone: "bg-info-soft text-info" },
  TASK_UPDATED: { icon: ListTodo, tone: "bg-secondary text-muted-foreground" },
  TASK_STATUS_CHANGED: { icon: ArrowRightLeft, tone: "bg-info-soft text-info" },
  TASK_COMPLETED: { icon: CheckCircle2, tone: "bg-positive-soft text-positive" },
  TASK_REOPENED: { icon: Undo2, tone: "bg-caution-soft text-caution" },
  TASK_ARCHIVED: { icon: Archive, tone: "bg-negative-soft text-negative" },
};

export const projectActivityMeta = (type: string) => ACTION_META[type] ?? { icon: History, tone: "bg-secondary text-muted-foreground" };

/** Page for an event's related record, if it has one. */
export function projectActivityTargetPath(e: Pick<ProjectActivityEvent, "target_type" | "target_id">): string | null {
  if (!e.target_id) return null;
  // Task events carry the public task ID (rows written before task IDs: the pk, which redirects).
  if (e.target_type === "TASK" && TASK_REF_RE.test(e.target_id)) return taskProfilePath(e.target_id);
  if (e.target_type === "EMPLOYEE") return employeeProfilePath(e.target_id);
  return null;
}

const DATE_FIELDS = new Set(["start_date", "deadline", "due_date"]);

/** "Due date: 01 Dec 2026 → 15 Dec 2026" lines from metadata.changes (description changes carry no values). */
export function describeChange(c: { field: string; label: string; from?: unknown; to?: unknown }): string {
  if (!("from" in c) && !("to" in c)) return `${capitalize(c.label)} edited`;
  const fmt = (v: unknown) => {
    if (v === null || v === undefined || v === "") return "none";
    if (DATE_FIELDS.has(c.field) && typeof v === "string") return formatShortDate(v);
    if (c.field === "budget") return formatBudget(v as string) ?? "none";
    if (c.field === "progress") return `${v}%`;
    const s = String(v);
    // Enum values (HIGH, IN_PROGRESS) → "High", "In progress"; names and titles stay as stored.
    return /^[A-Z][A-Z_]+$/.test(s) ? capitalize(s.replace(/_/g, " ").toLowerCase()) : s;
  };
  return `${capitalize(c.label)}: ${fmt(c.from)} → ${fmt(c.to)}`;
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function TimelineItem({ event, last, linkTargets = true }: { event: ProjectActivityEvent; last: boolean; linkTargets?: boolean }) {
  const meta = projectActivityMeta(event.action_type);
  const Icon = meta.icon;
  const link = linkTargets ? projectActivityTargetPath(event) : null;
  const changes = event.metadata?.changes ?? [];
  return (
    <li className="relative flex gap-3 pb-5 last:pb-0">
      {!last && <span className="absolute top-9 bottom-0 left-[17px] w-px bg-border" aria-hidden />}
      <span className={cn("z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full", meta.tone)}>
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1 pt-1">
        <p className="text-[13px] font-medium text-foreground">
          {link ? <Link to={link} className="hover:text-primary hover:underline">{event.description}</Link> : event.description}
        </p>
        {changes.length > 0 && (
          <ul className="mt-1 space-y-0.5 text-[12px] text-muted-foreground">
            {changes.map((c) => (
              <li key={c.field}>{describeChange(c)}</li>
            ))}
          </ul>
        )}
        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-muted-foreground">
          <span className="font-semibold tracking-wide uppercase">{event.action_label}</span>
          <span aria-hidden>·</span>
          <time dateTime={event.occurred_at}>{formatDateTime(event.occurred_at)}</time>
          {event.actor_name && (
            <>
              <span aria-hidden>·</span>
              <span>by {event.actor_name}</span>
            </>
          )}
        </p>
      </div>
    </li>
  );
}

/** Activity tab — GET /api/projects/<code>/activity/ (persistent log written by the backend, newest first). */
export function ProjectActivityTab({ code, projectName }: { code: string; projectName: string }) {
  const [page, setPage] = useState(1);
  const query = useProjectActivity(code, page);
  const rows = query.data?.results ?? [];

  return (
    <ProfilePanel title="Activity" description="Changes to this project, its team and its tasks">
      {query.isLoading ? (
        <TabLoading label="activity" />
      ) : query.isError ? (
        <TabError what="Activity" error={query.error} onRetry={() => void query.refetch()} />
      ) : rows.length === 0 ? (
        <TabEmpty icon={<History className="h-5 w-5" />} title="No activity yet" description={`Nothing has been recorded for ${projectName} yet.`} />
      ) : (
        <>
          <ol className={cn("pt-1", query.isPlaceholderData && "opacity-60")}>
            {rows.map((e, i) => (
              <TimelineItem key={e.id} event={e} last={i === rows.length - 1} />
            ))}
          </ol>
          <TabPager page={page} count={query.data?.count ?? 0} onPageChange={setPage} />
        </>
      )}
    </ProfilePanel>
  );
}
