import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type Tone = "neutral" | "info" | "positive" | "caution" | "negative";

const TONE: Record<Tone, string> = {
  neutral: "bg-secondary text-muted-foreground",
  info: "bg-info-soft text-info",
  positive: "bg-positive-soft text-positive",
  caution: "bg-caution-soft text-caution",
  negative: "bg-negative-soft text-negative",
};

const STATUS_TONE: Record<string, Tone> = {
  // projects
  PLANNING: "info",
  IN_PROGRESS: "caution",
  ON_HOLD: "neutral",
  COMPLETED: "positive",
  CANCELLED: "neutral",
  // work items
  TODO: "info",
  IN_REVIEW: "caution",
  BLOCKED: "negative",
};

const PRIORITY_TONE: Record<string, Tone> = { LOW: "neutral", MEDIUM: "info", HIGH: "caution", URGENT: "negative" };

export function Pill({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap", TONE[tone], className)}>
      {children}
    </span>
  );
}

export const statusTone = (status?: string | null): Tone => (status && STATUS_TONE[status]) || "neutral";
export const priorityTone = (priority?: string | null): Tone => (priority && PRIORITY_TONE[priority]) || "neutral";

export function formatShortDate(iso?: string | null): string {
  if (!iso) return "—";
  // Date-only values are local calendar dates; avoid a UTC shift.
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T00:00:00`) : new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}
