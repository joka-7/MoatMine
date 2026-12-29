# Changelog

Notable changes per release. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/);
versions follow [Semantic Versioning](https://semver.org/). The web app, the desktop app and the
API share one version.

## [Unreleased]

### Security
- The API limits the length of every text it accepts to what the database can hold, refuses ticker symbols with unexpected characters, sends `nosniff`, frame, referrer, no-store and HSTS headers, and no longer serves its interactive docs in production. AI answers are formatted without ever running HTML from the model.
- The GitHub Pages site now has a Content-Security-Policy (the desktop app already had one): only the site's own scripts and the exact inline scripts of each page run, plus Google's sign-in helpers. News links and note links that aren't `http`/`https` are no longer made clickable, so a `javascript:` link from a data provider can't run.
- Updated Next.js to 16.5.3 (fixes the advisories reported for 16.3.8; the static export doesn't run the affected server features, but the server build does), and on the API certifi, pyasn1 and opentelemetry-api, which had published advisories. Dependabot now opens weekly grouped update PRs for the web app, desktop app, Tauri, API and GitHub Actions.

### Added
- **Lists in the watchlist**: sort watched stocks into lists you name, from the watchlist, a stock's page or the screener. A stock can be on several lists and keeps one note and one set of alerts; deleting a list keeps its stocks watched. Lists also work, sync and move with data kept on the device.
- **Algorithms by PAPI**: say what you aim for (profit and the loss you can take, amount, period, intent), choose stocks from a watch list or the screener, and get buying and selling rules you can change and save. A test on up to 10 years of past prices compares them with holding the S&P 500 and counts how many twelve-month periods reached the goal. It is information about the past: nothing is bought or sold, and dividends and taxes are left out. Algorithms also work, sync and move with data kept on the device.
- **News page** with every headline about the stocks you hold or watch, a search box, a stock filter and "Ask AI about it". With data kept on the device, the feed follows the stocks on the device.
- **Markets page**: the dollar, euro and pound against the shekel, and the main indices (Tel Aviv 35 and 125, S&P 500, Nasdaq, Dow Jones, US small caps) with a chart for each. Rates are the European Central Bank's and go back 90 days; indices need `YAHOO_ENABLED`.
- **Compare page**: up to four stocks on one chart and in one table, with the better figure of each row highlighted.
- **Before you decide** on each stock's page: points for and against, held up against your own rules and your current position. Facts, not a recommendation.
- The dashboard shows how the main markets did today, and **Customise** hides blocks and changes their order.
- The price chart shows the bar under the pointer, your average cost as a line, and another stock overlaid in percent.
- Positions, cash, price alerts and watchlist notes can be edited in place. Removing a position or a watched stock asks first.
- AI answers are formatted (lists, tables, headings), can be copied, and the conversation is kept in the browser until you start a new one or sign out. News, stock and compare pages open the chat with a suggested question, which you send yourself.

### Changed
- AI keys are added in one short form: choose a provider, open its site, paste. Every saved key has its own line, in the order they are tried, and a provider can have several. Saved keys and models stay as they are.
- While the server wakes from sleep the app says so and keeps asking for the data, so pages fill in by themselves instead of staying empty.
- AI chat uses current models: Claude Sonnet 5.6, GPT-6 Luna, Gemini 3.5 Flash-Lite and gpt-oss-120b (Groq). When a provider shuts down a saved model, the chat asks it what is available and continues on the closest one, without moving to a premium model you did not choose, and the model list in Settings comes from the provider once a key is entered.
- Stock search, the alerts bell and a "Sample data" label are at the top of every page; "/" jumps to the search and the arrow keys choose a result.
- Portfolio and watchlist show what you have first and the forms below. On phones their tables, and the dashboard's, become cards, and AI replaces Risk in the bottom bar (Risk is under More).
- Prices refresh by themselves while a page is open and when you return to it. The API shares quotes for 30 seconds and news for 10 minutes to stay within the data plan's limits; this also applies to the price a paper trade fills at.
- Totals, weights, risk rules, targets, the value chart and paper trades convert Tel Aviv stocks and accounts in other currencies to US dollars, at the European Central Bank's daily rates. Prices and costs stay in the stock's own currency, and the page shows the rate used. Profit leaves out changes in the exchange rate. When a rate is missing, the totals show an error instead of a wrong sum. An account's currency (USD, ILS, EUR or GBP) is chosen when adding it.
- Market data beyond Finnhub's free plan now comes from Yahoo Finance (`yfinance`, free, no key, personal use only) instead of FMP, and `FMP_API_KEY` is no longer read. The blueprint sets `YAHOO_ENABLED=true`. Yahoo gives daily, weekly and monthly chart prices back to the 1990s when Finnhub's plan has no candles, about four years of annual statements, so the Moat grade, Piotroski, Altman and valuation work beyond the few sample companies FMP's free plan allowed, and company descriptions, dividends, splits and analyst price targets.
- On phones, a bar at the bottom of the screen with Dashboard, Portfolio, Watchlist, Risk and **More** replaces the menu that used to wrap into three rows above the page. More opens the other pages, the risk profile, Settings and sign-out.
- Each ratio on a stock's Ratios panel and each line of "How the score is built" has a one-line explanation in plain words (for example what Altman Z, Piotroski or Sortino measure). Market caps read as `$950B` instead of `$950,000,000,000`, and the score table shows the company size, shares and multiples in the same readable form.

### Added
- Tel Aviv listings (for example `TEVA.TA`) in search, quotes, charts, the company page and the portfolio, through Yahoo, with prices converted from agorot to shekels, and their annual statements.

### Changed
- The watchlist screener has a new layout. It is three numbered steps (where to look, what to look for, load and compare); the sector, industry and country boxes and the filters line up in even columns grouped as value and risk, performance, and place in the yearly range; and results are cards with the company name, price and key numbers instead of a 13-column table, with a sort menu and direction button. It reads on a phone too.

### Fixed
- When Yahoo drops a connection the server tries again, so charts and the screener show real prices instead of sample ones. When Yahoo refuses a company summary, the server asks again and no longer keeps the empty answer for an hour; Tel Aviv dividends and price targets are then left out rather than shown in agorot as if they were shekels.
- The AI chat opens in browsers where `scrollIntoView` returns a promise.
- The desktop app can reach the AI providers when AI runs on the device.
- The watchlist screener no longer looks stuck. On a real data plan a full run costs hundreds of upstream calls, and the data source slows or refuses them; the app used to wait for the whole list with no sign of life. Now it asks for six companies at a time, shows rows as they arrive, has a **Stop** button, cuts a single slow company off after 20 seconds, keeps ratios for 6 hours, reports which companies were turned away because the data source was busy (with a retry button), gives up cleanly after three failed requests in a row, and warns before a run of more than 30 companies. `GET /screener/metrics` now returns an `error` of `rate_limited`, `timeout` or `no_data` per company.

### Added
- The screener's search list can be extended: add any company by name or symbol (its sector, industry and country are read from the company profile, "Unknown" where the data source has none), up to 100, kept in the browser; remove them again. "Show the full list" shows every company being searched with its sector, industry and country.

## [0.5.0] - 2026-11-14

### Security
- **Action needed before deploying:** set `ALLOWED_EMAILS` (comma-separated) in Render. In firebase mode the API now only lets in accounts with a verified email on that list (403 otherwise) and refuses to start without it; `ALLOW_ANY_USER=true` is the explicit opt-out. MCP tokens remember their owner's email (migration 0004) and stop working when it leaves the list; tokens made before this must be recreated.

### Changed
- Settings now says plainly, under the AI settings and only when data is kept on the device, that AI keys saved there are stored unencrypted in the browser's storage (the server stores them encrypted), with the advice to use keys that have a spending limit.
- Charts and the numbers built on them use real daily, weekly and monthly prices from FMP when Finnhub's plan has no candles and `FMP_API_KEY` is set. Intraday ranges still show sample data.

### Fixed
- Hebrew no longer shows English for the sentences the API sends. Safety flags, grades and notes, check results, crisis names and descriptions, stress scenarios, valuation notes, alerts, plan and error messages are translated in the app (`web/src/lib/i18n/serverText.he.json`; a sentence nobody translated still shows in English). The AI safety analysis and news summary now answer in the chosen language (`language=he` on `/stocks/{symbol}/safety/analyze` and `/stocks/{symbol}/news/summary`). A backend test fails if the API starts sending a sentence with no Hebrew entry. Real news headlines, company descriptions and the AI provider names stay as the providers write them.

### Added
- Watchlist → "Find stocks to watch": a screener over a curated list of 128 large and well-known companies (not the whole market, with Israeli and other foreign ADRs). Choose sector, industry and country, load the numbers, then narrow by value (P/E), risk (volatility, worst fall), performance over 1/3/6/12 months, momentum (12-1 months, above the 200-day average) and distance from the 52-week high or low, sort by any column, and add stocks to the watchlist one by one, selected, or all shown. New API route `GET /screener/metrics` returns up to 30 stocks' numbers per request from one candle fetch each (sends only ticker symbols). The sector, industry and country labels in the list were written by hand and are worth a check.
- Settings → "Sync with Google Drive (optional)" on the website: backs up the on-device data to one file in the user's hidden Drive app folder and merges it into other devices that sync (later edit wins per record; a deletion reaches the others; AI keys are never included). It needs a Google sign-in, the Google Drive API enabled in the project, and is not available in the desktop and Android apps yet. The logic is tested against a fake Drive; it has not been run against a real Google account.
- "Move my data from the server to this device" in Settings: shows what the server holds, offers a backup file, copies real-money accounts, positions, plans, watchlist, notes, targets, alerts and the risk profile onto the device, reads every record back, and only then offers to delete the server copy. Practice (paper) accounts are not copied and are deleted with the rest. New API routes `GET /me/data` and `DELETE /me/data`; AI settings and MCP tokens are not touched.
- With the on-device switch on, the dashboard's value-over-time chart works again: it values the holdings kept on the device from daily prices fetched by symbol. It was hidden before. A failure to fetch prices now shows an error instead of an empty chart.
- With the on-device switch on, AI keys are saved on the device and the AI chat runs in the app: it calls your AI provider straight from the browser, and its 21 tools read your portfolio, risk rules, targets, watchlist and notes from the device. The server only serves market data for the symbols looked up; it no longer sees your keys or your questions. Write tools still act only on a symbol you named. Needs `modeldispatcher-browser-agent` 0.7 (tool calling).
- With the on-device switch on, the app checks for alerts itself (the server worker cannot see data kept on the device): when it opens, then every 15 minutes while it stays open. It covers watchlist price thresholds, target breaches, position and sector limits, and the loss limit (skipped on sample prices). Nothing is checked while the app is closed; local notifications are a later step. The value-history and target-message maths are ported to TypeScript and checked against the Python on shared vectors.
- With the on-device switch on, buy plans are kept and run on the device: the check, the written reason and cooling-off rules, the re-check at execution and the thesis note are the same as on the server. Only the real-money book is available there.
- With the on-device switch on, the Risk page (portfolio risk and stress test) is computed in the app from the book on the device and daily prices and crisis history fetched by symbol. The risk maths (alignment, beta, correlation, VaR, drawdown, stress scenarios) is ported to TypeScript and checked against the Python on shared vectors.
- With the on-device switch on, your risk profile and rules are saved on the device too, and adding a position runs the safety check in the app (the stock's own score still comes from the API by symbol). The check and the profile's level rules are ported to TypeScript and checked against the Python on shared vectors. If the check cannot run, the position is still saved and the page says why.
- Targets (PAPI/MAMI) can also be kept on the device: with the Settings switch on they are saved there and evaluated in the app against the on-device portfolio, using a year of daily prices fetched by symbol. Volatility is computed in the app (checked against the Python on shared vectors) and is shown as unknown when only sample prices exist.
- The on-device switch in Settings now also keeps real-money accounts and positions on the device: the dashboard and Portfolio page value them from the device's records plus live quotes by symbol. Paper accounts, the value chart and the add-position safety check stay server-only for now.
- Portfolio valuation and target (PAPI/MAMI) evaluation ported to TypeScript (`web/src/lib/calc/`), checked against the Python on shared test vectors (`backend/tests/vectors/calc.json`). Not used by any screen yet; groundwork for keeping the whole portfolio on the device.
- Settings → "Keep my data on this device": an opt-in switch that stores the watchlist and stock notes in this browser or app instead of on the server, with export and import of one JSON file. Off by default; the other screens still use the server.
- On-device portfolio store (`web/src/lib/store/`): typed collections over IndexedDB, validated JSON export/import and merge rules. Not wired to any screen yet; the first step of keeping the portfolio on the user's device (see `docs/LOCAL-FIRST.md`).
- Google sign-in in the desktop and Android apps, through the system browser, once a Google OAuth client is configured (see the README). Until then the apps keep offering email and password only.

## [0.4.0] - 2026-10-21

### Added
- A light (daylight) view: Light, Dark or Match device in Settings and on the sign-in screen. Dark stays the default.
- Learn lessons link to short outside videos and podcasts (English, and Hebrew where one exists). They open in a new tab on the author's own site.

### Changed
- When sign-ups are closed, trying to create an account (or sign in with Google as a new user) says so instead of showing an error code.

## [0.3.0] - 2026-10-19

### Added
- A welcome tour for first-time users: six steps on what MoatMine does, shown once and replayable
  from Settings.
- Learn pages: seven beginner finance modules in English and Hebrew, from what investing is to how
  MoatMine checks risk. Every lesson has expandable more details and three worked examples, and a
  module can be marked complete.
- End-to-end smoke tests (Playwright) in CI, run against the real API and the static export.

## [0.2.0] - 2026-10-11

### Added
- The web UI deploys to GitHub Pages; Vercel is no longer needed.
- "Install app" from Chrome and Edge, and Add to Home Screen on phones.
- Automatic releases: a new version on `main` publishes desktop installers and an Android APK.
- Hebrew: a language switch in Settings and on the sign-in screen. Hebrew lays the app out right to
  left, and the AI agent answers in Hebrew. Texts the server writes (safety-check reasons, alerts)
  are still in English.

### Changed
- Free hosting: the API runs as one free Render web service (it migrates on start), the database is
  on Neon, and a GitHub workflow starts the alert pass each trading day after the US open instead of a paid background worker.
- Sign-in moved from Clerk to Firebase Authentication (email and password, plus Google in
  browsers), like the other apps. Existing Clerk accounts don't carry over: users sign up again.

## [0.1.0] - 2026-10-08

The first tagged release: the version the first desktop builds are cut from.

### Added
- Safety score with A–F area grades, red flags and an AI analyzer; a risk-profile questionnaire
  with editable rules; a safety check on every buy, with buy plans, written reasons and
  cooling-off.
- Portfolio risk (volatility, beta, VaR, concentration, correlation, rule breaches) and stress
  tests through past crises and market falls.
- Paper (practice) accounts as a separate book from real money, with a toggle on the dashboard,
  Portfolio and Risk pages.
- PAPI targets with MAMI bounds; worker alerts for targets, watch prices, concentration and the
  loss limit (a fall from the 1-year high).
- Valuation (eight models), bad-times history, ratios, earnings, analysts, dividends and news.
- A tool-using AI agent through ModelDispatcher, and the same read tools over MCP.
- Clerk sign-in for the web and the desktop export (desktop sign-in not yet tried against a
  live Clerk instance), per-user rate limits, a server-wide daily AI budget, and `FERNET_KEY`
  rotation.
- Alembic migrations, CI (lint, types, tests, both web builds, `cargo check`, drift checks for
  the repo map and the generated API types), and the README, HLD, LLD, RUNBOOK and CONTRIBUTING
  docs.

### Security
- The web app runs on Next.js 16.3.8 (PostCSS, cache-poisoning and SSRF advisories in earlier
  versions).
- The external-agent URL must resolve to a public address; agent write tools act only on a
  symbol the user named; the desktop's production CSP has no `'unsafe-inline'` scripts.

[0.4.0]: https://github.com/joka-7/MoatMine/releases/tag/v0.4.0
[0.3.0]: https://github.com/joka-7/MoatMine/releases/tag/v0.3.0
[0.2.0]: https://github.com/joka-7/MoatMine/releases/tag/v0.2.0
[0.1.0]: https://github.com/joka-7/MoatMine/releases/tag/v0.1.0
