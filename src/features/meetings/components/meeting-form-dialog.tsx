import { useEffect, useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Loader2, Search, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormField, inputClass } from "@/components/shared/form-field";
import { cn } from "@/lib/utils";
import {
  localTodayISO,
  MEETING_TYPE_LABELS,
  MEETING_TYPES,
  type MeetingBackend,
} from "@/api/meetings.api";
import { listAllEmployees } from "@/api/employees.api";
import { listAllProjects, projectClientId } from "@/api/projects.api";
import { listAllClients } from "@/api/clients.api";
import { extractApiErrorMessage } from "@/infrastructure/apiClient";
import {
  emptyMeetingForm,
  MEETING_FORM_FIELDS,
  meetingSchema,
  meetingToForm,
  refreshAfterMeetingChange,
  saveMeeting,
  type MeetingFormValues,
} from "../lib/meeting-form";

interface MeetingFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** When set, the dialog edits this meeting (PATCH) instead of scheduling a new one (POST). */
  meeting?: MeetingBackend | null;
  /** New meetings only: preselect this client (Client profile → Schedule meeting). */
  defaultClient?: { id: number | string; company_name: string } | null;
}

/** One selectable attendee in the picker. */
interface AttendeeOption {
  id: number;
  name: string;
  designation: string;
  /** Already on the meeting but no longer ACTIVE — kept so saving doesn't silently drop them. */
  inactive?: boolean;
}

/**
 * Active employees, plus the meeting's current attendees that are no longer active
 * (edit mode), so every existing attendee stays visible and removable.
 */
export function buildAttendeeOptions(
  active: Array<{ id: number | string; name: string; designation?: string }>,
  current: Array<{ id: number; name: string; designation?: string }> = [],
): AttendeeOption[] {
  const options: AttendeeOption[] = active.map((e) => ({ id: Number(e.id), name: e.name, designation: e.designation || "" }));
  const known = new Set(options.map((o) => o.id));
  for (const a of current) {
    if (!known.has(a.id)) options.push({ id: a.id, name: a.name, designation: a.designation || "", inactive: true });
  }
  return options;
}

