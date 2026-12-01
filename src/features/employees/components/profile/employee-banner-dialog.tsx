import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  BANNER_ACCEPT,
  removeEmployeeBanner,
  uploadEmployeeBanner,
  validateBannerFile,
  type EmployeeBackend,
} from "@/api/employees.api";
import { extractApiErrorMessage } from "@/infrastructure/apiClient";
import { BannerBackdrop } from "./employee-profile-header";

interface EmployeeBannerDialogProps {
  employee: EmployeeBackend;
  /** Object URL of the current banner, if loaded. */
  currentSrc: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Upload / replace / remove the profile banner, with a preview before saving. */
export function EmployeeBannerDialog({ employee, currentSrc, open, onOpenChange }: EmployeeBannerDialogProps) {
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setFile(null);
      setError(null);
    }
  }, [open]);

  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const onSaved = (updated: EmployeeBackend, message: string) => {
    queryClient.setQueryData(["employee", employee.employee_id], updated);
    queryClient.invalidateQueries({ queryKey: ["employee", employee.employee_id] });
    queryClient.invalidateQueries({ queryKey: ["employees"] });
    toast.success(message);
    onOpenChange(false);
  };
  const onFailed = (err: unknown, fallback: string) => {
    const { message, fieldErrors } = extractApiErrorMessage(err, fallback);
    setError(fieldErrors?.banner?.[0] ?? message);
  };

  const upload = useMutation({
    mutationFn: (f: File) => uploadEmployeeBanner(employee.employee_id, f),
    onSuccess: (updated) => onSaved(updated, "Banner updated."),
    onError: (err) => onFailed(err, "Could not upload the banner."),
  });
  const remove = useMutation({
    mutationFn: () => removeEmployeeBanner(employee.employee_id),
    onSuccess: (updated) => onSaved(updated, "Banner removed."),
    onError: (err) => onFailed(err, "Could not remove the banner."),
  });
  const pending = upload.isPending || remove.isPending;

  const pick = (f: File | undefined) => {
    if (!f) return;
    const problem = validateBannerFile(f);
    setError(problem);
    setFile(problem ? null : f);
  };

  const shown = preview ?? currentSrc;

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!pending) onOpenChange(v); }}>
      <DialogContent className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>Profile banner</DialogTitle>
          <DialogDescription className="text-[13px]">
            A wide image works best (about 1600 × 400). JPG, PNG or WebP, up to 5 MB.
          </DialogDescription>
        </DialogHeader>

        <div className="relative h-36 overflow-hidden rounded-[16px] ring-1 ring-border/70">
          <BannerBackdrop src={shown} />
          {preview && (
            <span className="absolute top-2 left-2 rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-semibold text-foreground shadow-sm">
              Preview — not saved yet
            </span>
          )}
        </div>

        <input
          ref={inputRef}
          type="file"
          accept={BANNER_ACCEPT}
          className="hidden"
          aria-label="Choose banner image"
          onChange={(e) => {
            pick(e.target.files?.[0]);
            e.target.value = "";
          }}
        />

        {error && <p role="alert" className="text-[12.5px] text-negative">{error}</p>}

        <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          <div>
            {employee.banner_url && !file && (
              <Button
                variant="ghost"
                size="sm"
                className="gap-1.5 text-negative hover:bg-negative-soft hover:text-negative"
                onClick={() => remove.mutate()}
                disabled={pending}
              >
                {remove.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                Remove banner
              </Button>
            )}
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => inputRef.current?.click()} disabled={pending} className="gap-1.5">
              <ImagePlus className="h-3.5 w-3.5" /> {file || employee.banner_url ? "Choose another" : "Choose image"}
            </Button>
            <Button size="sm" onClick={() => file && upload.mutate(file)} disabled={!file || pending} className="gap-1.5">
              {upload.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Save banner
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
