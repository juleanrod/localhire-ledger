/**
 * Plain-English Universe of Discourse (FE-UX-2 / FR-UI-01).
 * Translates every backend DOL enum into clear, everyday language for American job seekers.
 */

import type { IntentTier, OutreachStage, ScoreBand, WageLevel } from "./types";

export const SCORE_BAND_LABELS: Record<ScoreBand, string> = {
  DIRECT: "Direct Employer",
  MIXED: "Consulting / Mixed",
  STAFFING: "3rd-Party Staffing / Body Shop",
};

export const INTENT_TIER_LABELS: Record<IntentTier, string> = {
  HIGH: "Actively Filing New H-1B Jobs",
  MEDIUM: "Recent New / Transfer Filing",
  LOW: "Visa Renewal Only (Existing Staff)",
  EXCLUDED: "Withdrawn or Denied",
};

export const CASE_STATUS_LABELS: Record<string, string> = {
  CERTIFIED: "Approved by DOL",
  "CERTIFIED - WITHDRAWN": "Approved (Later Withdrawn)",
  WITHDRAWN: "Withdrawn",
  DENIED: "Denied",
};

export const WAGE_LEVEL_LABELS: Record<WageLevel, string> = {
  I: "Level I · Entry Pay (17th Pct)",
  II: "Level II · Junior Pay (34th Pct)",
  III: "Level III · Mid-Level Pay (50th Pct)",
  IV: "Level IV · Senior Pay (67th Pct)",
  UNSPECIFIED: "Pay Tier Not Listed",
};

export const WAGE_LEVEL_SHORT: Record<WageLevel, string> = {
  I: "Level I (Entry)",
  II: "Level II (Junior)",
  III: "Level III (Mid)",
  IV: "Level IV (Senior)",
  UNSPECIFIED: "Unlisted",
};

export const WATCHLIST_TAG_LABELS: Record<string, string> = {
  PAYS_BARE_MINIMUM: "Pays Bare Legal Minimum",
  HEAVY_ENTRY_LEVEL_VISAS: "50%+ Entry/Junior Visa Pay",
  H1B_DEPENDENT_WORKFORCE: "H-1B Dependent (>15% of Staff)",
  USES_60K_RECRUITMENT_LOOPHOLE: "Used $60k Recruitment Exemption",
  WILLFUL_VIOLATOR: "DOL Willful Violator",
  THIRD_PARTY_STAFFING: "3rd-Party Staffing Agency",
};

export const SCORE_FACTOR_LABELS: Record<string, string> = {
  SECONDARY_ENTITY_RATE: "Places visa workers at outside client sites",
  STAFFING_NAICS_5613: "Registered as a staffing or temp agency (NAICS 5613)",
  H1B_DEPENDENT_RATIO: "Workforce exceeds federal 15% H-1B-dependent threshold",
  WILLFUL_VIOLATOR_FLAG: "Cited by DOL as an H-1B Willful Violator",
  IT_SERVICES_MULTISTATE_DISPERSION: "IT consulting firm filing across 15+ states",
  OUTSOURCING_VENDOR_PATTERN: "Known outsourcing or staffing company pattern",
};

export const OUTREACH_STAGE_LABELS: Record<OutreachStage, string> = {
  saved: "Saved",
  applied: "Emailed / Applied",
  interviewing: "Interviewing",
  outcome: "Outcome",
};

export const OUTREACH_STAGES: OutreachStage[] = ["saved", "applied", "interviewing", "outcome"];

export const VIEW_TITLES = {
  triage: {
    heading: "Find Companies & Direct Contacts",
    docTitle: "Find Companies | LocalHire Ledger",
    navLabel: "Find Companies",
  },
  board: {
    heading: "My Outreach Tracker",
    docTitle: "My Outreach Tracker | LocalHire Ledger",
    navLabel: "My Outreach",
  },
  ledger: {
    heading: "All Visa Filings",
    docTitle: "All Visa Filings | LocalHire Ledger",
    navLabel: "All Visa Filings",
  },
} as const;

export const STATE_OPTIONS = [
  { value: "", label: "All U.S. States" },
  { value: "CA", label: "California (CA)" },
  { value: "TX", label: "Texas (TX)" },
  { value: "NY", label: "New York (NY)" },
  { value: "WA", label: "Washington (WA)" },
  { value: "NJ", label: "New Jersey (NJ)" },
  { value: "IL", label: "Illinois (IL)" },
  { value: "MA", label: "Massachusetts (MA)" },
  { value: "VA", label: "Virginia (VA)" },
  { value: "GA", label: "Georgia (GA)" },
  { value: "NC", label: "North Carolina (NC)" },
  { value: "FL", label: "Florida (FL)" },
  { value: "PA", label: "Pennsylvania (PA)" },
  { value: "MI", label: "Michigan (MI)" },
  { value: "OH", label: "Ohio (OH)" },
  { value: "CO", label: "Colorado (CO)" },
  { value: "AZ", label: "Arizona (AZ)" },
  { value: "MD", label: "Maryland (MD)" },
  { value: "MN", label: "Minnesota (MN)" },
  { value: "OR", label: "Oregon (OR)" },
  { value: "CT", label: "Connecticut (CT)" },
  { value: "UT", label: "Utah (UT)" },
  { value: "TN", label: "Tennessee (TN)" },
  { value: "MO", label: "Missouri (MO)" },
  { value: "IN", label: "Indiana (IN)" },
  { value: "WI", label: "Wisconsin (WI)" },
  { value: "DC", label: "District of Columbia (DC)" },
  { value: "DE", label: "Delaware (DE)" },
];

