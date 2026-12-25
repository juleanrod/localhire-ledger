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
import { Badge } from "./primitives/Badge";
import { Button, buttonStyles } from "./primitives/Button";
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
import { MetricStrip, type MetricItem } from "./primitives/MetricStrip";
import { SectionHeader } from "./primitives/SectionHeader";
import { Skeleton } from "./primitives/Skeleton";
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
      <div aria-busy="true" className="divide-y divide-stroke-subtle bg-surface-1">
        <div className="space-y-3 px-5 py-4">
          <div className="flex items-center justify-between gap-3">
            <Skeleton className="h-5 w-56" />
            <div className="flex gap-2">
              <Skeleton className="h-8 w-36" />
              <Skeleton className="h-8 w-24" />
            </div>
          </div>
          <div className="space-y-2 rounded-sm border border-stroke-subtle bg-surface-2 p-3.5">
            <Skeleton className="h-4 w-36" />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Skeleton className="h-8 w-44" />
              <Skeleton className="h-8 w-52" />
              <Skeleton className="h-6 w-36" />
              <Skeleton className="h-6 w-48" />
            </div>
          </div>
        </div>
        <div className="space-y-2 px-5 py-4">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-24 w-full" />
        </div>
        <div className="px-5 py-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
        </div>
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
      <div className="flex h-full items-center justify-center p-8 text-center text-xs text-ink-muted">
        Select a company to view its filing contact, offered pay, and recent filings.
      </div>
    );
  }

  const brief = dossier.local_talent_brief;
  const mailtoHref = dossier.poc_email
    ? `mailto:${encodeURIComponent(dossier.poc_email)}?subject=${encodeURIComponent(brief.email_subject)}&body=${encodeURIComponent(brief.email_body)}`
    : null;

  const hqLine = [dossier.hq_address, dossier.hq_city, dossier.hq_state, dossier.hq_zip5].filter(Boolean).join(", ");

  const copyText = async (value: string, successLabel: string) => {
    try {
      await navigator.clipboard.writeText(value);
      announce(successLabel);
    } catch {
      announce("Clipboard blocked by browser. Copy the text directly.");
    }
  };

  const companyMetrics: MetricItem[] = [
    {
      key: "new-transfer",
      label: "New & Transfer Filings",
      value: dossier.trailing_12m_external_filings.toLocaleString(),
      helpTermId: "new-and-transfer-visa-jobs",
      helpLabel: "New and Transfer Visa Jobs",
    },
    {
      key: "offered-pay",
      label: "Typical Offered Pay",
      value: formatUsd(dossier.median_offered_wage_usd),
      subvalue: formatWageDelta(dossier.median_wage_floor_delta_usd),
      helpTermId: "offered-pay-vs-prevailing",
      helpLabel: "Offered Pay vs. Prevailing Wage",
    },
    {
      key: "entry-junior",
      label: "Entry & Junior Pay (L1-L2)",
      value: formatPercent(dossier.level_1_2_share),
      subvalue: `${formatPercent(dossier.bare_minimum_share)} at min`,
      helpTermId: "prevailing-wage-levels",
      helpLabel: "Entry and Junior Pay Tiers",
    },
    {
      key: "exemption-60k",
      label: "$60k Exemptions",
      value: dossier.exemption_60k_filings.toLocaleString(),
      subvalue: `H-1B Dep: ${formatPercent(dossier.h1b_dependent_rate)}`,
      tone: dossier.exemption_60k_filings > 0 ? "critical" : "default",
      helpTermId: "60k-recruitment-exemption",
      helpLabel: "$60,000 Recruitment Exemption",
    },
  ];

  return (
    <article aria-label={`${dossier.display_name} company profile`} className="divide-y divide-stroke-subtle bg-surface-1">
      {/* Section 1: Identity, Exceptions, and DOL Filing Contact */}
      <div className="px-5 py-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="min-w-0 truncate text-base font-semibold text-ink-primary">{dossier.display_name}</h2>
              {dossier.score_band === "DIRECT" ? (
                <span className="tabular-nums text-xs text-ink-muted">
                  Direct Employer ({dossier.direct_employer_score}/100)
                </span>
              ) : (
                <Badge tone={dossier.score_band === "STAFFING" ? "critical" : "warning"}>
                  <span className="tabular-nums">
                    {formatScoreBand(dossier.score_band)} ({dossier.direct_employer_score}/100)
                  </span>
                </Badge>
              )}
              <TermHelpButton
                termId="direct-employer-vs-staffing"
                label="Direct Employer Score"
                onExplain={onOpenFieldManual}
              />
            </div>

            {dossier.watchlist_tags.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5" aria-label="Watchlist exceptions">
                {dossier.watchlist_tags.map((tag) => {
                  const isSevere =
                    tag === "WILLFUL_VIOLATOR" ||
                    tag === "USES_60K_RECRUITMENT_LOOPHOLE" ||
                    tag === "THIRD_PARTY_STAFFING";
                  const targetTerm = WATCHLIST_TAG_TO_MANUAL_TERM[tag] ?? "h1b-dependent-employer";
                  return (
                    <Badge
                      key={tag}
                      tone={isSevere ? "critical" : "warning"}
                      onClick={() => onOpenFieldManual(targetTerm)}
                      title="Open definition in Term Guide"
                    >
                      <IconAlert className="h-3 w-3" />
                      <span>{formatWatchlistTag(tag)}</span>
                    </Badge>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {mailtoHref ? (
              <a href={mailtoHref} className={buttonStyles({ variant: "primary", size: "md" })}>
                <IconMail />
                <span>Email Filing Contact</span>
              </a>
            ) : (
              <a
                href={dossier.careers_links.official_careers_search_url}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonStyles({ variant: "primary", size: "md" })}
              >
                <span>Search Careers Page</span>
                <IconExternalLink />
              </a>
            )}
            <Button
              variant="secondary"
              size="md"
              active={isTracked}
              onClick={() => onToggleTrack(dossier)}
            >
              <IconBookmark filled={isTracked} />
              <span>{isTracked ? "Remove Saved" : "Save Company"}</span>
            </Button>
          </div>
        </div>

        {/* DOL Filing Contact */}
        <div className="mt-4 rounded-sm border border-stroke-default bg-surface-2 p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stroke-subtle pb-2">
            <span className="inline-flex items-center gap-1.5 font-semibold text-ink-primary">
              <span>DOL Filing Contact</span>
              <TermHelpButton
                termId="official-dol-filing-contact"
                label="DOL Filing Contact"
                onExplain={onOpenFieldManual}
              />
            </span>
            {dossier.poc_email && !dossier.poc_email_is_direct && (
              <span className="inline-flex items-center gap-1">
                <Badge tone="warning" onClick={() => onOpenFieldManual("direct-vs-law-firm-email")}>
                  Law Firm Email
                </Badge>
              </span>
            )}
          </div>

          <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="min-w-0">
              <div className="text-xs text-ink-muted">Name &amp; Title</div>
              <div className="mt-0.5 font-semibold text-ink-primary">
                {dossier.poc_name ?? "Not listed"}
              </div>
              {dossier.poc_title && <div className="text-ink-secondary">{dossier.poc_title}</div>}
            </div>

            <div className="min-w-0">
              <div className="text-xs text-ink-muted">Email</div>
              {dossier.poc_email ? (
                <div className="mt-0.5 flex flex-wrap items-center gap-2">
                  <span className="font-mono font-semibold text-accent-navy break-all">{dossier.poc_email}</span>
                  <Button
                    size="sm"
                    onClick={() => copyText(dossier.poc_email!, `Copied ${dossier.poc_email}.`)}
                  >
                    <IconCopy className="h-3 w-3" />
                    <span>Copy Email</span>
                  </Button>
                </div>
              ) : (
                <div className="mt-0.5 text-ink-muted">Not listed</div>
              )}
            </div>

            <div className="min-w-0">
              <div className="text-xs text-ink-muted">Phone</div>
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
              <div className="text-xs text-ink-muted">Headquarters</div>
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
              className={buttonStyles({ variant: "secondary", size: "sm" })}
            >
              <span>Search Careers Page</span>
              <IconExternalLink />
            </a>
            <a
              href={dossier.careers_links.direct_ats_search_url}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonStyles({ variant: "secondary", size: "sm" })}
            >
              <span>Search Job Boards</span>
              <IconExternalLink />
            </a>
          </div>
        </div>
      </div>

      {/* Section 2: Outreach Email Draft */}
      <section className="px-5 py-4" aria-labelledby="outreach-template-heading">
        <SectionHeader
          id="outreach-template-heading"
          title="Outreach Email Draft"
          action={
            <Button
              size="sm"
              onClick={() =>
                copyText(
                  `To: ${dossier.poc_email ?? "(company careers)"}\nSubject: ${brief.email_subject}\n\n${brief.email_body}`,
                  `Copied email draft for ${dossier.display_name}.`,
                )
              }
            >
              <IconCopy />
              <span>Copy Email Draft</span>
            </Button>
          }
        />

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

      {/* Section 3: Filings & Pay */}
      <section className="px-5 py-4" aria-label="Filings and pay summary">
        <SectionHeader
          title="Filings & Pay"
          action={
            <Button variant="ghost" size="sm" onClick={onOpenWorkerRights}>
              <IconShield className="h-3.5 w-3.5" />
              <span>Report Visa-Only Job Ad</span>
            </Button>
          }
        />

        <div className="mt-3">
          <MetricStrip
            ariaLabel="Company filing metrics"
            items={companyMetrics}
            surface="surface-2"
            bordered
            onExplainTerm={onOpenFieldManual}
          />
        </div>

        {dossier.exemption_60k_filings > 0 && (
          <p className="mt-2.5 rounded-sm border border-stroke-subtle bg-tint-warning px-3 py-2 text-xs text-signal-warning">
            Claimed the 1998 $60,000 / Master&apos;s exemption on{" "}
            <span className="tabular-nums font-semibold">{dossier.exemption_60k_filings.toLocaleString()}</span>{" "}
            filings to skip U.S.-worker recruitment rules.{" "}
            <button
              type="button"
              onClick={() => onOpenFieldManual("60k-recruitment-exemption")}
              className="font-semibold underline hover:text-ink-primary"
            >
              Explain $60k Exemption
            </button>
          </p>
        )}

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <SectionHeader
              as="h4"
              title="Pay Tier Breakdown"
              helpTermId="prevailing-wage-levels"
              helpLabel="DOL Prevailing Wage Tiers"
              onExplainTerm={onOpenFieldManual}
            />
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
            <SectionHeader
              as="h4"
              title={`Score Breakdown (${dossier.direct_employer_score}/100)`}
              helpTermId="score-deduction-factors"
              helpLabel="How the Direct-Employer Score Works"
              onExplainTerm={onOpenFieldManual}
            />
            {dossier.score_factors.length === 0 ? (
              <p className="mt-2 text-xs text-ink-secondary">
                No staffing, third-party placement, or violation deductions.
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

      {/* Section 4: Sponsored Roles & Worksite Addresses */}
      <section className="grid grid-cols-1 gap-4 px-5 py-4 md:grid-cols-2" aria-label="Sponsored roles and worksites">
        <div>
          <SectionHeader title="Sponsored Roles" />
          <ul className="mt-2 divide-y divide-stroke-subtle border-t border-stroke-subtle text-xs">
            {dossier.top_roles.slice(0, 6).map((role, idx) => (
              <li key={`${role.soc_code ?? "soc"}-${idx}`} className="flex items-center justify-between gap-2 py-1.5">
                <div className="min-w-0">
                  <div className="truncate font-medium text-ink-primary">{role.sample_job_title ?? role.soc_title}</div>
                  <div className="tabular-nums flex items-center gap-2 text-xs text-ink-muted">
                    <span>{role.external_count} new</span>
                    <span>{role.filing_count} total</span>
                  </div>
                </div>
                <div className="tabular-nums shrink-0 text-right">
                  <div className="font-medium text-ink-primary">{formatUsd(role.median_offered_wage_usd)}</div>
                  <div className="text-xs text-ink-muted">{formatWageDelta(role.median_wage_floor_delta_usd)}</div>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <SectionHeader title="Worksite Addresses" />
          <ul className="mt-2 divide-y divide-stroke-subtle border-t border-stroke-subtle text-xs">
            {dossier.top_locations.slice(0, 6).map((loc, idx) => (
              <li key={`${loc.zip5 ?? "zip"}-${idx}`} className="flex items-center justify-between gap-2 py-1.5">
                <div className="min-w-0">
                  <div className="truncate font-medium text-ink-primary">
                    {loc.worksite_city}, {loc.worksite_state}{" "}
                    <span className="tabular-nums text-ink-muted">{loc.zip5}</span>
                  </div>
                  {loc.worksite_address && (
                    <div className="truncate text-xs text-ink-muted">{loc.worksite_address}</div>
                  )}
                </div>
                <span className="tabular-nums shrink-0 text-ink-secondary">{loc.external_count} new</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Section 5: Recent Filings */}
      <section className="px-5 py-4" aria-label="Recent filings">
        <SectionHeader
          title="Recent Filings"
          action={
            <Button variant="ghost" size="sm" onClick={() => onInspectInLedger(dossier.legal_entity_id)}>
              <span>View All Filings</span>
              <IconArrowRight />
            </Button>
          }
        />
        <ul className="mt-2 divide-y divide-stroke-subtle border-t border-stroke-subtle text-xs">
          {dossier.recent_filings.slice(0, 8).map((f) => (
            <li key={f.case_number} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium text-ink-primary">{f.job_title}</div>
                <div className="flex flex-wrap items-center gap-x-3 text-xs text-ink-muted">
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
                <div className="text-xs text-ink-muted">
                  {formatWageLevel(f.pw_wage_level, true)}, {formatWageDelta(f.wage_floor_delta)}
                </div>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </article>
  );
}
