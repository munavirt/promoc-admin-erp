import { useNavigate } from "react-router-dom";
import { cn } from "@/lib/utils";
import {
  ClipboardCheck, RefreshCcw, CheckCircle2, FolderKanban,
  CalendarDays, CalendarClock, CalendarSync, CalendarX2, AlarmClock, Bell, MoreHorizontal, CheckCircle, ExternalLink
} from "lucide-react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import { notificationCategory, notificationTarget, type NotificationBackend } from "@/api/notifications.api";
import { useStore } from "@/store";
import { useMarkNotificationRead } from "../hooks/use-notifications";
import { formatDistanceToNow } from "date-fns";

interface NotificationCardProps {
  notification: NotificationBackend;
  onClick?: () => void;
  isDropdown?: boolean;
}

const TYPE_CONFIG: Record<string, { icon: React.ReactNode; color: string; bg: string }> = {
  // Backend notifications.models.NotificationType
  "WORK_ITEM_ASSIGNED":  { icon: <ClipboardCheck className="h-4 w-4" />, color: "text-blue-600",    bg: "bg-blue-100" },
  "WORK_ITEM_UPDATED":   { icon: <RefreshCcw className="h-4 w-4" />,     color: "text-orange-600",  bg: "bg-orange-100" },
  "WORK_ITEM_COMPLETED": { icon: <CheckCircle2 className="h-4 w-4" />,   color: "text-emerald-600", bg: "bg-emerald-100" },
  "TASK_ASSIGNED":   { icon: <ClipboardCheck className="h-4 w-4" />, color: "text-blue-600",    bg: "bg-blue-100" },
  "TASK_UPDATED":    { icon: <RefreshCcw className="h-4 w-4" />,     color: "text-orange-600",  bg: "bg-orange-100" },
  "TASK_COMPLETED":  { icon: <CheckCircle2 className="h-4 w-4" />,   color: "text-emerald-600", bg: "bg-emerald-100" },
  "PROJECT_UPDATED": { icon: <FolderKanban className="h-4 w-4" />,   color: "text-purple-600",  bg: "bg-purple-100" },
  "MEETING_CREATED": { icon: <CalendarDays className="h-4 w-4" />,   color: "text-teal-600",    bg: "bg-teal-100" },
  "MEETING_UPDATED": { icon: <CalendarSync className="h-4 w-4" />,   color: "text-teal-600",    bg: "bg-teal-100" },
  "MEETING_TODAY":   { icon: <CalendarClock className="h-4 w-4" />,  color: "text-teal-600",    bg: "bg-teal-100" },
  "MEETING_REMINDER":{ icon: <AlarmClock className="h-4 w-4" />,     color: "text-amber-600",   bg: "bg-amber-100" },
  "MEETING_CANCELLED":{ icon: <CalendarX2 className="h-4 w-4" />,    color: "text-red-600",     bg: "bg-red-100" },
  "INVOICE_OVERDUE": { icon: <CalendarClock className="h-4 w-4" />,  color: "text-primary",     bg: "bg-brand-soft" },
  "GENERAL":         { icon: <Bell className="h-4 w-4" />,           color: "text-slate-600",   bg: "bg-slate-100" },
};

export function NotificationCard({ notification, onClick, isDropdown }: NotificationCardProps) {
  const navigate = useNavigate();
  const { currentUser } = useStore();
  const markReadMutation = useMarkNotificationRead();
  const config = TYPE_CONFIG[notification.notification_type] || TYPE_CONFIG["GENERAL"];
  const category = notificationCategory(notification);

  // Only navigate when the backend supplied a resolvable reference (WORK_ITEM → task).
  const actionUrl = notificationTarget(notification, currentUser?.role);

  const handleCardClick = (e: React.MouseEvent) => {
    // Prevent navigation if clicking dropdown menu
    if ((e.target as HTMLElement).closest('[data-dropdown-trigger]')) return;
    
    if (!notification.is_read && !markReadMutation.isPending) {
      markReadMutation.mutate(notification.id);
    }

    if (onClick) onClick();

    if (actionUrl) {
      navigate(actionUrl);
    }
  };

  const created = new Date(notification.created_at);
  const timeAgo = Number.isNaN(created.getTime()) ? "" : formatDistanceToNow(created, { addSuffix: true });

  return (
    <div
      onClick={handleCardClick}
      role={actionUrl ? "link" : undefined}
      aria-label={`${notification.is_read ? "" : "Unread: "}${notification.title}`}
      className={cn(
        "group relative flex items-start gap-3 p-3.5 transition-all duration-200 cursor-pointer overflow-hidden",
        isDropdown ? "rounded-lg" : "rounded-xl border border-border/50",
        !notification.is_read ? "bg-[#f2f7ff] hover:bg-[#ebf2ff]" : "bg-white hover:bg-secondary/40",
        !isDropdown && "hover:shadow-sm hover:border-primary/20"
      )}
    >
      {/* Unread accent: a thin brand bar, quiet once read */}
      {!notification.is_read && <div className="absolute left-0 top-3 bottom-3 w-[3px] rounded-full bg-primary" />}

      {/* Icon */}
      <div className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-full mt-0.5", config.bg, config.color)}>
        {config.icon}
      </div>

      {/* Content */}
      <div className="flex-1 min-w-0 pr-6">
        <p className={cn("text-[13px] font-semibold truncate", !notification.is_read ? "text-foreground" : "text-muted-foreground/90")}>
          {notification.title}
        </p>
        <p className="text-[12px] text-muted-foreground mt-0.5 line-clamp-2 leading-relaxed">
          {notification.message}
        </p>
        <p className="text-[10.5px] font-medium text-muted-foreground/80 mt-1.5" title={created.toLocaleString()}>
          {category && <span className="font-semibold text-primary/80">{category}</span>}
          {category && timeAgo ? " · " : ""}
          {timeAgo}
          {!category && !actionUrl && notification.reference_type ? ` · ${notification.reference_type.toLowerCase().replace("_", " ")}` : ""}
        </p>
      </div>

      {/* Unread Dot (Dropdown) or Actions (Page) */}
      <div className="absolute right-3 top-3 flex items-center">
        {!notification.is_read && isDropdown && (
          <span className="h-2 w-2 rounded-full bg-primary shadow-[0_0_0_4px_rgba(59,130,246,0.1)]" />
        )}
        
        {!isDropdown && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button data-dropdown-trigger className="h-8 w-8 flex items-center justify-center rounded-md text-muted-foreground hover:bg-secondary transition-colors opacity-0 group-hover:opacity-100">
                <MoreHorizontal className="h-4 w-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-40">
              {actionUrl && (
                <DropdownMenuItem onClick={() => navigate(actionUrl)} className="gap-2 text-[12px] cursor-pointer">
                  <ExternalLink className="h-3.5 w-3.5" /> Open
                </DropdownMenuItem>
              )}
              {!notification.is_read && (
                <DropdownMenuItem onClick={(e) => { e.stopPropagation(); markReadMutation.mutate(notification.id); }} className="gap-2 text-[12px] cursor-pointer">
                  <CheckCircle className="h-3.5 w-3.5" /> Mark Read
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      
      {/* Unread indicator for full page (if not hovered) */}
      {!isDropdown && !notification.is_read && (
        <div className="absolute right-4 top-1/2 -translate-y-1/2 group-hover:opacity-0 transition-opacity">
           <span className="block h-2.5 w-2.5 rounded-full bg-primary" />
        </div>
      )}
    </div>
  );
}
