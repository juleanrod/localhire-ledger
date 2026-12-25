import React from "react";

interface ClickableRowProps {
  selected?: boolean;
  as?: "div" | "article" | "li";
  className?: string;
  children: React.ReactNode;
}

export function ClickableRow({
  selected = false,
  as = "div",
  className = "",
  children,
}: ClickableRowProps) {
  const Tag = as;
  const surface = selected ? "bg-tint-navy" : "bg-surface-1 hover:bg-surface-2";
  return <Tag className={`clickable-row group transition-colors ${surface} ${className}`}>{children}</Tag>;
}
