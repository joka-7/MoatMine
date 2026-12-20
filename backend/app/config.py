import re
from functools import lru_cache
from typing import Literal, Self

from cryptography.fernet import Fernet
from pydantic import ValidationError, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

from app.errors import ConfigError


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "sqlite:///./moatmine.db"
    # Postgres connection pool per process (API and worker each have one)
    db_pool_size: int = 5
    db_max_overflow: int = 5
    db_pool_timeout_seconds: float = 10.0  # wait for a free connection, then fail the request

    # auth: "dev" trusts the bearer token as the user id (local SQLite only); "firebase" verifies a
    # Firebase Authentication ID token issued for this project
    auth_mode: Literal["dev", "firebase"] = "dev"
    firebase_project_id: str = ""
    # who may use the app in firebase mode: comma-separated, matched against the token's verified
    # email. Empty refuses everyone, unless ALLOW_ANY_USER opens the app to every Firebase account.
    allowed_emails: str = ""
    allow_any_user: bool = False

    # CORS: Vercel URL(s) plus the Tauri origins
    cors_origins: str = "http://localhost:3000,tauri://localhost,http://tauri.localhost"
    cors_origin_regex: str = ""

    # market data: "mock" (no key needed) or "finnhub"
    market_provider: str = "mock"
    finnhub_api_key: str = ""
    # optional, free, no key: daily price history, company descriptions, dividends, splits, price
    # targets and Tel Aviv (.TA) symbols from Yahoo Finance via yfinance (personal use only)
    yahoo_enabled: bool = False
    # optional, free: annual financial statements from SEC EDGAR. The SEC requires a User-Agent with
    # the app's name and a contact email, e.g. "MoatMine you@example.com"; empty = EDGAR is off
    sec_user_agent: str = ""

    # encrypts user-supplied AI keys at rest (Fernet key; generate with app.crypto.new_key()).
    # Comma-separated during a rotation: the first key encrypts, every key decrypts (docs/RUNBOOK.md).
    fernet_key: str = ""

    # AI via ModelDispatcher: optional server keys (users can bring their own instead)
    anthropic_api_key: str = ""
    openai_api_key: str = ""
    gemini_api_key: str = ""
    groq_api_key: str = ""
    # per-user limits, enforced by ModelDispatcher's quota manager
    ai_requests_per_min: int = 20
    ai_tokens_per_min: int = 60_000
    ai_tokens_per_day: int = 1_000_000
    ai_timeout_seconds: float = 90.0
    # tokens per UTC day all users together may spend on the server's own keys (0 = no cap)
    ai_server_tokens_per_day: int = 5_000_000

    # how often an alert pass runs: the worker's loop, or the scheduler calling /internal/alerts/run;
    # /health/worker reports stale after three intervals
    worker_interval_seconds: int = 300
    # bearer token a scheduler sends to POST /internal/alerts/run; empty = that route is off
    alerts_run_token: str = ""

    # per-user requests per minute on routes that spend provider quota (app/ratelimit.py)
    rate_limit_market_per_min: int = 240
    rate_limit_ai_per_min: int = 30

    log_level: str = "INFO"
    log_format: Literal["json", "text"] = "text"  # json in production (render.yaml)

    @model_validator(mode="after")
    def _auth_is_safe(self) -> Self:
        """Refuse to start with an auth setup that would let anyone act as any user."""
        if self.auth_mode == "dev" and self.database_url.startswith("postgres"):
            raise ValueError(
                "AUTH_MODE=dev trusts any bearer token as the user id and is for a local SQLite database only. "
                "Set AUTH_MODE=firebase with FIREBASE_PROJECT_ID."
            )
        if self.auth_mode == "firebase" and not re.fullmatch(r"[a-z][a-z0-9-]{4,28}[a-z0-9]", self.firebase_project_id):
            raise ValueError("AUTH_MODE=firebase needs FIREBASE_PROJECT_ID (the Firebase project id, e.g. moatmine-1a2b3)")
        return self

    @model_validator(mode="after")
    def _someone_is_allowed(self) -> Self:
        """Production must say who may sign in; forgetting the list must not open the app."""
        if self.auth_mode == "firebase" and not self.allowed_email_set and not self.allow_any_user:
            raise ValueError(
                "AUTH_MODE=firebase needs ALLOWED_EMAILS (comma-separated), "
                "or ALLOW_ANY_USER=true to let every Firebase account in"
            )
        return self

    @model_validator(mode="after")
    def _fernet_key_is_usable(self) -> Self:
        """Production must be able to store user AI keys; a bad key should stop startup, not a save."""
        if self.auth_mode == "firebase" and not self.fernet_key:
            raise ValueError("AUTH_MODE=firebase needs FERNET_KEY (encrypts user AI keys); generate one with app.crypto.new_key()")
        for key in self.fernet_keys:
            try:
                Fernet(key.encode())
            except ValueError as e:
                raise ValueError("FERNET_KEY is not a valid Fernet key (32 url-safe base64 bytes)") from e
        return self

    @model_validator(mode="after")
    def _alerts_token_is_strong(self) -> Self:
        """The token lets anyone who has it start an alert pass, so a guessable one is refused."""
        if self.alerts_run_token and len(self.alerts_run_token) < 32:
            raise ValueError("ALERTS_RUN_TOKEN must be at least 32 characters (e.g. python -c \"import secrets; print(secrets.token_urlsafe(32))\")")
        return self

    @property
    def allowed_email_set(self) -> frozenset[str]:
        """The allowed addresses, lower-cased: email addresses are matched without regard to case."""
        return frozenset(e.strip().lower() for e in self.allowed_emails.split(",") if e.strip())

    @property
    def fernet_keys(self) -> list[str]:
        """Newest first; more than one only while rotating."""
        return [k.strip() for k in self.fernet_key.split(",") if k.strip()]

    @property
    def cors_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    """Load settings from the environment (and .env), once per process.

    Raises:
        ConfigError: a value is invalid or unsafe. Only the reasons are kept, never the values,
            which include secrets such as DATABASE_URL and API keys.
    """
    try:
        return Settings()
    except ValidationError as e:
        reasons = "; ".join(str(err["msg"]) for err in e.errors(include_input=False, include_url=False))
        raise ConfigError(f"invalid settings: {reasons}") from None
