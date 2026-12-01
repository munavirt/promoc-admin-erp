import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { checkTodayMeetingReminders, localTodayISO } from "@/api/meetings.api";
import { useStore } from "@/store";

/** A tab left open is re-checked at most this often (and whenever the local date changes). */
export const MEETING_DAY_RECHECK_MS = 15 * 60_000;

/**
 * Whether to ask the backend for today's meeting notifications again. The backend call is
 * idempotent (one meeting-day notification per meeting and attendee), so this only limits traffic.
 */
export function shouldCheckMeetingDay(last: { at: number; day: string } | null, now: Date = new Date()): boolean {
  if (!last) return true;
  if (last.day !== localTodayISO(now)) return true;
  return now.getTime() - last.at >= MEETING_DAY_RECHECK_MS;
}

/**
 * Opening PromoCraft on a meeting day: POST /meetings/reminders/today/ surfaces an in-app
 * notification for each of today's meetings that hasn't ended (and delivers any reminder that
 * is already due). Runs on sign-in/load, then again when the tab regains focus after a while.
 */
export function MeetingDayBridge() {
  const queryClient = useQueryClient();
  const userId = useStore((s) => s.currentUser?.id);
  const last = useRef<{ at: number; day: string; user: string } | null>(null);

  useEffect(() => {
    if (!userId) return;
    const user = String(userId);
    const check = () => {
      const now = new Date();
      const prev = last.current && last.current.user === user ? last.current : null;
      if (!shouldCheckMeetingDay(prev, now)) return;
      last.current = { at: now.getTime(), day: localTodayISO(now), user };
      void checkTodayMeetingReminders()
        .then((res) => {
          if (res?.notifications_created) void queryClient.invalidateQueries({ queryKey: ["notifications"] });
        })
        .catch(() => undefined);
    };
    check();
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [userId, queryClient]);

  return null;
}
