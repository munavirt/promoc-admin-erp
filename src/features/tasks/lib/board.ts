/**
 * Task board (kanban) status moves — shared by drag-and-drop and the card's "Move to" menu.
 *
 * Each column is its own server query: ["tasks", "board", <status>, <filters>] → first page + exact
 * count of GET /api/work-items/?status=<status>&<filters>. A move:
 *   1. checks the move locally (same rules as the backend),
 *   2. moves the card between the two cached column pages and adjusts both counts (optimistic),
 *   3. PATCHes /api/work-items/<code>/update_status/,
 *   4. on failure restores both columns exactly as they were and rethrows.
 * The caller then invalidates task data so counts, stats and sort order come from the server.
 */
import type { QueryClient } from "@tanstack/react-query";
import { extractApiErrorMessage, type Paginated } from "@/infrastructure/apiClient";
import { labelForTaskStatus, taskKey, updateTaskStatus, type TaskBackend, type TaskListParams } from "@/api/tasks.api";

export const BOARD_COLUMNS = ["TODO", "IN_PROGRESS", "IN_REVIEW", "COMPLETED", "BLOCKED"] as const;
export type BoardColumn = (typeof BOARD_COLUMNS)[number];

export const isBoardColumn = (s: string | null | undefined): s is BoardColumn =>
  !!s && (BOARD_COLUMNS as readonly string[]).includes(s);

export type BoardFilters = Omit<TaskListParams, "page" | "status">;

export const boardQueryKey = (status: string, filters: BoardFilters) => ["tasks", "board", status, filters] as const;

/** Why a move is not allowed (mirrors work_item transition_error), or null. Same column → "same". */
export function moveBlockReason(task: Pick<TaskBackend, "status">, target: string): "same" | string | null {
  if (task.status === target) return "same";
  if (task.status === "CANCELLED") return "This task is archived. Archived tasks cannot change status.";
  if (!isBoardColumn(target)) return "Tasks can only be moved between board columns.";
  return null;
}

type Page = Paginated<TaskBackend>;

export function removeFromPage(page: Page | undefined, task: Pick<TaskBackend, "id">): Page | undefined {
  if (!page) return page;
  const results = page.results.filter((t) => String(t.id) !== String(task.id));
  const removed = page.results.length - results.length;
  return { ...page, results, count: Math.max(0, page.count - (removed || 1)) };
}

export function addToPage(page: Page | undefined, task: TaskBackend): Page | undefined {
  if (!page) return page;
  const results = [task, ...page.results.filter((t) => String(t.id) !== String(task.id))];
  return { ...page, results, count: page.count + 1 };
}

/** What the card looks like right after the move, before the server answers. */
export function optimisticTask(task: TaskBackend, target: string): TaskBackend {
  return { ...task, status: target, progress: target === "COMPLETED" ? 100 : task.progress };
}

export interface BoardMove {
  task: TaskBackend;
  to: string;
  filters: BoardFilters;
}

/**
 * Apply a move optimistically and persist it. Resolves with the server's task; on error both
 * columns are restored and the error is rethrown.
 */
export async function moveTaskOnBoard(
  qc: QueryClient,
  { task, to, filters }: BoardMove,
  send: (code: string, status: string) => Promise<TaskBackend> = updateTaskStatus,
): Promise<TaskBackend> {
  const from = String(task.status);
  const blocked = moveBlockReason(task, to);
  if (blocked === "same") return task;
  if (blocked) throw new Error(blocked);

  const fromKey = boardQueryKey(from, filters);
  const toKey = boardQueryKey(to, filters);
  await Promise.all([qc.cancelQueries({ queryKey: fromKey }), qc.cancelQueries({ queryKey: toKey })]);
  const prevFrom = qc.getQueryData<Page>(fromKey);
  const prevTo = qc.getQueryData<Page>(toKey);

  qc.setQueryData(fromKey, removeFromPage(prevFrom, task));
  qc.setQueryData(toKey, addToPage(prevTo, optimisticTask(task, to)));

  try {
    const saved = await send(taskKey(task), to);
    if (saved && typeof saved === "object" && "id" in saved) {
      qc.setQueryData<Page | undefined>(toKey, (page) =>
        page ? { ...page, results: page.results.map((t) => (String(t.id) === String(task.id) ? { ...t, ...saved } : t)) } : page,
      );
    }
    return saved;
  } catch (err) {
    qc.setQueryData(fromKey, prevFrom);
    qc.setQueryData(toKey, prevTo);
    throw err;
  }
}

/** Toast text for a failed move. */
export function moveErrorMessage(task: Pick<TaskBackend, "title" | "status">, to: string, reason: string): string {
  const sentence = reason.trim().replace(/[.\s]*$/, ".");
  return `Couldn't move “${task.title}” to ${labelForTaskStatus(to)}: ${sentence} It is back in ${labelForTaskStatus(String(task.status))}.`;
}

/** Message the backend gave for a rejected change ({"status": ["…"]} or detail). */
export function taskApiReason(err: unknown, fallback = "The server rejected the change."): string {
  const { message, fieldErrors } = extractApiErrorMessage(err, fallback);
  return fieldErrors?.status?.join(" ") || fieldErrors?.non_field_errors?.join(" ") || message;
}

export interface BoardMoverOptions {
  send?: (code: string, status: string) => Promise<TaskBackend>;
  notify: { success: (msg: string) => void; error: (msg: string) => void };
  /** Pending task ids changed (for card spinners / disabling drag). */
  onPendingChange?: (pending: ReadonlySet<string>) => void;
  /** After every attempt (success or failure): refresh counts, stats, detail pages. */
  afterSettle?: (task: TaskBackend) => void;
}

/**
 * Board mover with a duplicate guard: while a task's request is in flight, further drops/menu
 * picks for that task are ignored (no second request). Returns true when the move was saved.
 */
export function createBoardMover(qc: QueryClient, opts: BoardMoverOptions) {
  const pending = new Set<string>();
  const changed = () => opts.onPendingChange?.(new Set(pending));

  async function move(task: TaskBackend, to: string, filters: BoardFilters): Promise<boolean> {
    const id = String(task.id);
    if (pending.has(id)) return false;
    const blocked = moveBlockReason(task, to);
    if (blocked === "same") return false;
    if (blocked) {
      opts.notify.error(moveErrorMessage(task, to, blocked));
      return false;
    }
    pending.add(id);
    changed();
    try {
      await moveTaskOnBoard(qc, { task, to, filters }, opts.send);
      opts.notify.success(`Moved “${task.title}” to ${labelForTaskStatus(to)}.`);
      return true;
    } catch (err) {
      opts.notify.error(moveErrorMessage(task, to, taskApiReason(err)));
      return false;
    } finally {
      pending.delete(id);
      changed();
      opts.afterSettle?.(task);
    }
  }

  return { move, isPending: (id: string | number) => pending.has(String(id)) };
}
