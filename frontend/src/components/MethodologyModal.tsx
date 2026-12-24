import { formatQuarterLabel } from "../lib/discourse";
import type { ManualTermId } from "../lib/fieldManual";
import type { SnapshotMeta } from "../lib/types";
import { DialogModal } from "./primitives/DialogModal";
import { IconBook } from "./primitives/Icons";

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
      title="Data Freshness & Scoring Methodology"
      subtitle="Empirical federal disclosure pipeline and zero-PII transparency guarantees"
    >
      <div className="divide-y divide-stroke-subtle text-xs text-ink-secondary">
        <section className="p-4">
          <h2 className="text-sm font-semibold text-ink-primary">Active Snapshot Telemetry</h2>
          {meta ? (
            <dl className="mt-2 grid grid-cols-2 gap-2 rounded-sm border border-stroke-subtle bg-surface-2 p-3">
              <div>
                <dt className="text-[11px] text-ink-muted">DOL Decision Cutoff</dt>
                <dd className="tabular-nums font-semibold text-ink-primary">{meta.dataset_max_decision_date}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-ink-muted">Quarters Loaded</dt>
                <dd className="tabular-nums font-semibold text-ink-primary">
                  {meta.fiscal_quarters_loaded.map(formatQuarterLabel).join(", ")}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-ink-muted">Certified Filings</dt>
                <dd className="tabular-nums font-semibold text-ink-primary">
                  {meta.total_certified_filings.toLocaleString()}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-ink-muted">Direct Employers (Score &gt;= 70)</dt>
                <dd className="tabular-nums font-semibold text-ink-primary">
                  {meta.direct_employer_count.toLocaleString()} / {meta.resolved_employer_count.toLocaleString()}
                </dd>
              </div>
            </dl>
          ) : (
            <p className="mt-1 text-ink-muted">Metadata unavailable.</p>
          )}
          <p className="mt-2 text-ink-muted">
            DOL OFLC publishes LCA disclosure files quarterly, typically 4–8 weeks after each fiscal quarter closes. All
            trailing-90d and trailing-12m intent windows are anchored to the dataset cutoff date, not wall-clock time.
          </p>
        </section>

        <section className="p-4">
          <h2 className="text-sm font-semibold text-ink-primary">Direct-Employer Score (0–100)</h2>
          <p className="mt-1">
            Each legal employer entity (grouped via salted SHA-256 hash of FEIN, never exposed raw) starts at 100 and
            receives transparent deductions for third-party client worksite placement share (-45 max), staffing NAICS
            5613 (-35), H-1B dependency (-25 soft deduction so direct tech employers remain visible), willful-violator
            flags (-25), multi-state IT services dispersion (-20), and known outsourcing vendor patterns (-25).
          </p>
        </section>

        <section className="p-4">
          <h2 className="text-sm font-semibold text-ink-primary">Official Public Contacts &amp; Privacy</h2>
          <p className="mt-1">
            Employer contact names, titles, emails, phone numbers, and office addresses shown here come verbatim from
            public U.S. Department of Labor Form ETA-9035 disclosure files. Raw tax IDs (FEIN) and outside immigration
            lawyer / preparer records are stripped before publication.
          </p>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenFieldManual();
            }}
            className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-sm bg-accent-navy px-3 text-xs font-semibold text-on-solid transition-colors hover:bg-accent-teal"
          >
            <IconBook className="h-3.5 w-3.5" />
            <span>Browse Plain-English Field Manual &amp; Glossary</span>
          </button>
        </section>
      </div>
    </DialogModal>
  );
}
