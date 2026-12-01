import { useState } from "react";
import { CalendarDays } from "lucide-react";
import { SegmentedControl } from "@/components/shared/segmented-control";
import { MeetingItem } from "@/features/meetings/components/meeting-item";
import { cn } from "@/lib/utils";
import { useEmployeeMeetings, type MeetingPeriod } from "./use-employee-profile-data";
import { ProfilePanel, TabEmpty, TabError, TabLoading, TabPager } from "./profile-tab-states";

/**
 * Meetings tab — GET /api/meetings/?employee=<pk>: only meetings this employee attends.
 * Times are the agency's local wall-clock values, shown exactly as on the Meetings page.
 */
export function EmployeeMeetingsTab({ employeePk, employeeName }: { employeePk: number | string; employeeName: string }) {
  const [period, setPeriod] = useState<MeetingPeriod>("upcoming");
  const [page, setPage] = useState(1);
  const query = useEmployeeMeetings(employeePk, period, page);
  const rows = query.data?.results ?? [];
  const now = new Date();

  return (
    <ProfilePanel
      title="Meetings"
      description={`Meetings ${employeeName} is attending`}
      action={
        <SegmentedControl<MeetingPeriod>
          aria-label="Meeting period"
          value={period}
          onChange={(p) => { setPeriod(p); setPage(1); }}
          options={[
            { value: "upcoming", label: "Upcoming" },
            { value: "past", label: "Past" },
          ]}
        />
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
          description={`${employeeName} isn't an attendee of any ${period} meeting. Add attendees when scheduling on the Meetings page.`}
        />
      ) : (
        <>
          <ul className={cn("space-y-2", query.isPlaceholderData && "opacity-60")}>
            {rows.map((m) => (
              <MeetingItem key={m.id} meeting={m} now={now} showAttendees={false} />
            ))}
          </ul>
          <TabPager page={page} count={query.data?.count ?? 0} onPageChange={setPage} />
        </>
      )}
    </ProfilePanel>
  );
}
