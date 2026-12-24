"""FastAPI application factory for LocalHire Ledger."""

from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from backend.api.db import SnapshotStore
from backend.api.routes import create_router
from backend.config import ROOT_DIR, SNAPSHOTS_DIR


def create_app(snapshots_dir: Path | None = None) -> FastAPI:
    store = SnapshotStore(snapshots_dir or SNAPSHOTS_DIR)
    app = FastAPI(
        title="LocalHire Ledger API",
        version="0.1.0",
        description="Read-only Civic Labor & Direct-Hire Transparency API backed by DOL LCA & Census ZCTA.",
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://localhost:4173",
            "http://127.0.0.1:4173",
        ],
        allow_credentials=False,
        allow_methods=["GET", "HEAD", "OPTIONS"],
        allow_headers=["*"],
    )
    app.state.snapshot_store = store
    app.include_router(create_router(store))

    dist_dir = ROOT_DIR / "frontend" / "dist"
    if dist_dir.exists() and (dist_dir / "index.html").exists():
        assets_dir = dist_dir / "assets"
        if assets_dir.exists():
            app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="frontend-assets")

        index_html = dist_dir / "index.html"

        @app.get("/", include_in_schema=False)
        @app.get("/board", include_in_schema=False)
        @app.get("/ledger", include_in_schema=False)
        def serve_spa() -> FileResponse:
            return FileResponse(index_html)

    return app


def get_default_app() -> FastAPI:
    return create_app()
