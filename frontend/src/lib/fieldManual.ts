/**
 * Plain-English Term Guide dataset.
 * Every number matches loaded DOL disclosures, federal statutes, or exact scoring formulas.
 */

export type ManualCategoryKey =
  | "basics"
  | "wages"
  | "compliance"
  | "scoring"
  | "contacts"
  | "ledger";

export type ManualTermId =
  | "lca-what-is-it"
  | "new-and-transfer-visa-jobs"
  | "visa-classes"
  | "case-status"
  | "prevailing-wage-levels"
  | "offered-pay-vs-prevailing"
  | "over-legal-min-bare-minimum"
  | "h1b-dependent-employer"
  | "60k-recruitment-exemption"
  | "willful-violator"
  | "heavy-entry-level-visas"
  | "unlawful-visa-preference-vs-legal-filing"
  | "direct-employer-vs-staffing"
  | "score-deduction-factors"
  | "official-dol-filing-contact"
  | "direct-vs-law-firm-email"
  | "public-access-file-hq-vs-worksite"
  | "soc-code-and-job-title"
  | "dol-dates-and-cutoff";

export interface ManualCategory {
  key: ManualCategoryKey;
  label: string;
  shortLabel: string;
}

export interface ManualTermEntry {
  id: ManualTermId;
  category: ManualCategoryKey;
  title: string;
  definition: string;
  example?: string;
  whyItMatters: string;
  legalBasis: string;
  showRightsLink?: boolean;
  keywords: string[];
}

export const MANUAL_CATEGORIES: ManualCategory[] = [
  { key: "basics", label: "1. Visas, LCAs, and Job Types", shortLabel: "Basics" },
  { key: "wages", label: "2. Pay Tiers and Legal Wage Floors", shortLabel: "Pay Floors" },
  { key: "compliance", label: "3. Exemptions, Dependency, and Violations", shortLabel: "Exemptions" },
  { key: "scoring", label: "4. Direct Employers vs. Staffing", shortLabel: "Scores" },
  { key: "contacts", label: "5. Official Contacts and Outreach", shortLabel: "Contacts" },
  { key: "ledger", label: "6. Filings Table and Dates", shortLabel: "Dates" },
];

