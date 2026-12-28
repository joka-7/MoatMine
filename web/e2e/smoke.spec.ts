import { expect, test, type Locator, type Page } from "@playwright/test";

// The dev token is the user id the backend trusts in AUTH_MODE=dev; a fresh one per test is a fresh account.
test.beforeEach(async ({ page }, info) => {
  const user = `e2e-${info.workerIndex}-${Date.now()}`;
  await page.addInitScript((token) => {
    window.localStorage.setItem("moatmine.token", token);
    window.localStorage.setItem("moatmine.lang", "en");
  }, user);
});

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

test("a first visit opens the welcome tour once, and finishing it lands on the dashboard", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/welcome\/?$/);
  await expect(page.getByText("Step 1 of 6")).toBeVisible();

  for (let step = 2; step <= 6; step++) {
    await button(page, "Next").click();
    await expect(page.getByText(`Step ${step} of 6`)).toBeVisible();
  }
  await page.getByRole("link", { name: "Go to dashboard" }).click();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();

  await page.goto("/");
  await expect(page).not.toHaveURL(/welcome/);
});

test("the dashboard reads the signed-in user's data from the API with the dev token", async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem("moatmine.intro", "seen"));
  await page.goto("/");
  // a brand-new user has no saved risk profile; only an authenticated API answer can say so
  await expect(page.getByText("Set your risk profile first.")).toBeVisible();
  await expect(page.getByText(/Can't reach the API/)).toHaveCount(0);
});

test("a Learn module opens its details and examples and can be marked complete", async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem("moatmine.intro", "seen"));
  await page.goto("/learn/");
  await expect(page.getByText("0 of 7 modules complete")).toBeVisible();

  await page.getByRole("link", { name: "Start" }).first().click();
  await expect(page.getByRole("heading", { name: "What investing is" })).toBeVisible();

  const example = page.getByText(/Emergency fund: you keep three to six months/);
  await expect(example).toBeHidden();
  await page.getByText("Examples (3)").first().click();
  await expect(example).toBeVisible();

  const detail = page.getByText(/Risk is not only losing money/);
  await expect(detail).toBeHidden();
  await page.getByText("More details").first().click();
  await expect(detail).toBeVisible();

  await page.getByText(/^Watch or listen \(\d+\)$/).first().click();
  const outside = page.getByRole("link", { name: "5 Questions To Ask Before Investing" });
  await expect(outside).toBeVisible();
  await expect(outside).toHaveAttribute("target", "_blank");

  await button(page, "Mark module as complete").click();
  await page.getByRole("link", { name: "All modules" }).click();
  await expect(page.getByText("1 of 7 modules complete")).toBeVisible();
});

test("the daylight view can be chosen in Settings and is remembered after a reload", async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem("moatmine.intro", "seen"));
  await page.goto("/settings/");
  const html = page.locator("html");
  await expect(html).toHaveAttribute("data-theme", "dark");

  await button(page, "Light").click();
  await expect(html).toHaveAttribute("data-theme", "light");
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg).not.toBe("rgb(12, 14, 17)");

  await page.reload();
  await expect(html).toHaveAttribute("data-theme", "light");
});

test("a stock page labels mock market data as sample data", async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem("moatmine.intro", "seen"));
  await page.goto("/stock/?s=AAPL");
  await expect(page.getByText(/sample data/i).first()).toBeVisible();
});

test("the watchlist screener loads a country's numbers, filters them and adds a stock", async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem("moatmine.intro", "seen"));
  await page.goto("/watchlist/");
  await page.locator("summary", { hasText: "Country" }).click();
  await page.getByLabel("Israel").check();
  await page.locator("summary", { hasText: "Show the full list" }).click();
  await expect(page.getByRole("table", { name: "Companies in the search list" }).getByRole("row")).toHaveCount(9); // the header and the 8 Israeli companies
  await button(page, "Load the numbers for 8 companies").click();
  await expect(page.getByRole("button", { name: "Stop" })).toHaveCount(0, { timeout: 15_000 }); // the run finishes by itself

  await expect(page.getByText("These numbers are sample data, not real prices.")).toBeVisible();
  const table = page.getByRole("list", { name: "Screener results" });
  await expect(table.getByRole("link", { name: "TEVA" })).toBeVisible();

  await page.getByLabel("Value: max P/E").fill("0.5"); // nothing has a P/E that low
  await expect(page.getByText("Nothing matches. Loosen a filter.")).toBeVisible();
  await page.getByLabel("Value: max P/E").fill("");

  await table.getByRole("listitem").filter({ hasText: "TEVA" }).getByRole("button", { name: "Add" }).click();
  await expect(page.getByText("Added 1 to your watchlist.")).toBeVisible();
  await expect(page.getByRole("list", { name: "Screener results" }).getByRole("listitem").filter({ hasText: /TEVA/ }).getByText("Watching")).toBeVisible();
});

const skipIntro = (page: Page) => page.addInitScript(() => window.localStorage.setItem("moatmine.intro", "seen"));

