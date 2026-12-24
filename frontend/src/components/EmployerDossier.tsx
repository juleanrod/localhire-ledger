import {
  formatIntentTier,
  formatPercent,
  formatScoreBand,
  formatScoreFactor,
  formatUsd,
  formatWageDelta,
  formatWageLevel,
  formatWatchlistTag,
} from "../lib/discourse";
import { WATCHLIST_TAG_TO_MANUAL_TERM, type ManualTermId } from "../lib/fieldManual";
import type { EmployerDossier as EmployerDossierType } from "../lib/types";
import {
  IconAlert,
  IconArrowRight,
  IconBookmark,
  IconCopy,
  IconExternalLink,
  IconMail,
  IconMapPin,
  IconPhone,
  IconShield,
} from "./primitives/Icons";
import { useAnnouncer } from "./primitives/LiveAnnouncer";
import { TermHelpButton } from "./primitives/TermHelpButton";

interface EmployerDossierProps {
  dossier: EmployerDossierType | null;
  loading: boolean;
  error: string | null;
  isTracked: boolean;
  onToggleTrack: (dossier: EmployerDossierType) => void;
  onInspectInLedger: (employerId: string) => void;
  onOpenFieldManual: (termId?: ManualTermId) => void;
  onOpenWorkerRights: () => void;
}

