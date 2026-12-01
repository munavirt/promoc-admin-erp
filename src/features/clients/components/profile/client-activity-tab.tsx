import { useState, type ComponentType } from "react";
import { Link } from "react-router-dom";
import {
  Ban, Building2, CalendarDays, CalendarX2, FolderPlus, History, NotebookPen, PencilLine, RotateCcw, Trash2,
} from "lucide-react";
import type { ClientActivityEvent } from "@/api/clients.api";
import { cn } from "@/lib/utils";
import { formatDateTime } from "@/features/employees/components/profile/profile-badges";
import { ProfilePanel, TabEmpty, TabError, TabLoading, TabPager } from "@/features/employees/components/profile/profile-tab-states";
import { useClientActivity } from "./use-client-profile-data";

const ACTION_META: Record<string, { icon: ComponentType<{ className?: string }>; tone: string }> = {
  CLIENT_CREATED: { icon: Building2, tone: "bg-brand-soft text-primary" },
  CLIENT_UPDATED: { icon: PencilLine, tone: "bg-secondary text-muted-foreground" },
  CLIENT_DEACTIVATED: { icon: Ban, tone: "bg-negative-soft text-negative" },
  CLIENT_REACTIVATED: { icon: RotateCcw, tone: "bg-positive-soft text-positive" },
  NOTE_ADDED: { icon: NotebookPen, tone: "bg-caution-soft text-caution" },
  NOTE_UPDATED: { icon: NotebookPen, tone: "bg-secondary text-muted-foreground" },
  NOTE_DELETED: { icon: Trash2, tone: "bg-secondary text-muted-foreground" },
  PROJECT_CREATED: { icon: FolderPlus, tone: "bg-info-soft text-info" },
  MEETING_SCHEDULED: { icon: CalendarDays, tone: "bg-mint text-[#1f8a60]" },
  MEETING_CANCELLED: { icon: CalendarX2, tone: "bg-negative-soft text-negative" },
};

export const clientActivityMeta = (type: string) => ACTION_META[type] ?? { icon: History, tone: "bg-secondary text-muted-foreground" };

/** Admin link for an event's related record, if it has a page. */
export function activityTargetPath(e: Pick<ClientActivityEvent, "target_type" | "target_id">): string | null {
  if (!e.target_id) return null;
  // Project events carry the public project ID (older rows: the numeric pk, which redirects).
  if (e.target_type === "PROJECT" && /^(PR-\d{4}-\d{4,}|\d+)$/.test(e.target_id)) return `/projects/${encodeURIComponent(e.target_id)}`;
  return null;
}

function TimelineItem({ event, last }: { event: ClientActivityEvent; last: boolean }) {
  const meta = clientActivityMeta(event.action_type);
  const Icon = meta.icon;
  const link = activityTargetPath(event);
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

/** Activity tab — GET /api/clients/<code>/activity/ (persistent log, newest first). */
export function ClientActivityTab({ code, clientName }: { code: string; clientName: string }) {
  const [page, setPage] = useState(1);
  const query = useClientActivity(code, page);
  const rows = query.data?.results ?? [];

  return (
    <ProfilePanel title="Activity" description="Changes to this client, its notes, projects and meetings">
      {query.isLoading ? (
        <TabLoading label="activity" />
      ) : query.isError ? (
        <TabError what="Activity" error={query.error} onRetry={() => void query.refetch()} />
      ) : rows.length === 0 ? (
        <TabEmpty icon={<History className="h-5 w-5" />} title="No activity yet" description={`Nothing has been recorded for ${clientName} yet.`} />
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
