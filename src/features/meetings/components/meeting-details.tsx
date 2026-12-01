import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Building2, CalendarDays, CalendarX2, Clock, FolderKanban, UserRound, UsersRound, Video } from "lucide-react";
import { Surface } from "@/components/shared/section";
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorState, SkeletonRows } from "@/components/shared/states";
import { CalendarIllustration } from "@/components/shared/illustrations";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  formatMeetingTime,
  getMeeting,
  labelForMeetingType,
  meetingProvider,
  meetingStatus,
  parseLocalDate,
  safeMeetingLink,
  type MeetingBackend,
} from "@/api/meetings.api";
import { projectPathFromRef } from "@/api/projects.api";
import { extractApiErrorMessage } from "@/infrastructure/apiClient";
import { employeeProfilePath } from "@/features/employees/lib/employee-code";
import { MEETING_TYPE_STYLE, MeetingStatusPill } from "./meeting-item";

export const meetingDetailKey = (id: string) => ["meetings", "detail", id] as const;

/** Meeting ids in links/notifications are numeric pks. */
export const isMeetingId = (id: string) => /^\d+$/.test(id);

export function useMeeting(id: string) {
  return useQuery({
    queryKey: meetingDetailKey(id),
    queryFn: ({ signal }) => getMeeting(id, signal),
    enabled: isMeetingId(id),
    retry: (count, err) => (err as { status?: number })?.status !== 404 && count < 2,
  });
}

