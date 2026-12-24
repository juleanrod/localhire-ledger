/**
 * Canonical Plain-English Public Field Manual & Terminology Guide.
 * Educates American job seekers and the public on every DOL LCA term, pay tier,
 * statutory exemption, violation flag, score factor, and contact field shown on the site.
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
  description: string;
}

export interface ManualTermEntry {
  id: ManualTermId;
  category: ManualCategoryKey;
  title: string;
  seenIn: string;
  summary: string;
  definition: string;
  example?: string;
  whyItMatters: string;
  legalBasis: string;
  showRightsLink?: boolean;
  keywords: string[];
}

export const MANUAL_CATEGORIES: ManualCategory[] = [
  {
    key: "basics",
    label: "1. Visas, LCAs & Job Types",
    shortLabel: "Basics",
    description: "What an LCA filing is, new/transfer roles vs. renewals, visa classes, and approval statuses.",
  },
  {
    key: "wages",
    label: "2. Pay Tiers & Legal Wage Floors",
    shortLabel: "Pay & Wage Floors",
    description: "How DOL prevailing wage Levels I–IV work and how to spot bare-minimum pay offers.",
  },
  {
    key: "compliance",
    label: "3. Exemptions, H-1B Dependency & Violations",
    shortLabel: "Exemptions & Violations",
    description: "H-1B-dependent thresholds, the 1998 $60,000 recruitment loophole, willful violators, and legal boundaries.",
  },
  {
    key: "scoring",
    label: "4. Direct Employers vs. Staffing Body Shops",
    shortLabel: "Company Scores",
    description: "How LocalHire Ledger scores companies 0–100 to separate real employers from staffing middlemen.",
  },
  {
    key: "contacts",
    label: "5. Official Contacts & Direct Outreach",
    shortLabel: "Direct Contacts",
    description: "Where employer emails and phone numbers come from, law-firm vs. company email, and HQ vs. worksite addresses.",
  },
  {
    key: "ledger",
    label: "6. All Visa Filings Columns & Dates",
    shortLabel: "Ledger & Dates",
    description: "SOC occupation codes, received/approved/start dates, and the quarterly DOL Cutoff indicator.",
  },
];

export const FIELD_MANUAL_TERMS: ManualTermEntry[] = [
  {
    id: "lca-what-is-it",
    category: "basics",
    title: "Labor Condition Application (LCA / Form ETA-9035)",
    seenIn: "All Views · All Visa Filings",
    summary: "The mandatory federal wage filing a company submits to DOL before sponsoring an H-1B, E-3, or H-1B1 visa.",
    definition:
      "Before any U.S. employer can petition U.S. Citizenship and Immigration Services (USCIS) for an H-1B, E-3, or H-1B1 visa, it must first file Form ETA-9035 (a Labor Condition Application, or LCA) with the U.S. Department of Labor. On this form, the employer attests to the exact job title, worksite street address, pay rate, local prevailing wage floor, and company point of contact. An LCA shows certified intent to sponsor a role—it is filed before the visa petition and does not guarantee a job posting is still open today.",
    whyItMatters:
      "Even when employers omit salary ranges or hide hiring contacts on public job boards, federal law makes approved LCAs 100% public disclosure records. You can see which companies in your ZIP code are actively budgeting for degree-level roles, what they pay, and who signs their filings.",
    legalBasis: "8 U.S.C. 1182(n) · 20 CFR Part 655 Subpart H · DOL Form ETA-9035",
    keywords: ["lca", "eta-9035", "labor condition application", "dol", "filing", "sponsorship", "intent"],
  },
  {
    id: "new-and-transfer-visa-jobs",
    category: "basics",
    title: "New & Transfer Visa Jobs vs. Visa Renewals",
    seenIn: "Area Overview · Filter Bar · Company Cards",
    summary: "Separates external hiring (new visas and employer transfers) from routine renewals for existing staff.",
    definition:
      "Every DOL LCA classifies the filing into one of six employment categories. 'New & Transfer Visa Jobs' combines New Employment (sponsoring a new worker), Change of Employer (hiring a visa worker away from another U.S. company), and New Concurrent Employment (adding a second employer). By contrast, 'Visa Renewals' covers Continued Employment, Change in Previously Approved Employment, and Amended Petitions—routine extensions, promotions, or office moves for an employee who already works at that company.",
    example:
      "If a company has 50 total approved filings, 40 may be 3-year visa extensions for current staff and 10 may be New & Transfer Visa Jobs representing actual external hiring.",
    whyItMatters:
      "Renewals almost never represent an open seat an American applicant can compete for. Keeping 'Hide Visa Renewals' checked focuses your search strictly on companies adding new headcount or hiring externally.",
    legalBasis: "Form ETA-9035 Section B (NEW_EMPLOYMENT, CHANGE_EMPLOYER, CONTINUED_EMPLOYMENT)",
    keywords: ["new", "transfer", "renewal", "extension", "hide visa renewals", "external", "change of employer", "amended"],
  },
  {
    id: "visa-classes",
    category: "basics",
    title: "Visa Classes: H-1B vs. H-1B1 vs. E-3",
    seenIn: "All Visa Filings · CSV Export",
    summary: "The three specialty-occupation temporary work visas disclosed in DOL LCA files.",
    definition:
      "All three visa classes cover 'specialty occupations' (roles typically requiring at least a bachelor's degree or equivalent): H-1B is the main worldwide program (capped at 85,000 new private-sector visas per year via lottery, plus uncapped filings for universities and qualifying nonprofits); H-1B1 is a dedicated treaty program for citizens of Chile and Singapore; and E-3 is a dedicated treaty program for citizens of Australia.",
    whyItMatters:
      "Each filing signals an employer spending thousands of dollars in government and legal fees to fill a U.S. specialty-occupation seat—costs the employer avoids completely when hiring a local U.S. citizen or lawful permanent resident.",
    legalBasis: "INA 101(a)(15)(H)(i)(b), 101(a)(15)(E)(iii) · Form ETA-9035 Section A",
    keywords: ["h1b", "h-1b", "h1b1", "e-3", "e3", "lottery", "cap", "cap-exempt", "specialty occupation"],
  },
  {
    id: "case-status",
    category: "basics",
    title: "Filing Status: Approved (Certified) vs. Withdrawn vs. Denied",
    seenIn: "All Visa Filings (Filing Status Filter & Case Details)",
    summary: "Whether DOL approved the wage attestation or the filing was canceled or rejected.",
    definition:
      "Approved by DOL (CERTIFIED) means the Department of Labor verified and certified the employer's wage attestation (valid up to 3 years). Approved (Later Withdrawn) (CERTIFIED - WITHDRAWN) means DOL approved the LCA, and the company later withdrew it—for example, if the worker left, the role closed, or a lottery petition was not selected. Withdrawn means the employer pulled the form before a decision, and Denied means DOL rejected it (often for offering pay below the legal prevailing wage floor).",
    whyItMatters:
      "By default, LocalHire Ledger counts only Approved (CERTIFIED) filings so canceled or rejected paperwork never inflates a company's hiring activity.",
    legalBasis: "DOL OFLC CASE_STATUS field",
    keywords: ["certified", "approved", "withdrawn", "denied", "status", "case status"],
  },
  {
    id: "prevailing-wage-levels",
    category: "wages",
    title: "Pay Tiers: Level I, II, III & IV (DOL Prevailing Wage)",
    seenIn: "Filter Bar · Area Overview · Pay Tier Breakdown · All Visa Filings",
    summary: "Federal 4-tier minimum pay scale based on local Bureau of Labor Statistics wage percentiles.",
    definition:
      "To establish a legal wage floor, DOL divides local occupational pay (from Bureau of Labor Statistics OEWS surveys for each metro area or county) into four experience tiers: Level I (Entry Pay, 17th percentile — routine duties under close supervision), Level II (Junior Pay, 34th percentile — qualified worker performing standard tasks), Level III (Mid-Level Pay, 50th percentile — the true local median salary for experienced independent workers), and Level IV (Senior Pay, 67th percentile — fully competent lead or senior specialists). 'Pay Tier Not Listed' appears when an employer uses an approved private wage survey or union agreement instead of the standard 4-tier table.",
    example:
      "At Level I (17th percentile), 83 out of every 100 local workers in that exact job and city earn MORE than the legal minimum floor. Even Level II (34th percentile) sits well below the local median (50th percentile).",
    whyItMatters:
      "When a company classifies most of its visa roles as Level I or Level II, it is legally permitted to pay significantly below the local median market wage for that occupation.",
    legalBasis: "20 CFR 655.731 · DOL OFLC PW_WAGE_LEVEL (OEWS 4-Tier Scale)",
    keywords: ["level 1", "level i", "level 2", "level ii", "level 3", "level iii", "level 4", "level iv", "percentile", "17th", "34th", "50th", "67th", "pay tier", "prevailing wage"],
  },
  {
    id: "offered-pay-vs-prevailing",
    category: "wages",
    title: "Offered Pay vs. Prevailing Wage Floor",
    seenIn: "Company Cards · Company Profile · All Visa Filings",
    summary: "What the company promised to pay on the LCA compared against the government minimum.",
    definition:
      "Prevailing Wage is the mandatory legal minimum DOL sets for a specific occupation, county/metro area, and Pay Tier. Offered Pay is the wage the employer attested on Form ETA-9035 that it will pay the worker. Because raw DOL files mix hourly, weekly, biweekly, monthly, and yearly units, LocalHire Ledger normalizes every wage to an annual full-time equivalent (e.g., hourly x 2,080 hours). When an employer lists a pay range, federal compliance checks the bottom of that range.",
    whyItMatters:
      "Neither figure is a W-2 paycheck audit, so treat Offered Pay as the employer's attested base salary commitment (excluding stock or bonuses) and compare it directly against the local legal floor.",
    legalBasis: "Form ETA-9035 Section F (WAGE_RATE_OF_PAY_FROM, PREVAILING_WAGE)",
    keywords: ["offered pay", "prevailing wage", "salary", "hourly", "annual", "wage", "compensation"],
  },
  {
    id: "over-legal-min-bare-minimum",
    category: "wages",
    title: "Over Legal Min & Pays Bare Legal Minimum",
    seenIn: "Area Overview · Watchlist Badge · All Visa Filings",
    summary: "Measures how many dollars above the government wage floor the company offered.",
    definition:
      "'Over Legal Min' is the dollar gap between Offered Pay and the Prevailing Wage floor (Offered Pay minus Prevailing Wage). LocalHire Ledger marks an individual filing as 'Bare Legal Minimum' when Offered Pay sits within 2% (or $0) of the mandatory floor, and applies the 'Pays Bare Legal Minimum' watchlist badge when at least 50% of a company's certified filings hug that legal floor.",
    example:
      "If the DOL Level I floor for a Software Developer in a metro area is $88,400 and the employer files at $88,400 (+$0 over min) or $89,000, that filing is flagged as hugging the bare legal minimum.",
    whyItMatters:
      "Genuine talent shortages usually push offers well above statutory minimums. Repeated $0-over-minimum filings—especially at Level I or II—are a strong indicator of cost-cutting rather than bidding for scarce specialists.",
    legalBasis: "Derived from WAGE_RATE_OF_PAY_FROM minus PREVAILING_WAGE (<= 2% threshold)",
    keywords: ["bare minimum", "over legal min", "wage delta", "floor", "minimum", "undercut", "cheap"],
  },
  {
    id: "h1b-dependent-employer",
    category: "compliance",
    title: "H-1B Dependent Employer (>15% of Staff)",
    seenIn: "Watchlist Badge · Company Profile (H-1B Dep % & Score Factors)",
    summary: "Federal threshold for companies whose U.S. workforce relies heavily on H-1B visa holders.",
    definition:
      "Under federal law, a company is legally 'H-1B Dependent' when H-1B visa workers exceed a statutory share of its U.S. full-time-equivalent workforce: 15% or more for employers with 51+ U.S. workers; more than 12 H-1B workers for employers with 26–50 U.S. workers; or more than 7 H-1B workers for employers with 1–25 U.S. workers. Standard non-dependent employers are NOT legally required to test the U.S. labor market before filing an H-1B LCA. H-1B-dependent employers ARE required to make good-faith efforts to recruit U.S. workers first and avoid displacing U.S. staff—unless they invoke a statutory exemption.",
    whyItMatters:
      "Seeing this badge tells you the employer itself checked 'Yes' on Form ETA-9035 acknowledging heavy H-1B reliance across its U.S. workforce.",
    legalBasis: "8 U.S.C. 1182(n)(3) · 20 CFR 655.736 · Form ETA-9035 Section H",
    keywords: ["h1b dependent", "h-1b dependent", "15%", "workforce", "reliance", "recruitment"],
  },
  {
    id: "60k-recruitment-exemption",
    category: "compliance",
    title: "The 1998 $60,000 / Master's Recruitment Exemption (Loophole)",
    seenIn: "Watchlist Focus Mode · Watchlist Badge · Company Profile Counter",
    summary: "An unindexed 1998 rule letting H-1B-dependent employers skip mandatory U.S.-worker recruitment.",
    definition:
      "When Congress created U.S.-worker recruitment and non-displacement rules for H-1B-dependent employers and willful violators in 1998, it also added an exemption: those extra U.S.-worker protection rules are completely waived for any 'exempt H-1B nonimmigrant' who is paid at least $60,000 per year OR holds a master's (or higher) degree in a specialty related to the job. Congress never indexed the $60,000 figure to inflation.",
    example:
      "In 1998, $60,000 was above market for many tech roles; adjusted for inflation, $60,000 in 1998 equals well over $118,000 today. Because almost every modern tech, engineering, and finance salary clears $60,000 automatically, over 99% of H-1B-dependent filings in current DOL disclosures claim this exemption and legally bypass mandatory U.S. recruitment.",
    whyItMatters:
      "This explains why heavily H-1B-dependent companies can legally file hundreds or thousands of visa applications without ever being legally required to prove they recruited qualified Americans first.",
    legalBasis: "8 U.S.C. 1182(n)(1)(E)(ii) · 20 CFR 655.737 · Form ETA-9035 STATUTORY_BASIS",
    keywords: ["60k", "60,000", "exemption", "recruitment exemption", "loophole", "masters", "master's", "statutory basis", "1998"],
  },
  {
    id: "willful-violator",
    category: "compliance",
    title: "DOL Willful Violator",
    seenIn: "Watchlist Badge · Company Profile Score Deductions",
    summary: "An employer formally cited by DOL or DOJ within the past 5 years for willful H-1B violations.",
    definition:
      "A 'Willful Violator' is an official federal enforcement status recorded on Form ETA-9035 when the Department of Labor or Department of Justice has formally determined within the past five years that the employer committed a willful failure to meet LCA wage or working-condition obligations, or willfully misrepresented a material fact on an LCA.",
    whyItMatters:
      "Willful violators are subject to heightened U.S.-worker recruitment obligations (unless claiming an exemption) and random DOL Wage & Hour investigations. LocalHire Ledger flags them in red and deducts 25 points from their Direct-Employer Score.",
    legalBasis: "20 CFR 655.736(f) · Form ETA-9035 WILLFUL_VIOLATOR",
    showRightsLink: true,
    keywords: ["violator", "willful violator", "violation", "violations", "penalty", "enforcement", "fraud", "abuse"],
  },
  {
    id: "heavy-entry-level-visas",
    category: "compliance",
    title: "50%+ Entry/Junior Visa Pay Watchlist Signal",
    seenIn: "Watchlist Badge · Company Profile",
    summary: "Flags companies placing most of their visa filings in entry-level and junior pay tiers.",
    definition:
      "LocalHire Ledger applies this watchlist signal when an employer has at least 3 certified filings and 65% or more of those filings are classified at Level I (17th percentile Entry Pay) or Level II (34th percentile Junior Pay) rather than mid-level (50th percentile) or senior (67th percentile) pay.",
    whyItMatters:
      "The H-1B program is framed around specialized skills, yet heavy Level I–II concentration shows a company filling entry-level and junior seats where recent American college graduates and early-career workers directly compete.",
    legalBasis: "Derived from DOL PW_WAGE_LEVEL share across certified filings",
    keywords: ["entry level", "junior", "l1", "l2", "watchlist", "new grad", "early career"],
  },
  {
    id: "unlawful-visa-preference-vs-legal-filing",
    category: "compliance",
    title: "Legal Visa Sponsorship vs. Illegal Anti-American Bias & Wage Violations",
    seenIn: "Company Profile · Worker Rights Drawer",
    summary: "Where routine lawful H-1B sponsorship ends and reportable federal violations begin.",
    definition:
      "Filing an H-1B LCA by itself is not illegal—unlike green-card PERM labor certification, standard non-dependent H-1B employers have no federal duty to advertise to U.S. workers before filing an LCA. However, under the Immigration and Nationality Act (8 U.S.C. 1324b), it IS illegal for U.S. employers with 4 or more employees to discriminate against U.S. citizens or lawful permanent residents in hiring—including posting 'H-1B Only' or 'OPT Only' job ads or refusing to consider qualified local applicants. It is also illegal under 20 CFR 655 to pay an H-1B worker less than the attested LCA wage or 'bench' them without pay.",
    whyItMatters:
      "Knowing the exact legal boundary helps you send constructive, professional outreach to companies that are simply hiring, while giving you the right federal agencies—DOJ Civil Rights (IER) for hiring discrimination and DOL Wage & Hour (Form WH-4) for LCA wage or notice violations—when you encounter genuine unlawful conduct.",
    legalBasis: "8 U.S.C. 1324b (DOJ IER) · 20 CFR 655 Subpart I (DOL WHD Form WH-4)",
    showRightsLink: true,
    keywords: ["illegal", "unlawful", "discrimination", "bias", "h1b only", "opt only", "doj", "wh-4", "report", "rights", "violation"],
  },
  {
    id: "direct-employer-vs-staffing",
    category: "scoring",
    title: "Direct Employer vs. Consulting / Mixed vs. 3rd-Party Staffing (Body Shop)",
    seenIn: "Focus Modes · Company Type Filter · Company Cards · Company Profile",
    summary: "Three-tier classification separating real end-employers from staffing middlemen.",
    definition:
      "Every employer is scored from 0 to 100 based on verifiable filing behavior and placed into one of three bands: Direct Employer (70–100) for product, engineering, healthcare, finance, manufacturing, university, or enterprise companies hiring for their own teams; Consulting / Mixed (40–69) for consulting firms or direct tech companies with elevated H-1B dependency; and 3rd-Party Staffing / Body Shop (0–39) for temp agencies and IT outsourcing middlemen placing visa contractors at outside client sites.",
    whyItMatters:
      "Staffing body shops profit by placing sponsored contractors on client billing rates and rarely offer direct, career-track roles to local U.S. applicants. Keeping 'Direct Employers Only (70+)' selected filters out middlemen automatically.",
    legalBasis: "LocalHire Ledger Transparent Scoring Engine (0–100)",
    keywords: ["direct employer", "staffing", "body shop", "recruiter", "consulting", "mixed", "agency", "third party", "3rd party"],
  },
  {
    id: "score-deduction-factors",
    category: "scoring",
    title: "How the 0–100 Direct-Employer Score Is Calculated",
    seenIn: "Company Profile (Why Scored X/100)",
    summary: "Every company starts at 100 points and receives transparent deductions only for staffing/violation signals.",
    definition:
      "We first group duplicate company name spellings (like 'Acme Inc.' and 'Acme, Inc') using a privacy-hashed version of the employer's tax ID (FEIN). Each resolved company starts at 100 points and loses points for six auditable DOL filing signals: placing workers at outside client worksites via SECONDARY_ENTITY (up to -45 pts), registering under Staffing / Employment Services NAICS 5613 (-35 pts), H-1B-dependent workforce ratio (up to -25 pts soft deduction so direct tech companies remain visible), DOL Willful Violator flag (-25 pts), IT services NAICS 5415 dispersed across 15+ states (-20 pts), and known outsourcing/staffing vendor patterns (-25 pts).",
    whyItMatters:
      "Nothing is a black box: you can inspect the exact point deductions for every company in its profile under 'Why Scored X/100' and override the filter anytime using the 'Company Type' dropdown.",
    legalBasis: "Form ETA-9035 SECONDARY_ENTITY, NAICS_CODE, H_1B_DEPENDENT, WILLFUL_VIOLATOR",
    keywords: ["score", "points", "deduction", "100", "naics", "5613", "5415", "secondary entity", "client site", "fein"],
  },
  {
    id: "official-dol-filing-contact",
    category: "contacts",
    title: "Official Contact Listed on DOL Visa Filing (EMPLOYER_POC)",
    seenIn: "Company Profile Contact Box · All Visa Filings",
    summary: "The company's own business contact person published in federal DOL disclosure records.",
    definition:
      "Section D of Form ETA-9035 requires every sponsoring company to list an Employer Point of Contact—name, job title, business email, phone number, and headquarters address—who authorizes the filing. DOL publishes these official employer business contacts in its quarterly public disclosure datasets. LocalHire Ledger strips all outside immigration attorney (AGENT_ATTORNEY_*) and preparer columns and hashes raw employer tax IDs before publishing.",
    whyItMatters:
      "Instead of applying blind into an automated portal, you can send a concise, polite direct email to the company's listed mobility/HR contact alongside applying on their careers page—highlighting that you are local, U.S.-authorized, available immediately, and require $0 in visa or legal fees.",
    legalBasis: "DOL Form ETA-9035 Section D (EMPLOYER_POC_*) · Public Federal Disclosure",
    keywords: ["contact", "email", "phone", "poc", "point of contact", "hr", "reach out", "outreach", "privacy"],
  },
  {
    id: "direct-vs-law-firm-email",
    category: "contacts",
    title: "Direct Company Email vs. Outside Law Firm Email",
    seenIn: "Area Overview · Filter Bar (Direct Company Email Only) · Contact Box",
    summary: "Distinguishes in-house corporate emails from outside immigration law firm addresses.",
    definition:
      "Some companies enter their outside immigration law firm's email address (such as @fragomen.com, @bal.com, or @ogletree.com) into the Employer Point-of-Contact field instead of an in-house @company.com address. LocalHire Ledger automatically checks the email domain against known immigration law firms and labels each email as either 'Direct Company Email' or 'Outside Law Firm Email'.",
    whyItMatters:
      "Outside immigration lawyers only process visa paperwork after a company selects a candidate—they do not hire. Turn on 'Direct Company Email Only' when you want in-house corporate contacts, or click 'Company Careers Page' and 'Direct Job Boards' when a company lists a law firm.",
    legalBasis: "Domain classification applied to DOL EMPLOYER_POC_EMAIL",
    keywords: ["direct email", "law firm", "attorney", "lawyer", "fragomen", "bal", "corporate email"],
  },
  {
    id: "public-access-file-hq-vs-worksite",
    category: "contacts",
    title: "Company Address (Public Access File HQ) vs. Exact Worksite Address",
    seenIn: "Company Profile (Contact Box & Exact Worksite Addresses)",
    summary: "Why a company's headquarters address can be in another state while the job is in your ZIP code.",
    definition:
      "Every LCA records two separate street addresses: (1) the Employer Headquarters / Public Access File address—where federal law (20 CFR 655.760) requires the company to maintain a Public Access File documenting its wage determinations for public inspection—and (2) the Exact Worksite Address where the sponsored worker will physically perform the job.",
    whyItMatters:
      "When you filter by State or 5-digit ZIP code + mile radius, LocalHire Ledger searches the Exact Worksite Address so you see every local office hiring near you, even if the company is incorporated or headquartered in another state.",
    legalBasis: "20 CFR 655.760 (Public Access File) · Form ETA-9035 Section C & Section F",
    keywords: ["address", "hq", "headquarters", "public access file", "worksite", "zip", "radius", "location"],
  },
  {
    id: "soc-code-and-job-title",
    category: "ledger",
    title: "Job Title vs. Federal SOC Occupation Code",
    seenIn: "Filter Bar (Job Field) · All Visa Filings Case Details",
    summary: "How standardized 6-digit federal occupation codes group different company job titles.",
    definition:
      "Job Title is whatever internal title the employer uses (for example, 'Member of Technical Staff II' or 'Associate Quant'). The SOC Code (Standard Occupational Classification, such as 15-1252 for Software Developers) is the standardized 6-digit federal occupation category that determines which local prevailing wage table DOL applies to the filing.",
    whyItMatters:
      "Using the 'Job Field' dropdown filters by federal SOC code so you capture all relevant openings in your field even when companies use creative internal job titles.",
    legalBasis: "U.S. Bureau of Labor Statistics SOC System · Form ETA-9035 Section B",
    keywords: ["soc", "soc code", "job field", "job title", "occupation", "15-1252"],
  },
  {
    id: "dol-dates-and-cutoff",
    category: "ledger",
    title: "Received Date, Approved Date, Start Date & DOL Cutoff",
    seenIn: "Top Header (DOL Cutoff) · All Visa Filings",
    summary: "Understanding the timeline of an LCA and why federal disclosure data updates quarterly.",
    definition:
      "Received Date is when the employer submitted the LCA to DOL; Approved Date (Decision Date) is when DOL certified or denied it (usually about 7 business days later); and Start Date (Begin Date) is when the sponsored job is scheduled to begin (which can be up to 6 months ahead, especially for October 1 H-1B lottery roles filed in spring). Because DOL publishes LCA disclosure files quarterly—typically 4 to 8 weeks after each federal fiscal quarter closes (Q1 Oct–Dec, Q2 Jan–Mar, Q3 Apr–Jun, Q4 Jul–Sep)—the 'DOL Cutoff' badge in the top header shows the latest decision date included in the loaded dataset.",
    whyItMatters:
      "Always check the DOL Cutoff date and Start Date to see how fresh the filings are; filings with upcoming Start Dates often indicate active hiring pipelines for the coming quarter.",
    legalBasis: "DOL OFLC Quarterly Disclosure Release Schedule (RECEIVED_DATE, DECISION_DATE, BEGIN_DATE)",
    keywords: ["date", "cutoff", "dol cutoff", "quarter", "fy", "received", "approved", "decision date", "start date", "freshness"],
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
      term.seenIn,
      term.summary,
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
