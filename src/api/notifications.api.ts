import { notificationsAdapter } from "@/adapters/erp.adapters";
import type { Paginated } from "@/infrastructure/apiClient";

/** notifications.models.NotificationType */
export type NotificationType =
  | "WORK_ITEM_ASSIGNED" | "WORK_ITEM_UPDATED" | "WORK_ITEM_COMPLETED"
  | "PROJECT_UPDATED" | "MEETING_CREATED" | "MEETING_UPDATED" | "MEETING_TODAY" | "MEETING_REMINDER" | "MEETING_CANCELLED"
  | "INVOICE_OVERDUE" | "GENERAL";

/** Every meeting notification: scheduled, rescheduled, meeting today, 30-minute reminder, cancelled. */
export const MEETING_NOTIFICATION_TYPES = [
  "MEETING_CREATED", "MEETING_UPDATED", "MEETING_TODAY", "MEETING_REMINDER", "MEETING_CANCELLED",
] as const;
/** Value for the `notification_type__in` filter that selects every meeting notification. */
export const MEETING_TYPES_FILTER = MEETING_NOTIFICATION_TYPES.join(",");

/** notifications.api.serializers.NotificationSerializer */
export interface NotificationBackend {
  id: number | string;
  recipient?: string;
  recipient_name?: string;
  title: string;
  message: string;
  notification_type: NotificationType | string;
  priority: "LOW" | "MEDIUM" | "HIGH" | string;
  is_read: boolean;
  read_at: string | null;
  /** CharField (blank allowed): work item id, invoice id (INVOICE_OVERDUE) or meeting id (MEETING_*). */
  reference_id: string | number | null;
  /** CharField (blank allowed): "WORK_ITEM", "INVOICE" or "MEETING". */
  reference_type: string | null;
  /** Display category from the backend, e.g. "Finance · Invoice" (empty when none). */
  category?: string;
  created_at: string;
}

export interface NotificationListParams {
  page?: number;
  is_read?: boolean;
  notification_type?: string;
  /** Comma-separated types, e.g. MEETING_TYPES_FILTER. */
  notification_type__in?: string;
  priority?: string;
  ordering?: "created_at" | "-created_at";
}

/**
 * In-app destination for a notification, only when the backend gave a reference we can resolve.
 * WORK_ITEM → admin task page, or the employee portal task drawer. MEETING → meeting details page
 * (both workspaces). Anything else → no link.
 */
export function notificationTarget(n: Pick<NotificationBackend, "reference_type" | "reference_id">, role?: string | null): string | null {
  const id = n.reference_id === null || n.reference_id === undefined ? "" : String(n.reference_id).trim();
  if (!id) return null;
  const type = String(n.reference_type || "").toUpperCase();
  const isEmployee = String(role || "").toUpperCase() === "EMPLOYEE";
  // Task references are the pk (older) or the public task ID; the task page redirects a pk.
  if (type === "WORK_ITEM" || type === "TASK") {
    if (!/^(TK-\d{4}-\d{4,}|\d+)$/.test(id)) return null;
    return isEmployee ? `/tasks?task=${encodeURIComponent(id)}` : `/tasks/${encodeURIComponent(id)}`;
  }
  if (!/^\d+$/.test(id)) return null;
  if (type === "MEETING") return `/meetings/${id}`;
  if (type === "PROJECT") return isEmployee ? `/projects/${id}` : `/projects/${id}`;
  // Invoices exist only in the admin (Finance) workspace.
  if (type === "INVOICE") return isEmployee ? null : `/finance/invoices/${id}`;
  return null;
}

/** "Finance · Invoice" etc.: backend category first, then a local fallback by type. */
export function notificationCategory(n: Pick<NotificationBackend, "category" | "notification_type">): string {
  if (n.category) return n.category;
  if (n.notification_type === "INVOICE_OVERDUE") return "Finance · Invoice";
  return "";
}

/** Web Push: GET /notifications/push/config/ */
export interface PushConfig {
  enabled: boolean;
  public_key: string;
}

/** Browser PushSubscription.toJSON() */
export interface PushSubscriptionJSONBody {
  endpoint: string;
  expirationTime?: number | null;
  keys: { p256dh: string; auth: string };
}

export const listNotifications = (params: NotificationListParams = {}, signal?: AbortSignal): Promise<Paginated<NotificationBackend>> =>
  notificationsAdapter.list(params, signal);

export const countNotifications = async (params: Omit<NotificationListParams, "page" | "ordering"> = {}, signal?: AbortSignal) =>
  (await notificationsAdapter.list(params, signal)).count;

/** Most recent notifications (first page, newest first). */
export const getAllNotifications = async (signal?: AbortSignal): Promise<NotificationBackend[]> =>
  (await notificationsAdapter.list({ ordering: "-created_at" }, signal)).results;

export const getNotificationCount = (signal?: AbortSignal): Promise<number> => notificationsAdapter.unreadCount(signal);

export const markAsRead = (id: string | number): Promise<NotificationBackend> => notificationsAdapter.markAsRead(id);

export const markAllAsRead = (): Promise<{ message: string }> => notificationsAdapter.markAllAsRead();

export const getNotification = (id: string | number, signal?: AbortSignal): Promise<NotificationBackend> =>
  notificationsAdapter.get(id, signal);

export const getPushConfig = (signal?: AbortSignal): Promise<PushConfig> => notificationsAdapter.pushConfig(signal);

export const registerPushSubscription = (body: PushSubscriptionJSONBody): Promise<unknown> =>
  notificationsAdapter.subscribePush(body);

export const removePushSubscription = (endpoint: string): Promise<void> => notificationsAdapter.unsubscribePush(endpoint);
