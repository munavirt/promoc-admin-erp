import { useEffect, useState, type ComponentType } from "react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  AlertTriangle, ArrowLeft, Ban, CalendarDays, FolderKanban, History, Info, LayoutGrid, Loader2, NotebookPen, Pencil,
  RefreshCcw, RotateCcw,
} from "lucide-react";
import { AppLayout } from "@/components/layout/app-layout";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { cn } from "@/lib/utils";
import {
  activateClient,
  canonicalClientPath,
  clientProfilePath,
  deactivateClient,
  getClient,
  type ClientBackend,
} from "@/api/clients.api";
import { extractApiErrorMessage } from "@/infrastructure/apiClient";
import { ClientProfileHeader } from "@/features/clients/components/profile/client-profile-header";
import { ClientOverviewTab, type ClientTabId } from "@/features/clients/components/profile/client-overview-tab";
import { ClientProjectsTab } from "@/features/clients/components/profile/client-projects-tab";
import { ClientMeetingsTab } from "@/features/clients/components/profile/client-meetings-tab";
import { ClientNotesTab } from "@/features/clients/components/profile/client-notes-tab";
import { ClientActivityTab } from "@/features/clients/components/profile/client-activity-tab";
import { clientQueryKeys } from "@/features/clients/components/profile/use-client-profile-data";

export const CLIENT_TABS: { id: ClientTabId; label: string; icon: ComponentType<{ className?: string }> }[] = [
  { id: "overview", label: "Overview", icon: LayoutGrid },
  { id: "projects", label: "Projects", icon: FolderKanban },
  { id: "meetings", label: "Meetings", icon: CalendarDays },
  { id: "notes", label: "Notes", icon: NotebookPen },
  { id: "activity", label: "Activity", icon: History },
];
const isTab = (v: string | null): v is ClientTabId => CLIENT_TABS.some((t) => t.id === v);

export function ClientTabs({ active, onChange, counts }: {
  active: ClientTabId;
  onChange: (t: ClientTabId) => void;
  counts?: Partial<Record<ClientTabId, number | undefined>>;
}) {
  return (
    <nav className="hide-scrollbar -mb-px flex gap-1 overflow-x-auto" role="tablist" aria-label="Client profile sections">
      {CLIENT_TABS.map(({ id, label, icon: Icon }) => {
        const on = active === id;
        const n = counts?.[id];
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
            {typeof n === "number" && n > 0 && (
              <span className={cn("rounded-full px-1.5 text-[11px] font-bold", on ? "bg-brand-soft text-primary" : "bg-secondary text-muted-foreground")}>{n}</span>
            )}
          </button>
        );
      })}
    </nav>
  );
}

