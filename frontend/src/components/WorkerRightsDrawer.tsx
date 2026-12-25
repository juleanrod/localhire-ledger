import { buttonStyles } from "./primitives/Button";
import { IconExternalLink } from "./primitives/Icons";
import { SectionHeader } from "./primitives/SectionHeader";
import { SheetDrawer } from "./primitives/SheetDrawer";

interface WorkerRightsDrawerProps {
  open: boolean;
  onClose: () => void;
}

export function WorkerRightsDrawer({ open, onClose }: WorkerRightsDrawerProps) {
  return (
    <SheetDrawer
      open={open}
      onClose={onClose}
      title="Report Violations"
      subtitle="Official federal agencies for hiring bias and LCA wage violations"
    >
      <div className="p-4 text-xs leading-relaxed text-ink-secondary">
        <SectionHeader as="h2" title="1. Citizenship-Status Discrimination (8 U.S.C. 1324b)" />
        <p className="mt-1.5">
          U.S. employers with 4+ employees cannot discriminate against U.S. citizens or lawful permanent residents in
          hiring, including posting "H-1B Only" or "OPT Only" job ads or refusing to consider qualified local
          applicants.
        </p>
        <div className="mt-2.5">
          <a
            href="https://www.justice.gov/crt/immigrant-and-employee-rights-section"
            target="_blank"
            rel="noopener noreferrer"
            className={buttonStyles({ variant: "primary", size: "md" })}
          >
            <span>File DOJ Discrimination Report</span>
            <IconExternalLink />
          </a>
        </div>
      </div>

      <div className="p-4 text-xs leading-relaxed text-ink-secondary">
        <SectionHeader as="h2" title="2. LCA Wage & Recruitment Violations (20 CFR 655)" />
        <p className="mt-1.5">
          An LCA filing alone is not evidence of unlawful conduct. However, employers must pay at least the attested
          prevailing or actual wage, post worksite notices, and follow H-1B-dependent recruitment rules when not exempt.
        </p>
        <div className="mt-2.5">
          <a
            href="https://www.dol.gov/agencies/whd/immigration/h1b"
            target="_blank"
            rel="noopener noreferrer"
            className={buttonStyles({ variant: "secondary", size: "md" })}
          >
            <span>Download DOL Form WH-4</span>
            <IconExternalLink />
          </a>
        </div>
      </div>

      <div className="p-4 text-xs leading-relaxed text-ink-muted">
        <p>LocalHire Ledger presents public federal records and does not provide legal advice.</p>
      </div>
    </SheetDrawer>
  );
}
