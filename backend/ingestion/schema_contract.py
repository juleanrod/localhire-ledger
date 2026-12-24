"""Schema-drift contract and alias mapping for U.S. DOL LCA disclosure files (FR-ING-03)."""

from __future__ import annotations

from collections.abc import Iterable


class SchemaDriftError(ValueError):
    """Raised when an ingested DOL LCA file is missing one or more required canonical columns."""


CANONICAL_COLUMN_ALIASES: dict[str, tuple[str, ...]] = {
    "CASE_NUMBER": ("CASE_NUMBER", "LCA_CASE_NUMBER"),
    "CASE_STATUS": ("CASE_STATUS", "STATUS"),
    "VISA_CLASS": ("VISA_CLASS",),
    "RECEIVED_DATE": ("RECEIVED_DATE", "CASE_SUBMITTED"),
    "DECISION_DATE": ("DECISION_DATE",),
    "BEGIN_DATE": ("BEGIN_DATE", "EMPLOYMENT_START_DATE"),
    "END_DATE": ("END_DATE", "EMPLOYMENT_END_DATE"),
    "JOB_TITLE": ("JOB_TITLE",),
    "SOC_CODE": ("SOC_CODE",),
    "SOC_TITLE": ("SOC_TITLE", "SOC_NAME"),
    "EMPLOYER_NAME": ("EMPLOYER_NAME",),
    "TRADE_NAME_DBA": ("TRADE_NAME_DBA",),
    "EMPLOYER_STATE": ("EMPLOYER_STATE",),
    "EMPLOYER_CITY": ("EMPLOYER_CITY",),
    "EMPLOYER_ADDRESS1": ("EMPLOYER_ADDRESS1",),
    "EMPLOYER_POSTAL_CODE": ("EMPLOYER_POSTAL_CODE",),
    "EMPLOYER_PHONE": ("EMPLOYER_PHONE",),
    "EMPLOYER_FEIN": ("EMPLOYER_FEIN", "FEIN"),
    "EMPLOYER_POC_FIRST_NAME": ("EMPLOYER_POC_FIRST_NAME",),
    "EMPLOYER_POC_LAST_NAME": ("EMPLOYER_POC_LAST_NAME",),
    "EMPLOYER_POC_JOB_TITLE": ("EMPLOYER_POC_JOB_TITLE",),
    "EMPLOYER_POC_EMAIL": ("EMPLOYER_POC_EMAIL",),
    "EMPLOYER_POC_PHONE": ("EMPLOYER_POC_PHONE",),
    "NAICS_CODE": ("NAICS_CODE",),
    "AGENT_REPRESENTING_EMPLOYER": ("AGENT_REPRESENTING_EMPLOYER",),
    "SECONDARY_ENTITY": ("SECONDARY_ENTITY", "SECONDARY_ENTITY_1"),
    "SECONDARY_ENTITY_BUSINESS_NAME": ("SECONDARY_ENTITY_BUSINESS_NAME", "SECONDARY_ENTITY_BUSINESS_NAME_1"),
    "H_1B_DEPENDENT": ("H_1B_DEPENDENT", "H-1B_DEPENDENT"),
    "WILLFUL_VIOLATOR": ("WILLFUL_VIOLATOR",),
    "STATUTORY_BASIS": ("STATUTORY_BASIS",),
    "WORKSITE_ADDRESS1": ("WORKSITE_ADDRESS1", "WORKSITE_ADDRESS1_1"),
    "WORKSITE_CITY": ("WORKSITE_CITY", "WORKSITE_CITY_1"),
    "WORKSITE_STATE": ("WORKSITE_STATE", "WORKSITE_STATE_1"),
    "WORKSITE_POSTAL_CODE": ("WORKSITE_POSTAL_CODE", "WORKSITE_POSTAL_CODE_1"),
    "WAGE_RATE_OF_PAY_FROM": ("WAGE_RATE_OF_PAY_FROM", "WAGE_RATE_OF_PAY_FROM_1"),
    "WAGE_RATE_OF_PAY_TO": ("WAGE_RATE_OF_PAY_TO", "WAGE_RATE_OF_PAY_TO_1"),
    "WAGE_UNIT_OF_PAY": ("WAGE_UNIT_OF_PAY", "UNIT_OF_PAY", "WAGE_UNIT_OF_PAY_1"),
    "PREVAILING_WAGE": ("PREVAILING_WAGE", "PREVAILING_WAGE_1"),
    "PW_UNIT_OF_PAY": ("PW_UNIT_OF_PAY", "PW_UNIT_OF_PAY_1"),
    "PW_WAGE_LEVEL": ("PW_WAGE_LEVEL", "PW_WAGE_LEVEL_1"),
    "NEW_EMPLOYMENT": ("NEW_EMPLOYMENT",),
    "CONTINUED_EMPLOYMENT": ("CONTINUED_EMPLOYMENT",),
    "CHANGE_PREVIOUS_EMPLOYMENT": ("CHANGE_PREVIOUS_EMPLOYMENT",),
    "NEW_CONCURRENT_EMPLOYMENT": ("NEW_CONCURRENT_EMPLOYMENT",),
    "CHANGE_EMPLOYER": ("CHANGE_EMPLOYER",),
    "AMENDED_PETITION": ("AMENDED_PETITION",),
    "TOTAL_WORKER_POSITIONS": ("TOTAL_WORKER_POSITIONS", "TOTAL_WORKERS"),
}

