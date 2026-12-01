/**
 * Invoice overdue notifications (frontend): routing to the invoice, display (client name,
 * category, no invoice id), API service calls, Web Push helpers, the service worker, and the
 * removal of the Settings pages. No network, no DOM: fake axios transport, stubbed browser
 * globals, SSR rendering, and the real /public/sw.js run in a vm sandbox.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { after, describe, it, beforeEach } from "node:test";
import type { AxiosAdapter, InternalAxiosRequestConfig } from "axios";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

process.env.VITE_API_BASE_URL ||= "http://127.0.0.1:8000/api";
const g = globalThis as unknown as Record<string, unknown>;
g.window ??= {};
// Other test files share this process and rely on their own window stubs (e.g. localStorage).
const ORIGINAL_WINDOW = g.window as Record<string, unknown>;
const ORIGINAL_NAVIGATOR = Object.getOwnPropertyDescriptor(globalThis, "navigator");

const { apiClient } = await import("../../../infrastructure/apiClient");
const api = await import("../../../api/notifications.api");
const webPush = await import("../lib/web-push");
const { NotificationCard } = await import("../components/notification-card");
const { PushToggle, pushToggleText } = await import("../components/push-toggle");
const { NotificationOpenPage, notificationDestination } = await import("../pages/notification-open-page");
const { openLabel } = await import("../pages/notifications-page");
const { NAV_GROUPS } = await import("../../../components/layout/nav-config");

const ROOT = process.cwd();
const VAPID_PUBLIC = "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U";

const overdue = {
  id: 31,
  recipient: "u-1",
  recipient_name: "Owner",
  title: "Invoice overdue",
  message: "Payment deadline for Wox Sofa Studio has passed.",
  notification_type: "INVOICE_OVERDUE",
  priority: "HIGH",
  is_read: false,
  read_at: null,
  reference_id: "12",
  reference_type: "INVOICE",
  category: "Finance · Invoice",
  created_at: new Date().toISOString(),
};

/* ─── Plumbing ────────────────────────────────────────────────────────── */

type Call = { method: string; url: string; data: unknown };

function fakeServer(respond: (c: Call) => unknown = () => ({}), fail?: (c: Call) => number | null) {
  const calls: Call[] = [];
  const adapter: AxiosAdapter = async (config: InternalAxiosRequestConfig) => {
    const call = { method: String(config.method).toUpperCase(), url: String(config.url), data: config.data ? JSON.parse(String(config.data)) : undefined };
    calls.push(call);
    const status = fail?.(call);
    if (status) {
      const err = Object.assign(new Error(`HTTP ${status}`), {
        isAxiosError: true,
        config,
        response: { status, data: { detail: "nope" }, headers: {}, config, statusText: "" },
      });
      throw err;
    }
    return { data: respond(call), status: 200, statusText: "OK", headers: {}, config, request: {} };
  };
  apiClient.defaults.adapter = adapter;
  return calls;
}

function client() {
  return new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity, gcTime: Infinity } } });
}

function render(node: ReactNode, qc: QueryClient = client(), url = "/") {
  return renderToString(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[url]}>{node}</MemoryRouter>
    </QueryClientProvider>,
  ).replace(/<!-- -->/g, "");
}

