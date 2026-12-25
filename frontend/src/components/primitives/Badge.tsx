import React from "react";

export type ExceptionBadgeTone = "warning" | "critical" | "neutral";

interface BadgeProps {
  tone: ExceptionBadgeTone;
  children: React.ReactNode;
  onClick?: () => void;
  title?: string;
  className?: string;
}

const TONE_CLASSES: Record<ExceptionBadgeTone, string> = {
  warning: "border-stroke-subtle bg-tint-warning text-signal-warning",
  critical: "border-stroke-subtle bg-tint-critical text-signal-critical",
  neutral: "border-stroke-default bg-surface-2 text-ink-secondary",
};

export function Badge({ tone, children, onClick, title, className = "" }: BadgeProps) {
  const base = `inline-flex shrink-0 items-center gap-1 rounded-xs border px-2 py-0.5 text-xs font-medium ${TONE_CLASSES[tone]} ${className}`;

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title={title}
        className={`${base} cursor-pointer transition-colors hover:border-stroke-strong`}
      >
        {children}
      </button>
    );
  }

  return (
    <span title={title} className={base}>
      {children}
    </span>
  );
}
