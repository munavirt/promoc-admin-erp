import { useState } from "react";
import { useParams } from "react-router-dom";
import { CalendarX2, Pencil } from "lucide-react";
import { AppLayout } from "@/components/layout/app-layout";
import { Button } from "@/components/ui/button";
import { useStore } from "@/store";
import type { MeetingBackend } from "@/api/meetings.api";
import { MeetingDetailsView } from "@/features/meetings/components/meeting-details";
import { MeetingFormDialog } from "@/features/meetings/components/meeting-form-dialog";
import { CancelMeetingDialog } from "@/features/meetings/components/cancel-meeting-dialog";

/**
 * /meetings/:meetingId — meeting details (target of meeting notifications). Admins can edit or
 * cancel a scheduled meeting; a cancelled one stays here read-only.
 */
export default function MeetingDetailPage() {
  const { meetingId = "" } = useParams();
  const isAdmin = (useStore((s) => s.currentUser?.role) || "").toUpperCase() === "ADMIN";
  const [editing, setEditing] = useState<MeetingBackend | null>(null);
  const [pendingCancel, setPendingCancel] = useState<MeetingBackend | null>(null);

  return (
    <AppLayout>
      <MeetingDetailsView
        meetingId={meetingId}
        isAdmin={isAdmin}
        backTo="/meetings"
        backLabel="All meetings"
        actions={
          isAdmin
            ? (m) => (
                <>
                  <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setEditing(m)}>
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </Button>
                  <Button size="sm" variant="outline" className="gap-1.5 text-negative hover:text-negative" onClick={() => setPendingCancel(m)}>
                    <CalendarX2 className="h-3.5 w-3.5" /> Cancel meeting
                  </Button>
                </>
              )
            : undefined
        }
      />

      {isAdmin && (
        <MeetingFormDialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)} meeting={editing} />
      )}
      {isAdmin && <CancelMeetingDialog meeting={pendingCancel} onClose={() => setPendingCancel(null)} />}
    </AppLayout>
  );
}