/** Fake browser Push environment. */
function installBrowser(opts: { permission?: NotificationPermission; grant?: NotificationPermission; existing?: boolean; key?: string; secure?: boolean } = {}) {
  const log: string[] = [];
  let permission: NotificationPermission = opts.permission ?? "default";
  const keyBytes = webPush.urlBase64ToUint8Array(opts.key ?? VAPID_PUBLIC);
  const makeSub = (endpoint: string, key: Uint8Array) => ({
    endpoint,
    options: { applicationServerKey: key.buffer },
    toJSON: () => ({ endpoint, expirationTime: null, keys: { p256dh: "p256", auth: "auth" } }),
    unsubscribe: async () => {
      log.push(`unsubscribe:${endpoint}`);
      current = null;
      return true;
    },
  });
  let current: ReturnType<typeof makeSub> | null = opts.existing ? makeSub("https://fcm.googleapis.com/fcm/send/old", keyBytes) : null;
  const registration = {
    pushManager: {
      getSubscription: async () => current,
      subscribe: async ({ applicationServerKey }: { applicationServerKey: Uint8Array }) => {
        log.push("subscribe");
        current = makeSub("https://fcm.googleapis.com/fcm/send/new", applicationServerKey);
        return current;
      },
    },
  };
  const listeners: Record<string, (e: unknown) => void> = {};
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      serviceWorker: {
        register: async (url: string) => {
          log.push(`register:${url}`);
          return registration;
        },
        getRegistration: async () => registration,
        ready: Promise.resolve(registration),
        addEventListener: (t: string, f: (e: unknown) => void) => (listeners[t] = f),
        removeEventListener: () => undefined,
      },
    },
  });
  const Notification = {
    get permission() {
      return permission;
    },
    requestPermission: async () => {
      log.push("requestPermission");
      permission = opts.grant ?? "granted";
      return permission;
    },
  };
  g.window = { ...ORIGINAL_WINDOW, PushManager: function PushManager() {}, Notification, isSecureContext: opts.secure ?? true, location: { origin: "https://app.promocraft.in" } };
  g.Notification = Notification;
  return { log, current: () => current };
}

function uninstallBrowser() {
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: {} });
  g.window = ORIGINAL_WINDOW;
  delete g.Notification;
}

after(() => {
  g.window = ORIGINAL_WINDOW;
  if (ORIGINAL_NAVIGATOR) Object.defineProperty(globalThis, "navigator", ORIGINAL_NAVIGATOR);
  delete g.Notification;
});

/** Objects from the vm sandbox have foreign prototypes; compare as plain data. */
const plain = (v: unknown) => JSON.parse(JSON.stringify(v));

const CONFIG = { enabled: true, public_key: VAPID_PUBLIC };

/* ─── Routing: clicking a notification opens the invoice ──────────────── */

describe("overdue notification routing", () => {
  it("opens the invoice detail page for Finance users", () => {
    assert.equal(api.notificationTarget(overdue, "ADMIN"), "/finance/invoices/12");
    assert.equal(notificationDestination(overdue, "ADMIN"), "/finance/invoices/12");
  });

  it("has no invoice target in the employee portal", () => {
    assert.equal(api.notificationTarget(overdue, "EMPLOYEE"), null);
    assert.equal(notificationDestination(overdue, "EMPLOYEE"), "/notifications");
  });

  it("ignores non-numeric references", () => {
    assert.equal(api.notificationTarget({ ...overdue, reference_id: "../x" }, "ADMIN"), null);
  });

  it("labels the row link", () => {
    assert.equal(openLabel("INVOICE"), "Open invoice");
    assert.equal(openLabel("WORK_ITEM"), "Open task");
  });

  it("push clicks resolve through /notifications/:id/open on both portals", () => {
    for (const f of ["admin-routes.tsx", "employee-routes.tsx"]) {
      const src = readFileSync(path.join(ROOT, "src/features/dashboard/components", f), "utf8");
      assert.match(src, /path="\/notifications\/:notificationId\/open" element=\{<NotificationOpenPage \/>\}/);
    }
  });

  it("login returns to the full requested path", () => {
    const app = readFileSync(path.join(ROOT, "src/App.tsx"), "utf8");
    assert.match(app, /from: `\$\{location\.pathname\}\$\{location\.search\}`/);
  });
});

/* ─── Display ─────────────────────────────────────────────────────────── */

