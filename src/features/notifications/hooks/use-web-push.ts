import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { getPushConfig } from "@/api/notifications.api";
import { extractApiErrorMessage } from "@/infrastructure/apiClient";
import { useStore } from "@/store";
import {
  NAVIGATE_MESSAGE,
  disablePush,
  enablePush,
  pushSupported,
  readPushState,
  safeInternalPath,
  syncPushSubscription,
  type PushState,
} from "../lib/web-push";

/** Kept outside ["notifications"] so marking notifications read does not re-check push. */
export const webPushKeys = {
  config: ["web-push", "config"] as const,
  state: (publicKey: string) => ["web-push", "state", publicKey] as const,
};

export function useWebPush() {
  const queryClient = useQueryClient();
  const configQuery = useQuery({
    queryKey: webPushKeys.config,
    queryFn: ({ signal }) => getPushConfig(signal),
    staleTime: Infinity,
    enabled: pushSupported(),
  });
  const config = configQuery.data;
  const stateQuery = useQuery({
    queryKey: webPushKeys.state(config?.public_key ?? ""),
    queryFn: () => readPushState(config!),
    enabled: Boolean(config),
    staleTime: Infinity,
  });

  const setState = (next: PushState) => queryClient.setQueryData(webPushKeys.state(config?.public_key ?? ""), next);

  const enable = useMutation({
    mutationFn: () => enablePush(config),
    onSuccess: (next) => {
      setState(next);
      if (next === "on") toast.success("Browser notifications are on.");
      else if (next === "denied") toast.error("Notifications are blocked for this site in your browser settings.");
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "Could not turn on browser notifications.").message),
  });

  const disable = useMutation({
    mutationFn: () => disablePush(),
    onSuccess: (next) => {
      setState(next);
      toast.success("Browser notifications are off.");
    },
    onError: (err) => {
      void queryClient.invalidateQueries({ queryKey: ["web-push", "state"] });
      toast.error(extractApiErrorMessage(err, "Could not turn off browser notifications.").message);
    },
  });

  let state: PushState | "loading" | "error";
  if (!pushSupported()) state = "unsupported";
  else if (configQuery.isError) state = "error";
  else if (!config || stateQuery.isLoading) state = "loading";
  else state = stateQuery.data ?? "off";

  return {
    state,
    enable: () => enable.mutate(),
    disable: () => disable.mutate(),
    isBusy: enable.isPending || disable.isPending,
    retry: () => void configQuery.refetch(),
  };
}

/**
 * Mounted once inside the router for signed-in users:
 * - routes notification clicks from /sw.js in this tab (no full reload),
 * - re-registers an existing browser subscription under the current account.
 */
export function WebPushBridge() {
  const navigate = useNavigate();
  const userId = useStore((s) => s.currentUser?.id);
  const syncedFor = useRef<string | null>(null);

  useEffect(() => {
    if (!pushSupported()) return;
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type !== NAVIGATE_MESSAGE) return;
      const path = safeInternalPath(event.data.url, window.location.origin);
      if (path) navigate(path);
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [navigate]);

  useEffect(() => {
    if (!userId || !pushSupported() || syncedFor.current === String(userId)) return;
    syncedFor.current = String(userId);
    void getPushConfig()
      .then((cfg) => syncPushSubscription(cfg))
      .catch(() => undefined);
  }, [userId]);

  return null;
}
