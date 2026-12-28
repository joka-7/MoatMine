# MoatMine — Low-Level Design

Contracts and the logic that isn't obvious, as built. Each section names the
[HLD](HLD.md) decision it implements rather than repeating it.

## Class / interface contracts

| Contract | Kind | Implementations / users | Implements (HLD) |
|---|---|---|---|
| `MarketProvider` (`app/market/base.py`) | `Protocol`: `quote`, `candles`, `metrics`, `news`, `fx_rates` and `fx_history` (dollars per unit, today and for 90 days: `EcbRates` in `app/market/fx.py` for Finnhub, fixed sample rates for the mock), `profile`, `search`, `company`, `earnings`, `recommendations`, `price_target`, `dividends`, `splits`, `fundamentals`, `history` | `MockProvider`, `FinnhubProvider` (also `live_candles` → bars, `[]` or None when its plan refuses, and `sample_candles`), `RoutedProvider` (primary + optional `YahooProvider`; `candles` goes primary → Yahoo end-of-day (`daily_candles`, rolled up by `app/market/bars.py` `regroup`, daily/weekly/monthly, cached 6 h per symbol and year) → sample bars; indices (`^…`, `TA35.TA`, in points) and Tel Aviv `.TA` symbols skip the primary for quote, profile, metrics, candles and fundamentals; `history` and `fundamentals` take Yahoo first). `YahooProvider` reads yfinance through the `YahooClient` protocol (`YFinanceClient`, blocking, run in a thread), converts agorot to shekels, caches the summary 1 h (never for quotes) and the annual statements 12 h; `app/market/statements.py` turns statements into `history` rows and `fundamentals` inputs | Static view: market data; NFR: runs without keys |
| `Quote`, `Candle`, `NewsItem` | `TypedDict` | Returned by every provider | Data validation / I/O |
| `Rules`, `Candidate`, `Book` (`app/safety/check.py`) | frozen dataclasses | Input to the pure `check_buy` | Functional: buy check |
| `StockFacts` (`app/safety/score.py`) | frozen dataclass | Input to the pure `safety_score` | Functional: safety score |
| `Assumptions` (`app/valuation.py`) | dataclass | Input to the pure `estimate` | Functional: research |
| `BookMode = Literal["real", "paper"]` (`app/portfolio.py`) | type | Every portfolio-shaped function, route and tool | Functional: real and paper books |
| `JSONDict` (`app/jsontypes.py`) | alias, `dict[str, Any]` | Report and provider dicts. The only `Any` in the app | Data validation / I/O |
| ORM models (`app/models.py`) | SQLAlchemy 2.0 `Mapped` | Routers and services through a `Session` | Data storage |
| `useI18n()` → `{lang, setLang, t}` (`web/src/lib/i18n/index.tsx`) | React context from `LanguageProvider` | Every screen; `t(key, vars)` fills `{name}` placeholders and throws on a missing one. Outside a provider it renders English | Functional: English and Hebrew |
| `MessageKey` (`web/src/lib/i18n/messages.ts`) | union of every module's `en` keys | Each `messages/<area>.ts` types its `he` against its `en`, so a missing Hebrew text fails `tsc` | Functional: English and Hebrew |
| `useTheme()` → `{choice, theme, setChoice}` (`web/src/lib/theme.tsx`) | React context from `ThemeProvider`; `choice` is light, dark or system, `theme` is what is shown | `ThemeSwitch`, `PriceChart`, `ValueChart`. Outside a provider it renders dark. Pure `resolveTheme(choice, deviceIsLight)` decides `system` | Functional: light and dark views |
| `google_oauth` Tauri command (`desktop/src-tauri/src/lib.rs`) | `{clientId, codeChallenge, state, redirectUri?}` → `{code, redirectUri}` or an error string | Called from `signInWithGoogleApp()` through `__TAURI_INTERNALS__.invoke`. Desktop binds `127.0.0.1:<free port>`, opens the consent URL, accepts the one redirect, checks `state`; Android waits for the deep link on the client id's reversed scheme. Gives up after 180 s | Functional: Google sign-in in the apps |
| `AppGoogleConfig`, `signInWithGoogleApp()` (`web/src/lib/googleApp.ts`) | per-platform client from `NEXT_PUBLIC_GOOGLE_*`; throws `GoogleSignInError(reason)` | `SignInForm` shows the Google button in an app only when `appGoogleConfigured()`. Other Firebase errors (for example closed sign-ups) pass through | Functional: Google sign-in in the apps |
| `decisionPoints(facts)` → `DecisionPoint[]` (`web/src/lib/decision.ts`) | pure; each point has a tone (good, watch, bad), a text and the tab it came from | `DecisionCard` on the stock page; a missing source leaves its point out | Functional: help deciding |
| `ROWS`, `bestColumns`, `parseSymbols` (`web/src/lib/compare.ts`) | pure; which figures are compared and which way is better | `/compare`; the symbols live in the address (`?s=AAPL,MSFT`, at most four) | Functional: compare stocks |
| `Markdown` (`web/src/components/Markdown.tsx`) | text → React elements, never raw HTML; only http(s) links become clickable | AI answers in `ChatPanel` | Security: model output is untrusted |
| `LearnModule`, `Lesson`, `Localized` (`web/src/lib/learn/types.ts`) | interfaces; `Localized = Record<Lang, string>` | Lesson text in `web/src/lib/learn/modules/*.ts`, listed in `LEARN_MODULES`. Each lesson has a body, more `details` and `examples`; a missing Hebrew text fails `tsc` | Functional: Learn pages |
| `Progress` (`web/src/lib/learn/progress.ts`) | `readonly string[]`, ids of modules marked complete | `useLearnProgress` reads and writes it under `moatmine.learn`; pure `parseProgress` drops anything malformed | Functional: Learn pages |
| `MediaLink`, `LESSON_MEDIA` (`web/src/lib/learn/media.ts`) | interface; `Record<moduleId, MediaLink[][]>`, one list per lesson in lesson order | `LessonMedia` in `web/src/components/LearnModuleView.tsx` renders them as plain links; `index.test.ts` checks alignment with the lessons, https, and the allowed hosts (YouTube, kan.org.il) | Functional: Learn pages |