describe("overdue notification display", () => {
  it("shows the client name and category, never the invoice id", () => {
    const html = render(<NotificationCard notification={overdue} isDropdown />);
    assert.match(html, /Invoice overdue/);
    assert.match(html, /Payment deadline for Wox Sofa Studio has passed\./);
    assert.match(html, /Finance · Invoice/);
    assert.match(html, /role="link"/);
    assert.match(html, /aria-label="Unread: Invoice overdue"/);
    assert.doesNotMatch(html, /PC\/\d|\b12\b/);
  });

  it("falls back to the type for the category", () => {
    assert.equal(api.notificationCategory({ notification_type: "INVOICE_OVERDUE", category: "" }), "Finance · Invoice");
    assert.equal(api.notificationCategory({ notification_type: "GENERAL" }), "");
  });

  it("read notifications drop the unread accent", () => {
    const html = render(<NotificationCard notification={{ ...overdue, is_read: true }} isDropdown />);
    assert.doesNotMatch(html, /Unread:/);
  });
});

/* ─── API service ─────────────────────────────────────────────────────── */

describe("notification API service", () => {
  it("loads one notification and the push config", async () => {
    const calls = fakeServer((c) => (c.url.includes("push/config") ? { enabled: true, public_key: "k" } : overdue));
    assert.equal((await api.getNotification(31)).id, 31);
    assert.deepEqual(await api.getPushConfig(), { enabled: true, public_key: "k" });
    assert.deepEqual(calls.map((c) => `${c.method} ${c.url}`), ["GET /notifications/31/", "GET /notifications/push/config/"]);
  });

  it("registers and removes push subscriptions", async () => {
    const calls = fakeServer();
    await api.registerPushSubscription({ endpoint: "https://fcm.googleapis.com/x", keys: { p256dh: "a", auth: "b" } });
    await api.removePushSubscription("https://fcm.googleapis.com/x");
    assert.deepEqual(calls.map((c) => `${c.method} ${c.url}`), [
      "POST /notifications/push/subscriptions/",
      "POST /notifications/push/subscriptions/unsubscribe/",
    ]);
    assert.deepEqual(calls[1].data, { endpoint: "https://fcm.googleapis.com/x" });
  });
});

/* ─── Web Push helpers ────────────────────────────────────────────────── */

