import logging
import re
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from datetime import UTC, datetime

from fastapi import Depends, FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_db, schema_is_current
from app.errors import DispatchError, MarketDataError
from app.log_config import configure_logging, request_id
from app.mcp_server import build_mcp_app, mcp
from app.models import ALERT_WORKER, WorkerHeartbeat
from app.routers import (
    ai,
    internal,
    me,
    portfolio,
    safety,
    screener,
    stocks,
    strategies,
    targets,
    watch_lists,
    watchlist,
)

configure_logging(get_settings().log_level, get_settings().log_format)
logger = logging.getLogger(__name__)

_CLIENT_REQUEST_ID = re.compile(r"[A-Za-z0-9._-]{1,64}")

mcp_app = build_mcp_app()


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    async with mcp.session_manager.run():
        yield


def docs_urls(auth_mode: str) -> dict[str, str | None]:
    """Where FastAPI serves its schema and interactive docs: nowhere in production, where they only help an attacker map the API."""
    if auth_mode == "dev":
        return {"openapi_url": "/openapi.json", "docs_url": "/docs", "redoc_url": "/redoc"}
    return {"openapi_url": None, "docs_url": None, "redoc_url": None}


app = FastAPI(title="MoatMine API", version="0.5.0", lifespan=lifespan, **docs_urls(get_settings().auth_mode))  # type: ignore[arg-type]

SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Cache-Control": "no-store",  # answers hold a user's portfolio
    "Strict-Transport-Security": "max-age=31536000",
}

app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().cors_list,
    # e.g. ^https://moatmine-[a-z0-9-]+-yourteam\.vercel\.app$ for your own preview deployments
    allow_origin_regex=get_settings().cors_origin_regex or None,
    allow_credentials=False,  # bearer tokens, no cookies
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Data-Source", "X-Request-ID"],
)


@app.exception_handler(DispatchError)
async def dispatch_failed(_: Request, e: DispatchError) -> JSONResponse:
    """ModelDispatcher errors carry their own status and body (e.g. the add-a-key handoff)."""
    return JSONResponse(status_code=e.status, content={"detail": e.payload})


@app.exception_handler(MarketDataError)
async def market_data_missing(_: Request, e: MarketDataError) -> JSONResponse:
    return JSONResponse(status_code=502, content={"detail": str(e)})


@app.middleware("http")
async def tag_request(request: Request, call_next: Callable[[Request], Awaitable[Response]]) -> Response:
    """Give every request an id (the caller's X-Request-ID if it is well-formed) for logs and the response."""
    given = request.headers.get("x-request-id", "")
    rid = given if _CLIENT_REQUEST_ID.fullmatch(given) else uuid.uuid4().hex
    token = request_id.set(rid)
    try:
        response = await call_next(request)
    finally:
        request_id.reset(token)
    response.headers["X-Request-ID"] = rid
    response.headers.update(SECURITY_HEADERS)
    return response


for r in (portfolio.router, stocks.router, stocks.feed_router, watchlist.router, watch_lists.router, targets.router, strategies.router, ai.router, safety.router, me.router, screener.router, internal.router):
    app.include_router(r)

app.mount("/mcp", mcp_app)


@app.get("/health")
def health() -> dict[str, bool]:
    """Liveness: the process is up. Says nothing about its dependencies."""
    return {"ok": True}


@app.get("/health/worker")
def worker_health(response: Response, db: Session = Depends(get_db)) -> dict[str, object]:
    """The alert worker's last finished pass; 503 once it is over three intervals old (for uptime monitors)."""
    beat = db.get(WorkerHeartbeat, ALERT_WORKER)
    if beat is None:
        response.status_code = 503
        return {"ok": False, "last_pass": None}
    finished = beat.finished_at if beat.finished_at.tzinfo else beat.finished_at.replace(tzinfo=UTC)  # SQLite drops the zone
    age = (datetime.now(UTC) - finished).total_seconds()
    ok = age < 3 * get_settings().worker_interval_seconds
    if not ok:
        response.status_code = 503
    return {"ok": ok, "last_pass": finished.isoformat(), "age_seconds": round(age), "duration_seconds": beat.duration_seconds,
            "alerts_created": beat.alerts_created, "users_failed": beat.users_failed}


@app.get("/health/ready")
def ready(response: Response) -> dict[str, object]:
    """Readiness (Render's deploy health check): the database answers and has the newest migration."""
    try:
        current = schema_is_current()
    except SQLAlchemyError:
        logger.exception("readiness: database unreachable")
        response.status_code = 503
        return {"ok": False, "database": "unreachable"}
    if not current:
        response.status_code = 503
        return {"ok": False, "database": "schema behind the code; run alembic upgrade head"}
    return {"ok": True, "database": "ok"}