/** Client profile — route /clients/:clientId where :clientId is the public client ID (CL-2026-0001). */
export default function ClientDetailPage() {
  const { clientId: routeCode } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get("tab");
  const activeTab: ClientTabId = isTab(tabParam) ? tabParam : "overview";
  const [pending, setPending] = useState<"deactivate" | "activate" | null>(null);

  const setTab = (t: ClientTabId) => {
    const next = new URLSearchParams(searchParams);
    if (t === "overview") next.delete("tab");
    else next.set("tab", t);
    setSearchParams(next, { replace: true });
  };

  const { data: client, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: clientQueryKeys.detail(String(routeCode)),
    queryFn: ({ signal }) => getClient(routeCode as string, signal),
    enabled: !!routeCode,
  });

  // Old numeric URL (/clients/1) → canonical /clients/CL-2026-0001, keeping the tab.
  const canonical = canonicalClientPath(routeCode, client?.client_code);
  useEffect(() => {
    if (canonical && client) queryClient.setQueryData(clientQueryKeys.detail(client.client_code), client);
  }, [canonical, client, queryClient]);

  const afterStatusChange = (updated?: ClientBackend) => {
    queryClient.invalidateQueries({ queryKey: ["clients"] });
    queryClient.invalidateQueries({ queryKey: ["client"] });
    queryClient.invalidateQueries({ queryKey: ["projects"] });
    if (updated) queryClient.setQueryData(clientQueryKeys.detail(updated.client_code), (old: ClientBackend | undefined) => ({ ...old, ...updated }));
    setPending(null);
  };

  const deactivate = useMutation({
    mutationFn: (c: ClientBackend) => deactivateClient(c.client_code),
    onSuccess: (res) => {
      afterStatusChange();
      toast.success(res?.message || "Client deactivated.");
    },
    onError: (err) => {
      setPending(null);
      toast.error(extractApiErrorMessage(err, "Failed to deactivate client.").message);
    },
  });

  const activate = useMutation({
    mutationFn: (c: ClientBackend) => activateClient(c.client_code),
    onSuccess: (updated) => {
      afterStatusChange(updated);
      toast.success("Client reactivated.");
    },
    onError: (err) => {
      setPending(null);
      toast.error(extractApiErrorMessage(err, "Failed to reactivate client.").message);
    },
  });

  if (canonical) {
    return <Navigate to={`${canonical}${searchParams.toString() ? `?${searchParams}` : ""}`} replace />;
  }

  if (isLoading) {
    return (
      <AppLayout>
        <div className="space-y-5" role="status" aria-label="Loading client">
          <div className="h-4 w-28 animate-pulse rounded bg-secondary/70" />
          <div className="h-[300px] animate-pulse rounded-[24px] bg-secondary/60" />
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="h-64 animate-pulse rounded-2xl bg-secondary/60" />
            <div className="h-64 animate-pulse rounded-2xl bg-secondary/60" />
          </div>
        </div>
      </AppLayout>
    );
  }

  if (isError || !client) {
    const notFound = (error as { status?: number | null } | null)?.status === 404 || !isError;
    return (
      <AppLayout>
        <div className="flex h-[400px] flex-col items-center justify-center gap-3 text-center">
          <AlertTriangle className="h-10 w-10 text-muted-foreground/40" />
          <h2 className="text-[18px] font-semibold text-foreground">{notFound ? "Client not found" : "Unable to load client"}</h2>
          <p className="max-w-sm text-[13px] text-muted-foreground">
            {notFound ? `No client has the ID ${routeCode}.` : extractApiErrorMessage(error, "Please try again.").message}
          </p>
          {!notFound && (
            <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => void refetch()} disabled={isFetching}>
              <RefreshCcw className={cn("mr-2 h-3.5 w-3.5", isFetching && "animate-spin")} /> Retry
            </Button>
          )}
          <Link to="/clients" className="text-sm text-primary hover:underline">Return to Clients</Link>
        </div>
      </AppLayout>
    );
  }

  const active = String(client.status).toUpperCase() === "ACTIVE";
  const busy = deactivate.isPending || activate.isPending;

  const actions = (
    <>
      <Button
        variant="outline"
        size="sm"
        className="h-9 gap-2 rounded-xl text-[13px]"
        onClick={() => navigate(`${clientProfilePath(client.client_code)}/edit`)}
      >
        <Pencil className="h-3.5 w-3.5" /> Edit
      </Button>
      {active ? (
        <Button
          variant="outline"
          size="sm"
          className="h-9 gap-2 rounded-xl border-red-200 text-[13px] text-red-600 hover:bg-red-50 hover:text-red-700"
          onClick={() => setPending("deactivate")}
          disabled={busy}
        >
          {deactivate.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Ban className="h-3.5 w-3.5" />} Deactivate
        </Button>
      ) : (
        <Button
          variant="outline"
          size="sm"
          className="h-9 gap-2 rounded-xl border-emerald-200 text-[13px] text-emerald-700 hover:bg-emerald-50"
          onClick={() => setPending("activate")}
          disabled={busy}
        >
          {activate.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />} Reactivate
        </Button>
      )}
    </>
  );

  return (
    <AppLayout>
      <Link to="/clients" className="mb-5 inline-flex items-center gap-1.5 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground">
        <ArrowLeft className="h-4 w-4" />
        Back to Clients
      </Link>

      {!active && (
        <div className="mb-4 flex items-start gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-[13px] text-slate-700">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <p>This client is inactive. It's hidden from the client list and pickers; history is kept. Reactivate it to add projects or meetings.</p>
        </div>
      )}

      <ClientProfileHeader
        client={client}
        actions={actions}
        tabs={
          <ClientTabs
            active={activeTab}
            onChange={setTab}
            counts={{ projects: client.project_count, meetings: client.meeting_count, notes: client.note_count }}
          />
        }
      />

      <div role="tabpanel" id={`panel-${activeTab}`} aria-labelledby={`tab-${activeTab}`}>
        {activeTab === "overview" && <ClientOverviewTab client={client} onOpenTab={setTab} />}
        {activeTab === "projects" && (
          <ClientProjectsTab code={client.client_code} clientPk={client.id} clientName={client.company_name} canCreate={active} />
        )}
        {activeTab === "meetings" && <ClientMeetingsTab code={client.client_code} client={client} canSchedule={active} />}
        {activeTab === "notes" && <ClientNotesTab code={client.client_code} clientName={client.company_name} generalNote={client.notes} />}
        {activeTab === "activity" && <ClientActivityTab code={client.client_code} clientName={client.company_name} />}
      </div>

      <ConfirmDialog
        open={pending === "deactivate"}
        title={`Deactivate ${client.company_name}?`}
        description={
          <>
            <p>The client is not deleted. Its status becomes <strong>Inactive</strong>: it leaves the default client list and the project and meeting pickers.</p>
            <p>Projects, meetings, notes and activity are kept, and you can reactivate the client here at any time.</p>
          </>
        }
        confirmLabel="Deactivate"
        pendingLabel="Deactivating..."
        pending={deactivate.isPending}
        onConfirm={() => deactivate.mutate(client)}
        onCancel={() => setPending(null)}
      />
      <ConfirmDialog
        open={pending === "activate"}
        tone="default"
        title={`Reactivate ${client.company_name}?`}
        description={<p>The client returns to the client list and can be used for new projects and meetings again.</p>}
        confirmLabel="Reactivate"
        pendingLabel="Reactivating..."
        pending={activate.isPending}
        onConfirm={() => activate.mutate(client)}
        onCancel={() => setPending(null)}
      />
    </AppLayout>
  );
}