describe("web push", () => {
  beforeEach(() => uninstallBrowser());

  it("decodes the VAPID key and compares subscription keys", () => {
    const bytes = webPush.urlBase64ToUint8Array(VAPID_PUBLIC);
    assert.equal(bytes.length, 65);
    assert.equal(bytes[0], 4);
    assert.ok(webPush.subscriptionMatchesKey({ options: { applicationServerKey: bytes.buffer } } as never, VAPID_PUBLIC));
    assert.ok(!webPush.subscriptionMatchesKey({ options: { applicationServerKey: new Uint8Array(65).buffer } } as never, VAPID_PUBLIC));
  });

  it("only opens same-origin paths", () => {
    const o = "https://app.promocraft.in";
    assert.equal(webPush.safeInternalPath("/notifications/3/open", o), "/notifications/3/open");
    assert.equal(webPush.safeInternalPath("https://evil.example/x", o), null);
    assert.equal(webPush.safeInternalPath("//evil.example/x", o), null);
    assert.equal(webPush.safeInternalPath(42, o), null);
  });

  it("reports each browser state", async () => {
    assert.equal(await webPush.readPushState(CONFIG), "unsupported");
    installBrowser({ secure: false });
    assert.equal(await webPush.readPushState(CONFIG), "insecure");
    installBrowser();
    assert.equal(await webPush.readPushState({ enabled: false, public_key: "" }), "server-disabled");
    assert.equal(await webPush.readPushState(CONFIG), "off");
    installBrowser({ permission: "denied" });
    assert.equal(await webPush.readPushState(CONFIG), "denied");
    installBrowser({ permission: "granted", existing: true });
    assert.equal(await webPush.readPushState(CONFIG), "on");
  });

  it("asks for permission only when enabling, then stores the subscription", async () => {
    const b = installBrowser();
    const calls = fakeServer();
    await webPush.readPushState(CONFIG);
    assert.deepEqual(b.log, []);
    assert.equal(await webPush.enablePush(CONFIG), "on");
    assert.deepEqual(b.log, ["requestPermission", "register:/sw.js", "subscribe"]);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "/notifications/push/subscriptions/");
    assert.deepEqual(calls[0].data, {
      endpoint: "https://fcm.googleapis.com/fcm/send/new",
      expirationTime: null,
      keys: { p256dh: "p256", auth: "auth" },
    });
  });

  it("stops when the user declines the prompt", async () => {
    const b = installBrowser({ grant: "denied" });
    const calls = fakeServer();
    assert.equal(await webPush.enablePush(CONFIG), "denied");
    assert.deepEqual(b.log, ["requestPermission"]);
    assert.equal(calls.length, 0);
  });

  it("undoes the browser subscription when the server rejects it", async () => {
    const b = installBrowser();
    fakeServer(undefined, () => 400);
    await assert.rejects(webPush.enablePush(CONFIG));
    assert.equal(b.current(), null);
  });

  it("disables: unsubscribes locally and on the server", async () => {
    const b = installBrowser({ permission: "granted", existing: true });
    const calls = fakeServer();
    assert.equal(await webPush.disablePush(), "off");
    assert.equal(b.current(), null);
    assert.deepEqual(calls[0].data, { endpoint: "https://fcm.googleapis.com/fcm/send/old" });
  });

  it("sync on load never prompts or creates a subscription", async () => {
    let b = installBrowser();
    let calls = fakeServer();
    await webPush.syncPushSubscription(CONFIG);
    assert.deepEqual(b.log, []);
    assert.equal(calls.length, 0);

    b = installBrowser({ permission: "granted", existing: true });
    calls = fakeServer();
    await webPush.syncPushSubscription(CONFIG);
    assert.deepEqual(b.log, []);
    assert.equal(calls[0].url, "/notifications/push/subscriptions/");
  });

  it("drops a subscription made with old server keys", async () => {
    const b = installBrowser({ permission: "granted", existing: true, key: "BAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" });
    const calls = fakeServer();
    await webPush.syncPushSubscription(CONFIG);
    assert.equal(b.current(), null);
    assert.equal(calls.length, 0);
  });

  it("logout drops this browser's subscription", async () => {
    const b = installBrowser({ permission: "granted", existing: true });
    await webPush.dropBrowserPushSubscription();
    assert.equal(b.current(), null);
    uninstallBrowser();
    await webPush.dropBrowserPushSubscription(); // unsupported browser: no throw
  });

  it("toggle copy covers every state, and renders without browser support", () => {
    for (const s of ["loading", "error", "unsupported", "insecure", "server-disabled", "denied", "off", "on"] as const) {
      assert.ok(pushToggleText(s).length > 0, s);
    }
    const html = render(<PushToggle />);
    assert.match(html, /Browser notifications/);
    assert.match(html, /doesn&#x27;t support notifications/);
    assert.doesNotMatch(html, />Enable</);
  });
});

/* ─── Notification open page ──────────────────────────────────────────── */

