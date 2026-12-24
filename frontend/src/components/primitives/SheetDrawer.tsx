import React, { useEffect, useId, useRef } from "react";
import { IconClose } from "./Icons";

interface SheetDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  widthClass?: string;
  children: React.ReactNode;
}

export function SheetDrawer({
  open,
  onClose,
  title,
  subtitle,
  widthClass = "w-[min(32rem,92%)]",
  children,
}: SheetDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (open && !el.open) {
      el.showModal();
    } else if (!open && el.open) {
      el.close();
    }
  }, [open]);

  // Safari fallback for light-dismiss when native closedBy is unsupported
  useEffect(() => {
    const el = dialogRef.current;
    if (!el || "closedBy" in HTMLDialogElement.prototype) return;

    const isOutside = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };

    let pressedOutside = false;
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        el.close();
      }
      pressedOutside = false;
    };

    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointerup", onUp);
    return () => {
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointerup", onUp);
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: "any" } as Record<string, string>)}
      aria-labelledby={titleId}
      onClose={onClose}
      className={`sheet-drawer ${widthClass} border-l border-stroke-strong p-0 fc-surface`}
    >
      <div className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-stroke-subtle bg-surface-2 px-4">
        <div className="min-w-0">
          <h1 id={titleId} className="truncate text-sm font-semibold text-ink-primary">
            {title}
          </h1>
          {subtitle && <p className="truncate text-xs text-ink-muted">{subtitle}</p>}
        </div>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label={`Close ${title}`}
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-sm text-ink-secondary transition-colors hover:bg-surface-3 hover:text-ink-primary"
        >
          <IconClose />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto bg-surface-1 divide-y divide-stroke-subtle">{children}</div>
    </dialog>
  );
}
