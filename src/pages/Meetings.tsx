import { useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { AppLayout } from "@/components/layout/app-layout";
import { PageHeader } from "@/components/shared/page-header";
import { Surface } from "@/components/shared/section";
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorState, SkeletonRows } from "@/components/shared/states";
import { CalendarIllustration } from "@/components/shared/illustrations";
import { SegmentedControl } from "@/components/shared/segmented-control";
import { FinancePagination } from "@/modules/finance/components/finance-pagination";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useStore } from "@/store";
import {
  getMeetingSummary,
  listMeetings,
  localTodayISO,
  MEETING_TYPE_LABELS,
  MEETING_TYPES,
  type MeetingBackend,
  type MeetingListParams,
  type MeetingType,
} from "@/api/meetings.api";
import { extractApiErrorMessage } from "@/infrastructure/apiClient";
import { MeetingItem, MEETING_TYPE_STYLE } from "@/features/meetings/components/meeting-item";
import { MeetingFormDialog } from "@/features/meetings/components/meeting-form-dialog";
import { CancelMeetingDialog } from "@/features/meetings/components/cancel-meeting-dialog";

type TypeFilter = "all" | MeetingType;
type When = "upcoming" | "past" | "cancelled";

const PAGE_SIZE = 10; // backend PageNumberPagination PAGE_SIZE

/**
 * Backend filter for the period. Meeting dates are local wall-clock dates, so the browser's
 * "today" is sent along. Upcoming = today onwards (soonest first); past = before today (most
 * recent first); both list scheduled meetings only. Cancelled = every cancelled meeting, newest
 * date first. A meeting earlier today still counts as upcoming / in progress.
 */
export function periodParams(when: When, today: string): MeetingListParams {
  if (when === "cancelled") return { status: "CANCELLED", ordering: "-date,-start_time" };
  return when === "upcoming"
    ? { when, today, ordering: "date,start_time" }
    : { when, today, ordering: "-date,-start_time" };
}

const EMPTY_TITLE: Record<When, string> = {
  upcoming: "No upcoming meetings",
  past: "No past meetings",
  cancelled: "No cancelled meetings",
};
const COUNT_LABEL: Record<When, string> = {
  upcoming: "upcoming meetings",
  past: "past meetings",
  cancelled: "cancelled meetings",
};

