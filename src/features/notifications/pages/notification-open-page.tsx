import { useEffect, useRef } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Loader2 } from "lucide-react";
import { getNotification, markAsRead, notificationTarget, type NotificationBackend } from "@/api/notifications.api";
import { extractApiErrorMessage } from "@/infrastructure/apiClient";
import { Button } from "@/components/ui/button";
import { useStore } from "@/store";

/** Where a resolved notification should land; the notifications list when it has no target. */
export function notificationDestination(n: NotificationBackend, role?: string | null): string {
  return notificationTarget(n, role) ?? "/notifications";
}

/**
 * /notifications/:id/open — target of a clicked browser push.
 * Behind the protected route, so a signed-out user logs in first and returns here.
 * Loads the notification with the user's session (the backend hides finance notifications from
 * users without Finance access), marks it read and replaces itself with the target page.
 */
export function NotificationOpenPage() {
  const { notificationId = "" } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const role = useStore((s) => s.currentUser?.role);
  const done = useRef(false);
  const validId = /^\d+$/.test(notificationId);

  const query = useQuery({
    queryKey: ["notifications", "detail", notificationId],
    queryFn: ({ signal }) => getNotification(notificationId, signal),
    enabled: validId,
  });

  useEffect(() => {
    const n = query.data;
    if (!n || done.current) return;
    done.current = true;
    if (!n.is_read) {
      void markAsRead(n.id)
        .catch(() => undefined)
        .finally(() => void queryClient.invalidateQueries({ queryKey: ["notifications"] }));
    }
    navigate(notificationDestination(n, role), { replace: true });
  }, [query.data, navigate, queryClient, role]);

  if (validId && !query.isError) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center gap-2 text-[13px] font-medium text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin text-primary" /> Opening notification…
      </div>
    );
  }

  const status = (query.error as { status?: number | null } | null)?.status;
  const message =
    !validId || status === 404
      ? "This notification isn't available for your account."
      : extractApiErrorMessage(query.error, "Could not open this notification.").message;

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 p-6 text-center">
      <AlertCircle className="h-6 w-6 text-red-500" />
      <p className="max-w-sm text-[13px] text-muted-foreground">{message}</p>
      <div className="flex gap-2">
        {validId && status !== 404 && (
          <Button size="sm" variant="outline" onClick={() => void query.refetch()}>
            Retry
          </Button>
        )}
        <Button size="sm" asChild>
          <Link to="/notifications">View notifications</Link>
        </Button>
      </div>
    </div>
  );
}