The business logic takes a `MarketProvider` argument. The concrete provider comes from the
`get_provider()` composition point (see DI wiring).

## Pseudocode

**Buy check sizing** (`check_buy`, `app/safety/check.py`). A buy is paid from the book's cash
first, and only the remainder counts as new money:

```
after_total = book.total_value + amount - min(amount, max(book.cash, 0))
position %  = (book.by_symbol[symbol] + amount) / after_total
sector %    = (book.by_sector[sector] + amount) / after_total
fail  if score < min_safety_score, distress flag, penny flag (unless allowed), position % > limit
warn  if no score, sector % > limit, volatility > limit, market cap < minimum, price > 1.15 × fair value
verdict = block if any fail, else warn if any warn, else pass
```

**Loss limit** (`loss_limit_breach`, `app/safety/check.py`). `max_drawdown_pct` is a fall from
the peak, not a return against cost, so it is not mirrored into the auto target's `profit_min`
(migration `0002` clears the old values):

```
values = daily value of today's real holdings over 365 days (held_value_history)
fall % = (values[-1] / max(values) - 1) * 100
breach if fall % < max_drawdown_pct        (both negative; exactly at the limit is not a breach)
```

**Strategy test on past prices** (`simulate`, `app/backtest.py`). Decisions use closes up to that
day and are carried out at the stock's next open, so a stop-loss can sell below its limit:

```
start with 1.0 in cash, on the first day a stock has a year of prices
each day: fill waiting sales, then purchases, at the open (fee on both)
          value the positions at the close
          line up sales: change <= -stop_loss, change >= take_profit, or held >= max_hold_days
          every review_days: sell what no longer passes the rules; line up the best-ranked stocks
                             for the free places (places = 100 // max_position_pct)
goal record: from the first day of each month, value 365 days later / value then - 1, against the goal
```

A stock whose prices fall back to sample data is left out and named in `skipped`. Prices are
adjusted for splits, not for dividends, on both sides of the comparison.

**Data-source labelling** (`app/market/sources.py`):

```
track_sources():  push a new set onto a ContextVar stack; yield it; pop
note_source(s):   add s to every set on the stack   (nested trackers all see it)
source_label(name, used) = "mock-fallback" if "mock-fallback" in used else name
```

