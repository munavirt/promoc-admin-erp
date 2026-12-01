import type { ReactNode } from "react";
import { ErrorState, SkeletonRows } from "@/components/shared/states";
import { FinancePagination } from "@/modules/finance/components/finance-pagination";
import { extractApiErrorMessage } from "@/infrastructure/apiClient";

export const PROFILE_PAGE_SIZE = 10; // backend PageNumberPagination PAGE_SIZE

/** White card that every profile tab renders into. */
export function ProfilePanel({ title, description, action, children }: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-border/70 bg-white shadow-sm">
      <header className="flex flex-col gap-3 border-b border-border/50 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-[15px] font-semibold text-foreground">{title}</h2>
          {description && <p className="mt-0.5 text-[12.5px] text-muted-foreground">{description}</p>}
        </div>
        {action}
      </header>
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  );
}

export function TabLoading({ label }: { label: string }) {
  return (
    <div role="status" aria-label={`Loading ${label}`}>
      <SkeletonRows rows={4} />
    </div>
  );
}

export function TabError({ what, error, onRetry }: { what: string; error: unknown; onRetry: () => void }) {
  return (
    <ErrorState
      title={`${what} couldn't load`}
      description={extractApiErrorMessage(error, "Please try again in a moment.").message}
      onRetry={onRetry}
    />
  );
}

export function TabEmpty({ icon, title, description }: { icon: ReactNode; title: string; description: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-[16px] border border-dashed border-border px-6 py-10 text-center">
      <span className="flex h-11 w-11 items-center justify-center rounded-[14px] bg-brand-soft text-primary">{icon}</span>
      <p className="mt-3 text-[14px] font-semibold text-foreground">{title}</p>
      <p className="mt-1 max-w-sm text-[12.5px] text-muted-foreground">{description}</p>
    </div>
  );
}

export function TabPager({ page, count, onPageChange }: { page: number; count: number; onPageChange: (p: number) => void }) {
  return (
    <FinancePagination className="mt-4" page={page} pageSize={PROFILE_PAGE_SIZE} totalItems={count} onPageChange={onPageChange} />
  );
}
