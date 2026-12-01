import { cn } from "@/lib/utils";

/** Shared look of task priority/status across the Tasks list, board and Task Details. */
export const PRIORITY_CONFIG = {
  URGENT: { cls: "bg-red-50 text-red-700 ring-red-500/20", dot: "bg-red-500", label: "Urgent" },
  HIGH: { cls: "bg-orange-50 text-orange-700 ring-orange-500/20", dot: "bg-orange-500", label: "High" },
  MEDIUM: { cls: "bg-amber-50 text-amber-700 ring-amber-500/20", dot: "bg-amber-500", label: "Medium" },
  LOW: { cls: "bg-blue-50 text-blue-700 ring-blue-500/20", dot: "bg-blue-400", label: "Low" },
} as Record<string, { cls: string; dot: string; label: string }>;

export const STATUS_CONFIG = {
  TODO: { cls: "bg-slate-100 text-slate-600", dot: "bg-slate-400", label: "To Do" },
  IN_PROGRESS: { cls: "bg-blue-50 text-blue-700", dot: "bg-blue-500", label: "In Progress" },
  IN_REVIEW: { cls: "bg-amber-50 text-amber-700", dot: "bg-amber-500", label: "In Review" },
  COMPLETED: { cls: "bg-emerald-50 text-emerald-700", dot: "bg-emerald-500", label: "Completed" },
  BLOCKED: { cls: "bg-red-50 text-red-700", dot: "bg-red-500", label: "Blocked" },
  CANCELLED: { cls: "bg-slate-100 text-slate-500", dot: "bg-slate-300", label: "Archived" },
} as Record<string, { cls: string; dot: string; label: string }>;

export function PriorityBadge({ priority, className }: { priority: string; className?: string }) {
  const cfg = PRIORITY_CONFIG[priority] || { cls: "bg-secondary text-foreground ring-border", dot: "bg-slate-400", label: priority };
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset", cfg.cls, className)}>
      <span className={cn("h-1.5 w-1.5 rounded-full", cfg.dot)} />
      {cfg.label}
    </span>
  );
}

export function TaskStatusBadge({ status, className }: { status: string; className?: string }) {
  const cfg = STATUS_CONFIG[status] || { cls: "bg-secondary text-foreground", dot: "bg-slate-400", label: status };
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold", cfg.cls, className)}>
      <span className={cn("h-1.5 w-1.5 rounded-full", cfg.dot)} />
      {cfg.label}
    </span>
  );
}

/** YYYY-MM-DD as a local calendar date (new Date("YYYY-MM-DD") is UTC). */
export function parseLocalDate(value?: string | null): Date | null {
  const m = value ? /^(\d{4})-(\d{2})-(\d{2})/.exec(value) : null;
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

export type DueState = "none" | "overdue" | "today" | "soon" | "later" | "closed";

/** Short due label for cards/rows: "3d overdue", "Today", "Tomorrow", "12 Dec". */
export function formatDue(due?: string | null, closed = false, today: Date = new Date()): { label: string; color: string; overdue: boolean; state: DueState } {
  const d = parseLocalDate(due);
  if (!d) return { label: "No due date", color: "text-muted-foreground", overdue: false, state: "none" };
  const now = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const diff = Math.round((d.getTime() - now.getTime()) / 86400000);
  const short = d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
  if (closed) return { label: short, color: "text-muted-foreground", overdue: false, state: "closed" };
  if (diff < 0) return { label: `${Math.abs(diff)}d overdue`, color: "text-red-600 font-semibold", overdue: true, state: "overdue" };
  if (diff === 0) return { label: "Today", color: "text-amber-600 font-semibold", overdue: false, state: "today" };
  if (diff === 1) return { label: "Tomorrow", color: "text-amber-500", overdue: false, state: "soon" };
  if (diff <= 3) return { label: short, color: "text-amber-500", overdue: false, state: "soon" };
  return { label: short, color: "text-muted-foreground", overdue: false, state: "later" };
}

export const initialsOf = (name?: string | null) =>
  (name || "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase() || "—";
