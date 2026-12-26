"""Layer 3 tests: FastAPI endpoints, geographic radius search, ETag caching, zero-PII JSON, and p95 latency."""

from __future__ import annotations

import time

import pytest
from fastapi.testclient import TestClient

from backend.api.app import create_app
from backend.config import SNAPSHOTS_DIR
from backend.scoring.pii_guard import FORBIDDEN_COLUMN_SUBSTRINGS


@pytest.fixture(scope="module")
def client() -> TestClient:
    if not (SNAPSHOTS_DIR / "latest.json").exists():
        pytest.skip("Local data/snapshots/latest.json not present in CI environment.")
    app = create_app(SNAPSHOTS_DIR)
    with TestClient(app) as tc:
        yield tc


def _assert_no_pii_keys(payload: object) -> None:
    if isinstance(payload, dict):
        for k, v in payload.items():
            kl = k.lower()
            assert not any(tok in kl for tok in FORBIDDEN_COLUMN_SUBSTRINGS), f"Forbidden PII key in API JSON: {k}"
            _assert_no_pii_keys(v)
    elif isinstance(payload, list):
        for item in payload:
            _assert_no_pii_keys(item)


def test_health_and_meta_endpoints(client: TestClient) -> None:
    h = client.get("/api/v1/health")
    assert h.status_code == 200
    assert h.json()["status"] == "ok"

    m = client.get("/api/v1/meta")
    assert m.status_code == 200
    data = m.json()
    assert data["total_unique_filings"] == 237122
    assert data["total_certified_filings"] == 212694
    assert data["dataset_max_decision_date"] == "2026-09-30"
    assert "FY2026_Q4" in data["fiscal_quarters_loaded"]
    assert "ETag" in m.headers

    # ETag 304 Not Modified
    m_304 = client.get("/api/v1/meta", headers={"If-None-Match": m.headers["ETag"]})
    assert m_304.status_code == 304


def test_employers_national_state_zip_and_radius_filtering(client: TestClient) -> None:
    # 1. National default (min_score=70, intent_only=True) excludes staffing firms & returns area_summary + contacts
    r = client.get("/api/v1/employers?limit=25")
    assert r.status_code == 200
    body = r.json()
    assert body["total"] > 1000
    assert body["area_summary"]["matching_employers"] == body["total"]
    assert body["area_summary"]["direct_email_employers"] > 500
    assert len(body["items"]) == 25
    assert all(item["direct_employer_score"] >= 70 for item in body["items"])
    assert any(item["poc_email"] and item["poc_email_is_direct"] for item in body["items"])
    _assert_no_pii_keys(body)

    # 1b. Direct-email-only and watchlist-only filters work
    r_watch = client.get("/api/v1/employers?watchlist_only=true&direct_email_only=true&min_score=0&limit=10")
    assert r_watch.status_code == 200
    w_body = r_watch.json()
    assert w_body["total"] > 100
    assert all(item["poc_email_is_direct"] and len(item["watchlist_tags"]) >= 1 for item in w_body["items"])

    # 2. Exact ZIP5 search (94105 - San Francisco)
    r_zip = client.get("/api/v1/employers?zip5=94105&limit=10")
    assert r_zip.status_code == 200
    zip_body = r_zip.json()
    assert zip_body["zip_found"] is True
    assert zip_body["total"] > 0

    # 3. 25-mile Haversine radius around 94105 returns more employers than exact 94105 alone
    r_rad = client.get("/api/v1/employers?zip5=94105&radius_miles=25&limit=25")
    assert r_rad.status_code == 200
    rad_body = r_rad.json()
    assert rad_body["zip_found"] is True
    assert rad_body["total"] > zip_body["total"]

    # 4. Unknown ZIP with radius returns clean zip_found=False
    r_bad_zip = client.get("/api/v1/employers?zip5=00000&radius_miles=25")
    assert r_bad_zip.status_code == 200
    assert r_bad_zip.json()["zip_found"] is False
    assert r_bad_zip.json()["items"] == []


