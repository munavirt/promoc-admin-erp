import { useParams } from "react-router-dom";
import { MeetingDetailsView } from "@/features/meetings/components/meeting-details";

/** /meetings/:meetingId in the employee portal — read-only; opened from meeting notifications. */
export function EmployeeMeetingDetailPage() {
  const { meetingId = "" } = useParams();
  return (
    <div className="mx-auto w-full max-w-[1000px] p-4 sm:p-6 lg:p-8">
      <MeetingDetailsView meetingId={meetingId} isAdmin={false} backTo="/notifications" backLabel="Notifications" />
    </div>
  );
}