export const RADIUS_OPTIONS = [
  { value: "", label: "Exact ZIP Only" },
  { value: "10", label: "Within 10 miles" },
  { value: "25", label: "Within 25 miles" },
  { value: "50", label: "Within 50 miles" },
  { value: "100", label: "Within 100 miles" },
];

export const SOC_OPTIONS = [
  { value: "", label: "All Job Fields" },
  { value: "15-1252", label: "Software Engineers" },
  { value: "15-2051", label: "Data Scientists" },
  { value: "15-1211", label: "Systems Analysts" },
  { value: "11-3021", label: "Engineering & IT Managers" },
  { value: "17-2071", label: "Electrical Engineers" },
  { value: "17-2141", label: "Mechanical Engineers" },
  { value: "13-2051", label: "Financial Analysts" },
  { value: "15-1244", label: "Network & Systems Admins" },
  { value: "19-1042", label: "Biotech & Medical Scientists" },
  { value: "29-1141", label: "Healthcare / Nurses" },
];

export const WAGE_LEVEL_FILTER_OPTIONS = [
  { value: "", label: "All Pay Tiers" },
  { value: "I,II", label: "Entry & Junior Pay Only (Levels I–II)" },
  { value: "I", label: "Level I · Entry Pay Only" },
  { value: "II", label: "Level II · Junior Pay Only" },
  { value: "III", label: "Level III · Mid-Level Pay" },
  { value: "IV", label: "Level IV · Senior Pay" },
];

export const SCORE_TIER_OPTIONS = [
  { value: "70", label: "Direct Employers Only (Hide Staffing)" },
  { value: "40", label: "Direct + Consulting Firms" },
  { value: "0", label: "Show All (Include Body Shops)" },
];

export const SORT_OPTIONS = [
  { value: "intent_desc", label: "Sort: Most New Visa Jobs" },
  { value: "wage_delta_asc", label: "Sort: Closest to Minimum Wage Floor" },
  { value: "exemption_desc", label: "Sort: Most $60k Exemptions Used" },
  { value: "wage_desc", label: "Sort: Highest Offered Pay" },
  { value: "score_desc", label: "Sort: Highest Direct-Hire Score" },
];

export const CASE_STATUS_FILTER_OPTIONS = [
  { value: "CERTIFIED", label: "Approved Filings Only" },
  { value: "ALL", label: "All Filings (incl. Withdrawn)" },
];

export function formatScoreBand(band: ScoreBand): string {
  return SCORE_BAND_LABELS[band] ?? "Other";
}

export function formatIntentTier(tier: IntentTier): string {
  return INTENT_TIER_LABELS[tier] ?? "Unknown";
}

export function formatCaseStatus(status: string): string {
  return CASE_STATUS_LABELS[status.toUpperCase()] ?? status;
}

export function formatWageLevel(level: WageLevel, compact = false): string {
  if (compact) return WAGE_LEVEL_SHORT[level] ?? "Unlisted";
  return WAGE_LEVEL_LABELS[level] ?? "Pay Tier Not Listed";
}

export function formatWatchlistTag(tag: string): string {
  return WATCHLIST_TAG_LABELS[tag] ?? "Watchlist Signal";
}

export function formatScoreFactor(code: string): string {
  return SCORE_FACTOR_LABELS[code] ?? "Employer classification factor";
}

export function formatUsd(amount: number | null | undefined): string {
  if (amount == null || Number.isNaN(amount)) return "--";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatWageDelta(delta: number | null | undefined): string {
  if (delta == null || Number.isNaN(delta)) return "--";
  if (Math.abs(delta) < 1) return "$0 over legal min";
  const prefix = delta > 0 ? "+" : "-";
  return `${prefix}${formatUsd(Math.abs(delta))} over min`;
}

export function formatPercent(ratio: number | null | undefined): string {
  if (ratio == null || Number.isNaN(ratio)) return "--";
  return `${Math.round(ratio * 100)}%`;
}

export function formatQuarterLabel(rawQuarter: string): string {
  return rawQuarter.replace("_", " ");
}