def test_employer_dossier_and_404(client: TestClient) -> None:
    top_id = client.get("/api/v1/employers?limit=1").json()["items"][0]["legal_entity_id"]
    r = client.get(f"/api/v1/employers/{top_id}")
    assert r.status_code == 200
    dossier = r.json()
    assert dossier["legal_entity_id"] == top_id
    assert dossier["direct_employer_score"] >= 70
    assert dossier["careers_links"]["official_careers_search_url"].startswith("https://")
    assert dossier["local_talent_brief"]["email_subject"]
    assert dossier["local_talent_brief"]["email_body"]
    assert "$5,000" not in dossier["local_talent_brief"]["email_body"]
    assert "\u2014" not in dossier["local_talent_brief"]["email_subject"]
    assert dossier["poc_email"] is not None
    assert len(dossier["recent_filings"]) > 0
    _assert_no_pii_keys(dossier)

    r_404 = client.get("/api/v1/employers/nonexistent_entity_id")
    assert r_404.status_code == 404


def test_filings_json_and_csv_export(client: TestClient) -> None:
    r_json = client.get("/api/v1/filings?state=CA&wage_level=I,II&limit=10")
    assert r_json.status_code == 200
    data = r_json.json()
    assert data["total"] > 0
    assert all(item["worksite_state"] == "CA" for item in data["items"])
    assert all(item["pw_wage_level"] in ("I", "II") for item in data["items"])
    _assert_no_pii_keys(data)

    r_csv = client.get("/api/v1/filings?zip5=94105&format=csv")
    assert r_csv.status_code == 200
    assert "text/csv" in r_csv.headers["content-type"]
    lines = r_csv.text.strip().splitlines()
    assert len(lines) >= 2
    assert lines[0].startswith("case_number,case_status,")


def test_geo_suggest(client: TestClient) -> None:
    r = client.get("/api/v1/geo/suggest?q=941&limit=5")
    assert r.status_code == 200
    items = r.json()["items"]
    assert len(items) > 0
    assert any(i["kind"] == "ZIP5" and i["value"].startswith("941") for i in items)

    r_city = client.get("/api/v1/geo/suggest?q=Austin&limit=5")
    assert r_city.status_code == 200
    assert any("Austin" in i["label"] for i in r_city.json()["items"])


def test_api_50_request_p95_latency_under_60ms(client: TestClient) -> None:
    urls = [
        "/api/v1/employers?state=CA&limit=25",
        "/api/v1/employers?state=TX&limit=25",
        "/api/v1/employers?state=NY&limit=25",
        "/api/v1/employers?state=WA&limit=25",
        "/api/v1/employers?state=IL&limit=25",
        "/api/v1/employers?zip5=94105&radius_miles=25&limit=25",
        "/api/v1/employers?zip5=10001&radius_miles=25&limit=25",
        "/api/v1/employers?zip5=78701&radius_miles=25&limit=25",
        "/api/v1/employers?zip5=98109&radius_miles=25&limit=25",
        "/api/v1/employers?zip5=60601&radius_miles=25&limit=25",
        "/api/v1/employers?zip5=94105&limit=25",
        "/api/v1/employers?zip_prefix=941&limit=25",
        "/api/v1/employers?soc=15-1252&wage_level=I,II&limit=25",
        "/api/v1/employers?limit=25&sort=wage_delta_asc",
        "/api/v1/filings?state=CA&zip_prefix=940&limit=50",
        "/api/v1/filings?zip5=94105&radius_miles=25&limit=50",
        "/api/v1/geo/suggest?q=941",
        "/api/v1/geo/suggest?q=San",
        "/api/v1/meta",
        "/api/v1/employers?state=MA&min_score=70&limit=25",
    ]
    # Warm up once
    assert client.get(urls[0]).status_code == 200

    latencies_ms: list[float] = []
    for i in range(50):
        u = urls[i % len(urls)]
        t0 = time.perf_counter()
        resp = client.get(u)
        latencies_ms.append((time.perf_counter() - t0) * 1000.0)
        assert resp.status_code == 200

    latencies_ms.sort()
    p50 = latencies_ms[len(latencies_ms) // 2]
    p95 = latencies_ms[int(len(latencies_ms) * 0.95)]
    print(f"\n[API 50-req benchmark] p50={p50:.2f}ms, p95={p95:.2f}ms, max={latencies_ms[-1]:.2f}ms")
    assert p95 <= 60.0, f"API p95 latency {p95:.2f}ms exceeded 60ms NFR-01 budget"
