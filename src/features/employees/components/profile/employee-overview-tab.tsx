import type { ReactNode } from "react";
import {
  Briefcase, Building2, Calendar, CalendarDays, Clock, FolderKanban, IndianRupee, ListChecks, Mail, MapPin, Phone,
  PhoneCall, ShieldCheck, ShieldOff, ShieldQuestion, Timer, User,
} from "lucide-react";
import type { EmployeeAccount, EmployeeBackend } from "@/api/employees.api";
import { cn } from "@/lib/utils";
import { formatDateTime, formatShortDate } from "./profile-badges";
import { useEmployeeMeetings, useEmployeeProjects, useEmployeeWork } from "./use-employee-profile-data";

export type ProfileTabId = "overview" | "projects" | "work" | "meetings" | "activity";

function formatSalary(n: number | string | null | undefined) {
  if (n === null || n === undefined || n === "") return "—";
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(Number(n));
}

/** "2 yrs 3 mos" since the joining date (local calendar). */
export function tenureLabel(joiningDate?: string | null, now: Date = new Date()): string {
  if (!joiningDate) return "—";
  const [y, m, d] = joiningDate.split("-").map(Number);
  if (!y || !m || !d) return "—";
  let months = (now.getFullYear() - y) * 12 + (now.getMonth() - (m - 1));
  if (now.getDate() < d) months -= 1;
  if (months < 0) return "Starts soon";
  if (months === 0) return "< 1 month";
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const parts = [];
  if (years) parts.push(`${years} yr${years === 1 ? "" : "s"}`);
  if (rest) parts.push(`${rest} mo${rest === 1 ? "" : "s"}`);
  return parts.join(" ");
}

function InfoRow({ icon, label, value }: { icon: ReactNode; label: string; value?: ReactNode }) {
  return (
    <div className="flex items-start gap-3 border-b border-border/40 py-3.5 last:border-0">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-secondary/60 text-muted-foreground">{icon}</div>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-medium tracking-wider text-muted-foreground/70 uppercase">{label}</p>
        <div className="mt-0.5 text-[13px] font-medium break-words text-foreground">{value || "—"}</div>
      </div>
    </div>
  );
}

function DetailCard({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-hidden rounded-2xl border border-border/70 bg-white shadow-sm", className)}>
      <div className="border-b border-border/50 px-5 py-4">
        <h3 className="text-[14px] font-semibold text-foreground">{title}</h3>
      </div>
      <div className="px-5">{children}</div>
    </div>
  );
}

