import type { ManualTermId } from "../../lib/fieldManual";
import { Skeleton } from "./Skeleton";
import { TermHelpButton } from "./TermHelpButton";

export interface MetricItem {
  key: string;
  label: string;
  value: string;
  subvalue?: string;
  tone?: "default" | "warning" | "critical";
  helpTermId?: ManualTermId;
  helpLabel?: string;
}

interface MetricStripProps {
  ariaLabel: string;
  items: MetricItem[];
  loading?: boolean;
  surface?: "surface-1" | "surface-2";
  bordered?: boolean;
  onExplainTerm?: (termId: ManualTermId) => void;
}

export function MetricStrip({
  ariaLabel,
  items,
  loading = false,
  surface = "surface-1",
  bordered = false,
  onExplainTerm,
}: MetricStripProps) {
  const cellBg = surface === "surface-1" ? "bg-surface-1" : "bg-surface-2";
  const wrapCls = bordered
    ? "grid grid-cols-2 gap-px overflow-hidden rounded-sm border border-stroke-subtle bg-stroke-subtle sm:grid-cols-4"
    : "grid shrink-0 grid-cols-2 gap-px border-b border-stroke-default bg-stroke-subtle lg:grid-cols-4";

  return (
    <section aria-label={ariaLabel} aria-busy={loading} className={wrapCls}>
      {items.map((item) => {
        const valueCls =
          item.tone === "critical"
            ? "text-signal-critical"
            : item.tone === "warning"
              ? "text-signal-warning"
              : "text-ink-primary";

        return (
          <div key={item.key} className={`${cellBg} px-3.5 py-2.5`}>
            <div className="flex items-center gap-1 text-xs font-medium text-ink-muted">
              <span className="truncate">{item.label}</span>
              {item.helpTermId && onExplainTerm && (
                <TermHelpButton
                  termId={item.helpTermId}
                  label={item.helpLabel ?? item.label}
                  onExplain={onExplainTerm}
                />
              )}
            </div>
            <div className="mt-1 min-h-5">
              {loading ? (
                <Skeleton className="h-5 w-20" />
              ) : (
                <div className={`tabular-nums text-sm font-semibold ${valueCls}`}>
                  <span>{item.value}</span>
                  {item.subvalue && <span className="ml-1.5 text-xs font-normal text-ink-muted">{item.subvalue}</span>}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </section>
  );
}
