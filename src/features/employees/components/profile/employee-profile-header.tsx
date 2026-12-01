import type { ReactNode } from "react";
import { Building2, Calendar, Camera, Hash, Mail } from "lucide-react";
import type { EmployeeBackend } from "@/api/employees.api";
import { cn } from "@/lib/utils";
import { formatShortDate } from "./profile-badges";

const STATUS_STYLE: Record<string, { dot: string; cls: string; label: string }> = {
  ACTIVE: { dot: "bg-emerald-500", cls: "bg-emerald-50 text-emerald-700 ring-emerald-600/15", label: "Active" },
  ON_LEAVE: { dot: "bg-amber-500", cls: "bg-amber-50 text-amber-700 ring-amber-600/15", label: "On Leave" },
  RESIGNED: { dot: "bg-slate-400", cls: "bg-slate-100 text-slate-600 ring-slate-500/15", label: "Resigned" },
  TERMINATED: { dot: "bg-red-500", cls: "bg-red-50 text-red-700 ring-red-600/15", label: "Terminated" },
};

const TYPE_STYLE: Record<string, { label: string; cls: string }> = {
  FULL_TIME: { label: "Full Time", cls: "bg-blue-50 text-blue-700 ring-blue-600/15" },
  PART_TIME: { label: "Part Time", cls: "bg-purple-50 text-purple-700 ring-purple-600/15" },
  INTERN: { label: "Intern", cls: "bg-orange-50 text-orange-700 ring-orange-600/15" },
  FREELANCER: { label: "Freelancer", cls: "bg-teal-50 text-teal-700 ring-teal-600/15" },
};

export function EmployeeStatusBadge({ status }: { status: string }) {
  const s = STATUS_STYLE[status] ?? { dot: "bg-slate-400", cls: "bg-slate-100 text-slate-600 ring-slate-500/15", label: status };
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-semibold ring-1 ring-inset", s.cls)}>
      <span className={cn("h-1.5 w-1.5 rounded-full", s.dot)} />
      {s.label}
    </span>
  );
}

export function EmploymentTypeBadge({ type }: { type?: string | null }) {
  if (!type) return null;
  const t = TYPE_STYLE[type] ?? { label: type, cls: "bg-secondary text-foreground ring-border" };
  return (
    <span className={cn("inline-flex items-center rounded-full px-2.5 py-1 text-[12px] font-semibold ring-1 ring-inset", t.cls)}>
      {t.label}
    </span>
  );
}

export function getInitials(name?: string) {
  if (!name) return "U";
  return name.trim().split(/\s+/).slice(0, 2).map((n) => n[0]!.toUpperCase()).join("") || "U";
}

/**
 * Banner image, or the PromoCraft blue gradient when there is none (or it failed to load).
 * A bottom scrim keeps the overlaid "Edit banner" control legible on any photo.
 */
export function BannerBackdrop({ src, className }: { src: string | null; className?: string }) {
  return (
    <div className={cn("absolute inset-0", className)} data-testid={src ? "employee-banner-image" : "employee-banner-fallback"}>
      {src ? (
        <>
          <img src={src} alt="" className="h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-900/45 via-slate-900/10 to-transparent" />
        </>
      ) : (
        <div className="h-full w-full bg-gradient-to-br from-[#0b5cff] via-[#2f7bff] to-[#6fb1ff]">
          <svg className="absolute inset-0 h-full w-full opacity-[0.14]" aria-hidden>
            <defs>
              <pattern id="pc-banner-grid" width="28" height="28" patternUnits="userSpaceOnUse">
                <path d="M28 0H0V28" fill="none" stroke="white" strokeWidth="1" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#pc-banner-grid)" />
          </svg>
          <div className="absolute -top-16 -right-10 h-56 w-56 rounded-full bg-white/15 blur-2xl" />
        </div>
      )}
    </div>
  );
}

interface EmployeeProfileHeaderProps {
  employee: EmployeeBackend;
  bannerSrc: string | null;
  onEditBanner?: () => void;
  actions?: ReactNode;
  /** Tab navigation, rendered as the card's footer. */
  tabs?: ReactNode;
}

export function EmployeeProfileHeader({ employee, bannerSrc, onEditBanner, actions, tabs }: EmployeeProfileHeaderProps) {
  return (
    <section className="mb-6 overflow-hidden rounded-[24px] border border-border/70 bg-white shadow-sm" aria-label="Employee profile">
      <div className="relative h-32 sm:h-44 lg:h-52">
        <BannerBackdrop src={bannerSrc} />
        {onEditBanner && (
          <button
            type="button"
            onClick={onEditBanner}
            className="absolute top-3 right-3 inline-flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1.5 text-[12px] font-semibold text-foreground shadow-sm ring-1 ring-black/5 backdrop-blur transition-colors hover:bg-white"
          >
            <Camera className="h-3.5 w-3.5" />
            {employee.banner_url ? "Edit banner" : "Add banner"}
          </button>
        )}
      </div>

      <div className="px-5 pb-5 sm:px-7">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:gap-5">
            <div className="relative -mt-12 w-fit shrink-0 self-start sm:-mt-14">
              <div className="flex h-24 w-24 items-center justify-center rounded-[22px] border-4 border-white bg-gradient-to-br from-blue-500 to-indigo-600 text-[28px] font-bold text-white shadow-lg sm:h-28 sm:w-28 sm:text-[32px]">
                {getInitials(employee.name)}
              </div>
              {employee.status === "ACTIVE" && (
                <span className="absolute right-0 bottom-0 h-5 w-5 rounded-full border-[3px] border-white bg-emerald-500" title="Active" />
              )}
            </div>

            <div className="min-w-0 sm:pb-1">
              <h1 className="truncate text-[22px] leading-tight font-bold tracking-tight text-foreground sm:text-[26px]">{employee.name}</h1>
              <p className="mt-1 text-[14px] text-muted-foreground">
                <span className="font-medium text-foreground">{employee.designation || "—"}</span>
                {employee.department && <> · {employee.department}</>}
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <EmployeeStatusBadge status={employee.status} />
                <EmploymentTypeBadge type={employee.employment_type} />
              </div>
            </div>
          </div>

          {actions && <div className="flex flex-wrap items-center gap-2 lg:pb-1">{actions}</div>}
        </div>

        <dl className="mt-5 grid grid-cols-1 gap-x-6 gap-y-2 border-t border-border/50 pt-4 text-[12.5px] sm:grid-cols-2 lg:flex lg:flex-wrap">
          <Meta icon={<Hash className="h-3.5 w-3.5" />} label="Employee ID">
            <span className="font-mono font-semibold text-foreground">{employee.employee_id}</span>
          </Meta>
          <Meta icon={<Mail className="h-3.5 w-3.5" />} label="Email">
            <a href={`mailto:${employee.email}`} className="truncate hover:text-primary">{employee.email}</a>
          </Meta>
          <Meta icon={<Building2 className="h-3.5 w-3.5" />} label="Department">{employee.department || "—"}</Meta>
          <Meta icon={<Calendar className="h-3.5 w-3.5" />} label="Joined">{formatShortDate(employee.joining_date)}</Meta>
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
