/**
 * Data hooks for the Employee Profile tabs. All calls go through the shared API client.
 * Query keys live under the module's own prefix ("meetings", "tasks") so the existing
 * invalidations in those modules also refresh the profile.
 */
import { useEffect, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { getEmployeeBannerBlob, listEmployeeActivity, listEmployeeProjects } from "@/api/employees.api";
import { listTasks } from "@/api/tasks.api";
import { listMeetings, localTodayISO } from "@/api/meetings.api";

export type MeetingPeriod = "upcoming" | "past";

export const employeeQueryKeys = {
  projects: (code: string, page: number) => ["employee", code, "projects", page] as const,
  activity: (code: string, page: number) => ["employee", code, "activity", page] as const,
  work: (employeePk: number | string, page: number) => ["tasks", "employee", String(employeePk), page] as const,
  meetings: (employeePk: number | string, period: MeetingPeriod, page: number, today: string) =>
    ["meetings", "employee", String(employeePk), period, page, today] as const,
  banner: (bannerUrl: string) => ["employee-banner", bannerUrl] as const,
};

export function useEmployeeProjects(code: string, page = 1) {
  return useQuery({
    queryKey: employeeQueryKeys.projects(code, page),
    queryFn: ({ signal }) => listEmployeeProjects(code, page, signal),
    placeholderData: keepPreviousData,
  });
}

/** Existing work-items API, filtered by assignee (Employee pk). Cancelled items are excluded by the API. */
export function useEmployeeWork(employeePk: number | string, page = 1) {
  return useQuery({
    queryKey: employeeQueryKeys.work(employeePk, page),
    queryFn: ({ signal }) => listTasks({ assigned_to: employeePk, page, ordering: "due_date" }, signal),
    placeholderData: keepPreviousData,
  });
}

/** Meetings this employee attends (meetings without attendees never match). */
export function useEmployeeMeetings(employeePk: number | string, period: MeetingPeriod, page = 1) {
  const today = localTodayISO();
  return useQuery({
    queryKey: employeeQueryKeys.meetings(employeePk, period, page, today),
    queryFn: ({ signal }) =>
      listMeetings(
        {
          employee: employeePk,
          when: period,
          today,
          ordering: period === "upcoming" ? "date,start_time" : "-date,-start_time",
          page,
        },
        signal,
      ),
    placeholderData: keepPreviousData,
  });
}

export function useEmployeeActivity(code: string, page = 1) {
  return useQuery({
    queryKey: employeeQueryKeys.activity(code, page),
    queryFn: ({ signal }) => listEmployeeActivity(code, page, signal),
    placeholderData: keepPreviousData,
  });
}

/**
 * Loads the private banner (Bearer-authenticated) and exposes it as an object URL.
 * Returns null while loading, on error, or when there is no banner — callers then show
 * the gradient fallback.
 */
export function useEmployeeBannerSrc(bannerUrl: string | null | undefined): { src: string | null; failed: boolean } {
  const query = useQuery({
    queryKey: employeeQueryKeys.banner(bannerUrl || ""),
    queryFn: ({ signal }) => getEmployeeBannerBlob(bannerUrl as string, signal),
    enabled: Boolean(bannerUrl),
    staleTime: Infinity, // the URL is versioned per file (?v=)
    retry: 1,
  });
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (!bannerUrl || !query.data) {
      setSrc(null);
      return;
    }
    const url = URL.createObjectURL(query.data);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [bannerUrl, query.data]);
  return { src, failed: query.isError };
}
