import { Button } from "./Button";

interface PaginationBarProps {
  offset: number;
  pageSize: number;
  total: number;
  onPrevious: () => void;
  onNext: () => void;
  compact?: boolean;
}

export function PaginationBar({
  offset,
  pageSize,
  total,
  onPrevious,
  onNext,
  compact = false,
}: PaginationBarProps) {
  const hasPrev = offset > 0;
  const hasNext = offset + pageSize < total;
  const currentPage = Math.floor(offset / pageSize) + 1;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div
      className={
        compact
          ? "flex h-10 shrink-0 items-center justify-between border-t border-stroke-subtle bg-surface-2 px-4"
          : "flex items-center justify-between text-xs"
      }
    >
      {!compact && (
        <span className="tabular-nums text-xs text-ink-muted">
          Page {currentPage} of {totalPages}
        </span>
      )}
      <div className={compact ? "flex w-full items-center justify-between gap-2" : "flex items-center gap-2"}>
        <Button size={compact ? "sm" : "md"} disabled={!hasPrev} onClick={onPrevious}>
          Previous Page
        </Button>
        <Button size={compact ? "sm" : "md"} disabled={!hasNext} onClick={onNext}>
          Next Page
        </Button>
      </div>
    </div>
  );
}