export default function MeetingsPage() {
  const isAdmin = (useStore((s) => s.currentUser?.role) || "").toUpperCase() === "ADMIN";
  const [open, setOpen] = useState(false);
  /** Meeting being edited; null = the dialog schedules a new meeting. */
  const [editing, setEditing] = useState<MeetingBackend | null>(null);
  const [filter, setFilter] = useState<TypeFilter>("all");
  const [when, setWhen] = useState<When>("upcoming");
  const [page, setPage] = useState(1);
  const [pendingCancel, setPendingCancel] = useState<MeetingBackend | null>(null);

  const today = localTodayISO();
  const period = useMemo(() => periodParams(when, today), [when, today]);

  const listQuery = useQuery({
    queryKey: ["meetings", "list", { when, filter, page, today }],
    queryFn: ({ signal }) =>
      listMeetings({ ...period, meeting_type: filter === "all" ? "" : filter, page }, signal),
    placeholderData: keepPreviousData,
  });
  const summaryQuery = useQuery({
    queryKey: ["meetings", "summary", { when, today }],
    queryFn: ({ signal }) => {
      const { ordering: _ordering, ...range } = period;
      return getMeetingSummary(range, signal);
    },
  });

  const counts = summaryQuery.data?.by_type;
  const total = summaryQuery.data?.total;
  const rows = listQuery.data?.results ?? [];
  const now = new Date();

  const changeFilter = (f: TypeFilter) => { setFilter(f); setPage(1); };
  const changeWhen = (w: When) => { setWhen(w); setPage(1); };
  const openSchedule = () => { setEditing(null); setOpen(true); };
  const openEdit = (m: MeetingBackend) => { setEditing(m); setOpen(true); };

  return (
    <AppLayout>
      <PageHeader eyebrow="Workspace" title="Meetings" description="Client calls, reviews and internal syncs — shared with your team.">
        {isAdmin && (
          <Button size="sm" className="gap-1.5" onClick={openSchedule}>
            <Plus className="h-4 w-4" /> Schedule meeting
          </Button>
        )}
      </PageHeader>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <Surface className="p-4 sm:p-5">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <SegmentedControl<TypeFilter>
              aria-label="Meeting type"
              value={filter}
              onChange={changeFilter}
              options={[
                { value: "all", label: "All", count: total },
                ...MEETING_TYPES.map((t) => ({ value: t, label: MEETING_TYPE_LABELS[t], count: counts?.[t] })),
              ]}
            />
            <SegmentedControl<When>
              aria-label="Period"
              value={when}
              onChange={changeWhen}
              options={[
                { value: "upcoming", label: "Upcoming" },
                { value: "past", label: "Past" },
                { value: "cancelled", label: "Cancelled" },
              ]}
            />
          </div>

          {listQuery.isLoading ? (
            <SkeletonRows rows={4} />
          ) : listQuery.isError ? (
            <ErrorState
              title="Meetings couldn't load"
              description={extractApiErrorMessage(listQuery.error, "Please try again.").message}
              onRetry={() => void listQuery.refetch()}
            />
          ) : rows.length === 0 ? (
            <EmptyState
              compact
              illustration={<CalendarIllustration className="h-24 w-[120px]" />}
              title={EMPTY_TITLE[when]}
              description={
                filter === "all"
                  ? when === "upcoming"
                    ? "Schedule a client call, review or internal sync."
                    : when === "past" ? "Meetings that have taken place will appear here." : "Cancelled meetings are kept here for reference."
                  : `No ${MEETING_TYPE_LABELS[filter].toLowerCase()} meetings in this period.`
              }
              action={
                isAdmin && when === "upcoming" ? (
                  <Button size="sm" onClick={openSchedule} className="gap-1.5">
                    <Plus className="h-3.5 w-3.5" /> Schedule meeting
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <>
              <ul className={cn("space-y-2 transition-opacity", listQuery.isPlaceholderData && "opacity-60")}>
                {rows.map((m) => (
                  <MeetingItem
                    key={m.id}
                    meeting={m}
                    now={now}
                    onEdit={isAdmin ? openEdit : undefined}
                    onCancel={isAdmin ? setPendingCancel : undefined}
                  />
                ))}
              </ul>
              <FinancePagination
                className="mt-4"
                page={page}
                pageSize={PAGE_SIZE}
                totalItems={listQuery.data?.count ?? 0}
                onPageChange={setPage}
              />
            </>
          )}
        </Surface>

        <Surface className="self-start p-5 text-center">
          <CalendarIllustration className="mx-auto h-24 w-[120px]" />
          <div className="figure mt-2 text-[34px] leading-none font-extrabold">
            {summaryQuery.isLoading ? "–" : total ?? "–"}
          </div>
          <div className="mt-1 text-[13px] font-semibold text-muted-foreground">
            {COUNT_LABEL[when]}
          </div>
          {summaryQuery.isError && (
            <p className="mt-2 text-[12px] text-negative">Counts unavailable.</p>
          )}
          <div className="mt-4 grid grid-cols-3 gap-2">
            {MEETING_TYPES.map((t) => (
              <div key={t} className={cn("rounded-[14px] px-2 py-2", MEETING_TYPE_STYLE[t].chip)}>
                <div className="figure text-[16px] font-extrabold">{counts?.[t] ?? "–"}</div>
                <div className="text-[11px] font-bold">{MEETING_TYPE_LABELS[t]}</div>
              </div>
            ))}
          </div>
        </Surface>
      </div>

      {isAdmin && <MeetingFormDialog open={open} onOpenChange={setOpen} meeting={editing} />}

      {isAdmin && <CancelMeetingDialog meeting={pendingCancel} onClose={() => setPendingCancel(null)} />}
    </AppLayout>
  );
}
