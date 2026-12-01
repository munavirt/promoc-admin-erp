/* PromoCraft service worker: Web Push only (no caching, no offline mode).
 *
 * Payload (from the backend, notifications/webpush.py):
 *   { title, body, tag, url: "/notifications/<id>/open" }
 * It never contains invoice ids or amounts. The /notifications/<id>/open page loads the
 * notification with the user's session (redirecting to login first if needed) and then
 * opens its invoice.
 */

const DEFAULT_TITLE = "PromoCraft";
/** Message an open PromoCraft tab listens for (src/features/notifications/lib/web-push.ts). */
const NAVIGATE_MESSAGE = "promocraft:navigate";

/** Only same-origin app paths may be opened from a notification. */
function safeAppUrl(raw) {
  try {
    const url = new URL(typeof raw === "string" && raw ? raw : "/notifications", self.location.origin);
    if (url.origin !== self.location.origin) return new URL("/notifications", self.location.origin).href;
    return url.href;
  } catch (e) {
    return new URL("/notifications", self.location.origin).href;
  }
}

function parsePayload(event) {
  if (!event.data) return {};
  try {
    return event.data.json() || {};
  } catch (e) {
    return { body: event.data.text() };
  }
}

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  const data = parsePayload(event);
  const title = typeof data.title === "string" && data.title ? data.title : DEFAULT_TITLE;
  event.waitUntil(
    self.registration.showNotification(title, {
      body: typeof data.body === "string" ? data.body : "",
      tag: typeof data.tag === "string" ? data.tag : undefined,
      data: { url: safeAppUrl(data.url) },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = safeAppUrl(event.notification.data && event.notification.data.url);
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      // Reuse an open PromoCraft tab: focus it and let the app route in place (no reload).
      for (const client of windows) {
        if (new URL(client.url).origin === self.location.origin && "focus" in client) {
          client.postMessage({ type: NAVIGATE_MESSAGE, url: target });
          return client.focus();
        }
      }
      return self.clients.openWindow ? self.clients.openWindow(target) : undefined;
    }),
  );
});