/** "Schedule meeting" (POST /api/meetings/) and "Edit meeting" (PATCH /api/meetings/{id}/) dialog. */
export function MeetingFormDialog({ open, onOpenChange, meeting = null, defaultClient = null }: MeetingFormDialogProps) {
  const queryClient = useQueryClient();
  const [attendeeSearch, setAttendeeSearch] = useState("");
  const editing = meeting !== null;

  const form = useForm<MeetingFormValues>({
    resolver: zodResolver(meetingSchema),
    defaultValues: emptyMeetingForm(localTodayISO()),
  });
  const { register, handleSubmit, reset, setError, control, watch, setValue, formState: { errors } } = form;
  const selectedClient = watch("client");
  const selectedProject = watch("project");

  useEffect(() => {
    if (open) {
      reset(meeting ? meetingToForm(meeting) : emptyMeetingForm(localTodayISO(), defaultClient?.id));
      setAttendeeSearch("");
    }
  }, [open, meeting, reset, defaultClient?.id]);

  // Pickers: only active employees can be added; archived projects are never listed by the API.
  const employeesQuery = useQuery({
    // Same cache entry as the project / task forms' employee pickers.
    queryKey: ["employees", "active"],
    queryFn: ({ signal }) => listAllEmployees({ status: "ACTIVE" }, signal),
    enabled: open,
    staleTime: 60_000,
  });
  const projectsQuery = useQuery({
    queryKey: ["projects", "all", "picker"],
    queryFn: ({ signal }) => listAllProjects({ ordering: "-created_at" }, signal),
    enabled: open,
    staleTime: 60_000,
  });

  const clientsQuery = useQuery({
    queryKey: ["clients", "all", "picker"],
    queryFn: ({ signal }) => listAllClients({}, signal),
    enabled: open,
    staleTime: 60_000,
  });
  // Active clients, plus the meeting's / preset client if it is not in that list (inactive).
  const clientOptions = useMemo(() => {
    const list = (clientsQuery.data ?? []).map((c) => ({ id: String(c.id), name: c.company_name }));
    const keep = meeting?.client
      ? { id: String(meeting.client), name: `${meeting.client_name ?? "Client"}` }
      : defaultClient
        ? { id: String(defaultClient.id), name: defaultClient.company_name }
        : null;
    if (keep && !list.some((c) => c.id === keep.id)) list.unshift(keep);
    return list;
  }, [clientsQuery.data, meeting, defaultClient]);

  const attendeeOptions = useMemo(
    () => buildAttendeeOptions(employeesQuery.data ?? [], meeting?.attendee_details ?? []),
    [employeesQuery.data, meeting],
  );
  const activeCount = attendeeOptions.filter((o) => !o.inactive).length;
  const filteredEmployees = useMemo(() => {
    const q = attendeeSearch.trim().toLowerCase();
    if (!q) return attendeeOptions;
    return attendeeOptions.filter((o) => [o.name, o.designation].some((v) => v.toLowerCase().includes(q)));
  }, [attendeeOptions, attendeeSearch]);

  // Keep an archived project selectable when editing (the API never lists archived projects).
  // With a client chosen, only that client's projects are offered.
  const projectOptions = useMemo(() => {
    const list = (projectsQuery.data ?? [])
      .filter((p) => !selectedClient || projectClientId(p) === selectedClient)
      .map((p) => ({ id: String(p.id), name: p.project_name }));
    if (meeting?.project && !list.some((p) => p.id === String(meeting.project))) {
      list.unshift({ id: String(meeting.project), name: `${meeting.project_name ?? "Project"} (archived)` });
    }
    return list;
  }, [projectsQuery.data, meeting, selectedClient]);

  // Picking a project fills its client; changing the client clears a project of another client.
  useEffect(() => {
    if (!selectedProject) return;
    const project = (projectsQuery.data ?? []).find((p) => String(p.id) === selectedProject);
    const owner = project ? projectClientId(project) : null;
    if (owner && owner !== selectedClient) {
      if (!selectedClient) setValue("client", owner);
      else setValue("project", "");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedProject, selectedClient, projectsQuery.data]);

  const mutation = useMutation({
    mutationFn: (values: MeetingFormValues) => saveMeeting(values, meeting),
    onSuccess: (saved) => {
      refreshAfterMeetingChange(queryClient);
      const description =
        saved.attendee_count > 0
          ? `${saved.title} · ${saved.attendee_count} attendee${saved.attendee_count === 1 ? "" : "s"}`
          : saved.title;
      toast.success(editing ? "Meeting updated successfully" : "Meeting scheduled", { description });
      onOpenChange(false);
    },
    onError: (err) => {
      const { message, fieldErrors } = extractApiErrorMessage(
        err,
        editing ? "Could not update the meeting." : "Could not schedule the meeting.",
      );
      let mapped = false;
      const other: string[] = [];
      for (const [field, msgs] of Object.entries(fieldErrors ?? {})) {
        if ((MEETING_FORM_FIELDS as readonly string[]).includes(field) && msgs.length) {
          setError(field as keyof MeetingFormValues, { type: "server", message: msgs[0] });
          mapped = true;
        } else if (msgs.length) {
          other.push(msgs[0]);
        }
      }
      if (other.length) toast.error(other.join(" · "));
      else if (!mapped) toast.error(message);
    },
  });

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!mutation.isPending) onOpenChange(v); }}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit meeting" : "Schedule meeting"}</DialogTitle>
          <DialogDescription className="text-[13px]">
            {editing
              ? "Changes are saved to this meeting and shown on each attendee's profile."
              : "Saved to PromoCraft and shown on each attendee's profile. Attendees are optional."}
          </DialogDescription>
        </DialogHeader>

        <form
          id="meeting-form"
          noValidate
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={handleSubmit((values) => mutation.mutate(values))}
        >
          <FormField label="Title" htmlFor="m-title" error={errors.title?.message} className="sm:col-span-2">
            <input id="m-title" className={inputClass} placeholder="Northwind launch review" aria-invalid={!!errors.title} {...register("title")} />
          </FormField>

          <FormField label="Date" htmlFor="m-date" error={errors.date?.message}>
            <input id="m-date" type="date" className={inputClass} aria-invalid={!!errors.date} {...register("date")} />
          </FormField>
          <FormField label="Type" htmlFor="m-type" error={errors.meeting_type?.message}>
            <select id="m-type" className={inputClass} {...register("meeting_type")}>
              {MEETING_TYPES.map((t) => (
                <option key={t} value={t}>{MEETING_TYPE_LABELS[t]}</option>
              ))}
            </select>
          </FormField>

          <FormField label="Start time" htmlFor="m-start" error={errors.start_time?.message}>
            <input id="m-start" type="time" className={inputClass} aria-invalid={!!errors.start_time} {...register("start_time")} />
          </FormField>
          <FormField label="End time" htmlFor="m-end" error={errors.end_time?.message}>
            <input id="m-end" type="time" className={inputClass} aria-invalid={!!errors.end_time} {...register("end_time")} />
          </FormField>

          <FormField
            label="Meeting link"
            htmlFor="m-link"
            optional
            error={errors.meeting_link?.message}
            hint="Google Meet, Zoom, Teams or any https:// link."
            className="sm:col-span-2"
          >
            <input
              id="m-link"
              type="url"
              inputMode="url"
              className={inputClass}
              placeholder="https://meet.google.com/abc-defg-hij"
              aria-invalid={!!errors.meeting_link}
              {...register("meeting_link")}
            />
          </FormField>

          <FormField label="Client" htmlFor="m-client" optional error={errors.client?.message}>
            <select id="m-client" className={inputClass} disabled={clientsQuery.isLoading} {...register("client")}>
              <option value="">{clientsQuery.isLoading ? "Loading clients…" : "No client"}</option>
              {clientOptions.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            {clientsQuery.isError && <p className="mt-1.5 text-[12px] text-negative">Clients could not be loaded.</p>}
          </FormField>

          <FormField label="Project" htmlFor="m-project" optional error={errors.project?.message}>
            <select id="m-project" className={inputClass} disabled={projectsQuery.isLoading} {...register("project")}>
              <option value="">{projectsQuery.isLoading ? "Loading projects…" : "No project"}</option>
              {projectOptions.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
            {projectsQuery.isError && <p className="mt-1.5 text-[12px] text-negative">Projects could not be loaded.</p>}
          </FormField>

          <Controller
            control={control}
            name="attendees"
            render={({ field }) => {
              const selected = new Set(field.value);
              const toggle = (id: number) => {
                const next = new Set(selected);
                if (next.has(id)) next.delete(id);
                else next.add(id);
                field.onChange(Array.from(next));
              };
              const chosen = attendeeOptions.filter((o) => selected.has(o.id));
              return (
                <FormField
                  label={`Attendees${selected.size ? ` (${selected.size})` : ""}`}
                  optional
                  error={errors.attendees?.message as string | undefined}
                  className="sm:col-span-2"
                >
                  {chosen.length > 0 && (
                    <div className="mb-2 flex flex-wrap gap-1.5">
                      {chosen.map((e) => (
                        <span key={e.id} className="inline-flex items-center gap-1 rounded-full bg-brand-soft py-0.5 pr-1 pl-2.5 text-[12px] font-semibold text-[#004fcc]">
                          {e.name}
                          {e.inactive && <span className="font-normal opacity-70">(inactive)</span>}
                          <button type="button" onClick={() => toggle(e.id)} aria-label={`Remove ${e.name}`} className="rounded-full p-0.5 hover:bg-white/70">
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="rounded-[12px] border border-input bg-card">
                    <div className="relative border-b border-hairline">
                      <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-subtle" />
                      <input
                        value={attendeeSearch}
                        onChange={(e) => setAttendeeSearch(e.target.value)}
                        placeholder="Search employees"
                        aria-label="Search employees"
                        className="h-9 w-full rounded-t-[12px] bg-transparent pr-3 pl-8 text-[13px] outline-none"
                      />
                    </div>
                    <ul className="max-h-44 overflow-y-auto p-1" role="listbox" aria-multiselectable="true" aria-label="Employees">
                      {employeesQuery.isLoading && <li className="px-3 py-2 text-[12.5px] text-muted-foreground">Loading employees…</li>}
                      {employeesQuery.isError && <li className="px-3 py-2 text-[12.5px] text-negative">Employees could not be loaded.</li>}
                      {employeesQuery.isSuccess && filteredEmployees.length === 0 && (
                        <li className="px-3 py-3 text-center text-[12.5px] text-muted-foreground">
                          {activeCount === 0 && !attendeeSearch.trim()
                            ? "No active employees yet. You can still schedule this meeting without attendees."
                            : "No employees match your search."}
                        </li>
                      )}
                      {filteredEmployees.map((e) => {
                        const on = selected.has(e.id);
                        return (
                          <li key={e.id}>
                            <button
                              type="button"
                              role="option"
                              aria-selected={on}
                              onClick={() => toggle(e.id)}
                              className={cn(
                                "flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-1.5 text-left text-[13px] transition-colors",
                                on ? "bg-brand-soft" : "hover:bg-secondary",
                              )}
                            >
                              <span className={cn("flex h-4 w-4 shrink-0 items-center justify-center rounded border", on ? "border-primary bg-primary text-white" : "border-input bg-card")}>
                                {on && <Check className="h-3 w-3" />}
                              </span>
                              <span className="min-w-0 flex-1 truncate font-medium text-foreground">{e.name}</span>
                              <span className="shrink-0 truncate text-[11.5px] text-muted-foreground">
                                {e.inactive ? "Inactive" : e.designation}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </FormField>
              );
            }}
          />
        </form>

        <DialogFooter className="gap-2">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button type="submit" form="meeting-form" size="sm" disabled={mutation.isPending} className="gap-1.5">
            {mutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {mutation.isPending ? (editing ? "Saving…" : "Scheduling…") : editing ? "Save changes" : "Schedule"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
