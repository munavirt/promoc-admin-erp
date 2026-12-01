import type { ReactNode } from "react";
import {
  BadgeCheck, Building2, CalendarDays, Clock, FolderKanban, Globe, Hash, Mail, MapPin, NotebookPen, Phone, User, UserRound,
} from "lucide-react";
import type { ClientBackend } from "@/api/clients.api";
import { cn } from "@/lib/utils";
import { formatDateTime, formatShortDate } from "@/features/employees/components/profile/profile-badges";
import { ClientStatusBadge, displayWebsite, websiteHref } from "./client-profile-header";

export type ClientTabId = "overview" | "projects" | "meetings" | "notes" | "activity";

function InfoRow({ icon, label, value }: { icon: ReactNode; label: string; value?: ReactNode }) {
  return (
    <div className="flex items-start gap-3 border-b border-border/40 py-3.5 last:border-0">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-secondary/60 text-muted-foreground">{icon}</div>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-medium tracking-wider text-muted-foreground/70 uppercase">{label}</p>
        <div className="mt-0.5 text-[13px] font-medium break-words text-foreground">{value || "—"}</div>
      </div>
    </div>
  );
}

function DetailCard({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-hidden rounded-2xl border border-border/70 bg-white shadow-sm", className)}>
      <div className="border-b border-border/50 px-5 py-4">
        <h3 className="text-[14px] font-semibold text-foreground">{title}</h3>
      </div>
      <div className="px-5">{children}</div>
    </div>
  );
}

function StatTile({ icon, label, value, onClick }: { icon: ReactNode; label: string; value: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-3 rounded-2xl border border-border/70 bg-white p-4 text-left shadow-sm transition-shadow hover:shadow-md focus:ring-2 focus:ring-primary/20 focus:outline-none"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-brand-soft text-primary">{icon}</span>
      <span>
        <span className="figure block text-[20px] leading-none font-extrabold text-foreground">{value}</span>
        <span className="mt-1 block text-[12px] font-medium text-muted-foreground">{label}</span>
      </span>
    </button>
  );
}

const count = (n?: number) => (typeof n === "number" ? n : "—");

/** Overview — client fields from GET /api/clients/<code>/ (counts included). */
export function ClientOverviewTab({ client, onOpenTab }: { client: ClientBackend; onOpenTab: (t: ClientTabId) => void }) {
  const href = websiteHref(client.website);
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatTile icon={<FolderKanban className="h-5 w-5" />} label="Active projects" value={count(client.project_count)} onClick={() => onOpenTab("projects")} />
        <StatTile icon={<CalendarDays className="h-5 w-5" />} label="Meetings" value={count(client.meeting_count)} onClick={() => onOpenTab("meetings")} />
        <StatTile icon={<NotebookPen className="h-5 w-5" />} label="Internal notes" value={count(client.note_count)} onClick={() => onOpenTab("notes")} />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <DetailCard title="Company & contact">
          <InfoRow icon={<Building2 className="h-4 w-4" />} label="Company name" value={client.company_name} />
          <InfoRow icon={<UserRound className="h-4 w-4" />} label="Contact person" value={client.contact_person} />
          <InfoRow
            icon={<Mail className="h-4 w-4" />}
            label="Email"
            value={client.email ? <a href={`mailto:${client.email}`} className="text-primary hover:underline">{client.email}</a> : null}
          />
          <InfoRow
            icon={<Phone className="h-4 w-4" />}
            label="Phone"
            value={client.phone ? <a href={`tel:${client.phone}`} className="text-primary hover:underline">{client.phone}</a> : null}
          />
          <InfoRow
            icon={<Globe className="h-4 w-4" />}
            label="Website"
            value={href ? <a href={href} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">{displayWebsite(client.website)}</a> : null}
          />
          <InfoRow
            icon={<MapPin className="h-4 w-4" />}
            label="Address"
            value={client.address ? <span className="whitespace-pre-line">{client.address}</span> : null}
          />
        </DetailCard>

        <DetailCard title="Record">
          <InfoRow icon={<Hash className="h-4 w-4" />} label="Client ID" value={<span className="font-mono">{client.client_code}</span>} />
          <InfoRow icon={<BadgeCheck className="h-4 w-4" />} label="Status" value={<ClientStatusBadge status={client.status} />} />
          <InfoRow icon={<CalendarDays className="h-4 w-4" />} label="Created" value={formatShortDate(client.created_at)} />
          <InfoRow icon={<Clock className="h-4 w-4" />} label="Last updated" value={formatDateTime(client.updated_at)} />
          <InfoRow icon={<User className="h-4 w-4" />} label="Created by" value={client.created_by_name} />
        </DetailCard>
      </div>
    </div>
  );
}
