import React from "react";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "toggle";
export type ButtonSize = "sm" | "md" | "icon";

export interface ButtonStyleOptions {
  variant?: ButtonVariant;
  size?: ButtonSize;
  active?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "h-7 px-2.5 gap-1.5",
  md: "h-8 px-3 gap-1.5",
  icon: "h-6 w-6 justify-center p-0",
};

export function buttonStyles({
  variant = "secondary",
  size = "md",
  active = false,
  className = "",
}: ButtonStyleOptions = {}): string {
  const base =
    "inline-flex shrink-0 items-center rounded-sm border text-xs font-medium transition-colors disabled:opacity-40 fc-surface";

  let tone = "";
  if (variant === "primary") {
    tone = "border-accent-navy bg-accent-navy text-on-solid hover:border-accent-teal hover:bg-accent-teal";
  } else if (variant === "danger") {
    tone = "border-stroke-default bg-surface-1 text-signal-critical hover:border-stroke-strong hover:bg-tint-critical";
  } else if (variant === "ghost") {
    tone = active
      ? "border-stroke-strong bg-surface-1 text-ink-primary"
      : "border-transparent bg-transparent text-ink-secondary hover:border-stroke-default hover:bg-surface-1 hover:text-ink-primary";
  } else if (variant === "toggle") {
    tone = active
      ? "border-accent-navy bg-accent-navy text-on-solid"
      : "border-stroke-default bg-surface-1 text-ink-secondary hover:border-stroke-strong hover:text-ink-primary";
  } else {
    tone = active
      ? "border-accent-navy bg-tint-navy text-accent-navy"
      : "border-stroke-default bg-surface-1 text-ink-primary hover:border-stroke-strong hover:bg-surface-2";
  }

  return `${base} ${SIZE_CLASSES[size]} ${tone} ${className}`.trim();
}

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  active?: boolean;
}

export function Button({
  variant = "secondary",
  size = "md",
  active = false,
  type = "button",
  className = "",
  ...props
}: ButtonProps) {
  return <button type={type} className={buttonStyles({ variant, size, active, className })} {...props} />;
}