/** Pick a symbol in the search box inside `scope`: Enter takes what was typed. */
async function pickSymbol(scope: Locator, symbol: string) {
  await scope.getByRole("combobox").fill(symbol);
  await scope.getByRole("combobox").press("Enter");
}

test("a position and the account's cash can be corrected in place, and removing asks first", async ({ page }) => {
  await skipIntro(page);
  await page.goto("/portfolio/");
  await page.getByPlaceholder("e.g. IBKR").fill("Main");
  await page.getByLabel("Cash", { exact: true }).fill("1000");
  await button(page, "Add account").click();

  await page.getByRole("button", { name: "Edit cash: Main" }).click();
  await page.getByRole("spinbutton", { name: "Cash" }).first().fill("2500");
  await button(page, "Save").click();
  await expect(page.getByRole("button", { name: "Edit cash: Main" })).toContainText("$2,500.00");

  const form = page.locator("form").filter({ has: page.getByLabel("Opened") });
  await form.getByLabel("Account").selectOption({ label: "Main" });
  await pickSymbol(form.locator(".search"), "AAPL");
  await form.getByLabel("Quantity").fill("10");
  await form.getByLabel("Avg cost").fill("100");
  await form.getByRole("button").click();

  const row = page.getByRole("row").filter({ has: page.getByRole("link", { name: "AAPL" }) });
  await row.getByRole("button", { name: "Edit" }).click();
  await page.getByRole("form", { name: "Edit AAPL" }).getByLabel("Quantity").fill("7");
  await button(page, "Save").click();
  await expect(row.getByRole("cell", { name: "7", exact: true })).toBeVisible();

  page.once("dialog", (d) => void d.dismiss());
  await row.getByRole("button", { name: "Remove" }).click();
  await expect(row).toBeVisible();
  page.once("dialog", (d) => void d.accept());
  await row.getByRole("button", { name: "Remove" }).click();
  await expect(row).toHaveCount(0);
});

test("a Tel Aviv position shows its price in shekels and is totalled in dollars", async ({ page }) => {
  await skipIntro(page);
  await page.goto("/portfolio/");
  await page.getByPlaceholder("e.g. IBKR").fill("Bank");
  await page.getByLabel("Currency").selectOption("ILS");
  await page.getByLabel("Cash", { exact: true }).fill("1000");
  await button(page, "Add account").click();
  await expect(page.getByRole("button", { name: "Edit cash: Bank" })).toContainText("₪1,000.00");

  const form = page.locator("form").filter({ has: page.getByLabel("Opened") });
  await form.getByLabel("Account").selectOption({ label: "Bank" });
  await pickSymbol(form.locator(".search"), "TEVA.TA");
  await form.getByLabel("Quantity").fill("10");
  await form.getByLabel("Avg cost (ILS)").fill("50");
  await form.getByRole("button").click();

  const row = page.getByRole("row").filter({ has: page.getByRole("link", { name: "TEVA.TA" }) });
  await expect(row).toContainText("₪50.00");
  await expect(row).toContainText("$");
  await expect(page.getByRole("note").filter({ hasText: "sample rates" })).toContainText("$0.27");
});

test("watching a stock puts it in the news page, and its alerts can be changed", async ({ page }) => {
  await skipIntro(page);
  await page.goto("/watchlist/");
  const add = page.locator("form").filter({ has: button(page, "Add") });
  await pickSymbol(add.locator(".search"), "TSLA");
  await add.getByRole("button", { name: "Add" }).click();
  await page.getByRole("row").filter({ hasText: "TSLA" }).getByRole("button", { name: "Edit" }).click();
  await page.getByRole("form", { name: "Alerts for TSLA" }).getByLabel("Alert below").fill("99");
  await button(page, "Save").click();
  await expect(page.getByRole("cell", { name: "99", exact: true })).toBeVisible();

  await page.goto("/news/");
  await expect(page.getByText("TSLA: earnings preview (sample)")).toBeVisible();
  await page.getByRole("searchbox", { name: "Search headlines…" }).fill("no such headline");
  await expect(page.getByText("No headline matches.")).toBeVisible();
});

test("the markets page charts an exchange rate and an index", async ({ page }) => {
  await skipIntro(page);
  await page.goto("/markets/");
  const dollar = page.getByRole("button", { name: /US dollar/ });
  await expect(dollar).toContainText("₪");
  await expect(dollar).toHaveAttribute("aria-pressed", "true");
  const chart = page.getByRole("region", { name: "Chart" });
  await expect(chart.locator("canvas").first()).toBeVisible();
  await page.getByRole("button", { name: /Tel Aviv 35/ }).click();
  await chart.getByRole("button", { name: "5Y" }).click();
  await expect(chart).toContainText("Tel Aviv 35");
  await expect(chart).toContainText("sample data");
});

