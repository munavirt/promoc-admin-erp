import { useState } from "react";
import { CalendarDays, CalendarPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/shared/segmented-control";
import { cn } from "@/lib/utils";
import type { MeetingBackend } from "@/api/meetings.api";
import { MeetingItem } from "@/features/meetings/components/meeting-item";
import { MeetingFormDialog } from "@/features/meetings/components/meeting-form-dialog";
import { CancelMeetingDialog } from "@/features/meetings/components/cancel-meeting-dialog";
import { ProfilePanel, TabEmpty, TabError, TabLoading, TabPager } from "@/features/employees/components/profile/profile-tab-states";
import { useClientMeetings, type ClientMeetingPeriod } from "./use-client-profile-data";

/**
 * Meetings tab — GET /api/meetings/?client=<pk>: meetings linked to the client directly or
 * through one of its projects. Schedule / edit / cancel use the existing Meetings API.
 */
export function ClientMeetingsTab({ code, client, canSchedule }: {
  code: string;
  client: { id: number | string; company_name: string };
  canSchedule: boolean;
}) {
  const [period, setPeriod] = useState<ClientMeetingPeriod>("upcoming");
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState<{ open: boolean; meeting: MeetingBackend | null }>({ open: false, meeting: null });
  const [toCancel, setToCancel] = useState<MeetingBackend | null>(null);
  const query = useClientMeetings(code, client.id, period, page);
  const rows = query.data?.results ?? [];
  const now = new Date();

  return (
    <ProfilePanel
      title="Meetings"
      description={`Meetings with ${client.company_name} or about its projects`}
      action={
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedControl<ClientMeetingPeriod>
            aria-label="Meeting period"
            value={period}
            onChange={(p) => { setPeriod(p); setPage(1); }}
            options={[
              { value: "upcoming", label: "Upcoming" },
              { value: "past", label: "Past" },
            ]}
          />
          {canSchedule && (
            <Button size="sm" className="h-9 gap-1.5 rounded-xl text-[13px]" onClick={() => setDialog({ open: true, meeting: null })}>
              <CalendarPlus className="h-3.5 w-3.5" /> Schedule
            </Button>
          )}
        </div>
      }
    >
      {query.isLoading ? (
        <TabLoading label="meetings" />
      ) : query.isError ? (
        <TabError what="Meetings" error={query.error} onRetry={() => void query.refetch()} />
      ) : rows.length === 0 ? (
        <TabEmpty
          icon={<CalendarDays className="h-5 w-5" />}
          title={period === "upcoming" ? "No upcoming meetings" : "No past meetings"}
          description={
            canSchedule && period === "upcoming"
              ? `Schedule a meeting with ${client.company_name}. Attendees and a project are optional.`
              : `No ${period} meetings are linked to ${client.company_name}.`
          }
        />
      ) : (
        <>
          <ul className={cn("space-y-2", query.isPlaceholderData && "opacity-60")}>
            {rows.map((m) => (
              <MeetingItem
                key={m.id}
                meeting={m}
                now={now}
                showClient={false}
                onEdit={(meeting) => setDialog({ open: true, meeting })}
                onCancel={setToCancel}
              />
            ))}
          </ul>
          <TabPager page={page} count={query.data?.count ?? 0} onPageChange={setPage} />
        </>
      )}

      <MeetingFormDialog
        open={dialog.open}
        onOpenChange={(open) => setDialog((d) => ({ ...d, open }))}
        meeting={dialog.meeting}
        defaultClient={client}
      />
      <CancelMeetingDialog meeting={toCancel} onClose={() => setToCancel(null)} />
    </ProfilePanel>
  );
}
