import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Building2, Calendar, CalendarClock, Flag, Hash } from "lucide-react";
import { clientProfilePath } from "@/api/clients.api";
import {
  labelFor,
  projectClientName,
  PROJECT_PRIORITY_LABELS,
  PROJECT_STATUS_LABELS,
  type ProjectBackend,
} from "@/api/projects.api";
import { cn } from "@/lib/utils";
import { BannerBackdrop, getInitials } from "@/features/employees/components/profile/employee-profile-header";
import { formatShortDate } from "@/features/employees/components/profile/profile-badges";

const STATUS_STYLE: Record<string, { badge: string; dot: string }> = {
  PLANNING: { badge: "bg-sky-50 text-sky-700 ring-sky-600/15", dot: "bg-sky-500" },
  IN_PROGRESS: { badge: "bg-amber-50 text-amber-700 ring-amber-600/15", dot: "bg-amber-500" },
  ON_HOLD: { badge: "bg-slate-100 text-slate-600 ring-slate-500/15", dot: "bg-slate-400" },
  COMPLETED: { badge: "bg-emerald-50 text-emerald-700 ring-emerald-600/15", dot: "bg-emerald-500" },
  CANCELLED: { badge: "bg-slate-100 text-slate-600 ring-slate-500/15", dot: "bg-slate-400" },
};

export const isArchivedProject = (p: Pick<ProjectBackend, "status" | "is_archived">) =>
  p.is_archived === true || String(p.status).toUpperCase() === "CANCELLED";

export function ProjectStatusBadge({ status }: { status: string }) {
  const key = String(status).toUpperCase();
  const style = STATUS_STYLE[key] ?? STATUS_STYLE.ON_HOLD;
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-semibold ring-1 ring-inset", style.badge)}>
      <span className={cn("h-1.5 w-1.5 rounded-full", style.dot)} />
      {key === "CANCELLED" ? "Archived" : labelFor(PROJECT_STATUS_LABELS, key)}
    </span>
  );
}

/** Days until a YYYY-MM-DD date (negative when past), in local time. */
export function daysUntil(isoDate?: string | null, today: Date = new Date()): number | null {
  const m = isoDate ? /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate) : null;
  if (!m) return null;
  const due = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((due.getTime() - start.getTime()) / 86_400_000);
}

/** "Due 12 Dec 2026", with an overdue / due-soon hint for open projects. */
export function DueDate({ project }: { project: Pick<ProjectBackend, "deadline" | "status"> }) {
  const days = daysUntil(project.deadline);
  const closed = ["COMPLETED", "CANCELLED"].includes(String(project.status).toUpperCase());
  const hint =
    closed || days === null ? null : days < 0 ? `${-days} day${days === -1 ? "" : "s"} overdue` : days === 0 ? "due today" : days <= 7 ? `in ${days} day${days === 1 ? "" : "s"}` : null;
  return (
    <span>
      Due {formatShortDate(project.deadline)}
      {hint && <span className={cn("ml-1.5 font-semibold", days !== null && days < 0 ? "text-red-600" : "text-amber-600")}>({hint})</span>}
    </span>
  );
}

interface ProjectProfileHeaderProps {
  project: ProjectBackend & { project_code: string };
  actions?: ReactNode;
  /** Tab navigation, rendered as the card's footer. */
  tabs?: ReactNode;
}

/** Project profile card: banner, initials, name + status, client link, actions, key facts, tabs. */
export function ProjectProfileHeader({ project, actions, tabs }: ProjectProfileHeaderProps) {
  const archived = isArchivedProject(project);
  const clientName = projectClientName(project);

  return (
    <section className="mb-6 overflow-hidden rounded-[24px] border border-border/70 bg-white shadow-sm" aria-label="Project profile">
      <div className="relative h-28 sm:h-36 lg:h-40">
        <BannerBackdrop src={null} className={cn(archived && "grayscale-[60%]")} />
      </div>

      <div className="px-5 pb-5 sm:px-7">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-end sm:gap-5">
            <div className="relative z-10 -mt-12 w-fit shrink-0 self-start sm:-mt-14">
              <div
                className="flex h-24 w-24 items-center justify-center rounded-[22px] border-4 border-white bg-gradient-to-br from-[#0b5cff] to-[#5b8cff] text-[28px] font-bold text-white shadow-lg sm:h-28 sm:w-28 sm:text-[32px]"
                aria-hidden
              >
                {getInitials(project.project_name)}
              </div>
            </div>

            <div className="min-w-0 sm:pb-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="min-w-0 text-[22px] leading-tight font-bold tracking-tight break-words text-foreground sm:text-[26px]">
                  {project.project_name}
                </h1>
                <ProjectStatusBadge status={String(project.status)} />
              </div>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[14px] text-muted-foreground">
                <Building2 className="h-3.5 w-3.5" />
                {project.client_code ? (
                  <Link to={clientProfilePath(project.client_code)} className="font-medium text-primary hover:underline">
                    {clientName}
                  </Link>
                ) : (
                  <span className="font-medium text-foreground">{clientName}</span>
                )}
              </p>
            </div>
          </div>

          {actions && <div className="flex shrink-0 flex-wrap items-center gap-2 lg:pb-1">{actions}</div>}
        </div>

        <dl className="mt-5 grid grid-cols-1 gap-x-6 gap-y-2 border-t border-border/50 pt-4 text-[12.5px] sm:grid-cols-2 lg:flex lg:flex-wrap">
          <Meta icon={<Hash className="h-3.5 w-3.5" />} label="Project ID">
            <span className="font-mono font-semibold text-foreground">{project.project_code}</span>
          </Meta>
          <Meta icon={<CalendarClock className="h-3.5 w-3.5" />} label="Due date">
            <DueDate project={project} />
          </Meta>
          <Meta icon={<Flag className="h-3.5 w-3.5" />} label="Priority">
            {labelFor(PROJECT_PRIORITY_LABELS, project.priority)} priority
          </Meta>
          {project.created_at && (
            <Meta icon={<Calendar className="h-3.5 w-3.5" />} label="Created">
              Created {formatShortDate(project.created_at)}
            </Meta>
          )}
        </dl>
      </div>

      {tabs && <div className="border-t border-border/60 px-3 sm:px-5">{tabs}</div>}
    </section>
  );
}

function Meta({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-2 text-muted-foreground">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-secondary/70">{icon}</span>
      <dt className="sr-only">{label}</dt>
      <dd className="min-w-0 truncate">{children}</dd>
    </div>
  );
}
