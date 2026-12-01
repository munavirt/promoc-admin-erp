import { useState, type ComponentType } from "react";
import {
  CalendarDays, CheckCircle2, FilePlus2, FolderPlus, History, ListPlus, MessageSquare, PencilLine, PlayCircle, UserPlus,
} from "lucide-react";
import type { EmployeeActivityEvent } from "@/api/employees.api";
import { cn } from "@/lib/utils";
import { useEmployeeActivity } from "./use-employee-profile-data";
import { ProfilePanel, TabEmpty, TabError, TabLoading, TabPager } from "./profile-tab-states";
import { formatDateTime } from "./profile-badges";

const ACTION_META: Record<string, { label: string; icon: ComponentType<{ className?: string }>; tone: string }> = {
  EMPLOYEE_CREATED: { label: "Record created", icon: UserPlus, tone: "bg-brand-soft text-primary" },
  PROFILE_UPDATED: { label: "Profile updated", icon: PencilLine, tone: "bg-secondary text-muted-foreground" },
  PROJECT_JOINED: { label: "Project", icon: FolderPlus, tone: "bg-info-soft text-info" },
  WORK_ITEM_CREATED: { label: "Work assigned", icon: ListPlus, tone: "bg-brand-soft text-primary" },
  WORK_ITEM_STARTED: { label: "Work started", icon: PlayCircle, tone: "bg-caution-soft text-caution" },
  WORK_ITEM_COMPLETED: { label: "Work completed", icon: CheckCircle2, tone: "bg-positive-soft text-positive" },
  COMMENT_ADDED: { label: "Comment", icon: MessageSquare, tone: "bg-secondary text-foreground" },
  ATTACHMENT_UPLOADED: { label: "File upload", icon: FilePlus2, tone: "bg-secondary text-foreground" },
  MEETING_SCHEDULED: { label: "Meeting", icon: CalendarDays, tone: "bg-mint text-[#1f8a60]" },
};

export const activityMeta = (type: string) =>
  ACTION_META[type] ?? { label: type.replace(/_/g, " ").toLowerCase(), icon: History, tone: "bg-secondary text-muted-foreground" };

function TimelineItem({ event, last }: { event: EmployeeActivityEvent; last: boolean }) {
  const meta = activityMeta(event.action_type);
  const Icon = meta.icon;
  return (
    <li className="relative flex gap-3 pb-5 last:pb-0">
      {!last && <span className="absolute top-9 bottom-0 left-[17px] w-px bg-border" aria-hidden />}
      <span className={cn("z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full", meta.tone)}>
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1 pt-1">
        <p className="text-[13px] font-medium text-foreground">{event.description}</p>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-muted-foreground">
          <span className="font-semibold tracking-wide uppercase">{meta.label}</span>
          <span aria-hidden>·</span>
          <time dateTime={event.timestamp}>{formatDateTime(event.timestamp)}</time>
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

/** Activity tab — GET /api/employees/<code>/activity/ (derived from existing records, newest first). */
export function EmployeeActivityTab({ code, employeeName }: { code: string; employeeName: string }) {
  const [page, setPage] = useState(1);
  const query = useEmployeeActivity(code, page);
  const rows = query.data?.results ?? [];

  return (
    <ProfilePanel
      title="Activity"
      description="Recorded events from the employee record, projects, work items and meetings"
    >
      {query.isLoading ? (
        <TabLoading label="activity" />
      ) : query.isError ? (
        <TabError what="Activity" error={query.error} onRetry={() => void query.refetch()} />
      ) : rows.length === 0 ? (
        <TabEmpty icon={<History className="h-5 w-5" />} title="No activity yet" description={`Nothing has been recorded for ${employeeName} yet.`} />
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