REQUIRED_CANONICAL_COLUMNS: tuple[str, ...] = (
    "CASE_NUMBER",
    "CASE_STATUS",
    "VISA_CLASS",
    "RECEIVED_DATE",
    "DECISION_DATE",
    "BEGIN_DATE",
    "JOB_TITLE",
    "SOC_CODE",
    "SOC_TITLE",
    "EMPLOYER_NAME",
    "EMPLOYER_STATE",
    "EMPLOYER_POSTAL_CODE",
    "NAICS_CODE",
    "SECONDARY_ENTITY",
    "H_1B_DEPENDENT",
    "WILLFUL_VIOLATOR",
    "WORKSITE_CITY",
    "WORKSITE_STATE",
    "WORKSITE_POSTAL_CODE",
    "WAGE_RATE_OF_PAY_FROM",
    "WAGE_UNIT_OF_PAY",
    "PREVAILING_WAGE",
    "PW_UNIT_OF_PAY",
    "PW_WAGE_LEVEL",
    "NEW_EMPLOYMENT",
    "CONTINUED_EMPLOYMENT",
    "CHANGE_EMPLOYER",
    "AMENDED_PETITION",
    "TOTAL_WORKER_POSITIONS",
)

OPTIONAL_CANONICAL_COLUMNS: tuple[str, ...] = (
    "EMPLOYER_FEIN",
    "EMPLOYER_POC_FIRST_NAME",
    "EMPLOYER_POC_LAST_NAME",
    "EMPLOYER_POC_JOB_TITLE",
    "EMPLOYER_POC_EMAIL",
    "EMPLOYER_POC_PHONE",
    "EMPLOYER_PHONE",
    "EMPLOYER_ADDRESS1",
    "EMPLOYER_CITY",
    "WORKSITE_ADDRESS1",
    "TRADE_NAME_DBA",
    "WAGE_RATE_OF_PAY_TO",
    "END_DATE",
    "CHANGE_PREVIOUS_EMPLOYMENT",
    "NEW_CONCURRENT_EMPLOYMENT",
    "STATUTORY_BASIS",
    "SECONDARY_ENTITY_BUSINESS_NAME",
    "AGENT_REPRESENTING_EMPLOYER",
)


def validate_schema(raw_headers: Iterable[str], source_name: str = "") -> dict[str, str | None]:
    """Map raw headers to canonical DOL columns and raise SchemaDriftError if required fields are absent."""
    normalized_lookup: dict[str, str] = {}
    for raw in raw_headers:
        if raw is None:
            continue
        cleaned = str(raw).strip()
        if cleaned:
            normalized_lookup.setdefault(cleaned.upper(), cleaned)

    resolved: dict[str, str | None] = {}
    missing_required: list[str] = []

    for canonical in (*REQUIRED_CANONICAL_COLUMNS, *OPTIONAL_CANONICAL_COLUMNS):
        aliases = CANONICAL_COLUMN_ALIASES[canonical]
        matched: str | None = None
        for alias in aliases:
            if alias.upper() in normalized_lookup:
                matched = normalized_lookup[alias.upper()]
                break
        resolved[canonical] = matched
        if matched is None and canonical in REQUIRED_CANONICAL_COLUMNS:
            missing_required.append(canonical)

    if missing_required:
        label = f" in '{source_name}'" if source_name else ""
        raise SchemaDriftError(
            f"DOL LCA schema drift detected{label}: missing required canonical columns: {', '.join(missing_required)}"
        )

    return resolved