`FinnhubProvider.candles` calls `note_source("mock-fallback")` when it falls back. The stack
lives in a ContextVar, and `asyncio.gather` children share the parent's sets, so concurrent
requests never see each other's sources.

**Worker pass** (`app/worker.py`):

```
for user in all users with targets, watch items or a risk profile (sorted):
    try:
        n = alerts_for_user(user)    # risk-rule concentration (real book), PAPI targets (real book), watch levels
        commit; created += n
    except Exception:
        rollback; log with user_id; continue
_emit: insert only if no *unread* alert with the same (user, dedupe_key), inside a savepoint;
       the unique partial index rejects a duplicate from an overlapping pass (counted as not new)
record_heartbeat(finished_at, duration, created, failed)   # only for a pass that wasn't stopped
```

**Plan state machine** (`app/routers/safety.py`):

```
create:  verdict block → blocked
         verdict warn  → note must be ≥ 20 chars (else 422) → cooling_off until now + cooling_off_hours
         verdict pass  → ready
cooling_off is shown as ready once available_at has passed (_plan_out)
execute: must be ready → claim: UPDATE … SET status='executing' WHERE status = observed
         (rowcount ≠ 1 ⇒ 409: a concurrent request got there first)
         → re-check → block ⇒ status blocked, 409
                    → drifted pass→warn ⇒ note ≥ 20 chars: cooling_off again, 409; else cancelled, 409
         → paper: pay_for_paper_buy (409 if cash is short) → holding + thesis note → executed
         any error before that releases the claim back to the observed status
cancel:  any status except executed
```

**Startup config guard** (`app/config.py`):

```
Settings._auth_is_safe:
    dev   and DATABASE_URL starts with "postgres"     → error
    firebase and FIREBASE_PROJECT_ID isn't a Firebase project id → error
    firebase and ALLOWED_EMAILS has no address and ALLOW_ANY_USER is false → error
get_settings(): ValidationError → ConfigError(reasons only, no values), raised from None
```

## I/O schemas

Response models (`QuoteOut`, `CandleOut`, `RatiosOut`, `CheckResultOut`, `PlanOut`, `ChatOut`,
`ModelChoiceOut`, plus the `*Out` models for stored records) are in `app/schemas.py`; the web's
types for them are generated (`web/openapi.json` → `web/src/lib/api-schema.ts`).

Request bodies are the Pydantic models in `app/schemas.py`, plus three defined in routers:
- `ProfileIn`, `CheckIn`, `PlanIn` in `routers/safety.py`
- `AISettingsIn` in `routers/ai.py`

Important ones:

| Endpoint | Request | Response (key fields) |
|---|---|---|
| `GET /portfolio?mode=real\|paper` | — | `{mode, accounts[], holdings[{symbol, quantity, avg_cost, price, value, pnl, pnl_pct, weight_pct, stale}], totals{cash, invested_value, net_worth, cost, pnl, pnl_pct, day_change}}` |
| `POST /safety/check` | `{symbol, amount \| quantity, mode}` (exactly one of amount/quantity) | `{verdict, risky, requires_note, cooling_off_hours, checks[{rule, status, message}], mode, safety{score, grade, flags}, price}` |
| `GET /safety/portfolio?mode=` | — | `{mode, total_value, volatility_pct, beta, var95_1d, var95_1m, max_drawdown_pct, sectors{}, correlation{symbols, matrix}, breaches[], rules{}, data_source}` |
| `GET /safety/stress?mode=` | — | `{mode, total_value, loss_limit_pct, betas{}, scenarios[{key, name, kind, change, change_pct, worst[], holdings[], breaches_limit}], data_source, note, as_of}` |
| `POST /plans` / `POST /plans/{id}/execute` | `{account_id, symbol, quantity, note}` | `{id, status, verdict, available_at, check, executed_holding_id, …}`; 409 = blocked or short of cash, 422 = reason needed |
| `GET /fx` | | `{as_of, source, rates}`: US dollars per unit of USD, ILS, EUR, GBP; `source` `ecb` or `mock` |
| `GET /fx/history` | | `{source, days[]}`, oldest first, each `{as_of, rates}` as in `/fx` |
| `GET /screener/metrics?symbols=A,B,…` (1–30 symbols) | comma-separated tickers | `{rows[], data_source}`; each row `{symbol, price, perf_1m, perf_3m, perf_6m, perf_12m, momentum, vs_sma50, vs_sma200, rsi14, high_52w, low_52w, pct_from_high, pct_from_low, volatility_pct, max_drawdown_pct, pe, dividend_yield, beta}` (unknowns null) or `{symbol, error}` where `error` is `rate_limited`, `timeout` (20 s per company) or `no_data`; behind the `market` rate limit; sends no user data (`app/routers/screener.py`, `app/screener.py`) |
| `GET /watch-lists` / `POST /watch-lists` / `PUT`, `DELETE /watch-lists/{id}` | `{name}` (1–60 characters) | `{id, name, symbols[]}`; 409 = the user already has a list with that name. Deleting a list keeps its stocks watched |
| `PUT` / `DELETE /watch-lists/{id}/symbols/{symbol}` | — | 204. `PUT` starts watching the stock if it isn't watched yet and can be repeated; `DELETE` only takes it off the list |
| `GET /strategies` / `POST /strategies` / `PUT`, `DELETE /strategies/{id}` | `{name, rules}` (`StrategyRules`: goals, rules, 1–30 symbols) | `{id, name, rules}`; stored as JSON in `strategies.rules_json` |
| `POST /strategies/backtest` | the rules, symbols, `goal_annual_pct`, `years` (1–10) | `{start, end, strategy, benchmark, goal{periods, reached, lost, best_pct, worst_pct}, invested_pct, trades[], curve[], skipped[], data_source}`; 502 when no stock has a year of real prices |
| `GET /me/data` / `DELETE /me/data` | — | export: `{accounts[], holdings[], watchlist[], watch_lists[], notes[], targets[], strategies[], alerts[], plans[], risk_profile}` in the API's field names; delete: row counts per table. Leaves AI settings and MCP tokens alone (`app/routers/me.py`) |
| `GET /stocks/{s}/candles` | `resolution, start, end` | `Candle[]` + header `X-Data-Source` |
| `GET /portfolio/history` | `days, mode` | `{t, value}[]` (last close carried forward over gaps, from the first day every holding has a price) + header `X-Data-Source` |
| `GET /stocks/{s}/ratios` | `lookback_days` | `{fundamental, price, data_source}` |
| `GET /health` / `GET /health/ready` | — | `{ok}` / `{ok, database}` (ready returns 503 if the DB is unreachable or behind) |
| `POST /internal/alerts/run` | bearer `ALERTS_RUN_TOKEN` | 202 `{status: "started" \| "already running"}`; 401 wrong token; 404 when no token is configured |
| `GET /health/worker` | — | `{ok, last_pass, age_seconds, duration_seconds, alerts_created, users_failed}`; 503 when no pass has finished or the last is over 3 × `WORKER_INTERVAL_SECONDS` old |
| `POST /ai/chat` | `{messages[{role: "user"\|"assistant", content}], model, symbol?, language: "en"\|"he"}` (the agent answers in `language`) | `{model, content, tools_used[]}`, or ModelDispatcher's error payload with its HTTP status |

Agent and MCP tools are listed in `TOOL_SPECS` (`app/ai/tools.py`) as JSON Schema. The
portfolio-shaped tools take `mode`. Each spec has an explicit `read_only` flag: the in-app agent
gets every tool, and `app/mcp_server.py` registers only the read-only ones, wrapping each in a
typed function chosen by its argument shape (`_SHAPES`); a new shape with no wrapper fails at import.

## Config keys

Read in `app/config.py` `Settings`, through `get_settings()` (cached once per process).

