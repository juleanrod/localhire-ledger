import { IconExternalLink } from "./primitives/Icons";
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
      title="U.S. Worker Rights & Official Reporting"
      subtitle="Statutory protections under 8 U.S.C. 1324b and 20 CFR 655"
    >
      <div className="p-4 text-xs leading-relaxed text-ink-secondary">
        <h2 className="text-sm font-semibold text-ink-primary">1. Citizenship-Status Anti-Discrimination (8 U.S.C. 1324b)</h2>
        <p className="mt-1.5">
          Under the Immigration and Nationality Act, U.S. employers with four or more employees are prohibited from
          discriminating against U.S. citizens and lawful permanent residents in hiring or recruitment—including posting
          job advertisements that restrict applicants to H-1B, OPT, or other temporary visa holders, or unlawfully
          preferring visa holders over qualified local U.S. applicants.
        </p>
        <a
          href="https://www.justice.gov/crt/immigrant-and-employee-rights-section"
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2.5 inline-flex h-8 items-center gap-1.5 rounded-sm bg-accent-navy px-3 text-xs font-semibold text-on-solid transition-colors hover:bg-accent-teal"
        >
          <span>DOJ Civil Rights Division (IER)</span>
          <IconExternalLink />
        </a>
      </div>

      <div className="p-4 text-xs leading-relaxed text-ink-secondary">
        <h2 className="text-sm font-semibold text-ink-primary">2. LCA Wage & Recruitment Compliance (20 CFR 655)</h2>
        <p className="mt-1.5">
          Standard non-dependent H-1B employers are not legally required to test the U.S. labor market before filing an
          LCA, so an LCA filing alone is not evidence of unlawful conduct. However, all H-1B employers must pay at least
          the required prevailing or actual wage, post worksite notices, and comply with H-1B-dependent recruitment rules
          when non-exempt.
        </p>
        <a
          href="https://www.dol.gov/agencies/whd/immigration/h1b"
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2.5 inline-flex h-8 items-center gap-1.5 rounded-sm border border-stroke-default bg-surface-1 px-3 text-xs font-medium text-ink-primary transition-colors hover:border-stroke-strong hover:bg-surface-2"
        >
          <span>DOL Wage & Hour Division (Form WH-4)</span>
          <IconExternalLink />
        </a>
      </div>

      <div className="p-4 text-xs leading-relaxed text-ink-muted">
        <p>
          LocalHire Ledger is an independent civic transparency tool presenting public federal records. It does not
          provide legal advice and never exposes personal HR or employee contact information.
        </p>
      </div>
    </SheetDrawer>
  );
}