describe("notification open page", () => {
  it("shows a loading state while resolving", () => {
    const html = render(<NotificationOpenPageAt id="31" />, client(), "/notifications/31/open");
    assert.match(html, /Opening notification/);
  });

  it("explains a notification the account cannot see", () => {
    const html = render(<NotificationOpenPageAt id="abc" />, client(), "/notifications/abc/open");
    assert.match(html, /isn&#x27;t available for your account/);
    assert.match(html, /View notifications/);
  });
});

function NotificationOpenPageAt({ id }: { id: string }) {
  void id;
  // Rendered inside MemoryRouter at /notifications/<id>/open with a matching route.
  return <RoutesFor />;
}
const { Routes, Route } = await import("react-router-dom");
function RoutesFor() {
  return (
    <Routes>
      <Route path="/notifications/:notificationId/open" element={<NotificationOpenPage />} />
    </Routes>
  );
}

/* ─── Service worker (/public/sw.js) ──────────────────────────────────── */

function loadServiceWorker(windows: Array<{ url: string }> = []) {
  const handlers: Record<string, (e: unknown) => void> = {};
  const shown: Array<{ title: string; options: Record<string, unknown> }> = [];
  const opened: string[] = [];
  const messages: unknown[] = [];
  let focused = 0;
  const self = {
    location: { origin: "https://app.promocraft.in" },
    addEventListener: (t: string, f: (e: unknown) => void) => (handlers[t] = f),
    skipWaiting: () => undefined,
    registration: { showNotification: async (title: string, options: Record<string, unknown>) => void shown.push({ title, options }) },
    clients: {
      claim: async () => undefined,
      matchAll: async () =>
        windows.map((w) => ({ ...w, postMessage: (m: unknown) => messages.push(m), focus: async () => (focused += 1) })),
      openWindow: async (u: string) => void opened.push(u),
    },
  };
  vm.runInNewContext(readFileSync(path.join(ROOT, "public/sw.js"), "utf8"), { self, URL });
  const fire = async (type: string, event: Record<string, unknown>) => {
    let wait: Promise<unknown> = Promise.resolve();
    handlers[type]({ ...event, waitUntil: (p: Promise<unknown>) => (wait = p) });
    await wait;
  };
  return { fire, shown, opened, messages, focusedCount: () => focused };
}

describe("service worker", () => {
  it("shows the push with the payload's title and body", async () => {
    const sw = loadServiceWorker();
    const payload = { title: "Invoice overdue", body: "Payment deadline for Wox Sofa Studio has passed.", tag: "t", url: "/notifications/31/open" };
    await sw.fire("push", { data: { json: () => payload, text: () => "" } });
    assert.equal(sw.shown[0].title, "Invoice overdue");
    assert.equal(sw.shown[0].options.body, payload.body);
    assert.deepEqual(plain(sw.shown[0].options.data), { url: "https://app.promocraft.in/notifications/31/open" });
  });

  it("never opens another origin from a payload", async () => {
    const sw = loadServiceWorker();
    await sw.fire("push", { data: { json: () => ({ title: "x", url: "https://evil.example/" }), text: () => "" } });
    assert.deepEqual(plain(sw.shown[0].options.data), { url: "https://app.promocraft.in/notifications" });
  });

  it("click opens a new window when PromoCraft is not open", async () => {
    const sw = loadServiceWorker();
    let closed = false;
    await sw.fire("notificationclick", { notification: { close: () => (closed = true), data: { url: "https://app.promocraft.in/notifications/31/open" } } });
    assert.ok(closed);
    assert.deepEqual(sw.opened, ["https://app.promocraft.in/notifications/31/open"]);
  });

  it("click routes an open tab in place", async () => {
    const sw = loadServiceWorker([{ url: "https://app.promocraft.in/finance" }]);
    await sw.fire("notificationclick", { notification: { close: () => undefined, data: { url: "https://app.promocraft.in/notifications/31/open" } } });
    assert.deepEqual(plain(sw.messages), [{ type: "promocraft:navigate", url: "https://app.promocraft.in/notifications/31/open" }]);
    assert.equal(sw.focusedCount(), 1);
    assert.deepEqual(sw.opened, []);
  });
});

/* ─── Settings pages removed ──────────────────────────────────────────── */

describe("settings pages removed", () => {
  it("no navigation entry or route points to /settings", () => {
    const entries = NAV_GROUPS.flatMap((grp) => grp.items.map((i) => i.to));
    assert.ok(!entries.includes("/settings"));
    for (const f of [
      "src/features/dashboard/components/admin-routes.tsx",
      "src/features/dashboard/components/employee-routes.tsx",
      "src/components/layout/navbar.tsx",
      "src/components/layout/sidebar.tsx",
      "src/components/layout/employee-layout.tsx",
    ]) {
      assert.doesNotMatch(readFileSync(path.join(ROOT, f), "utf8"), /["'`]\/settings/, f);
    }
  });
});
