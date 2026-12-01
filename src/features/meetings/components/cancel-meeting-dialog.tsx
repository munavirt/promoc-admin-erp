import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Textarea } from "@/components/ui/textarea";
import { cancelMeeting, type MeetingBackend } from "@/api/meetings.api";
import { extractApiErrorMessage } from "@/infrastructure/apiClient";
import { refreshAfterMeetingChange } from "../lib/meeting-form";
import { meetingDetailKey } from "./meeting-details";

export const CANCEL_REASON_MAX = 500;

interface CancelMeetingDialogProps {
  /** The meeting to cancel; null closes the dialog. */
  meeting: MeetingBackend | null;
  onClose: () => void;
  onCancelled?: (meeting: MeetingBackend) => void;
}

/**
 * "Cancel meeting" confirmation (admins). The meeting is kept and becomes read-only; attendees
 * get an in-app and browser notification. Optional reason (shown to attendees).
 */
export function CancelMeetingDialog({ meeting, onClose, onCancelled }: CancelMeetingDialogProps) {
  const queryClient = useQueryClient();
  const [reason, setReason] = useState("");
  useEffect(() => setReason(""), [meeting?.id]);

  const mutation = useMutation({
    mutationFn: (m: MeetingBackend) => cancelMeeting(m.id, reason),
    onSuccess: (updated) => {
      queryClient.setQueryData(meetingDetailKey(String(updated.id)), updated);
      refreshAfterMeetingChange(queryClient);
      toast.success("Meeting cancelled", { description: `${updated.title} · attendees have been notified` });
      onClose();
      onCancelled?.(updated);
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "Could not cancel the meeting.").message),
  });

  const attendees = meeting?.attendee_count ?? 0;
  return (
    <ConfirmDialog
      open={meeting !== null}
      title="Cancel this meeting?"
      description={
        meeting ? (
          <>
            <p>
              “{meeting.title}” will be marked as cancelled and kept for reference. It can't be edited afterwards.
            </p>
            <p className="font-medium text-foreground">
              {attendees === 0
                ? "It has no attendees, so nobody will be notified."
                : `${attendees === 1 ? "The attendee" : `All ${attendees} attendees`} will be notified in PromoCraft and in their browser.`}
            </p>
            <label className="block pt-1 text-[12.5px] font-semibold text-foreground" htmlFor="cancel-meeting-reason">
              Reason <span className="font-normal text-muted-foreground">(optional, shared with attendees)</span>
            </label>
            <Textarea
              id="cancel-meeting-reason"
              value={reason}
              maxLength={CANCEL_REASON_MAX}
              rows={3}
              placeholder="e.g. Client asked to postpone"
              disabled={mutation.isPending}
              onChange={(e) => setReason(e.target.value)}
            />
          </>
        ) : null
      }
      confirmLabel="Cancel meeting"
      pendingLabel="Cancelling…"
      pending={mutation.isPending}
      onConfirm={() => meeting && mutation.mutate(meeting)}
      onCancel={onClose}
    />
  );
}
