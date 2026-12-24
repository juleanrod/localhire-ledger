"""Corporate domain extraction, legal-name canonicalization, staffing filters, and Careers/ATS links."""

from __future__ import annotations

import re
from urllib.parse import quote_plus

KNOWN_LAW_FIRM_DOMAINS: frozenset[str] = frozenset(
    {
        "fragomen.com",
        "bal.com",
        "balglobal.com",
        "envoyglobal.com",
        "ogletree.com",
        "ogletreedeakins.com",
        "seyfarth.com",
        "jacksonlewis.com",
        "morganlewis.com",
        "littler.com",
        "fisherphillips.com",
        "gtlaw.com",
        "klaskolaw.com",
        "gibney.com",
        "fosterquan.com",
        "fosterglobal.com",
        "ey.com",
        "pwc.com",
        "deloitte.com",
        "kpmg.com",
        "mayerbrown.com",
        "reedsmith.com",
        "bakermckenzie.com",
        "cozen.com",
        "dinsmore.com",
        "fredlaw.com",
        "murthy.com",
        "chugh.com",
        "goellaw.com",
        "immigration.com",
        "boundless.com",
        "legalpad.io",
        "deel.com",
    }
)

FREE_WEBMAIL_DOMAINS: frozenset[str] = frozenset(
    {
        "gmail.com",
        "yahoo.com",
        "hotmail.com",
        "outlook.com",
        "aol.com",
        "icloud.com",
        "live.com",
        "msn.com",
        "comcast.net",
        "sbcglobal.net",
        "protonmail.com",
        "proton.me",
        "me.com",
        "ymail.com",
        "mail.com",
    }
)

MULTI_PART_TLDS: frozenset[str] = frozenset(
    {
        "co.uk",
        "org.uk",
        "ac.uk",
        "com.au",
        "net.au",
        "org.au",
        "co.in",
        "co.jp",
        "com.br",
        "com.mx",
        "co.nz",
        "com.sg",
    }
)

# Curated IT outsourcing, body-shop, and staffing token pattern (used as a scored factor, not blind hard-drop).
OUTSOURCING_STAFFING_REGEX = (
    r"\b(STAFFING|RECRUITING|CONSULTANCY|INFOTECH|MANPOWER|RANDSTAD|INSIGHT GLOBAL|"
    r"ROBERT HALF|APEX SYSTEMS|KFORCE|MODIS|TATA CONSULTANCY|INFOSYS|COGNIZANT|WIPRO|"
    r"CAPGEMINI|TECH MAHINDRA|HCL AMERICA|LTIMINDTREE|MPHASIS|SYNTEL|UST GLOBAL|"
    r"HEXAWARE|ACCENTURE|DELOITTE CONSULTING|ERNST & YOUNG|COMPUNNEL)\b"
)

_NON_ALNUM_RE = re.compile(r"[^A-Z0-9 ]")
_LEGAL_SUFFIX_RE = re.compile(
    r"\b(INC|INCORPORATED|LLC|L L C|CORP|CORPORATION|LTD|LIMITED|CO|COMPANY|LP|LLP|PC|PLLC|NA|USA|US)\b"
)
_MULTI_SPACE_RE = re.compile(r"\s+")


def canonicalize_employer_stem(name: str | None) -> str:
    """Normalize legal employer name variants into a consistent uppercase stem."""
    if not name:
        return ""
    cleaned = _NON_ALNUM_RE.sub(" ", name.upper())
    cleaned = _LEGAL_SUFFIX_RE.sub("", cleaned)
    return _MULTI_SPACE_RE.sub(" ", cleaned).strip()


def extract_registrable_corporate_domain(raw_email: str | None) -> str | None:
    """Extract registrable corporate root domain from an email, excluding law firms & free webmail."""
    if not raw_email or "@" not in raw_email:
        return None
    host = raw_email.strip().lower().rsplit("@", 1)[-1].strip(".")
    if not host or "." not in host or " " in host:
        return None

    labels = [lbl for lbl in host.split(".") if lbl]
    if len(labels) < 2:
        return None

    last_two = ".".join(labels[-2:])
    if last_two in MULTI_PART_TLDS and len(labels) >= 3:
        root = ".".join(labels[-3:])
    else:
        root = last_two

    if host in KNOWN_LAW_FIRM_DOMAINS or root in KNOWN_LAW_FIRM_DOMAINS:
        return None
    if host in FREE_WEBMAIL_DOMAINS or root in FREE_WEBMAIL_DOMAINS:
        return None
    return root


def is_law_firm_email(raw_email: str | None) -> bool:
    """Return True if an email belongs to a known outside immigration law firm."""
    if not raw_email or "@" not in raw_email:
        return False
    host = raw_email.strip().lower().rsplit("@", 1)[-1].strip(".")
    if not host or "." not in host:
        return False
    labels = [lbl for lbl in host.split(".") if lbl]
    if len(labels) < 2:
        return False
    last_two = ".".join(labels[-2:])
    root = ".".join(labels[-3:]) if (last_two in MULTI_PART_TLDS and len(labels) >= 3) else last_two
    return host in KNOWN_LAW_FIRM_DOMAINS or root in KNOWN_LAW_FIRM_DOMAINS


def format_us_phone(raw_phone: str | None) -> str | None:
    """Format E.164 / 10-digit U.S. phone strings cleanly as (XXX) XXX-XXXX."""
    if not raw_phone:
        return None
    digits = re.sub(r"\D", "", raw_phone)
    if len(digits) == 11 and digits.startswith("1"):
        digits = digits[1:]
    if len(digits) == 10:
        return f"({digits[0:3]}) {digits[3:6]}-{digits[6:10]}"
    cleaned = raw_phone.strip()
    return cleaned if cleaned else None


def build_careers_links(
    display_name: str,
    corporate_domain: str | None,
    job_title: str | None = None,
    city: str | None = None,
) -> dict[str, str]:
    """Generate deterministic direct-hire Careers and ATS search links (FR-ENT-04)."""
    role_part = f" {job_title.strip()}" if job_title and job_title.strip() else ""
    city_part = f" {city.strip()}" if city and city.strip() else ""

    if corporate_domain:
        official_q = f"site:{corporate_domain} careers{role_part}{city_part}"
    else:
        official_q = f'"{display_name}" careers{role_part}{city_part}'

    ats_q = (
        "(site:boards.greenhouse.io OR site:job-boards.greenhouse.io OR site:jobs.lever.co "
        f'OR site:myworkdayjobs.com OR site:ashbyhq.com) "{display_name}"{role_part}{city_part}'
    )

    return {
        "official_careers_search_url": f"https://www.google.com/search?q={quote_plus(official_q)}",
        "direct_ats_search_url": f"https://www.google.com/search?q={quote_plus(ats_q)}",
    }
