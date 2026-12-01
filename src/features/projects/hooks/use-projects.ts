import { keepPreviousData, useQuery, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import {
  getProjects, getProject, createProject, updateProject, archiveProject, restoreProject,
  getProjectMembers, assignMember, removeMember, getProjectWorkItems, listProjectActivity,
  type CreateProjectPayload, type UpdateProjectPayload, type AssignMemberPayload,
} from "@/api/projects.api";
import { extractApiErrorMessage } from "@/infrastructure/apiClient";
import { toast } from "sonner";

/**
 * Query keys
 *   ["projects"]                    every visible project (dashboard, reports, pickers)
 *   ["projects", "list", params]    one server page
 *   ["projects", "stats"]           summary counts
 *   ["project", code]               detail (code = public project ID, PR-2026-0001)
 *   ["project", code, "members"] / ["project", code, "work-items"] / ["project", code, "activity", page]
 * Project changes also affect client data: ["client", id, "projects"] and ["clients", "stats"] (Projects Running),
 * and employee profiles (["employee", …] project and activity tabs).
 */
export const projectQueryKeys = {
  detail: (code: string) => ["project", code] as const,
  members: (code: string) => ["project", code, "members"] as const,
  workItems: (code: string) => ["project", code, "work-items"] as const,
  activity: (code: string, page: number) => ["project", code, "activity", page] as const,
};

export function invalidateProjectData(queryClient: QueryClient, code?: string | number) {
  queryClient.invalidateQueries({ queryKey: ["projects"] });
  if (code !== undefined) queryClient.invalidateQueries({ queryKey: ["project", String(code)] });
  queryClient.invalidateQueries({ queryKey: ["client"] });
  queryClient.invalidateQueries({ queryKey: ["clients", "stats"] });
  queryClient.invalidateQueries({ queryKey: ["employee"] });
}

export const useProjects = () => {
  return useQuery({
    queryKey: ["projects"],
    queryFn: ({ signal }) => getProjects(signal),
  });
};

/** Detail by public ID (or by numeric pk for old links — the page then redirects). */
export const useProject = (code?: string | number) => {
  return useQuery({
    queryKey: projectQueryKeys.detail(String(code)),
    queryFn: ({ signal }) => getProject(code as string | number, signal),
    enabled: code !== undefined && code !== "",
  });
};

/** Create/update mutations leave error display (field errors) to the form. */
export const useCreateProject = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateProjectPayload) => createProject(data),
    onSuccess: (project) => invalidateProjectData(queryClient, project?.project_code),
  });
};

export const useUpdateProject = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateProjectPayload }) => updateProject(id, data),
    onSuccess: (_data, variables) => invalidateProjectData(queryClient, variables.id),
  });
};

/** DELETE is a soft archive (status CANCELLED) on the backend. */
export const useArchiveProject = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (code: string) => archiveProject(code),
    onSuccess: (res, id) => {
      invalidateProjectData(queryClient, id);
      toast.success(res?.message || "Project archived successfully.");
    },
    onError: (err) => {
      toast.error(extractApiErrorMessage(err, "Failed to archive project.").message);
    },
  });
};
/** Legacy name. */
export const useDeleteProject = useArchiveProject;

export const useRestoreProject = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (code: string) => restoreProject(code),
    onSuccess: (_res, code) => {
      invalidateProjectData(queryClient, code);
      toast.success("Project restored.");
    },
    onError: (err) => {
      toast.error(extractApiErrorMessage(err, "Failed to restore project.").message);
    },
  });
};

export const useProjectMembers = (code?: string) => {
  return useQuery({
    queryKey: projectQueryKeys.members(String(code)),
    queryFn: ({ signal }) => getProjectMembers(code as string, signal),
    enabled: !!code,
  });
};

export const useProjectWorkItems = (code?: string) => {
  return useQuery({
    queryKey: projectQueryKeys.workItems(String(code)),
    queryFn: ({ signal }) => getProjectWorkItems(code as string, signal),
    enabled: !!code,
  });
};

export const useProjectActivity = (code: string, page = 1) => {
  return useQuery({
    queryKey: projectQueryKeys.activity(code, page),
    queryFn: ({ signal }) => listProjectActivity(code, page, signal),
    placeholderData: keepPreviousData,
  });
};

/** Callers decide on toasts so batch assignment can report partial failure accurately. */
export const useAssignMember = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ projectId, data }: { projectId: string; data: AssignMemberPayload }) =>
      assignMember(projectId, data),
    onSettled: (_d, _e, variables) => invalidateProjectData(queryClient, variables.projectId),
  });
};

export const useRemoveMember = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ projectId, memberId }: { projectId: string; memberId: string | number }) =>
      removeMember(projectId, memberId),
    onSuccess: (_res, variables) => {
      invalidateProjectData(queryClient, variables.projectId);
      toast.success("Member removed from the project.");
    },
    onError: (err) => {
      toast.error(extractApiErrorMessage(err, "Failed to remove member.").message);
    },
  });
};
