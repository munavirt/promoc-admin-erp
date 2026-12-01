/**
 * Browser Web Push for PromoCraft notifications.
 *
 * - Permission is requested only from enablePush(), i.e. after the user clicks "Enable".
 * - The service worker (/sw.js) shows pushes and, on click, opens /notifications/<id>/open.
 * - Subscriptions are stored on the backend per user (POST /notifications/push/subscriptions/).
 * - Logging out drops this browser's subscription so the next person on the browser does not
 *   receive the previous user's notifications; the backend forgets it on the next push (410).
 */
import {
  getPushConfig,
  registerPushSubscription,
  removePushSubscription,
  type PushConfig,
  type PushSubscriptionJSONBody,
} from "@/api/notifications.api";

export const SW_URL = "/sw.js";
export const SW_SCOPE = "/";
/** Posted by /sw.js to an open tab when a notification is clicked. */
export const NAVIGATE_MESSAGE = "promocraft:navigate";

export type PushState =
  | "unsupported" // no Service Worker / Push / Notification API
  | "insecure" // not HTTPS (or localhost)
  | "server-disabled" // backend has no VAPID keys
  | "denied" // user blocked notifications for this site
  | "off"
  | "on";

/** VAPID public key (base64url) → bytes for PushManager.subscribe(). */
export function urlBase64ToUint8Array(base64Url: string): Uint8Array {
  const padding = "=".repeat((4 - (base64Url.length % 4)) % 4);
  const base64 = (base64Url + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
}

/** True when the subscription was made with this VAPID key (keys rotated → resubscribe). */
export function subscriptionMatchesKey(sub: Pick<PushSubscription, "options">, publicKey: string): boolean {
  const current = sub.options?.applicationServerKey;
  if (!current) return false;
  const a = new Uint8Array(current as ArrayBuffer);
  const b = urlBase64ToUint8Array(publicKey);
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

export function pushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof navigator !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

/** Only internal app paths may be opened from a push message. */
export function safeInternalPath(url: unknown, origin: string): string | null {
  if (typeof url !== "string" || !url) return null;
  try {
    const parsed = new URL(url, origin);
    if (parsed.origin !== origin) return null;
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return null;
  }
}

async function getRegistration(): Promise<ServiceWorkerRegistration | undefined> {
  if (!pushSupported()) return undefined;
  return navigator.serviceWorker.getRegistration(SW_SCOPE);
}

async function getExistingSubscription(): Promise<PushSubscription | null> {
  const reg = await getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}

function toBody(sub: PushSubscription): PushSubscriptionJSONBody {
  const json = sub.toJSON();
  return {
    endpoint: sub.endpoint,
    expirationTime: json.expirationTime ?? null,
    keys: { p256dh: json.keys?.p256dh ?? "", auth: json.keys?.auth ?? "" },
  };
}

export async function readPushState(config: PushConfig): Promise<PushState> {
  if (!pushSupported()) return "unsupported";
  if (!window.isSecureContext) return "insecure";
  if (!config.enabled || !config.public_key) return "server-disabled";
  if (Notification.permission === "denied") return "denied";
  if (Notification.permission !== "granted") return "off";
  const sub = await getExistingSubscription();
  return sub && subscriptionMatchesKey(sub, config.public_key) ? "on" : "off";
}

/** Call only from a user click: this is where the browser permission prompt appears. */
export async function enablePush(config?: PushConfig): Promise<PushState> {
  if (!pushSupported()) return "unsupported";
  if (!window.isSecureContext) return "insecure";
  const cfg = config ?? (await getPushConfig());
  if (!cfg.enabled || !cfg.public_key) return "server-disabled";
  if (Notification.permission === "denied") return "denied";

  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "denied" : "off";

  const reg = await navigator.serviceWorker.register(SW_URL, { scope: SW_SCOPE });
  await navigator.serviceWorker.ready;

  let sub = await reg.pushManager.getSubscription();
  if (sub && !subscriptionMatchesKey(sub, cfg.public_key)) {
    await sub.unsubscribe();
    sub = null;
  }
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(cfg.public_key) as BufferSource,
    });
  }
  try {
    await registerPushSubscription(toBody(sub));
  } catch (err) {
    // The server did not store it: do not leave a browser subscription nobody will use.
    await sub.unsubscribe().catch(() => undefined);
    throw err;
  }
  return "on";
}

export async function disablePush(): Promise<PushState> {
  const sub = await getExistingSubscription();
  if (sub) {
    const { endpoint } = sub;
    await sub.unsubscribe();
    await removePushSubscription(endpoint);
  }
  return "off";
}

/**
 * On app start for a signed-in user: re-send this browser's existing subscription so the
 * backend has it under the current account, or drop it if the server keys changed.
 * Never prompts for permission and never creates a new subscription.
 */
export async function syncPushSubscription(config: PushConfig): Promise<void> {
  if (!pushSupported() || Notification.permission !== "granted") return;
  if (!config.enabled || !config.public_key) return;
  const sub = await getExistingSubscription();
  if (!sub) return;
  if (!subscriptionMatchesKey(sub, config.public_key)) {
    await sub.unsubscribe();
    return;
  }
  await registerPushSubscription(toBody(sub));
}

/** On logout: stop this browser from receiving the signed-out user's pushes. */
export async function dropBrowserPushSubscription(): Promise<void> {
  try {
    const sub = await getExistingSubscription();
    await sub?.unsubscribe();
  } catch {
    // Best effort; the backend removes dead endpoints when the push service reports them gone.
  }
}
