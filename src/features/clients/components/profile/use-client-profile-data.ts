import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { listClientActivity, listClientNotes } from "@/api/clients.api";
import { getClientProjects } from "@/api/projects.api";
import { listMeetings, localTodayISO } from "@/api/meetings.api";

export type ClientMeetingPeriod = "upcoming" | "past";

/**
 * Every key starts with ["client", <client code>], so invalidating ["client"] (after a
 * client, note or meeting change) refreshes the header counts and every tab.
 */
export const clientQueryKeys = {
  detail: (code: string) => ["client", code] as const,
  projects: (code: string) => ["client", code, "projects"] as const,
  meetings: (code: string, period: ClientMeetingPeriod, page: number) => ["client", code, "meetings", period, page] as const,
  notes: (code: string, page: number) => ["client", code, "notes", page] as const,
  activity: (code: string, page: number) => ["client", code, "activity", page] as const,
};

/** GET /api/projects/?client=<pk> (all pages; archived projects are never listed). */
export function useClientProjects(code: string, clientPk: number | string) {
  return useQuery({
    queryKey: clientQueryKeys.projects(code),
    queryFn: ({ signal }) => getClientProjects({ id: clientPk }, signal),
  });
}

/** GET /api/meetings/?client=<pk>&when=… — meetings linked to the client or its projects. */
export function useClientMeetings(code: string, clientPk: number | string, period: ClientMeetingPeriod, page = 1) {
  return useQuery({
    queryKey: clientQueryKeys.meetings(code, period, page),
    queryFn: ({ signal }) =>
      listMeetings(
        {
          client: clientPk,
          when: period,
          today: localTodayISO(),
          page,
          ordering: period === "upcoming" ? "date,start_time" : "-date,-start_time",
        },
        signal,
      ),
    placeholderData: keepPreviousData,
  });
}

export function useClientNotes(code: string, page = 1) {
  return useQuery({
    queryKey: clientQueryKeys.notes(code, page),
    queryFn: ({ signal }) => listClientNotes(code, page, signal),
    placeholderData: keepPreviousData,
  });
}

export function useClientActivity(code: string, page = 1) {
  return useQuery({
    queryKey: clientQueryKeys.activity(code, page),
    queryFn: ({ signal }) => listClientActivity(code, page, signal),
    placeholderData: keepPreviousData,
  });
}
