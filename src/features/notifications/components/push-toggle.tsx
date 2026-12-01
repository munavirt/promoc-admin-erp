import { BellOff, BellRing, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useWebPush } from "../hooks/use-web-push";

type ToggleState = ReturnType<typeof useWebPush>["state"];

const STATE_TEXT: Record<ToggleState, string> = {
  loading: "Checking this browser…",
  error: "Couldn't check browser notifications.",
  unsupported: "This browser doesn't support notifications.",
  insecure: "Browser notifications need a secure (HTTPS) connection.",
  "server-disabled": "Browser notifications aren't set up on the server yet.",
  denied: "Blocked in this browser. Allow notifications for this site in your browser settings.",
  off: "Get an alert on this device when an invoice becomes overdue.",
  on: "On for this browser.",
};

export function pushToggleText(state: ToggleState): string {
  return STATE_TEXT[state];
}

/** Browser (Web Push) notifications on/off for this device. Permission is requested on click only. */
export function PushToggle({ className, compact }: { className?: string; compact?: boolean }) {
  const { state, enable, disable, isBusy, retry } = useWebPush();
  const on = state === "on";

  return (
    <div className={cn("flex items-center gap-3", className)}>
      <span
        className={cn(
          "flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
          on ? "bg-brand-soft text-primary" : "bg-secondary text-muted-foreground",
        )}
      >
        {on ? <BellRing className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[12.5px] font-semibold text-foreground">Browser notifications</p>
        <p className={cn("text-[11.5px] leading-snug text-muted-foreground", compact && "line-clamp-2")}>{pushToggleText(state)}</p>
      </div>
      {state === "loading" && <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted-foreground" />}
      {state === "error" && (
        <button type="button" onClick={retry} className="shrink-0 rounded-full px-3 py-1.5 text-[12px] font-semibold text-primary hover:bg-brand-soft">
          Retry
        </button>
      )}
      {(state === "off" || state === "on") && (
        <button
          type="button"
          disabled={isBusy}
          onClick={on ? disable : enable}
          className={cn(
            "flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold transition-colors disabled:opacity-60",
            on ? "text-muted-foreground hover:bg-secondary hover:text-foreground" : "bg-primary text-white hover:bg-primary/90",
          )}
        >
          {isBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {on ? "Turn off" : "Enable"}
        </button>
      )}
    </div>
  );
}