| Key | Default | Read by |
|---|---|---|
| `DATABASE_URL` | `sqlite:///./moatmine.db` | `app/db.py` (engine; `postgres://` is rewritten to `postgresql+psycopg://`) |
| `DB_POOL_SIZE`, `DB_MAX_OVERFLOW`, `DB_POOL_TIMEOUT_SECONDS` | 5 / 5 / 10 | `app/db.py` `_make_engine` (Postgres only) |
| `AUTH_MODE` | `dev` (`dev`\|`firebase`) | `app/auth.py` |
| `FIREBASE_PROJECT_ID` | `""` (required in firebase mode) | `app/auth.py` `current_identity`: the token's `aud` and `iss` must name it |
| `ALLOWED_EMAILS`, `ALLOW_ANY_USER` | `""`, `false` (one is required in firebase mode) | `app/auth.py` `email_allowed`, `current_identity`; `app/mcp_server.py` `_user_for_token`. Comma-separated, case-insensitive; the token's email must be verified |
| `CORS_ORIGINS`, `CORS_ORIGIN_REGEX` | localhost:3000 + Tauri origins | `app/main.py` |
| `MARKET_PROVIDER` | `mock` | `app/market/__init__.py` `get_provider` (finnhub only when `FINNHUB_API_KEY` is set) |
| `FINNHUB_API_KEY` | `""` | `get_provider` |
| `YAHOO_ENABLED` | `false` | `get_provider` (adds `YahooProvider`) |
| `FERNET_KEY` | `""` (required to save AI keys; comma-separated during a rotation, newest first) | `app/crypto.py` (`MultiFernet`), `app/rotate_keys.py` |
| `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY` | `""` | `app/ai/dispatcher.py` (server keys) |
| `AI_REQUESTS_PER_MIN`, `AI_TOKENS_PER_MIN`, `AI_TOKENS_PER_DAY` | 20 / 60 000 / 1 000 000 | `dispatcher._tenant` |
| `AI_TIMEOUT_SECONDS` | 90 | `dispatcher._run` |
| `AI_SERVER_TOKENS_PER_DAY` | 5 000 000 (0 = no cap) | `dispatcher._registry`: once all users together reach it, server keys stop being offered until UTC midnight |
| `WORKER_INTERVAL_SECONDS` | 300 (90 000 in `render.yaml`: a day plus an hour, so 3× covers a weekend without runs) | `app/worker.py` loop; `/health/worker` staleness |
| `ALERTS_RUN_TOKEN` | `""` (route off; at least 32 characters when set) | `app/routers/internal.py`: bearer for `POST /internal/alerts/run` |
| `RATE_LIMIT_MARKET_PER_MIN`, `RATE_LIMIT_AI_PER_MIN` | 240 / 30 | `app/ratelimit.py`: per user, on `/stocks/*`, `/news/feed`, stock safety (market) and chat or the safety analyzer (AI) |
| `LOG_LEVEL`, `LOG_FORMAT` | `INFO`, `text` (`json` in `render.yaml`) | `app/log_config.py` via the entry points |

Web: `NEXT_PUBLIC_API_URL` (`web/src/lib/api.ts`) and `NEXT_PUBLIC_FIREBASE_API_KEY`, `_AUTH_DOMAIN`, `_PROJECT_ID`, `_APP_ID` (`web/src/lib/firebase.ts`).

## DI wiring

- **Database session.** `get_db` (`app/db.py`) is a FastAPI dependency in every router. Two other
  places open `SessionLocal()` directly:
  - the worker;
  - the MCP server, because MCP tools run outside FastAPI's dependency system.
- **Blocking database access.** The session is synchronous SQLAlchemy. Async code (routes, services,
  agent tools, MCP, worker) runs every query, commit, flush and lazy relationship load through
  `asyncio.to_thread`, so a slow Postgres round-trip doesn't stall other requests on the event
  loop. Sync (`def`) routes already run in FastAPI's threadpool.
- **Current user.** `current_user` (`app/auth.py`) is a dependency on every user-scoped route.
- **Market provider.** `get_provider()` is an `lru_cache` singleton built from settings. Every route
  receives it as `provider: MarketProvider = Depends(get_provider)` and passes it down to services
  as a `MarketProvider` argument.
- **Clock.** Plan routes and target evaluation take the time from `get_clock` (`app/clock.py`);
  tests override it to move through cooling-off waits and holding periods. `evaluate` takes `now`
  explicitly; the worker and agent tools pass `utc_now()`.
  - Tests swap it with `app.dependency_overrides[get_provider]`, or pass a fake straight to a
    service.
  - Agent tools, the MCP server and the worker run outside FastAPI's dependency system and call
    `get_provider()` themselves.
- **AI.** `dispatcher.provider_factory` and `external_factory` are module-level factories. Tests
  monkeypatch them (`tests/conftest.py` `fake_ai`).
  - `dispatcher` is transport only: `routers/ai.py` builds the tool registry
    (`app.ai.tools.registry`) and passes it to `dispatcher.chat`. Domain modules (`research.py`,
    `safety/service.py`) import `dispatcher.complete` normally, with no import cycle.
