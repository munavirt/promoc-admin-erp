import { useRef, useState } from "react";
import { keepPreviousData, useQuery, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import {
  getTasks, getTask, getDueTodayTasks, getMyTasks, getOverdueTasks, listTaskActivity, labelForTaskStatus, taskKey,
  createTask, updateTask, archiveTask, assignEmployee, updateTaskProgress, updateTaskStatus,
  getTaskComments, addTaskComment, getTaskAttachments, uploadTaskAttachment,
  type CreateTaskPayload, type UpdateTaskPayload, type TaskBackend,
} from "@/api/tasks.api";
import { createBoardMover, taskApiReason, type BoardFilters } from "../lib/board";

export { taskApiReason };
import { extractApiErrorMessage } from "@/infrastructure/apiClient";
import { toast } from "sonner";

/**
 * Query keys
 *   ["tasks"]                     all visible tasks (dashboard/reports); ["tasks","list",params]; ["tasks","stats"]; ["tasks","board",…]
 *   ["task", code] (+ "comments" / "attachments" / "activity") — code = public task ID (TK-2026-0001)
 *   ["me-tasks"]                  employee portal
 *   ["project", id, "work-items"] project detail Tasks tab
 *   ["dueToday"], ["overdueTasks"], ["myTasks"]
 */
export function invalidateTaskData(queryClient: QueryClient, taskId?: string | number) {
  queryClient.invalidateQueries({ queryKey: ["tasks"] });
  if (taskId !== undefined) queryClient.invalidateQueries({ queryKey: ["task", String(taskId)] });
  queryClient.invalidateQueries({ queryKey: ["me-tasks"] });
  queryClient.invalidateQueries({ queryKey: ["project"] });
  queryClient.invalidateQueries({ queryKey: ["dueToday"] });
  queryClient.invalidateQueries({ queryKey: ["overdueTasks"] });
  queryClient.invalidateQueries({ queryKey: ["myTasks"] });
}

export const useTasks = () =>
  useQuery({ queryKey: ["tasks"], queryFn: ({ signal }) => getTasks(signal) });

export const taskQueryKeys = {
  detail: (code: string) => ["task", code] as const,
  activity: (code: string, page: number) => ["task", code, "activity", page] as const,
};

/** Detail by public ID (or by numeric pk for old links — the page then redirects). */
export const useTask = (id?: string | number) =>
  useQuery({
    queryKey: taskQueryKeys.detail(String(id)),
    queryFn: ({ signal }) => getTask(id as string | number, signal),
    enabled: id !== undefined && id !== "",
  });

export const useDueTodayTasks = () => useQuery({ queryKey: ["dueToday"], queryFn: ({ signal }) => getDueTodayTasks(signal) });
export const useMyTasks = () => useQuery({ queryKey: ["myTasks"], queryFn: ({ signal }) => getMyTasks(signal) });
export const useOverdueTasks = () => useQuery({ queryKey: ["overdueTasks"], queryFn: ({ signal }) => getOverdueTasks(signal) });

/** Create/update leave error display (field errors) to the form. */
export const useCreateTask = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateTaskPayload) => createTask(data),
    onSuccess: (res) => {
      invalidateTaskData(queryClient, res.task?.id);
      // A new assigned task creates a notification for the assignee (backend signal).
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });
};

export const useUpdateTask = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string | number; data: UpdateTaskPayload }) => updateTask(id, data),
    onSuccess: (_d, v) => invalidateTaskData(queryClient, v.id),
  });
};

/** DELETE is a soft archive (status CANCELLED). */
export const useArchiveTask = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string | number) => archiveTask(id),
    onSuccess: (res, id) => {
      invalidateTaskData(queryClient, id);
      toast.success(res?.message || "Task archived.");
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "Failed to archive task.").message),
  });
};
export const useDeleteTask = useArchiveTask;

export const useAssignEmployee = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, assigned_to }: { id: string | number; assigned_to: string | number }) => assignEmployee(id, assigned_to),
    onSuccess: (_d, v) => invalidateTaskData(queryClient, v.id),
  });
};

export const useUpdateTaskProgress = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, progress }: { id: string | number; progress: number }) => updateTaskProgress(id, progress),
    onSuccess: (_d, v) => {
      invalidateTaskData(queryClient, v.id);
      toast.success("Progress updated.");
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "Failed to update progress.").message),
  });
};

/** PATCH /work-items/{id}/update_status/ — backend also stamps started_at / completed_at (and progress 100). */
export const useUpdateTaskStatus = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string | number; status: string }) => updateTaskStatus(id, status),
    onSuccess: (_d, v) => {
      invalidateTaskData(queryClient, v.id);
      toast.success(`Status changed to ${labelForTaskStatus(v.status)}.`);
    },
    onError: (err) => toast.error(taskApiReason(err, "Failed to update task status.")),
  });
};

export const useTaskActivity = (code: string, page = 1) =>
  useQuery({
    queryKey: taskQueryKeys.activity(code, page),
    queryFn: ({ signal }) => listTaskActivity(code, page, signal),
    placeholderData: keepPreviousData,
  });

/**
 * Board status moves (drag-and-drop and the card's "Move to" menu): optimistic, persisted through
 * PATCH update_status, rolled back with an error toast on failure. A task that is already being
 * moved ignores further drops until the request settles (see createBoardMover).
 */
export function useBoardMove(filters: BoardFilters) {
  const queryClient = useQueryClient();
  const [pendingIds, setPendingIds] = useState<ReadonlySet<string>>(new Set());
  const mover = useRef<ReturnType<typeof createBoardMover> | null>(null);
  mover.current ??= createBoardMover(queryClient, {
    notify: { success: (m) => toast.success(m), error: (m) => toast.error(m) },
    onPendingChange: setPendingIds,
    afterSettle: (task) => invalidateTaskData(queryClient, taskKey(task)),
  });
  const move = (task: TaskBackend, to: string) => mover.current!.move(task, to, filters);
  return { move, pendingIds };
}

export const useTaskComments = (id?: string | number) =>
  useQuery({
    queryKey: ["task", String(id), "comments"],
    queryFn: ({ signal }) => getTaskComments(id as string | number, signal),
    enabled: id !== undefined && id !== "",
  });

export const useAddTaskComment = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, comment }: { id: string | number; comment: string }) => addTaskComment(id, comment),
    onSuccess: (_d, v) => queryClient.invalidateQueries({ queryKey: ["task", String(v.id)] }),
  });
};

export const useTaskAttachments = (id?: string | number) =>
  useQuery({
    queryKey: ["task", String(id), "attachments"],
    queryFn: ({ signal }) => getTaskAttachments(id as string | number, signal),
    enabled: id !== undefined && id !== "",
  });

export const useUploadTaskAttachment = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, file, onProgress, signal }: { id: string | number; file: File; onProgress?: (f: number) => void; signal?: AbortSignal }) =>
      uploadTaskAttachment(id, file, { onProgress, signal }),
    onSuccess: (_d, v) => queryClient.invalidateQueries({ queryKey: ["task", String(v.id)] }),
  });
};