function StatTile({ icon, label, value, onClick, loading }: {
  icon: ReactNode; label: string; value: ReactNode; onClick?: () => void; loading?: boolean;
}) {
  const body = (
    <>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-brand-soft text-primary">{icon}</span>
      <span className="min-w-0 text-left">
        <span className="block text-[11.5px] font-medium text-muted-foreground">{label}</span>
        <span className="figure block text-[20px] leading-tight font-bold text-foreground">
          {loading ? <span className="skeleton inline-block h-5 w-8 align-middle" aria-hidden /> : value}
        </span>
      </span>
    </>
  );
  const cls = "flex items-center gap-3 rounded-2xl border border-border/70 bg-white p-4 shadow-sm";
  return onClick ? (
    <button type="button" onClick={onClick} className={cn(cls, "transition-shadow hover:shadow-md focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:outline-none")}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
}

function accountLabel(employee: EmployeeBackend, account: EmployeeAccount | undefined, accountState: "loading" | "error" | "ready") {
  // TODO(employee-login): NOT_PROVISIONED accounts get an onboarding action when employee login launches.
  if (employee.login_account_status === "NOT_PROVISIONED") {
    return { icon: <ShieldQuestion className="h-4 w-4" />, text: "Not set up — employee login is coming in a later phase" };
  }
  if (accountState === "loading") return { icon: <ShieldCheck className="h-4 w-4" />, text: "Loading…" };
  const active = account ? account.is_active : employee.login_account_status === "ACTIVE";
  if (accountState === "error" && !employee.login_account_status) return { icon: <ShieldQuestion className="h-4 w-4" />, text: "Unavailable" };
  return active
    ? { icon: <ShieldCheck className="h-4 w-4" />, text: "Active — can sign in" }
    : { icon: <ShieldOff className="h-4 w-4" />, text: "Disabled — cannot sign in" };
}

interface EmployeeOverviewTabProps {
  employee: EmployeeBackend;
  account?: EmployeeAccount;
  accountState: "loading" | "error" | "ready";
  onOpenTab: (tab: ProfileTabId) => void;
}

export function EmployeeOverviewTab({ employee, account, accountState, onOpenTab }: EmployeeOverviewTabProps) {
  // Same queries (and cache entries) as page 1 of each tab, so switching tabs is instant.
  const projects = useEmployeeProjects(employee.employee_id, 1);
  const work = useEmployeeWork(employee.id, 1);
  const meetings = useEmployeeMeetings(employee.id, "upcoming", 1);
  const acc = accountLabel(employee, account, accountState);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={<FolderKanban className="h-5 w-5" />} label="Projects" value={projects.data?.count ?? "—"} loading={projects.isLoading} onClick={() => onOpenTab("projects")} />
        <StatTile icon={<ListChecks className="h-5 w-5" />} label="Assigned work" value={work.data?.count ?? "—"} loading={work.isLoading} onClick={() => onOpenTab("work")} />
        <StatTile icon={<CalendarDays className="h-5 w-5" />} label="Upcoming meetings" value={meetings.data?.count ?? "—"} loading={meetings.isLoading} onClick={() => onOpenTab("meetings")} />
        <StatTile icon={<Timer className="h-5 w-5" />} label="Tenure" value={<span className="text-[16px]">{tenureLabel(employee.joining_date)}</span>} />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <DetailCard title="Contact Information">
              <InfoRow icon={<Mail className="h-4 w-4" />} label="Email Address" value={employee.email} />
              <InfoRow icon={<Phone className="h-4 w-4" />} label="Phone Number" value={employee.phone} />
              <InfoRow icon={<MapPin className="h-4 w-4" />} label="Residential Address" value={employee.address} />
            </DetailCard>

            <DetailCard title="Employment Details">
              <InfoRow icon={<Building2 className="h-4 w-4" />} label="Department" value={employee.department} />
              <InfoRow icon={<Briefcase className="h-4 w-4" />} label="Designation" value={employee.designation} />
              <InfoRow icon={<Calendar className="h-4 w-4" />} label="Joining Date" value={formatShortDate(employee.joining_date)} />
              <InfoRow icon={<IndianRupee className="h-4 w-4" />} label="Salary (Monthly)" value={formatSalary(employee.salary)} />
            </DetailCard>
          </div>

          <DetailCard title="Emergency Contact">
            <div className="grid grid-cols-1 md:grid-cols-2 md:gap-x-6">
              <InfoRow icon={<User className="h-4 w-4" />} label="Contact Name" value={employee.emergency_contact_name} />
              <InfoRow icon={<PhoneCall className="h-4 w-4" />} label="Phone Number" value={employee.emergency_contact_phone} />
            </div>
          </DetailCard>
        </div>

        <div className="space-y-6">
          <DetailCard title="Login Account">
            <InfoRow icon={acc.icon} label="Account Status" value={acc.text} />
            <InfoRow icon={<User className="h-4 w-4" />} label="Role" value={account?.role || employee.role} />
          </DetailCard>

          <DetailCard title="Record">
            <InfoRow icon={<Calendar className="h-4 w-4" />} label="Created" value={formatDateTime(employee.created_at)} />
            <InfoRow icon={<Clock className="h-4 w-4" />} label="Last Updated" value={formatDateTime(employee.updated_at)} />
          </DetailCard>
        </div>
      </div>
    </div>
  );
}
