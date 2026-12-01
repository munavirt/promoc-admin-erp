import { Link } from "react-router-dom";
import { Building2, CalendarX2, Clock, FolderKanban, UsersRound, Video } from "lucide-react";
import { useStore } from "@/store";
import { ActionDropdown } from "@/components/shared/action-dropdown";
import { cn } from "@/lib/utils";
import {
  formatMeetingTime,
  labelForMeetingType,
  MEETING_STATUS_LABELS,
  meetingProvider,
  meetingStatus,
  parseLocalDate,
  safeMeetingLink,
  type MeetingBackend,
  type MeetingStatus,
} from "@/api/meetings.api";
import { projectPathFromRef } from "@/api/projects.api";

export const MEETING_TYPE_STYLE: Record<string, { chip: string; bar: string }> = {
  INTERNAL: { chip: "bg-brand-soft text-[#004fcc]", bar: "bg-primary" },
  CLIENT: { chip: "bg-accent-2-soft text-accent-2-deep", bar: "bg-accent-2" },
  REVIEW: { chip: "bg-mint text-[#1f8a60]", bar: "bg-[#7fd1ad]" },
};

const STATUS_STYLE: Record<MeetingStatus, string> = {
  UPCOMING: "bg-info-soft text-info",
  IN_PROGRESS: "bg-caution-soft text-caution",
  COMPLETED: "bg-secondary text-muted-foreground",
  CANCELLED: "bg-negative-soft text-negative",
};

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("") || "?";
}

export function MeetingStatusPill({ status }: { status: MeetingStatus }) {
  return (
    <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold", STATUS_STYLE[status])}>
      {MEETING_STATUS_LABELS[status]}
    </span>
  );
}

interface MeetingItemProps {
  meeting: MeetingBackend;
  now?: Date;
  /** Shows "Edit meeting" in the card's action menu. */
  onEdit?: (meeting: MeetingBackend) => void;
  /** Shows "Cancel meeting" in the card's action menu. */
  onCancel?: (meeting: MeetingBackend) => void;
  /** Show attendee avatars (global page); the profile tab already knows the attendee. */
  showAttendees?: boolean;
  /** Show the client (hidden on the client's own profile). */
  showClient?: boolean;
}

/** One meeting row: date chip, title, type/status, time, project, attendees and Join link. */
export function MeetingItem({ meeting: m, now = new Date(), onEdit, onCancel, showAttendees = true, showClient = true }: MeetingItemProps) {
  // Client pages exist only in the admin workspace.
  const isAdmin = String(useStore((s) => s.currentUser?.role) || "").toUpperCase() === "ADMIN";
  const t = MEETING_TYPE_STYLE[m.meeting_type] || MEETING_TYPE_STYLE.INTERNAL;
  const date = parseLocalDate(m.date);
  const status = meetingStatus(m, now);
  const cancelled = status === "CANCELLED";
  const link = status !== "COMPLETED" && !cancelled ? safeMeetingLink(m.meeting_link) : null;
  // A cancelled meeting is read-only: no edit/cancel actions.
  const editAction = cancelled ? undefined : onEdit;
  const cancelAction = cancelled ? undefined : onCancel;
  const provider = meetingProvider(m.meeting_link);

  return (
    <li className={cn("group relative flex flex-col gap-3 overflow-hidden rounded-[18px] bg-card p-4 ring-1 ring-[#e7ecf4] transition-shadow hover:shadow-md sm:flex-row sm:items-center sm:gap-4", cancelled && "bg-card/70")}>
      <span className={cn("absolute inset-y-3 left-0 w-1 rounded-r-full", cancelled ? "bg-negative/50" : t.bar)} />
      <div className="flex items-center gap-4 sm:contents">
        <div
          className="flex w-[68px] shrink-0 flex-col items-center rounded-[14px] bg-secondary px-2 py-2 text-center"
          aria-label={date.toDateString()}
        >
          <span className="text-[10.5px] font-bold uppercase tracking-wide text-muted-foreground">
            {date.toLocaleDateString("en-GB", { weekday: "short" })}
          </span>
          <span className="figure text-[20px] leading-tight font-extrabold text-foreground">{date.getDate()}</span>
          <span className="text-[10.5px] font-semibold text-muted-foreground">
            {date.toLocaleDateString("en-GB", { month: "short", year: date.getFullYear() !== now.getFullYear() ? "2-digit" : undefined })}
          </span>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={`/meetings/${m.id}`}
              className={cn("truncate text-[14px] font-bold text-foreground hover:text-primary", cancelled && "text-muted-foreground line-through decoration-1")}
            >
              {m.title}
            </Link>
            <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold", t.chip)}>
              {m.meeting_type_label || labelForMeetingType(m.meeting_type)}
            </span>
            <MeetingStatusPill status={status} />
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] font-medium text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5" /> {formatMeetingTime(m.start_time)} – {formatMeetingTime(m.end_time)}
            </span>
            {showClient && m.client_name && (
              isAdmin && m.client_code ? (
                <Link to={`/clients/${m.client_code}`} className="flex items-center gap-1.5 hover:text-primary">
                  <Building2 className="h-3.5 w-3.5" /> {m.client_name}
                </Link>
              ) : (
                <span className="flex items-center gap-1.5"><Building2 className="h-3.5 w-3.5" /> {m.client_name}</span>
              )
            )}
            {m.project && m.project_name && (
              <Link to={projectPathFromRef(m.project, m.project_code) ?? "/projects"} className="flex items-center gap-1.5 hover:text-primary">
                <FolderKanban className="h-3.5 w-3.5" /> {m.project_name}
              </Link>
            )}
            <span className="flex items-center gap-1.5">
              <UsersRound className="h-3.5 w-3.5" />
              {m.attendee_count === 0 ? "No attendees" : `${m.attendee_count} attendee${m.attendee_count === 1 ? "" : "s"}`}
            </span>
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 pl-[84px] sm:pl-0">
        {showAttendees && m.attendee_details.length > 0 && (
          <div className="mr-1 hidden -space-x-1 md:flex" aria-hidden>
            {m.attendee_details.slice(0, 3).map((a) => (
              <span
                key={a.id}
                title={a.name}
                className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 text-[10px] font-bold text-white ring-2 ring-white"
              >
                {initials(a.name)}
              </span>
            ))}
            {m.attendee_details.length > 3 && (
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-secondary text-[10px] font-bold text-muted-foreground ring-2 ring-white">
                +{m.attendee_details.length - 3}
              </span>
            )}
          </div>
        )}
        {link && (
          <a
            href={link}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary px-3 text-[12px] font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
            aria-label={`Join ${m.title}${provider ? ` on ${provider}` : ""}`}
          >
            <Video className="h-3.5 w-3.5" /> Join{provider ? <span className="hidden lg:inline">· {provider}</span> : null}
          </a>
        )}
        {(editAction || cancelAction) && (
          <ActionDropdown
            menuLabel={`Actions for ${m.title}`}
            onEdit={editAction ? () => editAction(m) : undefined}
            editLabel="Edit meeting"
            onDelete={cancelAction ? () => cancelAction(m) : undefined}
            deleteLabel="Cancel meeting"
            deleteIcon={<CalendarX2 className="mr-2 h-4 w-4" />}
          />
        )}
      </div>
    </li>
  );
}