/** Cancellation moment in the viewer's locale, e.g. "30 Nov 2026, 18:05". */
export function formatCancelledAt(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** Banner on a cancelled meeting: when, by whom and why. */
export function CancelledNotice({ meeting: m }: { meeting: MeetingBackend }) {
  const when = formatCancelledAt(m.cancelled_at);
  const reason = (m.cancellation_reason || "").trim();
  return (
    <div role="status" className="mb-5 flex items-start gap-3 rounded-[16px] bg-negative-soft px-4 py-3.5 ring-1 ring-negative/15">
      <CalendarX2 className="mt-0.5 h-5 w-5 shrink-0 text-negative" />
      <div className="min-w-0 text-[13px]">
        <p className="font-bold text-negative">This meeting was cancelled</p>
        <p className="mt-0.5 font-medium text-foreground/80">
          {when ? `Cancelled on ${when}` : "Cancelled"}
          {m.cancelled_by_name ? ` by ${m.cancelled_by_name}` : ""}.
          {" "}It's kept here for reference and can't be edited.
        </p>
        {reason && (
          <p className="mt-1.5 break-words text-foreground">
            <span className="font-semibold">Reason:</span> {reason}
          </p>
        )}
      </div>
    </div>
  );
}

/** "Monday, 7 December 2026" */
export function formatMeetingDate(iso: string): string {
  return parseLocalDate(iso).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

function Row({ icon: Icon, label, children }: { icon: typeof Clock; label: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3 py-3">
      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-secondary text-muted-foreground">
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0">
        <div className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{label}</div>
        <div className="mt-0.5 text-[13.5px] font-semibold text-foreground">{children}</div>
      </div>
    </div>
  );
}

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("") || "?";
}

interface MeetingDetailsProps {
  meeting: MeetingBackend;
  /** Admin workspace: client and employee pages are linkable. */
  isAdmin: boolean;
  now?: Date;
  /** Edit / cancel buttons (admin); not shown for a cancelled meeting. */
  actions?: ReactNode;
  backTo: string;
  backLabel: string;
}

/** Meeting details: what a meeting notification opens. Read-only; actions are passed in. */
export function MeetingDetails({ meeting: m, isAdmin, now = new Date(), actions, backTo, backLabel }: MeetingDetailsProps) {
  const style = MEETING_TYPE_STYLE[m.meeting_type] || MEETING_TYPE_STYLE.INTERNAL;
  const status = meetingStatus(m, now);
  const cancelled = status === "CANCELLED";
  const link = status !== "COMPLETED" && !cancelled ? safeMeetingLink(m.meeting_link) : null;
  const provider = meetingProvider(m.meeting_link);
  const projectPath = m.project ? projectPathFromRef(m.project, m.project_code) : null;

  return (
    <div className="animate-rise">
      <Link to={backTo} className="mb-4 inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-muted-foreground hover:text-primary">
        <ArrowLeft className="h-3.5 w-3.5" /> {backLabel}
      </Link>

      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold", style.chip)}>
              {m.meeting_type_label || labelForMeetingType(m.meeting_type)}
            </span>
            <MeetingStatusPill status={status} />
          </div>
          <h1 className={cn("text-[24px] leading-tight font-extrabold tracking-[-0.03em] text-foreground sm:text-[30px]", cancelled && "text-muted-foreground")}>{m.title}</h1>
          <p className="mt-1 text-[13.5px] font-medium text-muted-foreground">
            {formatMeetingDate(m.date)} · {formatMeetingTime(m.start_time)} – {formatMeetingTime(m.end_time)}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {link && (
            <Button size="sm" className="gap-1.5" asChild>
              <a href={link} target="_blank" rel="noopener noreferrer" aria-label={`Join ${m.title}${provider ? ` on ${provider}` : ""}`}>
                <Video className="h-4 w-4" /> Join{provider ? ` · ${provider}` : ""}
              </a>
            </Button>
          )}
          {!cancelled && actions}
        </div>
      </div>

      {cancelled && <CancelledNotice meeting={m} />}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Surface className="divide-y divide-hairline px-5 py-2">
          <Row icon={CalendarDays} label="Date">{formatMeetingDate(m.date)}</Row>
          <Row icon={Clock} label="Time">
            {formatMeetingTime(m.start_time)} – {formatMeetingTime(m.end_time)}
          </Row>
          <Row icon={Video} label="Meeting link">
            {safeMeetingLink(m.meeting_link) ? (
              <a href={safeMeetingLink(m.meeting_link)!} target="_blank" rel="noopener noreferrer" className="break-all text-primary hover:underline">
                {m.meeting_link}
              </a>
            ) : (
              <span className="text-muted-foreground">No link</span>
            )}
          </Row>
          {m.client_name && (
            <Row icon={Building2} label="Client">
              {isAdmin && m.client_code ? (
                <Link to={`/clients/${m.client_code}`} className="hover:text-primary">{m.client_name}</Link>
              ) : (
                m.client_name
              )}
            </Row>
          )}
          {m.project_name && (
            <Row icon={FolderKanban} label="Project">
              {projectPath ? <Link to={projectPath} className="hover:text-primary">{m.project_name}</Link> : m.project_name}
            </Row>
          )}
          {m.created_by_name && <Row icon={UserRound} label="Scheduled by">{m.created_by_name}</Row>}
        </Surface>

        <Surface className="self-start p-5">
          <div className="mb-3 flex items-center gap-2 text-[13px] font-bold text-foreground">
            <UsersRound className="h-4 w-4 text-muted-foreground" />
            Attendees <span className="text-muted-foreground">({m.attendee_count})</span>
          </div>
          {m.attendee_details.length === 0 ? (
            <p className="text-[12.5px] text-muted-foreground">No attendees.</p>
          ) : (
            <ul className="space-y-2.5">
              {m.attendee_details.map((a) => {
                const body = (
                  <>
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 text-[11px] font-bold text-white">
                      {initials(a.name)}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] font-semibold text-foreground">{a.name}</span>
                      <span className="block truncate text-[11.5px] text-muted-foreground">{a.designation || a.department}</span>
                    </span>
                  </>
                );
                return (
                  <li key={a.id}>
                    {isAdmin ? (
                      <Link to={employeeProfilePath(a.employee_id)} className="flex items-center gap-3 rounded-lg hover:text-primary">{body}</Link>
                    ) : (
                      <div className="flex items-center gap-3">{body}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Surface>
      </div>
    </div>
  );
}

/** Loading / not-found / error wrapper around MeetingDetails. */
export function MeetingDetailsView({
  meetingId, isAdmin, actions, backTo, backLabel,
}: { meetingId: string; isAdmin: boolean; actions?: (m: MeetingBackend) => ReactNode; backTo: string; backLabel: string }) {
  const query = useMeeting(meetingId);
  const status = (query.error as { status?: number | null } | null)?.status;

  if (!isMeetingId(meetingId) || status === 404) {
    return (
      <EmptyState
        illustration={<CalendarIllustration className="h-24 w-[120px]" />}
        title="This meeting isn't available"
        description="It may have been cancelled, or you're no longer one of its attendees."
        action={
          <Button size="sm" asChild>
            <Link to={backTo}>{backLabel}</Link>
          </Button>
        }
      />
    );
  }
  if (query.isError) {
    return (
      <ErrorState
        title="Meeting couldn't load"
        description={extractApiErrorMessage(query.error, "Please try again.").message}
        onRetry={() => void query.refetch()}
      />
    );
  }
  if (!query.data) return <SkeletonRows rows={5} />;
  return (
    <MeetingDetails
      meeting={query.data}
      isAdmin={isAdmin}
      actions={actions?.(query.data)}
      backTo={backTo}
      backLabel={backLabel}
    />
  );
}
