import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, Lock, NotebookPen, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { textareaClass } from "@/components/shared/form-field";
import { cn } from "@/lib/utils";
import { addClientNote, deleteClientNote, updateClientNote, type ClientNote } from "@/api/clients.api";
import { extractApiErrorMessage } from "@/infrastructure/apiClient";
import { formatDateTime } from "@/features/employees/components/profile/profile-badges";
import { ProfilePanel, TabEmpty, TabError, TabLoading, TabPager } from "@/features/employees/components/profile/profile-tab-states";
import { useClientNotes } from "./use-client-profile-data";

export const NOTE_MAX = 5000;

/** Client-side mirror of ClientNoteSerializer.validate_body (the server re-validates). */
export function validateNoteBody(body: string): string | null {
  const v = body.trim();
  if (!v) return "Write something first.";
  if (v.length > NOTE_MAX) return `Keep notes under ${NOTE_MAX} characters.`;
  return null;
}

/**
 * Notes tab — internal notes stored in the backend:
 * GET/POST /api/clients/<code>/notes/, PATCH/DELETE /api/clients/<code>/notes/<id>/.
 * The client record's own "general note" (edited with the client form) is shown above.
 */
export function ClientNotesTab({ code, clientName, generalNote }: { code: string; clientName: string; generalNote?: string }) {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [draft, setDraft] = useState("");
  const [draftError, setDraftError] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: number; body: string } | null>(null);
  const [toDelete, setToDelete] = useState<ClientNote | null>(null);
  const query = useClientNotes(code, page);
  const rows = query.data?.results ?? [];

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["client", code] });

  const add = useMutation({
    mutationFn: (body: string) => addClientNote(code, body.trim()),
    onSuccess: () => {
      setDraft("");
      setPage(1);
      refresh();
      toast.success("Note added");
    },
    onError: (err) => setDraftError(extractApiErrorMessage(err, "Could not save the note.").message),
  });

  const save = useMutation({
    mutationFn: (n: { id: number; body: string }) => updateClientNote(code, n.id, n.body.trim()),
    onSuccess: () => {
      setEditing(null);
      refresh();
      toast.success("Note updated");
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "Could not update the note.").message),
  });

  const remove = useMutation({
    mutationFn: (n: ClientNote) => deleteClientNote(code, n.id),
    onSuccess: () => {
      setToDelete(null);
      refresh();
      toast.success("Note deleted");
    },
    onError: (err) => {
      setToDelete(null);
      toast.error(extractApiErrorMessage(err, "Could not delete the note.").message);
    },
  });

  const submit = () => {
    const err = validateNoteBody(draft);
    setDraftError(err);
    if (!err) add.mutate(draft);
  };

  return (
    <ProfilePanel
      title="Notes"
      description={
        <span className="inline-flex items-center gap-1.5">
          <Lock className="h-3.5 w-3.5" /> Internal to your team. Never shared with {clientName}.
        </span>
      }
    >
      <div className="mb-5 rounded-[16px] border border-border/70 bg-[#f8faff] p-3">
        <label htmlFor="client-note" className="sr-only">New note</label>
        <textarea
          id="client-note"
          rows={3}
          maxLength={NOTE_MAX}
          value={draft}
          onChange={(e) => { setDraft(e.target.value); if (draftError) setDraftError(null); }}
          onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === "Enter") submit(); }}
          placeholder={`Add a note about ${clientName}…`}
          className={cn(textareaClass, "bg-white")}
          aria-invalid={!!draftError}
        />
        <div className="mt-2 flex items-center justify-between gap-3">
          <p className={cn("text-[12px]", draftError ? "text-negative" : "text-muted-foreground")}>
            {draftError ?? `${draft.trim().length}/${NOTE_MAX} · Ctrl/⌘ + Enter to save`}
          </p>
          <Button size="sm" className="h-8 gap-1.5 rounded-xl text-[12.5px]" onClick={submit} disabled={add.isPending}>
            {add.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Add note
          </Button>
        </div>
      </div>

      {generalNote?.trim() && (
        <div className="mb-4 rounded-[16px] border border-amber-200/70 bg-amber-50/60 px-4 py-3">
          <p className="text-[11px] font-semibold tracking-wider text-amber-700 uppercase">General note · from the client record</p>
          <p className="mt-1 text-[13px] leading-relaxed whitespace-pre-wrap text-foreground">{generalNote}</p>
        </div>
      )}

      {query.isLoading ? (
        <TabLoading label="notes" />
      ) : query.isError ? (
        <TabError what="Notes" error={query.error} onRetry={() => void query.refetch()} />
      ) : rows.length === 0 ? (
        <TabEmpty icon={<NotebookPen className="h-5 w-5" />} title="No notes yet" description="Notes you add are saved to PromoCraft and visible to every admin." />
      ) : (
        <>
          <ul className={cn("space-y-2", query.isPlaceholderData && "opacity-60")}>
            {rows.map((n) => {
              const isEditing = editing?.id === n.id;
              return (
                <li key={n.id} className="group rounded-[16px] border border-border/60 bg-white px-4 py-3">
                  {isEditing ? (
                    <div>
                      <textarea
                        aria-label="Edit note"
                        rows={3}
                        maxLength={NOTE_MAX}
                        value={editing.body}
                        onChange={(e) => setEditing({ id: n.id, body: e.target.value })}
                        className={textareaClass}
                      />
                      <div className="mt-2 flex justify-end gap-2">
                        <Button size="sm" variant="ghost" className="h-8 text-[12.5px]" onClick={() => setEditing(null)} disabled={save.isPending}>
                          Cancel
                        </Button>
                        <Button
                          size="sm"
                          className="h-8 gap-1.5 text-[12.5px]"
                          disabled={save.isPending || validateNoteBody(editing.body) !== null}
                          onClick={() => save.mutate(editing)}
                        >
                          {save.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Save
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <p className="text-[13.5px] leading-relaxed whitespace-pre-wrap text-foreground">{n.body}</p>
                      <div className="mt-2 flex items-center justify-between gap-3">
                        <p className="text-[11.5px] text-muted-foreground">
                          {n.author_name || "Unknown"} · {formatDateTime(n.created_at)}
                          {n.updated_at && n.created_at && new Date(n.updated_at).getTime() - new Date(n.created_at).getTime() > 1000 && " · edited"}
                        </p>
                        <div className="flex gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100">
                          <button type="button" aria-label="Edit note" onClick={() => setEditing({ id: n.id, body: n.body })} className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground">
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button type="button" aria-label="Delete note" onClick={() => setToDelete(n)} className="rounded-md p-1.5 text-muted-foreground hover:bg-negative-soft hover:text-negative">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
          <TabPager page={page} count={query.data?.count ?? 0} onPageChange={setPage} />
        </>
      )}

      <ConfirmDialog
        open={toDelete !== null}
        title="Delete this note?"
        description="The note is permanently removed. The activity log keeps a record that a note was deleted."
        confirmLabel="Delete"
        pendingLabel="Deleting..."
        pending={remove.isPending}
        onConfirm={() => toDelete && remove.mutate(toDelete)}
        onCancel={() => setToDelete(null)}
      />
    </ProfilePanel>
  );
}
