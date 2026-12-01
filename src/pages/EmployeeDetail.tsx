import { useEffect, useState, type ComponentType } from "react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  AlertTriangle, ArrowLeft, CalendarDays, FolderKanban, History, LayoutGrid, ListChecks, Loader2, Pencil, RefreshCcw,
  RotateCcw, UserX,
} from "lucide-react";
import { AppLayout } from "@/components/layout/app-layout";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  getEmployee,
  getEmployeeAccount,
  reactivateEmployee,
  terminateEmployee,
  type EmployeeBackend,
} from "@/api/employees.api";
import { extractApiErrorMessage } from "@/infrastructure/apiClient";
import { EmployeeLifecycleDialog } from "@/features/employees/components/employee-lifecycle-dialog";
import { canonicalEmployeePath, employeeProfilePath } from "@/features/employees/lib/employee-code";
import { EmployeeProfileHeader } from "@/features/employees/components/profile/employee-profile-header";
import { EmployeeBannerDialog } from "@/features/employees/components/profile/employee-banner-dialog";
import { EmployeeOverviewTab, type ProfileTabId } from "@/features/employees/components/profile/employee-overview-tab";
import { EmployeeProjectsTab } from "@/features/employees/components/profile/employee-projects-tab";
import { EmployeeWorkTab } from "@/features/employees/components/profile/employee-work-tab";
import { EmployeeMeetingsTab } from "@/features/employees/components/profile/employee-meetings-tab";
import { EmployeeActivityTab } from "@/features/employees/components/profile/employee-activity-tab";
import { useEmployeeBannerSrc } from "@/features/employees/components/profile/use-employee-profile-data";

const TABS: { id: ProfileTabId; label: string; icon: ComponentType<{ className?: string }> }[] = [
  { id: "overview", label: "Overview", icon: LayoutGrid },
  { id: "projects", label: "Projects", icon: FolderKanban },
  { id: "work", label: "Assigned Work", icon: ListChecks },
  { id: "meetings", label: "Meetings", icon: CalendarDays },
  { id: "activity", label: "Activity", icon: History },
];
const isTab = (v: string | null): v is ProfileTabId => TABS.some((t) => t.id === v);

export function ProfileTabs({ active, onChange }: { active: ProfileTabId; onChange: (t: ProfileTabId) => void }) {
  return (
    <nav className="hide-scrollbar -mb-px flex gap-1 overflow-x-auto" role="tablist" aria-label="Employee profile sections">
      {TABS.map(({ id, label, icon: Icon }) => {
        const on = active === id;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            id={`tab-${id}`}
            aria-selected={on}
            aria-controls={`panel-${id}`}
            onClick={() => onChange(id)}
            className={cn(
              "flex items-center gap-2 border-b-2 px-3.5 py-3.5 text-[13px] font-medium whitespace-nowrap transition-colors",
              on ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:border-border hover:text-foreground",
            )}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        );
      })}
    </nav>
  );
}