- **Logging.** Configured only in the entry points: `app/main.py` at import, and the
  `__main__` blocks of `app/worker.py` and `app/seed.py`.

## Error contract

Every error the app raises on purpose derives from `MoatMineError` (`app/errors.py`). The HTTP
mapping lives in one place: the exception handlers in `app/main.py`.

| Exception | Raised by | HTTP |
|---|---|---|
| `ConfigError` | `get_settings()` on invalid or unsafe settings | never served: the process doesn't start |
| `InsufficientPaperCashError` | `pay_for_paper_buy` | 409, mapped in the route so the body can include the safety check |
| `MarketDataError` | providers with no usable value (e.g. Finnhub's `c=0` quote) | 502 (`market_data_missing` handler) |
| `ExchangeRateError` (a `MarketDataError`) | `app/market/fx.py`, when an amount needs a rate and there is none | 502; the worker skips only that user's portfolio alerts |
| `DispatchError(status, payload)` | `app/ai/dispatcher.py` around ModelDispatcher | its own status and payload (`dispatch_failed` handler) |

Other errors:
- **HTTP errors** use FastAPI `HTTPException`:
  - 401: auth failed. Token failures say only `invalid token`.
  - 404: not found or not owned.
  - 409: state conflict.
  - 422: validation.
- **Provider errors** propagate as `httpx` errors. Where a fallback is deliberate, it is caught
  narrowly and logged with `describe_error` (type and status, never the message, because the
  message contains the URL):
  - A failed Yahoo call falls back to the primary provider. yfinance raises many unrelated
    types, so `YahooProvider` wraps every failure in `YahooError` (a `MarketDataError`) with the
    original as its cause, which `describe_error` logs as `cause`.
  - yfinance repeats a dropped connection or timeout once (`CONNECTION_RETRIES`), not a 4xx. When
    Yahoo refuses a summary (401), yfinance only logs it; the provider asks once more, then raises
    `SummaryWithheldError`, remembered for a minute. The router falls back, and a Tel Aviv
    profile or its ratios come back blank.
  - A failed or empty quote marks the holding `stale`. Totals list it under `unpriced`, the buy
    check warns, and PAPI targets report `no_data` instead of 0% P/L.
  - A failed sector lookup counts as `Unknown`.
  - Failed candles leave volatility unknown for target alerts.
- **AI tool arguments** that break the bounds come back to the model as
  `{"error": "invalid arguments", ...}`, not as an exception.

## Logging plan

- **Setup** (`app/log_config.py`): one `dictConfig`. JSON lines in production; text with extras
  appended locally.
  - Every record gets `request_id`: the caller's `X-Request-ID` if it is well formed, otherwise
    a UUID. `app/main.py` `tag_request` sets it and echoes it in the response header.
  - The `httpx`, `httpcore` and `alembic` loggers run at WARNING.
  - Every formatted line passes through `redact` (`token=`, `apikey=`, `api_key=`).
- **WARNING** for every degraded path, with `symbol` and `status_code`/`error` in `extra`:
  - Yahoo fallback;
  - failed quote or news call;
  - failed sector lookup;
  - candles falling back to sample data;
  - candles failing in `risk_by_symbol`;
  - a worker pass with failed users.
- **ERROR (`logger.exception`):**
  - a worker failure for one user, with `user_id` (an opaque auth id, not PII);
  - a whole worker pass failing;
  - readiness finding the database unreachable.
- **INFO:** each worker pass's alert count, and seed progress.
- **DEBUG:** Finnhub endpoints the plan doesn't include.
- **Never logged:** request or response bodies, API keys, tokens, or portfolio contents.
- **Not implemented:** an error sink such as Sentry, and metrics.

## Unit test plan

Tests follow arrange–act–assert, with parametrized cases per contract. Mocks sit only at true
I/O boundaries (HTTP transport, LLM vendor, JWKS).

| Contract | Tests | Boundary faked |
|---|---|---|
| `check_buy`, `safety_score`, risk/stress, moat, profile | `test_safety.py` (hand-checkable numbers, including cash-funded sizing) | none (pure) |
| `estimate` and the valuation models | `test_valuation.py` | none (pure) |
| `crisis_stats`, `worst_drawdowns` | `test_crises.py` | none (pure) |
| Real/paper books across snapshot, risk, stress, history, check, worker, agent tools; paper cash | `test_portfolio.py` | none (SQLite + mock provider) |
| Data-source labelling (nested, concurrent) | `test_sources.py`, `test_finnhub.py` | `httpx.MockTransport` |
| Finnhub mapping and errors | `test_finnhub.py` | `httpx.MockTransport` |
| Statements → history and valuation inputs (hand-checkable numbers) | `test_statements.py` | none (pure) |
| Exchange rates: the bank's file, conversion, last-rates fallback, mixed-currency totals, paper cash and checks | `test_fx.py` | `httpx.MockTransport`, sample rates |
| Yahoo mapping, statement rows, units and agorot → shekels | `test_yahoo.py` | a fake `YahooClient`, small pandas frames |
| Routing and fallback logging; daily bars rolled up; quotes and news shared between refreshes | `test_market_routing.py`, `test_bars.py` | `httpx.MockTransport`, fake `YahooClient` |
| `current_user` (Firebase ID token: valid, expired, wrong issuer, key or project, missing claims, HS256) | `test_auth.py` | JWKS client → local RSA key |
| `Settings` safety guard, `ConfigError` without values | `test_config.py` | none |
| Encryption, masking, token hashing, key rotation | `test_crypto.py`, `test_rotate_keys.py` | none |
| Migrations match models; readiness | `test_db.py` | `ScriptDirectory.get_heads` / `schema_is_current` |
| Buy plans: create, execute, cancel, cooling-off (fake clock), concurrency, re-check drift | `test_safety.py` | `get_clock` override |
| PAPI period against a given clock | `test_targets.py` | none |
| Strategy test on past prices: next-open fills, exits, fees, position size, no look-ahead, goal record (hand-checkable numbers) | `test_backtest.py` | none (pure) |
| Saved strategies, export and deletion, the test route and stocks without real prices | `test_strategies.py` | a `MockProvider` subclass with failing symbols |
| Worker isolation; sector failure tolerance; loss-limit alert; heartbeat; SIGTERM; unread-alert index | `test_worker.py` | provider wrappers (one raises, one falls) |
| Logging redaction, formatters, request id | `test_log_config.py` | none |
| TTL cache expiry, eviction order, lock pruning (fake clock) | `test_cache.py` | none |
| Price ratios (returns, volatility, drawdown, SMA, RSI) by hand | `test_analytics.py` | none |
| Beta, correlation, portfolio risk and stress scenarios at the boundaries | `test_risk.py` | none |
| Paper cash, failed quotes, value history over gaps | `test_portfolio.py` | none |
| Upstream retry and backoff | `test_retry.py` | `httpx.MockTransport` |
| Web: sample-data detection, `useApi` superseded responses, Ratios sample label, UI copy never promising safety (English and Hebrew), sign-in errors, theme choice and `system` following the device, i18n (placeholders, Hebrew covers English, language switch sets `<html dir>`), number formatting isolated left to right | `web/src/**/*.test.ts[x]` (vitest + Testing Library, jsdom) | `@/lib/api` / `@/lib/useApi` mocked |
| Web end to end: first-visit welcome tour, dashboard read through the dev token, opening a Learn lesson's details and examples and marking the module complete, sample-data label on a stock page, correcting a position and cash, changing alerts, the news and compare pages, hiding a dashboard block, a formatted and remembered AI answer | `web/e2e/smoke.spec.ts` (Playwright, Chromium) | none: real FastAPI (`AUTH_MODE=dev`, `MARKET_PROVIDER=mock`, throwaway SQLite) and the static export |
| Google sign-in's browser leg: consent URL, redirect parsing and `state` check, the loopback listener (ignores a favicon request, rejects a wrong `state`, times out) | `desktop/src-tauri/src/oauth.rs` (`cargo test`) | none; loopback only, no Google |
| Google sign-in's web leg: PKCE challenge (RFC 7636 vector), token exchange body, error reasons, Firebase credential sign-in | `web/src/lib/googleApp.test.ts` | `fetch`, the Tauri `invoke`, `@firebase/auth` |
| Chat, tools, MCP, settings, news summary | `test_api.py`, `test_research.py` | ModelDispatcher `MockProvider` |
