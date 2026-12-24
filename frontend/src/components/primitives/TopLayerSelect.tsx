import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { IconCheck, IconChevronDown } from "./Icons";

export interface SelectOption {
  value: string;
  label: string;
}

interface TopLayerSelectProps {
  id?: string;
  label: string;
  hideLabel?: boolean;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  heightClass?: "h-7" | "h-8";
  minWidthClass?: string;
  disabled?: boolean;
}

export function TopLayerSelect({
  id,
  label,
  hideLabel = true,
  value,
  options,
  onChange,
  heightClass = "h-8",
  minWidthClass = "min-w-[140px]",
  disabled = false,
}: TopLayerSelectProps) {
  const autoId = useId();
  const controlId = id ?? autoId;
  const listboxId = `${controlId}-listbox`;

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLUListElement>(null);
  const typeaheadRef = useRef<{ buffer: string; timer: number | null }>({ buffer: "", timer: null });

  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(() => Math.max(0, options.findIndex((o) => o.value === value)));
  const [coords, setCoords] = useState<{ top: number; left: number; width: number }>({ top: 0, left: 0, width: 180 });

  const selectedOption = useMemo(
    () => options.find((o) => o.value === value) ?? options[0],
    [options, value],
  );

  const positionPopover = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const estimatedHeight = Math.min(264, options.length * 32 + 8);
    const spaceBelow = window.innerHeight - rect.bottom;
    const flipUp = spaceBelow < estimatedHeight + 12 && rect.top > estimatedHeight + 12;
    const width = Math.max(rect.width, 180);
    const left = Math.min(rect.left, Math.max(8, window.innerWidth - width - 8));
    const top = flipUp ? Math.max(8, rect.top - estimatedHeight - 4) : rect.bottom + 4;
    setCoords({ top, left, width });
  }, [options.length]);

  const closeMenu = useCallback((returnFocus = false) => {
    const pop = popoverRef.current;
    if (pop && typeof pop.hidePopover === "function" && pop.matches(":popover-open")) {
      try {
        pop.hidePopover();
      } catch {
        // Ignore if already hidden
      }
    }
    setOpen(false);
    if (returnFocus) {
      triggerRef.current?.focus();
    }
  }, []);

  const openMenu = useCallback(() => {
    if (disabled) return;
    positionPopover();
    const idx = options.findIndex((o) => o.value === value);
    setActiveIndex(idx >= 0 ? idx : 0);
    setOpen(true);
    const pop = popoverRef.current;
    if (pop && typeof pop.showPopover === "function") {
      try {
        if (!pop.matches(":popover-open")) {
          pop.showPopover();
        }
      } catch {
        // Fallback when popover is unsupported
      }
    }
  }, [disabled, options, positionPopover, value]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (triggerRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
      closeMenu(false);
    };
    const onViewportChange = () => positionPopover();
    document.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("resize", onViewportChange);
    window.addEventListener("scroll", onViewportChange, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("resize", onViewportChange);
      window.removeEventListener("scroll", onViewportChange, true);
    };
  }, [open, closeMenu, positionPopover]);

  const commitSelection = (opt: SelectOption) => {
    onChange(opt.value);
    closeMenu(true);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (!open) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openMenu();
      }
      return;
    }

    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closeMenu(true);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % options.length);
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + options.length) % options.length);
      return;
    }
    if (e.key === "Home") {
      e.preventDefault();
      setActiveIndex(0);
      return;
    }
    if (e.key === "End") {
      e.preventDefault();
      setActiveIndex(options.length - 1);
      return;
    }
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      const chosen = options[activeIndex];
      if (chosen) commitSelection(chosen);
      return;
    }
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const state = typeaheadRef.current;
      state.buffer += e.key.toLowerCase();
      if (state.timer !== null) window.clearTimeout(state.timer);
      state.timer = window.setTimeout(() => {
        state.buffer = "";
      }, 500);
      const matchIdx = options.findIndex((o) => o.label.toLowerCase().startsWith(state.buffer));
      if (matchIdx >= 0) setActiveIndex(matchIdx);
    }
  };

  return (
    <div className="inline-flex flex-col gap-1">
      <label htmlFor={controlId} className={hideLabel ? "visually-hidden" : "text-xs font-medium text-ink-secondary"}>
        {label}
      </label>
      <button
        ref={triggerRef}
        id={controlId}
        type="button"
        role="combobox"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-activedescendant={open ? `${listboxId}-opt-${activeIndex}` : undefined}
        onClick={() => (open ? closeMenu(false) : openMenu())}
        onKeyDown={handleKeyDown}
        className={`inline-flex ${heightClass} ${minWidthClass} items-center justify-between gap-2 rounded-sm border border-stroke-default bg-surface-1 px-2.5 text-xs font-medium text-ink-primary transition-colors hover:border-stroke-strong disabled:opacity-50 fc-surface`}
      >
        <span className="min-w-0 truncate">{selectedOption?.label ?? label}</span>
        <IconChevronDown className="h-3.5 w-3.5 text-ink-muted" />
      </button>

      <ul
        ref={popoverRef}
        id={listboxId}
        role="listbox"
        aria-label={label}
        {...({ popover: "manual" } as Record<string, string>)}
        style={{
          position: "fixed",
          top: `${coords.top}px`,
          left: `${coords.left}px`,
          width: `${coords.width}px`,
        }}
        className="select-popover max-h-64 overflow-y-auto rounded-sm py-1 text-xs"
      >
        {options.map((opt, idx) => {
          const isSelected = opt.value === value;
          const isActive = idx === activeIndex;
          return (
            <li
              key={`${opt.value}-${idx}`}
              id={`${listboxId}-opt-${idx}`}
              role="option"
              aria-selected={isSelected}
              onMouseEnter={() => setActiveIndex(idx)}
              onMouseDown={(e) => {
                e.preventDefault();
                commitSelection(opt);
              }}
              className={`flex cursor-pointer items-center justify-between gap-2 px-2.5 py-1.5 ${
                isActive ? "bg-surface-2 text-ink-primary" : "text-ink-secondary"
              } ${isSelected ? "font-semibold text-accent-navy" : ""}`}
            >
              <span className="min-w-0 truncate">{opt.label}</span>
              {isSelected && <IconCheck className="h-3.5 w-3.5 text-accent-navy" />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
