import { useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import { useNavigate } from "react-router-dom";
import type { UseQueryResult } from "@tanstack/react-query";
import { ArrowRightLeft, CalendarDays, Check, FolderKanban, Loader2 } from "lucide-react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { extractApiErrorMessage, type Paginated } from "@/infrastructure/apiClient";
import { taskPath, type TaskBackend } from "@/api/tasks.api";
import { BOARD_COLUMNS, moveBlockReason } from "../lib/board";
import { PRIORITY_CONFIG, STATUS_CONFIG, formatDue, initialsOf } from "../lib/task-display";

/** dataTransfer type for a dragged task (its pk). */
export const TASK_DRAG_TYPE = "application/x-promocraft-task";

/** Accessible, touch-friendly alternative to dragging: "Move to" menu on every card. */
export function TaskStatusMenu({ task, onMove, pending, align = "end", triggerClassName }: {
  task: TaskBackend;
  onMove: (status: string) => void;
  pending?: boolean;
  align?: "start" | "end";
  triggerClassName?: string;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Change status of ${task.title}`}
          title="Change status"
          disabled={pending || task.status === "CANCELLED"}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
          className={cn(
            "flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary/30 focus-visible:outline-none disabled:opacity-40",
            triggerClassName,
          )}
        >
          {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ArrowRightLeft className="h-3.5 w-3.5" />}
        </button>
      </DropdownMenuTrigger>
      {/* Portalled, but React events still bubble to the card: stop them so picking a status doesn't open the task. */}
      <DropdownMenuContent align={align} className="w-44" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
        <DropdownMenuLabel className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Move to</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {BOARD_COLUMNS.map((s) => {
          const current = task.status === s;
          return (
            <DropdownMenuItem
              key={s}
              disabled={current}
              onClick={() => onMove(s)}
              className="cursor-pointer gap-2 text-[13px]"
            >
              <span className={cn("h-2 w-2 rounded-full", STATUS_CONFIG[s].dot)} />
              {STATUS_CONFIG[s].label}
              {current && <Check className="ml-auto h-3.5 w-3.5 text-muted-foreground" />}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function KanbanCard({ task, pending, dragging, onDragStart, onDragEnd, onMove }: {
  task: TaskBackend;
  pending?: boolean;
  dragging?: boolean;
  onDragStart?: (task: TaskBackend, e: DragEvent<HTMLDivElement>) => void;
  onDragEnd?: () => void;
  onMove: (task: TaskBackend, status: string) => void;
}) {
  const navigate = useNavigate();
  // A drag must not also count as a click on the card.
  const justDragged = useRef(false);
  const priority = PRIORITY_CONFIG[task.priority] || PRIORITY_CONFIG.LOW;
  const due = formatDue(task.due_date, task.status === "COMPLETED");
  const assigneeName = task.assigned_to_name || "Unassigned";
  const href = taskPath(task) ?? "/tasks";
  const progress = Math.max(0, Math.min(100, Number(task.progress) || 0));

  const open = () => {
    if (justDragged.current) return;
    navigate(href);
  };

  return (
    <div
      role="link"
      tabIndex={0}
      aria-label={`${task.title}${task.task_code ? ` (${task.task_code})` : ""}`}
      aria-busy={pending || undefined}
      draggable={!pending}
      data-task-id={String(task.id)}
      onDragStart={(e) => {
        justDragged.current = true;
        onDragStart?.(task, e);
      }}
      onDragEnd={() => {
        onDragEnd?.();
        // Let the click that may follow mouseup see the flag, then clear it.
        setTimeout(() => (justDragged.current = false), 0);
      }}
      onClick={open}
      onKeyDown={(e: KeyboardEvent<HTMLDivElement>) => {
        if (e.key === "Enter") open();
      }}
      className={cn(
        "group relative cursor-grab rounded-xl border border-border/60 bg-white p-3.5 shadow-sm transition-[box-shadow,border-color,opacity] duration-150 hover:border-primary/30 hover:shadow-md focus-visible:ring-2 focus-visible:ring-primary/30 focus-visible:outline-none active:cursor-grabbing",
        dragging && "opacity-40 ring-2 ring-primary/30",
        pending && "pointer-events-none opacity-70",
      )}
    >
      <div className="mb-2.5 flex items-start justify-between gap-2">
        <p className="text-[13px] leading-snug font-semibold text-foreground">{task.title}</p>
        <div className="-mt-1 -mr-1 flex shrink-0 items-center gap-1">
          <span className={cn("inline-flex h-1.5 w-1.5 rounded-full", priority.dot)} title={`${priority.label} priority`} />
          <TaskStatusMenu task={task} pending={pending} onMove={(s) => onMove(task, s)} />
        </div>
      </div>
      <p className="mb-3 flex items-center gap-1 text-[11px] text-muted-foreground">
        <FolderKanban className="h-3 w-3" /> {task.project_name || `Project #${task.project}`}
        {task.task_code && <span className="ml-auto font-mono text-[10px] text-muted-foreground/70">{task.task_code}</span>}
      </p>
      {progress > 0 && (
        <div className="mb-3">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
            <div className="h-full rounded-full bg-primary" style={{ width: `${progress}%` }} />
          </div>
        </div>
      )}
      <div className="flex items-center justify-between">
        <span className={cn("flex items-center gap-1 text-[11px]", due.color)}>
          <CalendarDays className="h-3 w-3" /> {due.label}
        </span>
        <div title={assigneeName} className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 text-[9px] font-bold text-white">
          {task.assigned_to ? initialsOf(assigneeName) : "—"}
        </div>
      </div>
    </div>
  );
}

export interface TaskBoardProps {
  columns: readonly string[];
  queries: UseQueryResult<Paginated<TaskBackend>>[];
  pendingIds: ReadonlySet<string>;
  onMove: (task: TaskBackend, status: string) => void;
  onShowAll: (status: string) => void;
}

/**
 * Kanban board: first page of each status column with its exact count. Cards can be dragged
 * between columns (mouse/trackpad) or moved with their "Move to" menu (keyboard, touch).
 */
export function TaskBoard({ columns, queries, pendingIds, onMove, onShowAll }: TaskBoardProps) {
  // State drives the visuals; the ref + dataTransfer make the drop itself independent of render timing
  // (some browsers fire dragend on the source before drop reaches the column).
  const [drag, setDrag] = useState<{ task: TaskBackend; from: string } | null>(null);
  const dragRef = useRef<{ task: TaskBackend; from: string } | null>(null);
  const [overCol, setOverCol] = useState<string | null>(null);

  const isTaskDrag = (e: DragEvent<HTMLElement>) => Array.from(e.dataTransfer?.types ?? []).includes(TASK_DRAG_TYPE);
  const canDrop = (col: string) => !drag || moveBlockReason(drag.task, col) === null;

  const findTask = (id: string): TaskBackend | undefined => {
    for (const q of queries) {
      const hit = q?.data?.results.find((t) => String(t.id) === id);
      if (hit) return hit;
    }
    return undefined;
  };

  const endDrag = () => {
    setDrag(null);
    setOverCol(null);
    // Cleared after the current event so a drop dispatched right after dragend still sees it.
    setTimeout(() => (dragRef.current = null), 0);
  };

  return (
    <div className="flex gap-4 overflow-x-auto pb-4" aria-label="Task board">
      {columns.map((col, idx) => {
        const q = queries[idx];
        const colTasks = q?.data?.results ?? [];
        const count = q?.data?.count;
        const cfg = STATUS_CONFIG[col];
        const isOver = overCol === col && canDrop(col);
        return (
          <section key={col} className="flex w-[300px] shrink-0 flex-col" aria-label={`${cfg.label} column`}>
            <div className="mb-3 flex items-center gap-2 px-1">
              <span className={cn("h-2.5 w-2.5 rounded-full", cfg.dot)} />
              <h3 className="text-[13px] font-semibold text-foreground">{cfg.label}</h3>
              <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full border border-border/50 bg-secondary px-1.5 text-[11px] font-semibold text-muted-foreground" data-testid={`count-${col}`}>
                {count ?? "—"}
              </span>
            </div>
            <div
              data-column={col}
              data-drop-target={isOver || undefined}
              onDragOver={(e) => {
                if (!isTaskDrag(e) && !dragRef.current) return;
                if (!canDrop(col)) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                if (overCol !== col) setOverCol(col);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null) && overCol === col) setOverCol(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                const id = e.dataTransfer?.getData(TASK_DRAG_TYPE) || (dragRef.current ? String(dragRef.current.task.id) : "");
                const task = (id && findTask(id)) || dragRef.current?.task;
                endDrag();
                if (task && canDropTask(task, col)) onMove(task, col);
              }}
              className={cn(
                "flex min-h-[100px] flex-col gap-2 rounded-2xl border border-border/50 bg-slate-50/60 p-3 transition-colors",
                drag && canDrop(col) && "border-dashed",
                isOver && "border-primary/50 bg-primary/5 ring-2 ring-primary/20",
              )}
            >
              {isOver && drag && (
                <div className="flex h-12 items-center justify-center rounded-xl border-2 border-dashed border-primary/40 text-[12px] font-medium text-primary" aria-hidden>
                  Move to {cfg.label}
                </div>
              )}
              {q?.isLoading ? (
                Array.from({ length: 2 }).map((_, i) => <div key={i} className="h-20 animate-pulse rounded-xl bg-white/80" />)
              ) : q?.isError ? (
                <div className="flex flex-col items-center gap-1 py-4 text-center text-[12px] text-red-600">
                  {extractApiErrorMessage(q.error).message}
                  <button type="button" className="font-medium underline" onClick={() => void q.refetch()}>Retry</button>
                </div>
              ) : (
                <>
                  {colTasks.map((t) => (
                    <KanbanCard
                      key={t.id}
                      task={t}
                      pending={pendingIds.has(String(t.id))}
                      dragging={drag?.task.id === t.id}
                      onDragStart={(task, e) => {
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData(TASK_DRAG_TYPE, String(task.id));
                        dragRef.current = { task, from: col };
                        setDrag({ task, from: col });
                      }}
                      onDragEnd={endDrag}
                      onMove={onMove}
                    />
                  ))}
                  {colTasks.length === 0 && !isOver && (
                    <div className="flex h-20 items-center justify-center text-[12px] text-muted-foreground/50">No tasks</div>
                  )}
                  {count !== undefined && count > colTasks.length && (
                    <button type="button" onClick={() => onShowAll(col)} className="rounded-lg py-1.5 text-[12px] font-medium text-primary hover:bg-white">
                      Showing {colTasks.length} of {count} — view all in list
                    </button>
                  )}
                </>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}

const canDropTask = (task: TaskBackend, col: string) => moveBlockReason(task, col) === null;
