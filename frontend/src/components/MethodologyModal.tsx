import { formatQuarterLabel } from "../lib/discourse";
import type { ManualTermId } from "../lib/fieldManual";
import type { SnapshotMeta } from "../lib/types";
import { Button } from "./primitives/Button";
import { DialogModal } from "./primitives/DialogModal";
import { IconBook } from "./primitives/Icons";
import { SectionHeader } from "./primitives/SectionHeader";

interface MethodologyModalProps {
  open: boolean;
  onClose: () => void;
  onOpenFieldManual: (termId?: ManualTermId) => void;
  meta: SnapshotMeta | null;
}

export function MethodologyModal({ open, onClose, onOpenFieldManual, meta }: MethodologyModalProps) {
  return (
    <DialogModal
      open={open}
      onClose={onClose}
      title="Data & Scoring"
      subtitle="Public DOL Form ETA-9035 filings and 0-100 employer scoring"
    >
      <div className="divide-y divide-stroke-subtle text-xs text-ink-secondary">
        <section className="p-4">
          <SectionHeader as="h2" title="Loaded DOL Data" />
          {meta ? (
            <dl className="mt-2 grid grid-cols-2 gap-3 rounded-sm border border-stroke-subtle bg-surface-2 p-3">
              <div>
                <dt className="text-xs text-ink-muted">Latest Decision Date</dt>
                <dd className="tabular-nums font-semibold text-ink-primary">{meta.dataset_max_decision_date}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">Quarters Loaded</dt>
                <dd className="tabular-nums font-semibold text-ink-primary">
                  {meta.fiscal_quarters_loaded.map(formatQuarterLabel).join(", ")}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">Approved Filings</dt>
                <dd className="tabular-nums font-semibold text-ink-primary">
                  {meta.total_certified_filings.toLocaleString()}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">Direct Employers (70+)</dt>
                <dd className="tabular-nums font-semibold text-ink-primary">
                  {meta.direct_employer_count.toLocaleString()} / {meta.resolved_employer_count.toLocaleString()}
                </dd>
              </div>
            </dl>
          ) : (
            <p className="mt-1 text-ink-muted">Metadata unavailable.</p>
          )}
          <p className="mt-2 text-ink-muted">
            DOL publishes LCA disclosure files quarterly after each federal fiscal quarter closes. Trailing 90-day and
            12-month counts are anchored to the latest decision date above.
          </p>
        </section>

        <section className="p-4">
          <SectionHeader as="h2" title="Direct-Employer Score (0-100)" />
          <p className="mt-1 leading-relaxed">
            Employers are grouped by salted SHA-256 hash of FEIN (raw tax IDs are never published). Each employer starts
            at 100 and loses points for third-party client placement (up to -45), staffing NAICS 5613 (-35), H-1B
            dependency (-10 at 10%+ or -25 at 50%+), willful-violator flags (-25), multi-state IT services dispersion
            (-20), and outsourcing vendor patterns (-25).
          </p>
        </section>

        <section className="p-4">
          <SectionHeader as="h2" title="Public Contacts & Privacy" />
          <p className="mt-1 leading-relaxed">
            Employer contact names, titles, emails, phones, and addresses come directly from public DOL Form ETA-9035
            disclosures. Raw tax IDs (FEIN) and outside immigration attorney or preparer columns are stripped before
            publication.
          </p>
          <div className="mt-3">
            <Button variant="primary" size="md" onClick={() => onOpenFieldManual()}>
              <IconBook className="h-3.5 w-3.5" />
              <span>Open Term Guide</span>
            </Button>
          </div>
        </section>
      </div>
    </DialogModal>
  );
}