export function EmployerDossier({
  dossier,
  loading,
  error,
  isTracked,
  onToggleTrack,
  onInspectInLedger,
  onOpenFieldManual,
  onOpenWorkerRights,
}: EmployerDossierProps) {
  const announce = useAnnouncer();

  if (loading && !dossier) {
    return (
      <div className="flex h-full items-center justify-center p-8 text-xs text-ink-muted">
        Loading company contacts and H-1B filings...
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 text-xs text-signal-critical" role="alert">
        {error}
      </div>
    );
  }

  if (!dossier) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center">
        <p className="text-sm font-medium text-ink-primary">Pick a company on the left to see direct contacts</p>
        <p className="max-w-sm text-xs text-ink-muted">
          You will get the company&apos;s official DOL filing contact email, phone number, office address, offered pay vs.
          government minimum, and a ready-to-send email pitch.
        </p>
      </div>
    );
  }

  const brief = dossier.local_talent_brief;
  const mailtoHref = dossier.poc_email
    ? `mailto:${encodeURIComponent(dossier.poc_email)}?subject=${encodeURIComponent(brief.email_subject)}&body=${encodeURIComponent(brief.email_body)}`
    : null;

  const hqLine = [dossier.hq_address, dossier.hq_city, dossier.hq_state, dossier.hq_zip5].filter(Boolean).join(", ");

  const scoreTone =
    dossier.score_band === "DIRECT"
      ? "bg-tint-positive text-signal-positive border-stroke-subtle"
      : dossier.score_band === "MIXED"
        ? "bg-tint-warning text-signal-warning border-stroke-subtle"
        : "bg-tint-critical text-signal-critical border-stroke-subtle";

  const copyText = async (value: string, successLabel: string) => {
    try {
      await navigator.clipboard.writeText(value);
      announce(successLabel);
    } catch {
      announce("Clipboard blocked by browser. Copy the text directly from the panel.");
    }
  };

  return (
    <article aria-label={`${dossier.display_name} company profile`} className="divide-y divide-stroke-subtle bg-surface-1">
      {/* SECTION 1: Identity + Watchlist Signals + Direct Company Contact Bar */}
      <div className="px-5 py-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="min-w-0 truncate text-lg font-semibold text-ink-primary">{dossier.display_name}</h2>
              <span className={`tabular-nums inline-flex items-center rounded-xs border px-2 py-0.5 text-[11px] font-semibold ${scoreTone}`}>
                {formatScoreBand(dossier.score_band)} · {dossier.direct_employer_score}/100
              </span>
              <TermHelpButton
                termId="direct-employer-vs-staffing"
                label="Direct Employer Score Band"
                onExplain={onOpenFieldManual}
              />
            </div>

            {dossier.watchlist_tags.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5" aria-label="H-1B reliance and pay signals">
                {dossier.watchlist_tags.map((tag) => {
                  const isSevere =
                    tag === "WILLFUL_VIOLATOR" ||
                    tag === "USES_60K_RECRUITMENT_LOOPHOLE" ||
                    tag === "THIRD_PARTY_STAFFING";
                  const targetTerm = WATCHLIST_TAG_TO_MANUAL_TERM[tag] ?? "h1b-dependent-employer";
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => onOpenFieldManual(targetTerm)}
                      title="Click for plain-English explanation in Field Manual"
                      className={`inline-flex items-center gap-1 rounded-xs border border-stroke-subtle px-2 py-0.5 text-[11px] font-medium transition-colors hover:border-stroke-strong ${
                        isSevere ? "bg-tint-critical text-signal-critical" : "bg-tint-warning text-signal-warning"
                      }`}
                    >
                      <IconAlert className="h-3 w-3" />
                      <span>{formatWatchlistTag(tag)}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {mailtoHref ? (
              <a
                href={mailtoHref}
                className="inline-flex h-8 items-center gap-1.5 rounded-sm bg-accent-navy px-3 text-xs font-semibold text-on-solid transition-colors hover:bg-accent-teal"
              >
                <IconMail />
                <span>Email Company Directly</span>
              </a>
            ) : (
              <a
                href={dossier.careers_links.official_careers_search_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center gap-1.5 rounded-sm bg-accent-navy px-3 text-xs font-semibold text-on-solid transition-colors hover:bg-accent-teal"
              >
                <span>Open Company Careers</span>
                <IconExternalLink />
              </a>
            )}
            <button
              type="button"
              onClick={() => onToggleTrack(dossier)}
              className={`inline-flex h-8 items-center gap-1.5 rounded-sm border px-2.5 text-xs font-medium transition-colors ${
                isTracked
                  ? "border-accent-teal bg-tint-navy text-accent-navy"
                  : "border-stroke-default bg-surface-1 text-ink-primary hover:border-stroke-strong hover:bg-surface-2"
              }`}
            >
              <IconBookmark filled={isTracked} />
              <span>{isTracked ? "Saved" : "Save"}</span>
            </button>
          </div>
        </div>

        {/* Official DOL Filing Contact Box */}
        <div className="mt-4 rounded-sm border border-stroke-default bg-surface-2 p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stroke-subtle pb-2">
            <span className="inline-flex items-center gap-1.5 font-semibold text-ink-primary">
              <span>Official Contact Listed on DOL Visa Filing</span>
              <TermHelpButton
                termId="official-dol-filing-contact"
                label="Official Contact Listed on DOL Visa Filing"
                onExplain={onOpenFieldManual}
              />
            </span>
            {dossier.poc_email && (
              <span className="inline-flex items-center gap-1">
                <span
                  className={`rounded-xs px-1.5 py-0.5 text-[11px] font-semibold ${
                    dossier.poc_email_is_direct
                      ? "bg-tint-positive text-signal-positive"
                      : "bg-tint-warning text-signal-warning"
                  }`}
                >
                  {dossier.poc_email_is_direct ? "Direct Company Email" : "Outside Law Firm Email"}
                </span>
                <TermHelpButton
                  termId="direct-vs-law-firm-email"
                  label="Direct Company Email vs. Outside Law Firm Email"
                  onExplain={onOpenFieldManual}
                />
              </span>
            )}
          </div>

          <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="min-w-0">
              <div className="text-[11px] text-ink-muted">Contact Person &amp; Role</div>
              <div className="mt-0.5 font-semibold text-ink-primary">
                {dossier.poc_name ?? "Employer HR / Immigration Contact"}
              </div>
              {dossier.poc_title && <div className="text-ink-secondary">{dossier.poc_title}</div>}
            </div>

            <div className="min-w-0">
              <div className="text-[11px] text-ink-muted">Direct Email</div>
              {dossier.poc_email ? (
                <div className="mt-0.5 flex flex-wrap items-center gap-2">
                  <span className="font-mono font-semibold text-accent-navy break-all">{dossier.poc_email}</span>
                  <button
                    type="button"
                    onClick={() => copyText(dossier.poc_email!, `Copied ${dossier.poc_email} to clipboard.`)}
                    className="inline-flex h-6 items-center gap-1 rounded-xs border border-stroke-default bg-surface-1 px-2 text-[11px] font-medium text-ink-primary hover:border-stroke-strong"
                  >
                    <IconCopy className="h-3 w-3" />
                    <span>Copy</span>
                  </button>
                </div>
              ) : (
                <div className="mt-0.5 text-ink-muted">No email listed on filing</div>
              )}
            </div>

            <div className="min-w-0">
              <div className="text-[11px] text-ink-muted">Phone Number</div>
              {dossier.poc_phone ? (
                <a
                  href={`tel:${dossier.poc_phone.replace(/[^0-9+]/g, "")}`}
                  className="tabular-nums mt-0.5 inline-flex items-center gap-1.5 font-medium text-ink-primary hover:text-accent-navy hover:underline"
                >
                  <IconPhone className="h-3.5 w-3.5 text-ink-muted" />
                  <span>{dossier.poc_phone}</span>
                </a>
              ) : (
                <div className="mt-0.5 text-ink-muted">Not listed</div>
              )}
            </div>

            <div className="min-w-0">
              <div className="text-[11px] text-ink-muted">Company Address (Public Access File HQ)</div>
              <div className="mt-0.5 inline-flex items-start gap-1.5 text-ink-secondary">
                <IconMapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-muted" />
                <span>{hqLine || "Not listed"}</span>
              </div>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-stroke-subtle pt-2.5">
            <a
              href={dossier.careers_links.official_careers_search_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-7 items-center gap-1.5 rounded-sm border border-stroke-default bg-surface-1 px-2.5 text-xs font-medium text-ink-primary transition-colors hover:border-stroke-strong hover:bg-surface-3"
            >
              <span>Company Careers Page</span>
              <IconExternalLink />
            </a>
            <a
              href={dossier.careers_links.direct_ats_search_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-7 items-center gap-1.5 rounded-sm border border-stroke-default bg-surface-1 px-2.5 text-xs font-medium text-ink-primary transition-colors hover:border-stroke-strong hover:bg-surface-3"
            >
              <span>Direct Job Boards (Greenhouse / Lever / Workday)</span>
              <IconExternalLink />
            </a>
          </div>
        </div>
      </div>

      {/* SECTION 2: Ready-to-Send Direct Email Template */}
      <section className="px-5 py-4" aria-labelledby="outreach-template-heading">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 id="outreach-template-heading" className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
              Ready-to-Send Direct Outreach Email
            </h3>
            <p className="mt-0.5 text-xs text-ink-muted">
              Apply directly as a local U.S. worker — immediate start, $0 visa/legal fees, zero lottery risk.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              copyText(
                `To: ${dossier.poc_email ?? "(company careers)"}\nSubject: ${brief.email_subject}\n\n${brief.email_body}`,
                `Copied ready-to-send email for ${dossier.display_name}.`,
              )
            }
            className="inline-flex h-7 items-center gap-1.5 rounded-sm border border-stroke-default bg-surface-1 px-2.5 text-xs font-medium text-ink-primary transition-colors hover:border-stroke-strong hover:bg-surface-2"
          >
            <IconCopy />
            <span>Copy Full Email</span>
          </button>
        </div>

        <div className="mt-2.5 rounded-sm border border-stroke-subtle bg-surface-2 p-3 text-xs text-ink-secondary">
          <div className="border-b border-stroke-subtle pb-1.5">
            <span className="font-semibold text-ink-primary">Subject: </span>
            <span>{brief.email_subject}</span>
          </div>
          <pre className="mt-2 whitespace-pre-wrap font-sans text-xs leading-relaxed text-ink-secondary">
            {brief.email_body}
          </pre>
        </div>
      </section>

      {/* SECTION 3: Plain-English Visa Reliance & Pay Breakdown */}
      <section className="px-5 py-4" aria-label="Visa reliance and pay summary">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
            H-1B Volume &amp; Pay Reality Check
          </h3>
          <button
            type="button"
            onClick={onOpenWorkerRights}
            className="inline-flex items-center gap-1 text-xs font-medium text-accent-navy hover:underline"
          >
            <IconShield className="h-3.5 w-3.5" />
            <span>Saw an &ldquo;H-1B Only&rdquo; Job Ad? Report Bias (DOJ / DOL)</span>
          </button>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-sm border border-stroke-subtle bg-stroke-subtle sm:grid-cols-4">
          <div className="bg-surface-2 px-3 py-2">
            <div className="flex items-center gap-1 text-[11px] font-medium text-ink-muted">
              <span className="truncate">New &amp; Transfer Visa Jobs</span>
              <TermHelpButton
                termId="new-and-transfer-visa-jobs"
                label="New and Transfer Visa Jobs"
                onExplain={onOpenFieldManual}
              />
            </div>
            <div className="tabular-nums mt-0.5 text-base font-semibold text-ink-primary">
              {dossier.trailing_12m_external_filings.toLocaleString()}
            </div>
          </div>
          <div className="bg-surface-2 px-3 py-2">
            <div className="flex items-center gap-1 text-[11px] font-medium text-ink-muted">
              <span className="truncate">Typical Offered Pay</span>
              <TermHelpButton
                termId="offered-pay-vs-prevailing"
                label="Offered Pay vs. Prevailing Wage"
                onExplain={onOpenFieldManual}
              />
            </div>
            <div className="tabular-nums mt-0.5 text-base font-semibold text-ink-primary">
              {formatUsd(dossier.median_offered_wage_usd)}
            </div>
            <div className="tabular-nums text-[11px] text-ink-muted">
              {formatWageDelta(dossier.median_wage_floor_delta_usd)}
            </div>
          </div>
          <div className="bg-surface-2 px-3 py-2">
            <div className="flex items-center gap-1 text-[11px] font-medium text-ink-muted">
              <span className="truncate">Entry / Junior Visa Pay (L1–L2)</span>
              <TermHelpButton
                termId="prevailing-wage-levels"
                label="Entry and Junior Pay Tiers"
                onExplain={onOpenFieldManual}
              />
            </div>
            <div className="tabular-nums mt-0.5 text-base font-semibold text-ink-primary">
              {formatPercent(dossier.level_1_2_share)}
            </div>
            <div className="tabular-nums text-[11px] text-ink-muted">
              {formatPercent(dossier.bare_minimum_share)} at bare min floor
            </div>
          </div>
          <div className="bg-surface-2 px-3 py-2">
            <div className="flex items-center gap-1 text-[11px] font-medium text-ink-muted">
              <span className="truncate">$60k Recruitment Exemptions</span>
              <TermHelpButton
                termId="60k-recruitment-exemption"
                label="$60,000 Recruitment Exemption"
                onExplain={onOpenFieldManual}
              />
            </div>
            <div
              className={`tabular-nums mt-0.5 text-base font-semibold ${
                dossier.exemption_60k_filings > 0 ? "text-signal-critical" : "text-ink-primary"
              }`}
            >
              {dossier.exemption_60k_filings.toLocaleString()}
            </div>
            <div className="tabular-nums text-[11px] text-ink-muted">
              H-1B Dep: {formatPercent(dossier.h1b_dependent_rate)}
            </div>
          </div>
        </div>

        {dossier.exemption_60k_filings > 0 && (
          <p className="mt-2.5 rounded-sm border border-stroke-subtle bg-tint-warning px-3 py-2 text-xs text-signal-warning">
            This employer claimed the 1998 $60,000 / Master&apos;s degree exemption on{" "}
            <span className="tabular-nums font-semibold">{dossier.exemption_60k_filings.toLocaleString()}</span>{" "}
            certified filings, legally exempting those H-1B-dependent filings from mandatory U.S.-worker recruitment
            under 20 CFR 655.737.{" "}
            <button
              type="button"
              onClick={() => onOpenFieldManual("60k-recruitment-exemption")}
              className="font-semibold underline hover:text-ink-primary"
            >
              How this 1998 loophole works
            </button>
          </p>
        )}

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <h4 className="flex items-center gap-1.5 text-xs font-semibold text-ink-primary">
              <span>Pay Tier Breakdown (DOL Prevailing Wage)</span>
              <TermHelpButton
                termId="prevailing-wage-levels"
                label="DOL Prevailing Wage Tiers"
                onExplain={onOpenFieldManual}
              />
            </h4>
            <ul className="mt-2 space-y-1.5 text-xs">
              {dossier.wage_level_breakdown.map((wl) => (
                <li key={wl.level} className="flex items-center gap-2">
                  <span className="w-28 shrink-0 text-ink-secondary">{formatWageLevel(wl.level, true)}</span>
                  <div className="h-2 flex-1 overflow-hidden rounded-xs bg-surface-3">
                    <div
                      className={wl.level === "I" || wl.level === "II" ? "h-full bg-accent-navy" : "h-full bg-accent-teal"}
                      style={{ width: `${Math.min(100, Math.max(2, wl.pct))}%` }}
                    />
                  </div>
                  <span className="tabular-nums w-20 text-right text-ink-muted">
                    {wl.count.toLocaleString()} ({Math.round(wl.pct)}%)
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="flex items-center gap-1.5 text-xs font-semibold text-ink-primary">
              <span>Why Scored {dossier.direct_employer_score}/100</span>
              <TermHelpButton
                termId="score-deduction-factors"
                label="How the Direct-Employer Score Is Calculated"
                onExplain={onOpenFieldManual}
              />
            </h4>
            {dossier.score_factors.length === 0 ? (
              <p className="mt-2 text-xs text-signal-positive">
                Clean direct employer profile: 0% third-party client placement, non-staffing NAICS, no DOL violations.
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-stroke-subtle border-t border-b border-stroke-subtle text-xs">
                {dossier.score_factors.map((f) => (
                  <li key={f.code} className="flex items-center justify-between gap-2 py-1.5">
                    <span className="text-ink-secondary">{formatScoreFactor(f.code)}</span>
                    <span className="tabular-nums font-semibold text-signal-critical">{f.penalty} pts</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      {/* SECTION 4: Local Job Titles & Exact Worksite Street Addresses */}
      <section className="grid grid-cols-1 gap-4 px-5 py-4 md:grid-cols-2" aria-label="Top job titles and local offices">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">Top Roles Being Sponsored</h3>
          <ul className="mt-2 divide-y divide-stroke-subtle border-t border-stroke-subtle text-xs">
            {dossier.top_roles.slice(0, 6).map((role, idx) => (
              <li key={`${role.soc_code ?? "soc"}-${idx}`} className="flex items-center justify-between gap-2 py-1.5">
                <div className="min-w-0">
                  <div className="truncate font-medium text-ink-primary">{role.sample_job_title ?? role.soc_title}</div>
                  <div className="tabular-nums text-[11px] text-ink-muted">
                    {role.external_count} new/transfer · {role.filing_count} total
                  </div>
                </div>
                <div className="tabular-nums shrink-0 text-right">
                  <div className="font-medium text-ink-primary">{formatUsd(role.median_offered_wage_usd)}</div>
                  <div className="text-[11px] text-ink-muted">{formatWageDelta(role.median_wage_floor_delta_usd)}</div>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">Exact Worksite Addresses</h3>
          <ul className="mt-2 divide-y divide-stroke-subtle border-t border-stroke-subtle text-xs">
            {dossier.top_locations.slice(0, 6).map((loc, idx) => (
              <li key={`${loc.zip5 ?? "zip"}-${idx}`} className="flex items-center justify-between gap-2 py-1.5">
                <div className="min-w-0">
                  <div className="truncate font-medium text-ink-primary">
                    {loc.worksite_city}, {loc.worksite_state}{" "}
                    <span className="tabular-nums text-ink-muted">{loc.zip5}</span>
                  </div>
                  {loc.worksite_address && (
                    <div className="truncate text-[11px] text-ink-muted">{loc.worksite_address}</div>
                  )}
                </div>
                <span className="tabular-nums shrink-0 text-ink-secondary">{loc.external_count} new</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* SECTION 5: Recent Filings */}
      <section className="px-5 py-4" aria-label="Recent approved visa filings">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
            Recent Approved Filings ({dossier.recent_filings.length} shown)
          </h3>
          <button
            type="button"
            onClick={() => onInspectInLedger(dossier.legal_entity_id)}
            className="inline-flex items-center gap-1 text-xs font-medium text-accent-navy hover:underline"
          >
            <span>See all in All Visa Filings</span>
            <IconArrowRight />
          </button>
        </div>
        <ul className="mt-2 divide-y divide-stroke-subtle border-t border-stroke-subtle text-xs">
          {dossier.recent_filings.slice(0, 8).map((f) => (
            <li key={f.case_number} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium text-ink-primary">{f.job_title}</div>
                <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-ink-muted">
                  <span className="tabular-nums">{f.decision_date}</span>
                  <span>
                    {f.worksite_address ? `${f.worksite_address}, ` : ""}
                    {f.worksite_city}, {f.worksite_state} <span className="tabular-nums">{f.zip5}</span>
                  </span>
                  <span>{formatIntentTier(f.intent_tier)}</span>
                </div>
              </div>
              <div className="tabular-nums shrink-0 text-right">
                <div className="font-semibold text-ink-primary">{formatUsd(f.annual_offered_wage)}</div>
                <div className="text-[11px] text-ink-muted">
                  {formatWageLevel(f.pw_wage_level, true)} · {formatWageDelta(f.wage_floor_delta)}
                </div>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </article>
  );
}
