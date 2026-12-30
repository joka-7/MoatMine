# Repository structure

Every file in this repo and what is inside it. The tree below is **generated** —
run `python .ai/skills/repo_tree/gen_tree.py --project . --output docs/STRUCTURE.md`
to refresh it, and never edit between the markers by hand.

<!-- BEGIN GENERATED TREE (depth=all entries=all) -->
```text
MoatMine/
├── .claude/                                      # Claude Code agents, commands and skills synced from .ai (ai-sync)
│   ├── agents/
│   │   ├── .ai-managed                           # Marker: directory is written by ai-sync
│   │   ├── architect.md                          # Reviews a target repo's structure and reports coupling, module boundaries,…
│   │   ├── ciso.md                               # Reviews a target repo for security exposure and reports hardcoded secrets,…
│   │   ├── developer.md                          # Implements specific, already-approved backlog items in a target repo — the…
│   │   ├── docs-sync.md                          # Keeps a target repo's documentation — in-code docs (README, docs/*.md,…
│   │   ├── engineering-manager.md                # Reviews a target repo's delivery health and reports CI gates, commit and PR…
│   │   ├── frontend.md                           # Reviews a target repo's user interface code and reports accessibility…
│   │   ├── performance.md                        # Reviews a target repo's hot paths and reports N+1 queries, unbounded work,…
│   │   ├── planner.md                            # Aggregates the completed role reports in .ai-reviews/ into one prioritized…
│   │   ├── privacy.md                            # Reviews a target repo's handling of personal data and reports PII collection…
│   │   ├── product.md                            # Reviews a target repo from the user's side and reports docs-vs-behavior…
│   │   ├── qa.md                                 # Reviews a target repo's test suite and reports test coverage, isolation, mock…
│   │   ├── senior-dev.md                         # Reviews a target repo's line-level code quality and reports correctness…
│   │   ├── sre.md                                # Reviews a target repo's operability and reports healthchecks, graceful…
│   │   └── tracker.md                            # Keeps a target repo's Jira project in sync with its review backlog and…
│   ├── commands/
│   │   ├── .ai-managed                           # Marker: directory is written by ai-sync
│   │   ├── docs-bootstrap.md                     # Create a target repo's standard doc set from scratch
│   │   ├── review.md                             # Review the current diff, or a pull request by number or link, against this…
│   │   ├── role-backlog.md                       # Re-aggregate the role reports already on disk into a fresh prioritized…
│   │   ├── role-implement.md                     # Implement specific, already-approved items from .ai-reviews/BACKLOG.md by…
│   │   ├── role-review.md                        # Run a full multi-role review over a target repo (local path or git URL) and…
│   │   ├── role.md                               # Run a single role agent (qa, architect, product, engineering-manager, sre,…
│   │   ├── sync-docs.md                          # Sync a target repo's in-code documentation and Confluence space with the…
│   │   ├── sync-tracker.md                       # Sync a target repo's review backlog and implementation status to Jira via the…
│   │   └── test.md                               # Write or extend tests for the code in $ARGUMENTS following the testing rules
│   └── skills/
│       ├── add-logging/
│       │   └── SKILL.md                          # Add or fix logging in code using the project's language-idiomatic structured…
│       ├── audit-repo/
│       │   ├── SKILL.md                          # Scan a target project and give a scored (0-100) health report in the chat,…
│       │   └── run_audit.py                      # Collect objective repository-health signals for the audit-repo skill.
│       ├── conventional-commit/
│       │   └── SKILL.md                          # Write a Conventional Commits-formatted git commit message from staged changes
│       ├── customize-config/
│       │   ├── SKILL.md                          # Scaffold and apply ai-project-config.toml — a project-local override file for…
│       │   └── init_config.py                    # Scaffold `ai-project-config.toml` for the customize-config skill.
│       ├── db-migration-safety/
│       │   └── SKILL.md                          # Write or review a database schema migration so it is safe to deploy —…
│       ├── debug-root-cause/
│       │   └── SKILL.md                          # Find and fix the root cause of a bug instead of patching its symptom —…
│       ├── dependency-upgrade/
│       │   └── SKILL.md                          # Upgrade a project's dependencies safely — read the changelog and breaking…
│       ├── engineering-guides/
│       │   ├── reference/
│       │   │   ├── cpp/
│       │   │   │   ├── architecture-guide-detailed.md  # C++ — Architecture & Framework Design Guide (Detailed)
│       │   │   │   ├── architecture-guide-short.md  # C++ — Architecture & Framework Design Guide (Short)
│       │   │   │   ├── coding-guide-detailed.md  # C++ — Coding Implementation Guide (Detailed)
│       │   │   │   ├── coding-guide-short.md     # C++ — Coding Implementation Guide (Short)
│       │   │   │   ├── testing-guide-detailed.md  # C++ — Testing Guide (Detailed)
│       │   │   │   └── testing-guide-short.md    # C++ — Testing Guide (Short)
│       │   │   ├── general/
│       │   │   │   ├── architecture-principles-detailed.md  # General Architecture Principles (Detailed)
│       │   │   │   ├── architecture-principles-short.md  # General Architecture Principles (Short)
│       │   │   │   ├── coding-principles-detailed.md  # General Coding Principles (Detailed)
│       │   │   │   ├── coding-principles-short.md  # General Coding Principles (Short)
│       │   │   │   ├── documentation-principles-detailed.md  # General Documentation Principles (Detailed)
│       │   │   │   ├── documentation-principles-short.md  # General Documentation Principles (Short)
│       │   │   │   ├── testing-principles-detailed.md  # General Testing Principles (Detailed)
│       │   │   │   └── testing-principles-short.md  # General Testing Principles (Short)
│       │   │   ├── python/
│       │   │   │   ├── architecture-guide-detailed.md  # Python — Architecture & Framework Design Guide (Detailed)
│       │   │   │   ├── architecture-guide-short.md  # Python — Architecture & Framework Design Guide (Short)
│       │   │   │   ├── coding-guide-detailed.md  # Python — Coding Implementation Guide (Detailed)
│       │   │   │   ├── coding-guide-short.md     # Python — Coding Implementation Guide (Short)
│       │   │   │   ├── testing-guide-detailed.md  # Python — Testing Guide (Detailed)
│       │   │   │   └── testing-guide-short.md    # Python — Testing Guide (Short)
│       │   │   └── typescript/
│       │   │       ├── architecture-guide-detailed.md  # TypeScript — Architecture & Framework Design Guide (Detailed)
│       │   │       ├── architecture-guide-short.md  # TypeScript — Architecture & Framework Design Guide (Short)
│       │   │       ├── coding-guide-detailed.md  # TypeScript — Coding Implementation Guide (Detailed)
│       │   │       ├── coding-guide-short.md     # TypeScript — Coding Implementation Guide (Short)
│       │   │       ├── testing-guide-detailed.md  # TypeScript — Testing Guide (Detailed)
│       │   │       └── testing-guide-short.md    # TypeScript — Testing Guide (Short)
│       │   └── SKILL.md                          # Look up the full engineering guides for coding, architecture, testing, and…
│       ├── lesson-capture/
│       │   └── SKILL.md                          # Turn a correction into a written rule instead of just a memory for this…
│       ├── open-pr/
│       │   └── SKILL.md                          # Take finished work on a branch to an open pull request - check the diff, run…
│       ├── plan-feature/
│       │   └── SKILL.md                          # Turn a rough idea into GitHub issues that are ready to build - settle the…
│       ├── port-module/
│       │   └── SKILL.md                          # Port a module from one language to another (for example JS or Python to…
│       ├── pr-description/
│       │   └── SKILL.md                          # Write a clear pull request title and description from the actual diff — what…
│       ├── release-checklist/
│       │   └── SKILL.md                          # Walk through cutting a release — determine the version bump from commits…
│       ├── repo-tree/
│       │   ├── SKILL.md                          # Generate or refresh a repository's annotated file tree — the map of which…
│       │   └── gen_tree.py                       # Render an annotated file tree of a repository into a docs file.
│       ├── role-review/
│       │   ├── SKILL.md                          # The shared output contract for the role agents (qa, architect, product,…
│       │   └── run_manifest.py                   # Track role-review runs in a target repo's .ai-reviews/ directory.
│       ├── scaffold-python-service/
│       │   ├── template/                         # Scaffold template
│       │   │   ├── src/
│       │   │   │   └── example_service/
│       │   │   │       ├── __init__.py           # TODO: one-line package summary.
│       │   │   │       ├── errors.py             # Custom exception hierarchy, rooted at one base class per the Python rules.
│       │   │   │       ├── logging_config.py     # Called once, from the application entry point only.
│       │   │   │       └── main.py               # Typed FastAPI entrypoint.
│       │   │   ├── tests/
│       │   │   │   └── test_smoke.py             # One real smoke test exercising the entrypoint end to end, per the skill's…
│       │   │   ├── README.md                     # Scaffold template
│       │   │   └── pyproject.toml
│       │   └── SKILL.md                          # Scaffold a new Python backend service or package with the standard project…
│       ├── session-board/
│       │   ├── SKILL.md                          # Create or update the user's session board, one private dashboard of their…
│       │   ├── board.html
│       │   └── collect.py                        # Collect GitHub PRs and issues, deploys and errors into one data.json for the…
│       ├── threat-model/
│       │   └── SKILL.md                          # Produce a threat model for a feature or system using STRIDE over its data…
│       ├── ui-check/
│       │   └── SKILL.md                          # Drive a web app's main flows in a real browser, at phone and desktop widths,…
│       ├── verify-deploy/
│       │   └── SKILL.md                          # Check that a merged change really reached production and works there - find…
│       ├── work-issues/
│       │   └── SKILL.md                          # Take the open GitHub issues labeled `ready` in a repo and work them one at a…
│       ├── write-design-doc/
│       │   └── SKILL.md                          # Produce an HLD/LLD design document — either documenting an existing repo's…
│       └── .ai-managed                           # Marker: directory is written by ai-sync
├── .github/                                      # CI, Pages deploy and release workflows, and the pull request template
│   ├── ISSUE_TEMPLATE/                           # Bug and feature issue forms
│   │   ├── bug.yml
│   │   └── feature.yml
│   ├── workflows/
│   │   ├── alerts.yml                            # Each trading day after the US open: calls POST /internal/alerts/run,…
│   │   ├── android.yml                           # Builds and signs the Android APK with Tauri; attaches it to the release
│   │   ├── ci.yml                                # CI: backend ruff/mypy/pytest + OpenAPI drift, web tsc/lint/vitest/type drift…
│   │   ├── pages.yml                             # Publishes the static web export to GitHub Pages on pushes to main that touch…
│   │   └── release.yml                           # Tags and publishes v<version> with desktop installers on main when the…
│   ├── dependabot.yml                            # Weekly grouped dependency-update PRs for web, desktop, Tauri, backend and…
│   └── pull_request_template.md                  # Why / what / how verified, plus the regenerate-and-document checklist
├── backend/                                      # FastAPI API, background worker, MCP server, safety/valuation maths, Alembic…
│   ├── app/                                      # The FastAPI application package
│   │   ├── ai/                                   # Agent tools, ModelDispatcher wiring and per-user AI settings
│   │   │   ├── __init__.py                       # Package marker
│   │   │   ├── dispatcher.py                     # AI calls through ModelDispatcher (https://github.com/joka-7/ModelDispatcher).
│   │   │   ├── llm_json.py                       # Pull the JSON object out of a model reply that was asked to answer in JSON.
│   │   │   ├── settings_store.py                 # Per-user AI settings in ModelDispatcher's AgentConfig shape, Fernet-encrypted…
│   │   │   └── tools.py                          # Tools the in-app agent can call
│   │   ├── market/                               # Market-data providers (mock, Finnhub, Yahoo) behind one protocol
│   │   │   ├── __init__.py                       # RoutedProvider (primary provider filled in by Yahoo, quotes and news briefly…
│   │   │   ├── bars.py                           # Rolling daily bars up to weeks and months, for sources that only have…
│   │   │   ├── base.py                           # MarketProvider protocol and the Quote/Candle/NewsItem/FxRates shapes every…
│   │   │   ├── finnhub.py                        # Finnhub provider. Free tier covers quote, news, metrics, profile, search.
│   │   │   ├── fx.py                             # Exchange rates: which currency a symbol trades in, and what each currency is…
│   │   │   ├── mock.py                           # Deterministic fake market data so the app runs end-to-end without any API key.
│   │   │   ├── retry.py                          # Retrying GETs for the upstream market-data APIs.
│   │   │   ├── sources.py                        # Which data actually fed a computation, tracked per task rather than on the…
│   │   │   ├── statements.py                     # Annual financial statements in the shape MoatMine uses, and what is derived…
│   │   │   └── yahoo.py                          # Yahoo Finance through yfinance: daily prices back to the 1990s, annual…
│   │   ├── routers/                              # HTTP routes, one module per area
│   │   │   ├── __init__.py                       # Package marker
│   │   │   ├── ai.py                             # /ai: chat with tools, model picker, encrypted AI settings, MCP tokens;…
│   │   │   ├── internal.py                       # Routes for schedulers, not users: start an alert pass (the worker's job) from…
│   │   │   ├── me.py                             # The user's own stored data: export it all, or delete it all.
│   │   │   ├── portfolio.py                      # /accounts, /holdings (safety-checked; paper buys pay from cash), /portfolio…
│   │   │   ├── safety.py                         # /safety: risk profile, stock safety + AI analyzer, buy check, portfolio risk,…
│   │   │   ├── screener.py
│   │   │   ├── stocks.py                         # /stocks: search, quote, candles (X-Data-Source), ratios, research data,…
│   │   │   ├── strategies.py
│   │   │   ├── targets.py                        # /targets CRUD and live PAPI evaluation (real money only); /alerts
│   │   │   ├── watch_lists.py
│   │   │   └── watchlist.py                      # /watchlist CRUD with live quotes and price-alert levels
│   │   ├── safety/                               # Pure safety/risk maths plus the service that feeds it market data
│   │   │   ├── __init__.py                       # Safety features: stock safety score, risk profile, buy checks, portfolio risk…
│   │   │   ├── check.py                          # Safety check for a proposed buy, against the user's own risk rules.
│   │   │   ├── moat.py                           # Moat metrics: is the business durably protected? Pure functions over annual…
│   │   │   ├── profile.py                        # Risk-profile questionnaire and the default rules for each level.
│   │   │   ├── risk.py                           # Portfolio risk maths and stress scenarios
│   │   │   ├── score.py                          # Safety score (0–100) for a single stock.
│   │   │   └── service.py                        # Gathers market data for the pure safety maths, and applies the user's risk…
│   │   ├── __init__.py                           # Package marker
│   │   ├── analytics.py                          # Price-derived ratios computed locally from candles (no provider needed).
│   │   ├── auth.py                               # Current_user: dev mode trusts the bearer as user id; firebase mode verifies…
│   │   ├── backtest.py                           # What a strategy's rules would have done on past prices, next to simply…
│   │   ├── cache.py                              # Tiny in-process TTL cache for expensive, user-independent market computations.
│   │   ├── clock.py                              # The current time, injected so cooling-off waits and holding ages can be…
│   │   ├── config.py                             # Settings from env/.env; refuses unsafe auth setups and never echoes secret…
│   │   ├── crises.py                             # How a stock behaved in bad times.
│   │   ├── crypto.py                             # Fernet encryption for user AI keys, masking, MCP token generation and hashing
│   │   ├── db.py                                 # SQLAlchemy engine/session, get_db, migrate_to_head() and the readiness schema…
│   │   ├── errors.py                             # MoatMine's exception hierarchy: every error the app raises on purpose derives…
│   │   ├── jsontypes.py                          # The one place `Any` is allowed: JSON-shaped dicts.
│   │   ├── log_config.py                         # Logging for the two entry points (API and worker): one dictConfig, JSON in…
│   │   ├── main.py                               # FastAPI app: logging, CORS, request-id middleware, routers, /mcp mount,…
│   │   ├── mcp_server.py                         # MCP server mounted at /mcp so external agents (Claude Desktop/Code, other MCP…
│   │   ├── models.py                             # SQLAlchemy tables: accounts, holdings, watchlist, notes, targets, alerts, AI…
│   │   ├── openapi_spec.py                       # Write the API's OpenAPI schema, the source the web client's types are…
│   │   ├── portfolio.py                          # Portfolio valuation shared by the API, the AI tools, the MCP server and the…
│   │   ├── ratelimit.py                          # Per-user request limits for the routes that spend paid market-data and AI…
│   │   ├── research.py                           # Research helpers shared by the API, AI tools and MCP: valuation, news feed,…
│   │   ├── rotate_keys.py                        # Re-encrypt every stored AI setting with the newest FERNET_KEY (step 2 of a…
│   │   ├── schemas.py                            # Pydantic request/response models for accounts, holdings, watchlist, notes,…
│   │   ├── screener.py                           # Metrics for the stock screener: how a stock has performed, how close it is to…
│   │   ├── seed.py                               # Demo data for local dev: python -m app.seed [user_id] (default user: dev)
│   │   ├── strategies.py                         # Fetching prices for a strategy's past test and shaping its result.
│   │   ├── targets.py                            # PAPI (Profit, Amount, Period, Intent) evaluation against MAMI (min/max)…
│   │   ├── valuation.py                          # Value estimator: classic fair-value models, valuation indicators and quality…
│   │   ├── watch_lists.py                        # Reading the user's watch lists, shared by the lists API and the data export.
│   │   └── worker.py                             # Background worker (Render "Background Worker" service).
│   ├── migrations/                               # Alembic environment and revisions
│   │   ├── versions/                             # One file per schema revision
│   │   │   ├── 0001_baseline_schema.py           # Baseline schema: every table as it stood when Alembic replaced create_all.
│   │   │   ├── 0002_auto_target_loss_limit.py    # Stop mirroring the loss limit into the auto target's profit floor.
│   │   │   ├── 0003_worker_heartbeat_alert_dedupe.py  # Worker heartbeat table, and one unread alert per condition enforced by a…
│   │   │   ├── 0004_mcp_token_email.py           # MCP tokens remember their owner's verified email, so the allow-list can be…
│   │   │   ├── 0005_watch_lists.py               # Named lists the user sorts watched stocks into, and which stocks are on them.
│   │   │   └── 0006_strategies.py                # Strategies: the user's PAPI goals turned into buy and sell rules.
│   │   ├── env.py                                # Alembic environment: runs migrations against the app's own DATABASE_URL.
│   │   └── script.py.mako                        # Template for new Alembic revisions
│   ├── tests/                                    # Pytest suite (SQLite, mock market data, no network)
│   │   ├── vectors/
│   │   │   ├── calc.json
│   │   │   └── server_text.json
│   │   ├── conftest.py                           # Test app on a throwaway SQLite DB (migrated), mock market data,…
│   │   ├── server_text.py                        # The matching rules of web/src/lib/i18n/serverText.ts, so a test can ask…
│   │   ├── test_analytics.py                     # Price-derived ratios with hand-checkable numbers.
│   │   ├── test_api.py                           # End-to-end API: portfolio, stock data, notes, targets, worker alerts, AI…
│   │   ├── test_auth.py                          # Firebase ID token verification, with a locally generated key standing in for…
│   │   ├── test_backtest.py                      # Past test of a strategy's rules: small made-up price series whose results can…
│   │   ├── test_bars.py                          # Daily bars rolled up to weeks and months.
│   │   ├── test_cache.py                         # The TTL cache: expiry, eviction order, lock pruning and per-key single flight…
│   │   ├── test_calc_vectors.py                  # Portfolio and target maths against the vectors shared with the TypeScript…
│   │   ├── test_config.py                        # Settings refuse dev auth on Postgres and incomplete Firebase or Fernet config
│   │   ├── test_crises.py                        # Crisis drawdown/recovery and worst-drawdown maths on hand-built bars
│   │   ├── test_crypto.py                        # Encryption round trips, tampering, masking, MCP token hashing
│   │   ├── test_db.py                            # Migrations match the models; readiness check reports DB and schema state
│   │   ├── test_dispatcher.py                    # The server-wide AI budget: per-user quotas alone don't stop many accounts…
│   │   ├── test_finnhub.py                       # Finnhub provider against canned HTTP responses (no network).
│   │   ├── test_fx.py                            # Exchange rates: the bank's file, conversion, and every place money in two…
│   │   ├── test_hardening.py                     # Response headers, input bounds and what the API publishes about itself.
│   │   ├── test_internal.py                      # The scheduler route that starts an alert pass on hosting without background…
│   │   ├── test_llm_json.py                      # Finding the JSON object in a model reply.
│   │   ├── test_log_config.py                    # Secret redaction, JSON/text formatters, request-id middleware
│   │   ├── test_market_routing.py                # What the router asks Yahoo for, and how it falls back to the primary provider.
│   │   ├── test_mcp_allowlist.py                 # An MCP token only works while its owner's email is on the allow-list.
│   │   ├── test_me.py                            # Export and delete of the signed-in user's own data.
│   │   ├── test_portfolio.py                     # Paper (practice) and real-money accounts are separate books everywhere money…
│   │   ├── test_ratelimit.py
│   │   ├── test_research.py                      # Company/earnings/analyst data, news feed and AI news summary
│   │   ├── test_retry.py                         # Retrying market-API GETs against canned responses (no network, no real…
│   │   ├── test_risk.py                          # Portfolio risk maths at the boundaries, with numbers you can check by hand.
│   │   ├── test_rotate_keys.py                   # FERNET_KEY rotation re-encrypts stored AI settings so the old key can be…
│   │   ├── test_safety.py                        # Safety score, risk profile, buy check, risk maths, stress tests, plans flow
│   │   ├── test_screener.py                      # Screener metrics: hand-checkable numbers, then the endpoint.
│   │   ├── test_server_text.py                   # Every sentence the API sends that a person reads must have a Hebrew…
│   │   ├── test_sources.py                       # Results built from fallback (sample) candles say so, however deep the candles…
│   │   ├── test_statements.py                    # Annual statements → history rows and valuation inputs, with hand-checkable…
│   │   ├── test_strategies.py                    # Saved strategies and their past test: the /strategies routes and the price…
│   │   ├── test_targets.py                       # PAPI evaluation never turns a missing price into a plausible-looking number.
│   │   ├── test_tools.py                         # The agent's tools hold model-supplied arguments to the same bounds as the…
│   │   ├── test_valuation.py                     # Fair-value models and quality scores with hand-checkable numbers
│   │   ├── test_watch_lists.py                   # Named watch lists: the /watch-lists routes and how they follow the watchlist.
│   │   ├── test_worker.py                        # Worker isolates a failing user; failed sector lookups count as Unknown
│   │   └── test_yahoo.py                         # Yahoo provider over a fake yfinance client (no network): mapping, units and…
│   ├── .env.example                              # Every backend setting with safe local defaults (AUTH_MODE=dev, mock market…
│   ├── alembic.ini                               # Alembic CLI config; the database URL comes from app settings
│   ├── pyproject.toml                            # Ruff and mypy (strict) configuration
│   ├── pytest.ini                                # Pytest paths
│   ├── requirements-dev.txt                      # The lockfile plus pytest, ruff and mypy (pinned)
│   ├── requirements.lock                         # Exact pinned versions Render and CI install
│   └── requirements.txt                          # Direct runtime dependencies (ranges); compiled into requirements.lock
├── desktop/                                      # Tauri v2 shell that loads the static-exported web UI and calls the same API
│   ├── src-tauri/                                # Rust side of the Tauri app
│   │   ├── capabilities/
│   │   │   └── default.json                      # Main window permissions: core and opener only
│   │   ├── icons/                                # App icons for each platform
│   │   │   ├── 128x128.png
│   │   │   ├── 128x128@2x.png
│   │   │   ├── 32x32.png
│   │   │   ├── icon.icns
│   │   │   ├── icon.ico
│   │   │   └── icon.png
│   │   ├── src/                                  # Rust entry points
│   │   │   ├── lib.rs                            # Thin shell: opens the static-exported UI; no business logic
│   │   │   ├── main.rs                           # Binary entry point calling lib::run()
│   │   │   └── oauth.rs
│   │   ├── Cargo.lock                            # Pinned Rust dependencies
│   │   ├── Cargo.toml                            # Rust crate for the Tauri shell
│   │   ├── build.rs                              # Tauri-build hook
│   │   └── tauri.conf.json                       # Window, CSP (API + Firebase sign-in hosts) and bundle settings; serves web/out
│   ├── app-icon.png                              # Source image for `npm run icons`
│   ├── package-lock.json                         # Pinned npm dependencies (Tauri CLI)
│   └── package.json                              # Tauri CLI scripts: dev (over the Next dev server) and build (static export →…
├── docs/                                         # Repo map, HLD/LLD design docs and UI screenshots
│   ├── screenshots/                              # Every page and stock tab at 1400px and 390px, on mock data
│   │   ├── README.md                             # Screenshots
│   │   ├── agent-1400.png
│   │   ├── agent-390.png
│   │   ├── dashboard-1400.png
│   │   ├── dashboard-390.png
│   │   ├── dashboard-paper-1400.png
│   │   ├── dashboard-paper-390.png
│   │   ├── plans-1400.png
│   │   ├── plans-390.png
│   │   ├── portfolio-1400.png
│   │   ├── portfolio-390.png
│   │   ├── risk-1400.png
│   │   ├── risk-390.png
│   │   ├── risk-paper-1400.png
│   │   ├── risk-paper-390.png
│   │   ├── risk-profile-1400.png
│   │   ├── risk-profile-390.png
│   │   ├── settings-1400.png
│   │   ├── settings-390.png
│   │   ├── shoot.js                              # Playwright script that takes these screenshots and reports console errors and…
│   │   ├── stock-ai-1400.png
│   │   ├── stock-ai-390.png
│   │   ├── stock-analysts-1400.png
│   │   ├── stock-analysts-390.png
│   │   ├── stock-badtimes-1400.png
│   │   ├── stock-badtimes-390.png
│   │   ├── stock-financials-1400.png
│   │   ├── stock-financials-390.png
│   │   ├── stock-news-1400.png
│   │   ├── stock-news-390.png
│   │   ├── stock-notes-1400.png
│   │   ├── stock-notes-390.png
│   │   ├── stock-overview-1400.png
│   │   ├── stock-overview-390.png
│   │   ├── stock-safety-1400.png
│   │   ├── stock-safety-390.png
│   │   ├── stock-valuation-1400.png
│   │   ├── stock-valuation-390.png
│   │   ├── targets-1400.png
│   │   ├── targets-390.png
│   │   ├── watchlist-1400.png
│   │   └── watchlist-390.png
│   ├── .structure-notes.toml                     # Hand-written notes for this tree, for files that can't describe themselves
│   ├── HLD.md                                    # MoatMine — High-Level Design
│   ├── LLD.md                                    # MoatMine — Low-Level Design
│   ├── LOCAL-FIRST.md                            # Local-first MoatMine: design proposal
│   ├── RUNBOOK.md                                # MoatMine runbook
│   └── STRUCTURE.md                              # Repository structure
├── web/                                          # Next.js UI, static-exported for GitHub Pages and the desktop app
│   ├── e2e/
│   │   └── smoke.spec.ts
│   ├── public/
│   │   └── icons/                                # App icons for the install manifest (192 and 512 px, from desktop/app-icon.png)
│   │       ├── icon-192.png
│   │       └── icon-512.png
│   ├── scripts/
│   │   ├── add-csp.mts                           # Adds a hash-based Content-Security-Policy <meta> to every exported page…
│   │   └── add-csp.test.ts
│   ├── src/                                      # App source
│   │   ├── app/                                  # Routes (App Router): one folder per page
│   │   │   ├── agent/                            # AI agent page (ChatPanel)
│   │   │   │   └── page.tsx
│   │   │   ├── compare/
│   │   │   │   └── page.tsx
│   │   │   ├── learn/
│   │   │   │   ├── page.test.tsx
│   │   │   │   └── page.tsx
│   │   │   ├── markets/
│   │   │   │   └── page.tsx
│   │   │   ├── news/
│   │   │   │   └── page.tsx
│   │   │   ├── plans/                            # Buy plans: status, cooling-off, execute or cancel
│   │   │   │   └── page.tsx
│   │   │   ├── portfolio/                        # Accounts and positions management; real/paper toggle for positions
│   │   │   │   └── page.tsx
│   │   │   ├── risk/                             # Portfolio risk tiles, sectors, correlation and stress tests; real/paper toggle
│   │   │   │   └── page.tsx
│   │   │   ├── risk-profile/                     # Risk questionnaire and editable rules
│   │   │   │   └── page.tsx
│   │   │   ├── settings/                         # AI settings, API connection, MCP tokens
│   │   │   │   └── page.tsx
│   │   │   ├── stock/                            # Stock page: chart and tabs (safety, valuation, bad times, earnings, analysts,…
│   │   │   │   └── page.tsx
│   │   │   ├── strategies/
│   │   │   │   └── page.tsx
│   │   │   ├── targets/                          # PAPI targets with MAMI bounds and live evaluation
│   │   │   │   └── page.tsx
│   │   │   ├── watchlist/                        # Watchlist with price alerts
│   │   │   │   └── page.tsx
│   │   │   ├── welcome/
│   │   │   │   ├── page.test.tsx
│   │   │   │   └── page.tsx
│   │   │   ├── favicon.ico                       # Browser tab icon
│   │   │   ├── globals.css                       # Design tokens and every shared class (cards, grids, tables, buttons,…
│   │   │   ├── layout.tsx                        # Root layout: auth shell, side nav, main area
│   │   │   ├── manifest.ts                       # Web app manifest (name, icons, standalone window) so browsers offer Install…
│   │   │   └── page.tsx                          # Dashboard: totals, value chart, allocation, holdings, targets, news;…
│   │   ├── components/                           # Shared UI components
│   │   │   ├── AiSettingsCard.test.tsx
│   │   │   ├── AiSettingsCard.tsx                # Provider keys, model picker and external agent settings
│   │   │   ├── AlertsBell.tsx                    # Unread alerts popover with mark-all-read
│   │   │   ├── AllocationPie.tsx                 # Donut of holdings and cash weights
│   │   │   ├── AppHeader.tsx                     # Bar above every page: stock search, sample-data label, alerts bell
│   │   │   ├── AreaChart.tsx                     # One line over time, green or red by direction
│   │   │   ├── AuthShell.tsx                     # Firebase sign-in gate (when configured) and the nav's sign-out link
│   │   │   ├── BacktestChart.tsx
│   │   │   ├── BacktestReport.tsx
│   │   │   ├── BadTimesPanel.tsx                 # Crisis drawdowns vs a benchmark and the stock's worst falls
│   │   │   ├── BookToggle.tsx                    # Real money / Paper switch and the paper-mode notice
│   │   │   ├── ChatPanel.test.tsx
│   │   │   ├── ChatPanel.tsx                     # Agent chat: model picker, formatted answers, saved conversation, suggestions
│   │   │   ├── CompareChart.tsx                  # Several stocks on one chart as % change
│   │   │   ├── CurrencyNote.tsx                  # Shows the exchange rates behind the dollar totals
│   │   │   ├── DashboardBlocks.tsx               # Dashboard blocks: summary figures, holdings and targets
│   │   │   ├── DashboardCustomiser.tsx           # Pick which dashboard blocks show, and their order
│   │   │   ├── DecisionCard.tsx                  # Before you decide: points for and against a stock under the user's rules
│   │   │   ├── DeviceDataCard.tsx
│   │   │   ├── DriveSyncCard.test.tsx
│   │   │   ├── DriveSyncCard.tsx
│   │   │   ├── Icon.tsx                          # Inline SVG icons for the menus and the bell
│   │   │   ├── LanguageSwitch.tsx
│   │   │   ├── LearnModuleView.tsx
│   │   │   ├── LocalAlertsRunner.tsx
│   │   │   ├── Markdown.test.tsx
│   │   │   ├── Markdown.tsx                      # AI answers as React elements; never raw HTML
│   │   │   ├── MarketStrip.tsx                   # Today's move of the main markets, through index funds
│   │   │   ├── MoatCard.tsx                      # Moat grade: return on capital, margin stability, growth over the years
│   │   │   ├── MoveDataCard.tsx
│   │   │   ├── Nav.test.tsx
│   │   │   ├── Nav.tsx                           # Side navigation, and the bottom bar with More that replaces it on phones
│   │   │   ├── NewsFeed.tsx                      # News across holdings and watchlist, filterable
│   │   │   ├── PriceChart.tsx                    # Candles/line chart with ranges, SMAs, volume, my cost and a second stock in…
│   │   │   ├── RatiosPanel.test.tsx
│   │   │   ├── RatiosPanel.tsx                   # Provider ratios plus price/risk stats over a chosen lookback
│   │   │   ├── ResearchPanels.tsx                # Company card, earnings, dividends, analysts and news panels
│   │   │   ├── SafetyBits.tsx                    # Grade badge, score ring and safety-check result view
│   │   │   ├── SafetyPanel.tsx                   # Stock safety report, AI analyzer and the buy check / buy plan form
│   │   │   ├── ServerWakeNotice.tsx
│   │   │   ├── SignInForm.test.tsx
│   │   │   ├── SignInForm.tsx                    # Sign-in screen: email/password (create, reset) everywhere, Google in browsers…
│   │   │   ├── StockScreener.test.tsx
│   │   │   ├── StockScreener.tsx
│   │   │   ├── StrategyEditor.test.tsx
│   │   │   ├── StrategyEditor.tsx
│   │   │   ├── StrategyStocks.tsx
│   │   │   ├── SymbolSearch.tsx                  # Stock search with a keyboard-friendly results list
│   │   │   ├── ThemeSwitch.tsx
│   │   │   ├── ValuationPanel.tsx                # Fair-value models with editable assumptions
│   │   │   ├── ValueChart.tsx                    # Holdings value over time for one book
│   │   │   ├── WatchListChoices.tsx
│   │   │   ├── WatchListNameForm.tsx
│   │   │   └── WatchListTabs.tsx
│   │   ├── lib/                                  # API client, formatters and hooks
│   │   │   ├── ai/
│   │   │   │   ├── chatHistory.test.ts
│   │   │   │   ├── chatHistory.ts
│   │   │   │   ├── deviceChat.test.ts
│   │   │   │   ├── deviceChat.ts
│   │   │   │   ├── deviceTools.test.ts
│   │   │   │   └── deviceTools.ts
│   │   │   ├── calc/
│   │   │   │   ├── analytics.ts
│   │   │   │   ├── check.ts
│   │   │   │   ├── currency.ts                   # Which currency a symbol trades in, and dollar conversion
│   │   │   │   ├── portfolio.ts
│   │   │   │   ├── profile.ts
│   │   │   │   ├── pyformat.ts
│   │   │   │   ├── risk.ts
│   │   │   │   ├── round.test.ts
│   │   │   │   ├── round.ts
│   │   │   │   ├── targets.ts
│   │   │   │   ├── types.ts
│   │   │   │   └── vectors.test.ts
│   │   │   ├── data/
│   │   │   │   ├── aiSettings.test.ts
│   │   │   │   ├── aiSettings.ts
│   │   │   │   ├── alerts.test.ts
│   │   │   │   ├── alerts.ts
│   │   │   │   ├── fx.ts                         # Fetches exchange rates when an amount is not in dollars
│   │   │   │   ├── history.test.ts
│   │   │   │   ├── history.ts
│   │   │   │   ├── migrate.test.ts
│   │   │   │   ├── migrate.ts
│   │   │   │   ├── news.test.ts
│   │   │   │   ├── news.ts
│   │   │   │   ├── notes.test.ts
│   │   │   │   ├── notes.ts
│   │   │   │   ├── plans.test.ts
│   │   │   │   ├── plans.ts
│   │   │   │   ├── portfolio.test.ts
│   │   │   │   ├── portfolio.ts
│   │   │   │   ├── risk.test.ts
│   │   │   │   ├── risk.ts
│   │   │   │   ├── riskProfile.test.ts
│   │   │   │   ├── riskProfile.ts
│   │   │   │   ├── safetyCheck.test.ts
│   │   │   │   ├── safetyCheck.ts
│   │   │   │   ├── strategies.test.ts
│   │   │   │   ├── strategies.ts
│   │   │   │   ├── targets.test.ts
│   │   │   │   ├── targets.ts
│   │   │   │   ├── watchLists.test.ts
│   │   │   │   ├── watchLists.ts
│   │   │   │   ├── watchlist.test.ts
│   │   │   │   └── watchlist.ts
│   │   │   ├── i18n/                             # English and Hebrew: LanguageProvider/useI18n, one messages module per area,…
│   │   │   │   ├── messages/
│   │   │   │   │   ├── ai.ts
│   │   │   │   │   ├── common.ts
│   │   │   │   │   ├── dashboard.ts
│   │   │   │   │   ├── learn.ts
│   │   │   │   │   ├── risk.ts
│   │   │   │   │   ├── shell.ts
│   │   │   │   │   ├── stock.ts
│   │   │   │   │   ├── strategy.ts
│   │   │   │   │   └── workspace.ts
│   │   │   │   ├── current.test.ts
│   │   │   │   ├── current.ts
│   │   │   │   ├── index.test.tsx
│   │   │   │   ├── index.tsx
│   │   │   │   ├── messages.test.ts
│   │   │   │   ├── messages.ts
│   │   │   │   ├── serverText.he.json
│   │   │   │   ├── serverText.test.ts
│   │   │   │   ├── serverText.ts
│   │   │   │   ├── translate.test.ts
│   │   │   │   └── translate.ts
│   │   │   ├── learn/
│   │   │   │   ├── modules/
│   │   │   │   │   ├── assets.ts
│   │   │   │   │   ├── company.ts
│   │   │   │   │   ├── investing.ts
│   │   │   │   │   ├── markets.ts
│   │   │   │   │   ├── moatmine.ts
│   │   │   │   │   ├── portfolio.ts
│   │   │   │   │   └── risk.ts
│   │   │   │   ├── index.test.ts
│   │   │   │   ├── index.ts
│   │   │   │   ├── media.ts
│   │   │   │   ├── progress.test.ts
│   │   │   │   ├── progress.ts
│   │   │   │   └── types.ts
│   │   │   ├── screener/
│   │   │   │   ├── custom.test.ts
│   │   │   │   ├── custom.ts
│   │   │   │   ├── filter.test.ts
│   │   │   │   ├── filter.ts
│   │   │   │   ├── load.test.ts
│   │   │   │   ├── load.ts
│   │   │   │   └── universe.ts
│   │   │   ├── store/
│   │   │   │   ├── backend.ts
│   │   │   │   ├── index.ts
│   │   │   │   ├── indexeddb.test.ts
│   │   │   │   ├── indexeddb.ts
│   │   │   │   ├── memory.ts
│   │   │   │   ├── shared.ts
│   │   │   │   ├── store.test.ts
│   │   │   │   ├── store.ts
│   │   │   │   ├── testing.ts
│   │   │   │   ├── types.ts
│   │   │   │   ├── validate.test.ts
│   │   │   │   └── validate.ts
│   │   │   ├── strategy/
│   │   │   │   ├── form.test.ts
│   │   │   │   ├── form.ts
│   │   │   │   ├── suggest.test.ts
│   │   │   │   └── suggest.ts
│   │   │   ├── sync/
│   │   │   │   ├── drive.test.ts
│   │   │   │   ├── drive.ts
│   │   │   │   ├── driveAuth.test.ts
│   │   │   │   ├── driveAuth.ts
│   │   │   │   ├── sync.test.ts
│   │   │   │   └── sync.ts
│   │   │   ├── api-schema.ts                     # Types generated from openapi.json (npm run gen:api); don't edit
│   │   │   ├── api.ts                            # API client (Firebase ID token or dev token), error type, and the response…
│   │   │   ├── chartData.test.ts
│   │   │   ├── chartData.ts
│   │   │   ├── compare.test.ts
│   │   │   ├── compare.ts
│   │   │   ├── dashboardLayout.test.ts
│   │   │   ├── dashboardLayout.ts
│   │   │   ├── dataSource.test.ts                # Which data-source labels count as sample data
│   │   │   ├── dataSource.ts                     # IsSampleData: whether a result's data source is the mock provider or its…
│   │   │   ├── decision.test.ts
│   │   │   ├── decision.ts
│   │   │   ├── firebase.ts                       # Firebase app and Auth from the NEXT_PUBLIC_FIREBASE_* settings; detects the…
│   │   │   ├── format.test.ts
│   │   │   ├── format.ts                         # Money (full and short, $950B), number, percent, date and tone formatters…
│   │   │   ├── googleApp.test.ts
│   │   │   ├── googleApp.ts
│   │   │   ├── localMode.ts
│   │   │   ├── markets.test.ts
│   │   │   ├── markets.ts                        # The indices and currencies of the Markets page, and shekel rates by day
│   │   │   ├── safeUrl.test.ts
│   │   │   ├── safeUrl.ts                        # WebUrl: keeps a provider's link only if it is http(s), so javascript: links…
│   │   │   ├── safetyComponents.test.ts
│   │   │   ├── safetyComponents.ts               # Plain-language line and readable value for each part of the safety score
│   │   │   ├── serverWake.test.tsx
│   │   │   ├── serverWake.ts
│   │   │   ├── theme.test.tsx
│   │   │   ├── theme.tsx
│   │   │   ├── useApi.test.ts
│   │   │   ├── useApi.ts                         # Fetch hook; ignores responses from superseded requests
│   │   │   ├── useBookMode.ts                    # Shared real/paper choice, remembered in localStorage
│   │   │   ├── useDashboardLayout.ts
│   │   │   ├── useIntroSeen.test.ts
│   │   │   ├── useIntroSeen.ts
│   │   │   ├── useLearnProgress.test.ts
│   │   │   ├── useLearnProgress.ts
│   │   │   ├── useLoader.ts
│   │   │   └── useSampleData.ts
│   │   └── copy.test.ts                          # Fails if any UI copy calls an investment safe or its returns guaranteed
│   ├── .env.example                              # API URL and (optional) Firebase web-app settings
│   ├── .gitignore                                # Next.js build output and local env files
│   ├── README.md                                 # How the web app is built, configured and exported for desktop
│   ├── eslint.config.mjs                         # ESLint flat config: Next.js core-web-vitals + typescript rules,…
│   ├── next.config.ts                            # Server build vs static export (with the GitHub Pages base path)
│   ├── openapi.json                              # The API's OpenAPI schema (python -m app.openapi_spec); CI fails if it is stale
│   ├── package-lock.json                         # Pinned npm dependencies
│   ├── package.json                              # Next.js 16 / React 19 app; scripts for dev, build and build:desktop
│   ├── playwright.config.ts
│   ├── tsconfig.json                             # TypeScript config (strict)
│   └── vitest.config.mts                         # Vitest: jsdom, React plugin, the @/ alias; tests are src/**/*.test.ts[x] and…
├── .ai                                           # The ogen-ai submodule: shared AI-assistant rules, agents and skills (don't…
├── .ai-sync-state.json                           # Which generated files ai-sync owns, so a re-run never overwrites a…
├── .gitignore                                    # Virtualenvs, build output, local databases and env files
├── .gitmodules                                   # Points .ai at github.com/joka-7/ogen-ai
├── AGENTS.md                                     # Coding, testing, security and documentation rules for this repo (generated by…
├── CHANGELOG.md                                  # Notable changes per release (Keep a Changelog), from v0.1.0
├── CLAUDE.md                                     # Same rules as AGENTS.md, plus MoatMine's project notes, for Claude Code…
├── CONTRIBUTING.md                               # How to get a change merged: commit style, what to regenerate when, the checks…
├── LICENSE                                       # License text
├── README.md                                     # What MoatMine is, features, how to run, test and deploy it
├── ai-config.local.md                            # MoatMine-specific notes merged into AGENTS.md/CLAUDE.md by ai-sync
├── ai-config.toml                                # Manifest for ai-sync: stack, practices and targets for the generated AI config
└── render.yaml                                   # Render blueprint: one free API web service (migrates at start, /health/ready…
```
<!-- END GENERATED TREE -->
