import React from "react";
import type { ManualTermId } from "../../lib/fieldManual";
import { TermHelpButton } from "./TermHelpButton";

interface SectionHeaderProps {
  id?: string;
  title: string;
  as?: "h2" | "h3" | "h4";
  helpTermId?: ManualTermId;
  helpLabel?: string;
  onExplainTerm?: (termId: ManualTermId) => void;
  action?: React.ReactNode;
  className?: string;
}

export function SectionHeader({
  id,
  title,
  as = "h3",
  helpTermId,
  helpLabel,
  onExplainTerm,
  action,
  className = "",
}: SectionHeaderProps) {
  const Heading = as;
  return (
    <div className={`flex flex-wrap items-center justify-between gap-2 ${className}`}>
      <Heading id={id} className="flex items-center gap-1.5 text-sm font-semibold text-ink-primary">
        <span>{title}</span>
        {helpTermId && onExplainTerm && (
          <TermHelpButton termId={helpTermId} label={helpLabel ?? title} onExplain={onExplainTerm} />
        )}
      </Heading>
      {action}
    </div>
  );
}