/** Employee profile — route /employees/:employeeId where :employeeId is the public employee code. */
export default function EmployeeDetailPage() {
  const { employeeId: routeCode } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get("tab");
  const activeTab: ProfileTabId = isTab(tabParam) ? tabParam : "overview";
  const [pendingAction, setPendingAction] = useState<"terminate" | "reactivate" | null>(null);
  const [bannerOpen, setBannerOpen] = useState(false);

  const setTab = (t: ProfileTabId) => {
    const next = new URLSearchParams(searchParams);
    if (t === "overview") next.delete("tab");
    else next.set("tab", t);
    setSearchParams(next, { replace: true });
  };

  const { data: employee, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["employee", routeCode],
    queryFn: ({ signal }) => getEmployee(routeCode as string, signal),
    enabled: !!routeCode,
  });

  // Linked login account (GET /api/accounts/users/{uuid}/) — source of truth for is_active.
  const accountQuery = useQuery({
    queryKey: ["employee", employee?.employee_id, "account", employee?.user],
    queryFn: ({ signal }) => getEmployeeAccount(employee!.user as string, signal),
    enabled: Boolean(employee?.user) && employee?.login_account_status !== "NOT_PROVISIONED",
  });
  const account = accountQuery.data;

  const banner = useEmployeeBannerSrc(employee?.banner_url);

  // Legacy numeric URL (/employees/2) → canonical code URL, keeping the tab.
  const canonical = canonicalEmployeePath(routeCode, employee?.employee_id);
  useEffect(() => {
    if (canonical && employee) queryClient.setQueryData(["employee", employee.employee_id], employee);
  }, [canonical, employee, queryClient]);

  const invalidateEmployee = () => {
    queryClient.invalidateQueries({ queryKey: ["employees"] });
    queryClient.invalidateQueries({ queryKey: ["employee", routeCode] });
  };

  // DELETE /api/employees/{code}/ is a soft delete: status TERMINATED + login account deactivated.
  const terminateMutation = useMutation({
    mutationFn: (emp: EmployeeBackend) => terminateEmployee(emp.employee_id),
    onSuccess: (res) => {
      invalidateEmployee();
      setPendingAction(null);
      toast.success(res?.message || "Employee terminated successfully.");
    },
    onError: (err) => {
      setPendingAction(null);
      toast.error(extractApiErrorMessage(err, "Failed to terminate employee.").message);
    },
  });

  const reactivateMutation = useMutation({
    mutationFn: (emp: EmployeeBackend) => reactivateEmployee(emp),
    onSuccess: (_data, emp) => {
      invalidateEmployee();
      setPendingAction(null);
      toast.success(
        emp.login_account_status === "NOT_PROVISIONED" ? "Employee reactivated." : "Employee reactivated and login account enabled.",
      );
    },
    onError: (err) => {
      invalidateEmployee();
      setPendingAction(null);
      toast.error(extractApiErrorMessage(err, "Failed to reactivate employee.").message);
    },
  });

  if (canonical) {
    return <Navigate to={`${canonical}${searchParams.toString() ? `?${searchParams}` : ""}`} replace />;
  }

  if (isLoading) {
    return (
      <AppLayout>
        <div className="flex h-[400px] items-center justify-center" role="status" aria-label="Loading employee">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground/50" />
        </div>
      </AppLayout>
    );
  }

  if (isError || !employee) {
    const notFound = (error as { status?: number | null } | null)?.status === 404;
    return (
      <AppLayout>
        <div className="flex h-[400px] flex-col items-center justify-center gap-3">
          <AlertTriangle className="h-10 w-10 text-muted-foreground/40" />
          <h2 className="text-[18px] font-semibold text-foreground">{notFound || !isError ? "Employee not found" : "Unable to load employee"}</h2>
          {isError && !notFound && (
            <>
              <p className="text-[13px] text-muted-foreground">{extractApiErrorMessage(error, "Please try again.").message}</p>
              <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => void refetch()} disabled={isFetching}>
                <RefreshCcw className={cn("mr-2 h-3.5 w-3.5", isFetching && "animate-spin")} /> Retry
              </Button>
            </>
          )}
          <Link to="/employees" className="text-sm text-primary hover:underline">Return to Employees</Link>
        </div>
      </AppLayout>
    );
  }

  const isTerminated = employee.status === "TERMINATED";
  const canReactivate = isTerminated || employee.status === "RESIGNED" || account?.is_active === false;
  const busy = terminateMutation.isPending || reactivateMutation.isPending;

  const actions = (
    <>
      <Button
        variant="outline"
        size="sm"
        className="h-9 gap-2 rounded-xl text-[13px]"
        onClick={() => navigate(`${employeeProfilePath(employee.employee_id)}/edit`)}
      >
        <Pencil className="h-3.5 w-3.5" /> Edit Profile
      </Button>
      {canReactivate && (
        <Button
          size="sm"
          variant="outline"
          className="h-9 gap-2 rounded-xl border-emerald-200 text-[13px] text-emerald-700 hover:bg-emerald-50"
          onClick={() => setPendingAction("reactivate")}
          disabled={busy}
        >
          {reactivateMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
          Reactivate
        </Button>
      )}
      {!isTerminated && (
        <Button
          size="sm"
          variant="outline"
          className="h-9 gap-2 rounded-xl border-red-200 text-[13px] text-red-600 hover:bg-red-50 hover:text-red-700"
          onClick={() => setPendingAction("terminate")}
          disabled={busy}
        >
          {terminateMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UserX className="h-3.5 w-3.5" />}
          Terminate
        </Button>
      )}
    </>
  );

  return (
    <AppLayout>
      <Link to="/employees" className="mb-5 inline-flex items-center gap-1.5 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground">
        <ArrowLeft className="h-4 w-4" />
        Back to Employees
      </Link>

      <EmployeeProfileHeader
        employee={employee}
        bannerSrc={banner.src}
        onEditBanner={() => setBannerOpen(true)}
        actions={actions}
        tabs={<ProfileTabs active={activeTab} onChange={setTab} />}
      />

      <div role="tabpanel" id={`panel-${activeTab}`} aria-labelledby={`tab-${activeTab}`}>
        {activeTab === "overview" && (
          <EmployeeOverviewTab
            employee={employee}
            account={account}
            accountState={accountQuery.isLoading ? "loading" : accountQuery.isError ? "error" : "ready"}
            onOpenTab={setTab}
          />
        )}
        {activeTab === "projects" && <EmployeeProjectsTab code={employee.employee_id} employeeName={employee.name} />}
        {activeTab === "work" && <EmployeeWorkTab employeePk={employee.id} employeeName={employee.name} />}
        {activeTab === "meetings" && <EmployeeMeetingsTab employeePk={employee.id} employeeName={employee.name} />}
        {activeTab === "activity" && <EmployeeActivityTab code={employee.employee_id} employeeName={employee.name} />}
      </div>

      <EmployeeBannerDialog employee={employee} currentSrc={banner.src} open={bannerOpen} onOpenChange={setBannerOpen} />

      <EmployeeLifecycleDialog
        action={pendingAction ?? "terminate"}
        employeeName={employee.name}
        hasLogin={employee.login_account_status !== "NOT_PROVISIONED"}
        open={pendingAction !== null}
        pending={busy}
        onConfirm={() => {
          if (pendingAction === "terminate") terminateMutation.mutate(employee);
          else if (pendingAction === "reactivate") reactivateMutation.mutate(employee);
        }}
        onCancel={() => setPendingAction(null)}
      />
    </AppLayout>
  );
}