export const FIELD_MANUAL_TERMS: ManualTermEntry[] = [
  {
    id: "lca-what-is-it",
    category: "basics",
    title: "Labor Condition Application (LCA / Form ETA-9035)",
    definition:
      "Before petitioning USCIS for an H-1B, E-3, or H-1B1 visa, an employer must file Form ETA-9035 with the U.S. Department of Labor (DOL). It lists the job title, worksite street address, offered pay, local prevailing wage floor, and company contact. An LCA shows certified intent to sponsor, not proof a job ad is still open today.",
    whyItMatters:
      "Approved LCAs are public federal records. You can see which local companies budgeted for degree-level roles, what they pay, and who signs their filings.",
    legalBasis: "8 U.S.C. 1182(n) / 20 CFR Part 655 Subpart H",
    keywords: ["lca", "eta-9035", "labor condition application", "dol", "filing", "sponsorship"],
  },
  {
    id: "new-and-transfer-visa-jobs",
    category: "basics",
    title: "New and Transfer Visa Jobs vs. Visa Renewals",
    definition:
      "New and Transfer Visa Jobs combine New Employment (sponsoring a new worker), Change of Employer (hiring a visa worker from another U.S. company), and New Concurrent Employment. Visa Renewals cover Continued Employment, Change in Previously Approved Employment, and Amended Petitions for staff already working at that company.",
    whyItMatters:
      "Renewals rarely represent open seats. Keep Hide Visa Renewals checked to focus on external hiring.",
    legalBasis: "Form ETA-9035 Section B (NEW_EMPLOYMENT, CHANGE_EMPLOYER, CONTINUED_EMPLOYMENT)",
    keywords: ["new", "transfer", "renewal", "extension", "hide visa renewals", "external", "change of employer"],
  },
  {
    id: "visa-classes",
    category: "basics",
    title: "Visa Classes: H-1B, H-1B1, and E-3",
    definition:
      "All three cover specialty occupations requiring at least a bachelor's degree or equivalent. H-1B is the main program (capped at 85,000 new private-sector visas per year via lottery, uncapped for universities and qualifying nonprofits). H-1B1 is for citizens of Chile and Singapore. E-3 is for citizens of Australia.",
    whyItMatters:
      "Every filing shows an employer paying visa filing and legal costs that do not apply when hiring a U.S. citizen or permanent resident.",
    legalBasis: "INA 101(a)(15)(H)(i)(b), 101(a)(15)(E)(iii)",
    keywords: ["h1b", "h-1b", "h1b1", "e-3", "e3", "lottery", "cap", "specialty occupation"],
  },
  {
    id: "case-status",
    category: "basics",
    title: "Filing Status: Approved, Withdrawn, and Denied",
    definition:
      "Approved by DOL (CERTIFIED) means DOL certified the wage attestation (valid up to 3 years). Approved (Later Withdrawn) means the employer canceled it after approval. Withdrawn means canceled before a decision. Denied means DOL rejected the filing.",
    whyItMatters:
      "By default, only Approved (CERTIFIED) filings are counted so canceled or rejected forms do not inflate hiring numbers.",
    legalBasis: "DOL OFLC CASE_STATUS",
    keywords: ["certified", "approved", "withdrawn", "denied", "status", "case status"],
  },
  {
    id: "prevailing-wage-levels",
    category: "wages",
    title: "Pay Tiers: Level I, II, III, and IV (Prevailing Wage)",
    definition:
      "DOL sets four minimum wage floors for each occupation and metro area using Bureau of Labor Statistics OEWS surveys: Level I (Entry, 17th percentile), Level II (Junior, 34th percentile), Level III (Mid-Level, 50th percentile local median), and Level IV (Senior, 67th percentile). Pay Tier Not Listed means the employer used an approved private survey or union agreement.",
    example:
      "At Level I (17th percentile), 83 of 100 local workers in that occupation earn more than the legal floor.",
    whyItMatters:
      "Filing heavily at Level I or II lets an employer legally pay below the local median (50th percentile) salary.",
    legalBasis: "20 CFR 655.731 / DOL OFLC PW_WAGE_LEVEL",
    keywords: ["level 1", "level i", "level 2", "level ii", "level 3", "level iii", "level 4", "level iv", "percentile", "17th", "34th", "50th", "67th", "pay tier", "prevailing wage"],
  },
  {
    id: "offered-pay-vs-prevailing",
    category: "wages",
    title: "Offered Pay vs. Prevailing Wage Floor",
    definition:
      "Prevailing Wage is the legal minimum DOL sets for that job, area, and pay tier. Offered Pay is what the employer attested on Form ETA-9035 it will pay, normalized to full-time annual pay (hourly x 2,080, weekly x 52, biweekly x 26, monthly x 12). When a pay range is listed, federal rules validate the bottom of the range.",
    whyItMatters:
      "Compare Offered Pay to the Prevailing Wage to see whether a company pays above market or hugs the legal floor.",
    legalBasis: "Form ETA-9035 Section F (WAGE_RATE_OF_PAY_FROM, PREVAILING_WAGE)",
    keywords: ["offered pay", "prevailing wage", "salary", "hourly", "annual", "wage"],
  },
  {
    id: "over-legal-min-bare-minimum",
    category: "wages",
    title: "Over Legal Min and Pays Legal Minimum",
    definition:
      "Over Legal Min is Offered Pay minus Prevailing Wage. LocalHire Ledger flags a filing as at the legal minimum when Offered Pay is within $2,500 of the prevailing wage floor, and applies the Pays Legal Minimum exception badge when a company's median gap is $2,500 or less or at least 50% of its certified filings sit within $2,500 of the floor.",
    whyItMatters:
      "Repeated $0-over-minimum offers at Level I or II signal cost cutting rather than bidding for scarce specialists.",
    legalBasis: "Derived from WAGE_RATE_OF_PAY_FROM minus PREVAILING_WAGE (<= $2,500)",
    keywords: ["bare minimum", "legal minimum", "over legal min", "wage delta", "floor", "minimum"],
  },
  {
    id: "h1b-dependent-employer",
    category: "compliance",
    title: "H-1B Dependent Employer (>15% of Staff)",
    definition:
      "A company is H-1B Dependent when H-1B workers equal 15% or more of its U.S. full-time-equivalent workforce (51+ employees), more than 12 H-1B workers (26-50 employees), or more than 7 H-1B workers (1-25 employees). Standard non-dependent employers have no federal duty to recruit U.S. workers before filing an H-1B LCA; H-1B-dependent employers do unless they claim an exemption.",
    whyItMatters:
      "This badge means the employer checked Yes on Form ETA-9035 confirming heavy H-1B reliance.",
    legalBasis: "8 U.S.C. 1182(n)(3) / 20 CFR 655.736",
    keywords: ["h1b dependent", "h-1b dependent", "15%", "workforce", "reliance", "recruitment"],
  },
  {
    id: "60k-recruitment-exemption",
    category: "compliance",
    title: "The 1998 $60,000 / Master's Recruitment Exemption",
    definition:
      "Enacted in 1998, this rule waives an H-1B-dependent or willful-violator employer's duty to recruit U.S. workers first and avoid displacing U.S. staff whenever the visa worker is paid at least $60,000 per year OR holds a related master's (or higher) degree. The $60,000 threshold has never been indexed to inflation.",
    whyItMatters:
      "Because most modern white-collar salaries clear $60,000, heavily H-1B-dependent companies legally use this exemption to skip mandatory U.S.-worker recruitment.",
    legalBasis: "8 U.S.C. 1182(n)(1)(E)(ii) / 20 CFR 655.737 / STATUTORY_BASIS",
    keywords: ["60k", "60,000", "exemption", "recruitment exemption", "loophole", "masters", "master's", "statutory basis", "1998"],
  },
  {
    id: "willful-violator",
    category: "compliance",
    title: "DOL Willful Violator",
    definition:
      "An official status recorded on Form ETA-9035 when DOL or DOJ formally found within the past 5 years that the employer committed a willful failure to meet LCA wage or working-condition rules, or willfully misrepresented a material fact.",
    whyItMatters:
      "Willful violators face heightened oversight and random DOL investigations. LocalHire Ledger flags them and deducts 25 points from their Direct-Employer Score.",
    legalBasis: "20 CFR 655.736(f) / Form ETA-9035 WILLFUL_VIOLATOR",
    showRightsLink: true,
    keywords: ["violator", "willful violator", "violation", "violations", "penalty", "enforcement"],
  },
  {
    id: "heavy-entry-level-visas",
    category: "compliance",
    title: "50%+ Entry/Junior Pay Exception",
    definition:
      "Triggered when a company has at least 3 certified filings and 50% or more are filed at Level I (17th percentile) or Level II (34th percentile) wages.",
    whyItMatters:
      "Highlights employers filling entry-level and junior seats where recent U.S. graduates and early-career workers compete directly.",
    legalBasis: "Derived from DOL PW_WAGE_LEVEL share (>= 50% across 3+ certified filings)",
    keywords: ["entry level", "junior", "l1", "l2", "watchlist", "new grad"],
  },
  {
    id: "unlawful-visa-preference-vs-legal-filing",
    category: "compliance",
    title: "Legal Visa Sponsorship vs. Illegal Discrimination and Wage Violations",
    definition:
      "Filing an LCA by itself is legal. However, under 8 U.S.C. 1324b, U.S. employers with 4+ employees cannot discriminate against U.S. citizens or lawful permanent residents in hiring, including posting 'H-1B Only' or 'OPT Only' job ads. Under 20 CFR 655, paying below the LCA wage or benching workers unpaid is also illegal.",
    whyItMatters:
      "Use direct outreach for routine hiring, and report actual discriminatory ads to DOJ Civil Rights (IER) or wage violations to DOL Wage and Hour (Form WH-4).",
    legalBasis: "8 U.S.C. 1324b (DOJ IER) / 20 CFR 655 Subpart I (DOL Form WH-4)",
    showRightsLink: true,
    keywords: ["illegal", "unlawful", "discrimination", "bias", "h1b only", "opt only", "doj", "wh-4", "report", "rights", "violation"],
  },
  {
    id: "direct-employer-vs-staffing",
    category: "scoring",
    title: "Direct Employer vs. Consulting vs. 3rd-Party Staffing",
    definition:
      "Companies are scored 0-100 from DOL filing signals: Direct Employer (70-100) for organizations hiring for their own teams; Consulting / Mixed (40-69) for consultancies or heavy-dependency tech firms; and 3rd-Party Staffing (0-39) for staffing agencies and outsourcing firms placing workers at outside client sites.",
    whyItMatters:
      "Filtering to Direct Employers (70+) hides contract staffing middlemen so you reach real hiring teams.",
    legalBasis: "LocalHire Ledger 0-100 Scoring Engine",
    keywords: ["direct employer", "staffing", "body shop", "recruiter", "consulting", "mixed", "agency"],
  },
  {
    id: "score-deduction-factors",
    category: "scoring",
    title: "How the 0-100 Direct-Employer Score Works",
    definition:
      "Duplicate company spellings are grouped via a privacy-hashed tax ID (FEIN). Each company starts at 100 and loses points for verifiable DOL signals: outside client worksites via SECONDARY_ENTITY (up to -45), staffing NAICS 5613 (-35), H-1B dependency (-10 at >= 10% or -25 at >= 50%), Willful Violator (-25), IT services NAICS 54151 across 15+ states (-20), and outsourcing vendor patterns (-25).",
    whyItMatters:
      "Every point deduction is shown in the company profile under Score Breakdown, and you can override the threshold anytime.",
    legalBasis: "Form ETA-9035 SECONDARY_ENTITY, NAICS_CODE, H_1B_DEPENDENT, WILLFUL_VIOLATOR",
    keywords: ["score", "points", "deduction", "100", "naics", "5613", "5415", "secondary entity", "fein"],
  },
  {
    id: "official-dol-filing-contact",
    category: "contacts",
    title: "DOL Filing Contact (EMPLOYER_POC)",
    definition:
      "Section D of Form ETA-9035 requires each employer to list an internal Point of Contact (name, title, business email, phone, and headquarters address) published quarterly by DOL. LocalHire Ledger strips outside attorney (AGENT_ATTORNEY_*) and preparer columns and hashes raw tax IDs.",
    whyItMatters:
      "You can email the company's listed mobility or HR contact directly while applying on their careers page.",
    legalBasis: "DOL Form ETA-9035 Section D (EMPLOYER_POC_*)",
    keywords: ["contact", "email", "phone", "poc", "point of contact", "hr", "outreach"],
  },
  {
    id: "direct-vs-law-firm-email",
    category: "contacts",
    title: "Direct Company Email vs. Law Firm Email",
    definition:
      "Some companies list their outside immigration law firm's email in the Employer Point-of-Contact box. LocalHire Ledger flags known immigration law domains with a Law Firm Email exception badge.",
    whyItMatters:
      "Outside immigration lawyers process paperwork and do not hire. Use Direct Email Only for in-house contacts, or use Search Careers Page when a law firm is listed.",
    legalBasis: "Domain check on DOL EMPLOYER_POC_EMAIL",
    keywords: ["direct email", "law firm", "attorney", "lawyer", "corporate email"],
  },
  {
    id: "public-access-file-hq-vs-worksite",
    category: "contacts",
    title: "Headquarters Address vs. Worksite Address",
    definition:
      "Each LCA lists two addresses: the company's Headquarters / Public Access File address (where 20 CFR 655.760 requires wage records to be kept for public inspection) and the Worksite Address where the job is physically performed.",
    whyItMatters:
      "State, ZIP, and mile-radius filters match the Worksite Address so you see local jobs even when headquarters is in another state.",
    legalBasis: "20 CFR 655.760 / Form ETA-9035 Sections C and F",
    keywords: ["address", "hq", "headquarters", "public access file", "worksite", "zip", "radius"],
  },
  {
    id: "soc-code-and-job-title",
    category: "ledger",
    title: "Job Title vs. Federal SOC Code",
    definition:
      "Job Title is the company's internal title. SOC Code (Standard Occupational Classification, such as 15-1252 for Software Developers) is the 6-digit federal category that sets which prevailing wage table applies.",
    whyItMatters:
      "Filtering by Job Field uses SOC codes so you catch relevant roles regardless of internal job titles.",
    legalBasis: "BLS SOC System / Form ETA-9035 Section B",
    keywords: ["soc", "soc code", "job field", "job title", "occupation", "15-1252"],
  },
  {
    id: "dol-dates-and-cutoff",
    category: "ledger",
    title: "Received Date, Approved Date, Start Date, and Data Cutoff",
    definition:
      "Received Date is when the employer submitted the LCA; Approved Date is when DOL decided it; Start Date is the planned employment start (up to 6 months ahead). DOL releases disclosure files quarterly after each federal fiscal quarter closes (Q1 Oct-Dec, Q2 Jan-Mar, Q3 Apr-Jun, Q4 Jul-Sep).",
    whyItMatters:
      "Check the Data Cutoff date in the top bar and each filing's Start Date to judge how recent the hiring pipeline is.",
    legalBasis: "DOL OFLC Quarterly Release (RECEIVED_DATE, DECISION_DATE, BEGIN_DATE)",
    keywords: ["date", "cutoff", "dol cutoff", "quarter", "fy", "received", "approved", "decision date", "start date"],
  },
];

export const WATCHLIST_TAG_TO_MANUAL_TERM: Record<string, ManualTermId> = {
  PAYS_BARE_MINIMUM: "over-legal-min-bare-minimum",
  HEAVY_ENTRY_LEVEL_VISAS: "heavy-entry-level-visas",
  H1B_DEPENDENT_WORKFORCE: "h1b-dependent-employer",
  USES_60K_RECRUITMENT_LOOPHOLE: "60k-recruitment-exemption",
  WILLFUL_VIOLATOR: "willful-violator",
  THIRD_PARTY_STAFFING: "direct-employer-vs-staffing",
};

export function searchManualTerms(
  query: string,
  category: ManualCategoryKey | "all",
): ManualTermEntry[] {
  const normalized = query.trim().toLowerCase();
  return FIELD_MANUAL_TERMS.filter((term) => {
    if (category !== "all" && term.category !== category) return false;
    if (!normalized) return true;
    const haystack = [
      term.title,
      term.definition,
      term.example ?? "",
      term.whyItMatters,
      term.legalBasis,
      ...term.keywords,
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(normalized);
  });
}
