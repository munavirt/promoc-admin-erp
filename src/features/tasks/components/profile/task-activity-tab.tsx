import { useState } from "react";
import { History } from "lucide-react";
import { cn } from "@/lib/utils";
import { ProfilePanel, TabEmpty, TabError, TabLoading, TabPager } from "@/features/employees/components/profile/profile-tab-states";
import { TimelineItem } from "@/features/projects/components/profile/project-activity-tab";
import { useTaskActivity } from "../../hooks/use-tasks";

/**
 * Activity tab — GET /api/work-items/<code>/activity/: this task's rows of the project activity
 * log (written by the backend), newest first. Same timeline item as the Project Details Activity tab.
 */
export function TaskActivityTab({ code, title }: { code: string; title: string }) {
  const [page, setPage] = useState(1);
  const query = useTaskActivity(code, page);
  const rows = query.data?.results ?? [];

  return (
    <ProfilePanel title="Activity" description="Status changes, edits and completion of this task">
      {query.isLoading ? (
        <TabLoading label="activity" />
      ) : query.isError ? (
        <TabError what="Activity" error={query.error} onRetry={() => void query.refetch()} />
      ) : rows.length === 0 ? (
        <TabEmpty icon={<History className="h-5 w-5" />} title="No activity yet" description={`Nothing has been recorded for “${title}” yet.`} />
      ) : (
        <>
          <ol className={cn("pt-1", query.isPlaceholderData && "opacity-60")}>
            {rows.map((e, i) => (
              // Every row is about this task, so its own link is omitted.
              <TimelineItem key={e.id} event={e} last={i === rows.length - 1} linkTargets={false} />
            ))}
          </ol>
          <TabPager page={page} count={query.data?.count ?? 0} onPageChange={setPage} />
        </>
      )}
    </ProfilePanel>
  );
}