test("the compare page puts stocks side by side and keeps them in the address", async ({ page }) => {
  await skipIntro(page);
  await page.goto("/compare/?s=AAPL");
  await pickSymbol(page.locator("main .search"), "MSFT");
  await expect(page).toHaveURL(/s=AAPL%2CMSFT/);
  await expect(page.getByRole("columnheader", { name: /MSFT/ })).toBeVisible();
  await expect(page.locator("td.best").first()).toBeVisible();
  await page.getByRole("button", { name: "Remove AAPL" }).click();
  await expect(page.getByRole("columnheader", { name: /AAPL/ })).toHaveCount(0);
});

test("a dashboard block hidden by the user stays hidden after a reload", async ({ page }) => {
  await skipIntro(page);
  await page.goto("/");
  const market = page.getByRole("region", { name: "The market today" });
  await expect(market).toBeVisible();
  await button(page, "Customise").click();
  await page.getByRole("checkbox", { name: "The market today" }).uncheck();
  await button(page, "Done").click();
  await expect(market).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Holdings", exact: true })).toBeVisible();
  await expect(market).toHaveCount(0);
});

test("the AI chat formats the answer, keeps it after a reload and can start over", async ({ page }) => {
  await skipIntro(page);
  await page.route("**/ai/models", (r) => r.fulfill({ json: [{ id: "auto", label: "Auto", available: true }] }));
  await page.route("**/ai/chat", (r) => r.fulfill({ json: { model: "fake", content: "**Risk** is high\n\n- one\n- two", tools_used: ["get_quote"] } }));
  await page.goto("/agent/?q=Is%20it%20risky%3F");
  const box = page.getByRole("textbox", { name: "Message" });
  await expect(box).toHaveValue("Is it risky?"); // a link fills the box; only the user sends
  await box.press("Enter");
  await expect(page.locator(".msg.assistant strong")).toHaveText("Risk");
  await expect(page.locator(".msg.assistant li")).toHaveCount(2);

  await page.goto("/agent/");
  await expect(page.locator(".msg.assistant strong")).toHaveText("Risk");
  await button(page, "New conversation").click();
  await expect(page.locator(".msg")).toHaveCount(0);
});

test("watched stocks can be sorted into lists the user names", async ({ page }) => {
  await skipIntro(page);
  page.on("dialog", (d) => void d.accept());
  await page.goto("/stock/?s=NVDA");
  await button(page, "Lists").click();
  await page.getByLabel("List name").fill("Chips");
  await button(page, "New list with NVDA").click();
  await expect(page.getByLabel("Chips")).toBeChecked();

  await page.goto("/watchlist/");
  const rows = page.locator("table.stack tbody tr");
  await button(page, "Chips (1)").click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("NVDA");

  const add = page.locator(".card", { hasText: "Watch a stock" });
  await pickSymbol(add, "AMD");
  await add.getByRole("button", { name: "Add", exact: true }).click();
  await expect(button(page, "Chips (2)")).toBeVisible();

  await rows.filter({ hasText: "AMD" }).getByRole("button", { name: "Take off list" }).click();
  await expect(rows).toHaveCount(1);
  await button(page, "Rename list").click();
  await page.getByLabel("List name").fill("Semis");
  await button(page, "Save").click();
  await expect(button(page, "Semis (1)")).toBeVisible();

  await button(page, "Delete list").click();
  await expect(page.getByRole("button", { name: /^Semis/ })).toHaveCount(0);
  await expect(rows.filter({ hasText: "AMD" })).toHaveCount(1); // still watched
  await expect(rows.filter({ hasText: "NVDA" })).toHaveCount(1);
});

test("an algorithm built from goals and a watch list is tested on the past, saved and reopened", async ({ page }) => {
  await skipIntro(page);
  await page.goto("/stock/?s=NVDA");
  await button(page, "Lists").click();
  await page.getByLabel("List name").fill("Chips");
  await button(page, "New list with NVDA").click();
  await expect(page.getByLabel("Chips")).toBeChecked();

  await page.goto("/strategies/");
  await button(page, "New algorithm").click();
  await page.getByLabel(/^Loss you can take/).fill("20");
  await expect(page.getByLabel(/^Stop-loss at/)).toHaveValue("20");
  await button(page, "+ Chips (1)").click();
  await page.locator(".card.scr").getByRole("combobox").first().waitFor();
  await button(page, "Test on the past").click();

  const report = page.getByRole("region", { name: "What would have happened" });
  await expect(report.getByText(/these prices are made up/)).toBeVisible();
  await expect(report.getByText(/Your goal of .* was reached in \d+ of \d+ twelve-month periods/)).toBeVisible();
  await expect(report.getByText(/companies that are known today/)).toBeVisible();

  await page.getByLabel("Name", { exact: true }).fill("Chips for a year");
  await button(page, "Save algorithm").click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await expect(report).toBeVisible(); // saving keeps the result on screen

  await page.reload();
  await button(page, "Open").click();
  await expect(page.getByLabel(/^Stop-loss at/)).toHaveValue("20");
  await expect(button(page, "Remove NVDA")).toBeVisible();
});
