import React, { useId } from "react";

export interface TableColumn<T> {
  key: string;
  header: string;
  align?: "left" | "right";
  sortable?: boolean;
  isRowHeader?: boolean;
  render: (row: T) => React.ReactNode;
}

interface StickyDataTableProps<T> {
  caption: string;
  columns: TableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  sortKey?: string;
  sortDir?: "ascending" | "descending";
  onSort?: (key: string) => void;
  emptyMessage?: string;
  maxHeightClass?: string;
}

export function StickyDataTable<T>({
  caption,
  columns,
  rows,
  rowKey,
  sortKey,
  sortDir = "descending",
  onSort,
  emptyMessage = "No matching records found.",
  maxHeightClass = "max-h-[70dvh]",
}: StickyDataTableProps<T>) {
  const captionId = useId();

  return (
    <div
      tabIndex={0}
      role="region"
      aria-labelledby={captionId}
      className={`table-scroll-region ${maxHeightClass} rounded-sm border border-stroke-default bg-surface-1 fc-surface`}
    >
      <table className="civic-table text-left text-xs">
        <caption
          id={captionId}
          className="border-b border-stroke-subtle bg-surface-2 px-3 py-2 text-left text-xs font-medium text-ink-secondary"
        >
          {caption}
        </caption>
        <thead>
          <tr className="bg-surface-2 text-ink-secondary">
            {columns.map((col) => {
              const isSorted = Boolean(col.sortable && sortKey === col.key);
              const alignCls = col.align === "right" ? "text-right" : "text-left";
              return (
                <th
                  key={col.key}
                  scope="col"
                  aria-sort={isSorted ? sortDir : undefined}
                  className={`border-b border-stroke-default whitespace-nowrap font-semibold ${alignCls} ${
                    col.sortable && onSort ? "p-0" : "px-3 py-2"
                  }`}
                >
                  {col.sortable && onSort ? (
                    <button
                      type="button"
                      aria-description="Sortable"
                      onClick={() => onSort(col.key)}
                      className={`inline-flex min-h-7 w-full items-center gap-1 px-3 py-2 font-semibold text-ink-secondary transition-colors hover:bg-surface-3 hover:text-ink-primary ${
                        col.align === "right" ? "justify-end" : "justify-start"
                      }`}
                    >
                      <span>{col.header}</span>
                      {isSorted && (
                        <span aria-hidden="true" className="tabular-nums text-[10px] text-accent-navy">
                          {sortDir === "ascending" ? "ASC" : "DESC"}
                        </span>
                      )}
                    </button>
                  ) : (
                    col.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-stroke-subtle">
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="px-4 py-8 text-center text-ink-muted">
                {emptyMessage}
              </td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr key={rowKey(row)} className="transition-colors hover:bg-surface-2">
                {columns.map((col) => {
                  const alignCls = col.align === "right" ? "text-right" : "text-left";
                  if (col.isRowHeader) {
                    return (
                      <th
                        key={col.key}
                        scope="row"
                        className={`border-b border-stroke-subtle px-3 py-2 font-medium text-ink-primary ${alignCls}`}
                      >
                        {col.render(row)}
                      </th>
                    );
                  }
                  return (
                    <td key={col.key} className={`border-b border-stroke-subtle px-3 py-2 text-ink-secondary ${alignCls}`}>
                      {col.render(row)}
                    </td>
                  );
                })}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
