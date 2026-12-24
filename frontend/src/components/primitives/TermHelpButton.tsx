import type { ManualTermId } from "../../lib/fieldManual";
import { IconHelp } from "./Icons";

interface TermHelpButtonProps {
  termId: ManualTermId;
  label: string;
  onExplain: (termId: ManualTermId) => void;
  className?: string;
}

export function TermHelpButton({ termId, label, onExplain, className = "" }: TermHelpButtonProps) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onExplain(termId);
      }}
      aria-label={`Explain ${label}`}
      title={`What does "${label}" mean?`}
      className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-xs text-ink-muted transition-colors hover:bg-surface-3 hover:text-accent-navy ${className}`}
    >
      <IconHelp className="h-3.5 w-3.5" />
    </button>
  );
}
