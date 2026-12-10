import { expect, test, type Page } from "@playwright/test";
import { expectedOpening } from "./builtParts.js";

// /architecture: six tabs, one moment scrubber shared by all of them, a deep
// link per tab (/architecture#services), and no sample text from the design.

const TABS = [
  { id: "overview", name: "Overview" },
  { id: "services", name: "Services" },
  { id: "flows", name: "Flows" },
  { id: "data", name: "Data" },
  { id: "decisions", name: "Decisions" },
  { id: "rules", name: "Rules" },
] as const;

// What each tab's panel opens with at Part 1, from the repo's own records.
const OPENING: Record<(typeof TABS)[number]["id"], string> = {
  overview: "Why distribute at all",
  services: "Three services run today",
  flows: "Follow a price request",
  data: "Data ownership arrives in Part 3",
  decisions: "Written down, then built",
  rules: "Checked, not hoped for",
};

// Checked against the rendered page (markup and text). Next also serializes every
// ADR into a script payload for the client, and ADR-0008 really does list a
// rejected provider under Alternatives, so scripts are left out of this list...
const SAMPLE_TEXT = ["214 players", "NVDA", "Buy 10", "Alpaca", "Stripe", "Massive", "Order #", "IEX", "Rust on AWS Lambda"];

// ...while the design's own two sample strings must be absent everywhere, payload included.
const STRICT_SAMPLE_TEXT = ["214 players", "NVDA"];

const withoutScripts = (html: string): string => html.replace(/<script[\s\S]*?<\/script>/g, "");

const priceMock = {
  symbol: "BTC-USD",
  price: 65432.1,
  changePercent: 2.34,
  time: new Date().toISOString(),
  source: "coingecko",
  fetchedAt: new Date().toISOString(),
};

const tab = (page: Page, name: string) => page.getByRole("tab", { name });
const panel = (page: Page) => page.getByRole("tabpanel");
const scrubber = (page: Page) => page.getByRole("group", { name: "Series part" });
const toPart = (page: Page, n: number) => scrubber(page).getByRole("button", { name: `PART ${n}` }).click();

// The page opens on the latest built part (see the opening-part tests below). Every other test picks
// its part explicitly, so none of them depends on which one that is.
async function atPart(page: Page, n: number): Promise<void> {
  await toPart(page, n);
  await expect(scrubber(page).getByRole("button", { name: `PART ${n}` })).toHaveAttribute("aria-current", "step");
}

async function open(page: Page, id: (typeof TABS)[number]["id"], part = 1): Promise<void> {
  await page.goto(`/architecture#${id}`);
  await expect(tab(page, TABS.find((t) => t.id === id)!.name)).toHaveAttribute("aria-selected", "true");
  await atPart(page, part);
}

for (const viewport of [
  { label: "1440px", width: 1440, height: 1000 },
  { label: "390px", width: 390, height: 844 },
]) {
  test.describe(`Architecture page at ${viewport.label}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    for (const t of TABS) {
      test(`${t.name} renders, and /architecture#${t.id} deep-links to it`, async ({ page }) => {
        await page.goto(`/architecture#${t.id}`);
        await expect(tab(page, t.name)).toHaveAttribute("aria-selected", "true");
        await atPart(page, 1);
        await expect(panel(page)).toContainText(OPENING[t.id]);
      });
    }

    test("opens on the timeline's current moment: the bonus when that is the built bonus, otherwise the latest built part", async ({ page }) => {
      const opening = expectedOpening();
      await page.goto("/architecture");
      if (opening.bonus) {
        await expect(scrubber(page).getByRole("button", { name: /BONUS/ })).toHaveAttribute("aria-current", "step");
        await expect(scrubber(page).getByRole("button", { name: `PART ${opening.part}` })).not.toHaveAttribute("aria-current", "step");
        await expect(panel(page)).toContainText("What changed in the bonus");
      } else {
        await expect(scrubber(page).getByRole("button", { name: `PART ${opening.part}` })).toHaveAttribute("aria-current", "step");
        await expect(panel(page)).toContainText(`Overview · Part ${opening.part}`);
      }
    });

    test("a tab deep link picks the tab and leaves the part on the latest built one", async ({ page }) => {
      // The bonus lives on the Overview, so a link to another tab opens on the part the bonus follows (or the latest built part).
      const opening = expectedOpening();
      await page.goto("/architecture#rules");
      await expect(tab(page, "Rules")).toHaveAttribute("aria-selected", "true");
      await expect(scrubber(page).getByRole("button", { name: `PART ${opening.part}` })).toHaveAttribute("aria-current", "step");
      await expect(panel(page)).toContainText(`Rules · Part ${opening.part}`);
    });

    test("a part the reader picks stays picked when they switch tabs", async ({ page }) => {
      await page.goto("/architecture");
      await atPart(page, 1);
      await tab(page, "Services").click();
      await expect(tab(page, "Services")).toHaveAttribute("aria-selected", "true");
      await expect(scrubber(page).getByRole("button", { name: "PART 1" })).toHaveAttribute("aria-current", "step");
      await tab(page, "Rules").click();
      await expect(panel(page)).toContainText("Rules · Part 1");
    });

    test("clicking a tab opens it and puts it in the URL", async ({ page }) => {
      await page.goto("/architecture");
      await expect(tab(page, "Overview")).toHaveAttribute("aria-selected", "true");
      await atPart(page, 1);

      for (const t of TABS.slice(1)) {
        await tab(page, t.name).click();
        await expect(page).toHaveURL(new RegExp(`/architecture#${t.id}$`));
        await expect(tab(page, t.name)).toHaveAttribute("aria-selected", "true");
        await expect(panel(page)).toContainText(OPENING[t.id]);
      }
    });

    test("no tab scrolls the page sideways", async ({ page }) => {
      for (const t of TABS) {
        await page.goto(`/architecture#${t.id}`);
        await expect(tab(page, t.name)).toHaveAttribute("aria-selected", "true");
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, `#${t.id} overflows by ${overflow}px`).toBeLessThanOrEqual(0);
      }
    });

    test("the Data tab shows the empty state at Part 1 and Part 2, never invented data", async ({ page }) => {
      await open(page, "data", 1);
      await expect(panel(page).getByText("Not reached at Part 1")).toBeVisible();
      await expect(panel(page).getByRole("heading", { name: "Data ownership arrives in Part 3" })).toBeVisible();
      await expect(panel(page).getByRole("button", { name: "Jump to Part 3" })).toBeVisible();

      await toPart(page, 2);
      await expect(panel(page).getByText("Not reached at Part 2")).toBeVisible();
      await expect(panel(page).getByRole("heading", { name: "Data ownership arrives in Part 3" })).toBeVisible();
    });

    test("the scrubber changes every tab", async ({ page }) => {
      await open(page, "overview", 1);
      await expect(panel(page)).toContainText("Overview · Part 1");

      // Overview
      await toPart(page, 6);
      await expect(panel(page)).toContainText("Overview · Part 6");
      await expect(panel(page).getByText("Built", { exact: true }).first()).toBeVisible();
      await expect(panel(page).getByText("Planned", { exact: true })).toHaveCount(0);

      // Services: Part 6 built no service the built system lacks (the Order Saga and the Market Open Queue were not built, ADR-0017 and ADR-0028)
      await tab(page, "Services").click();
      await expect(panel(page).getByRole("heading", { name: "Planned for Part 6" })).toHaveCount(0);
      await expect(panel(page).getByRole("heading", { name: "Order Saga" })).toHaveCount(0);

      // Flows: Part 6 is published, so the request is not marked as a prediction
      await tab(page, "Flows").click();
      await expect(panel(page).getByText("Preview · planned")).toHaveCount(0);

      // Data: reached from Part 3
      await toPart(page, 3);
      await tab(page, "Data").click();
      await expect(panel(page).getByRole("heading", { name: "One owner per schema" })).toBeVisible();

      // Decisions: Part 3's ADR is in the list now
      await tab(page, "Decisions").click();
      await expect(panel(page).locator(".bp-decisions-row", { hasText: "ADR-0008" })).toHaveCount(1);

      // Rules: every rule is in force
      await tab(page, "Rules").click();
      await expect(panel(page)).toContainText("Rules · Part 3");
      await expect(panel(page).getByText(/Arrives in Part/)).toHaveCount(0);

      // And back to Part 1, where each of those is different again.
      await toPart(page, 1);
      await expect(panel(page)).toContainText("Rules · Part 1");
      await expect(panel(page).getByText(/Arrives in Part 2/).first()).toBeVisible();
      await tab(page, "Decisions").click();
      await expect(panel(page).locator(".bp-decisions-row", { hasText: "ADR-0008" })).toHaveCount(0);
      await expect(panel(page).locator(".bp-decisions-row", { hasText: "ADR-0009" })).toHaveCount(0);
      await tab(page, "Services").click();
      await expect(panel(page).getByRole("heading", { name: "Planned for Part 6" })).toHaveCount(0);
    });


    test("Jump to Part 3 moves the scrubber and the Data tab shows the database and each schema with its owner", async ({ page }) => {
      await open(page, "data", 1);
      await panel(page).getByRole("button", { name: "Jump to Part 3" }).click();

      await expect(scrubber(page).getByRole("button", { name: "PART 3" })).toHaveAttribute("aria-current", "step");
      await expect(panel(page).getByRole("heading", { name: "One owner per schema" })).toBeVisible();
      for (const name of ["Bullpen Database", "trading schema", "market_data schema", "market_data.prices_v1"]) {
        await expect(panel(page).getByRole("heading", { name })).toBeVisible();
      }
      await expect(panel(page).getByRole("heading", { name: "Prices Database" })).toHaveCount(0);
      await expect(panel(page).getByText("Not reached")).toHaveCount(0);
    });
  });
}

test.describe("Architecture page, desktop", () => {
  test.use({ viewport: { width: 1440, height: 1000 } });

  test("Services: no rule is checked at Part 1, and Part 2 shows the snapshot's real results", async ({ page }) => {
    await open(page, "services", 1);
    await expect(panel(page).getByText("No rule is checked against it at Part 1.")).toHaveCount(3);

    await toPart(page, 2);
    await expect(panel(page).getByText("No rule is checked against it at Part")).toHaveCount(0);
    await expect(panel(page).getByText("Components depend only on what they may").first()).toBeVisible();
    await expect(panel(page).getByText("The API key is read in one place")).toHaveCount(1);
    // Each rule carries a result from the snapshot, never a blank or invented pass.
    await expect(panel(page).locator(".bp-ap-rules .bp-chip").first()).toContainText(/pass|fail|no result/);
    await expect(panel(page).getByText("Estimate arrives in Part 5", { exact: true })).toHaveCount(3);
  });

  test("Services: only what exists at Part 1 and 2, with what each owns and its interfaces", async ({ page }) => {
    await open(page, "services", 1);
    for (const name of ["Bullpen Landing", "Bullpen Trading App", "Price Snapshot Service"]) {
      await expect(panel(page).getByRole("heading", { name })).toBeVisible();
    }
    const route = panel(page).locator("article", { has: page.getByRole("heading", { name: "Price Snapshot Service" }) });
    await expect(route).toContainText("The code in apps/web/app/api/price");
    await expect(route).toContainText("The only code that reads");
    await expect(route).toContainText("CoinGecko");
    await expect(route).toContainText("Serverless");
  });

  test("Services: 'See it in the overview' opens the Overview with that service selected", async ({ page }) => {
    await page.goto("/architecture#services");
    await panel(page).getByRole("button", { name: "See it in the overview" }).first().click();

    await expect(tab(page, "Overview")).toHaveAttribute("aria-selected", "true");
    const details = panel(page).getByRole("complementary", { name: "Details" });
    await expect(details).toContainText("Bullpen Landing");
    await expect(details).toContainText("ADR-0003");
  });

  test("Flows: one real price request, player to trading app to price route to CoinGecko, cached 300 s", async ({ page }) => {
    await open(page, "flows", 2);

    const lanes = panel(page).locator(".bp-ap-seq__lane");
    await expect(lanes).toHaveText([/Player/, /Bullpen Trading App/, /Price Snapshot Service/, /CoinGecko/]);
    const steps = panel(page).getByRole("list", { name: "Steps" }).getByRole("listitem");
    await expect(steps).toHaveCount(4);
    await expect(steps.nth(2)).toContainText("Cached for 300 seconds");
    await expect(panel(page).getByText("Preview · planned")).toHaveCount(0);

    // Part 1 runs the same route with the same cache, and says so too.
    await atPart(page, 1);
    await expect(steps.nth(2)).toContainText("Cached for 300 seconds");
    await expect(steps.nth(1)).not.toContainText("Cached");
  });

  test("Flows: playback steps forward and back", async ({ page }) => {
    await page.goto("/architecture#flows");
    const playback = panel(page).getByRole("group", { name: "Playback" });
    await expect(playback).toContainText("STEP 1 OF 5");

    await playback.getByRole("button", { name: "Next step" }).click();
    await expect(playback).toContainText("STEP 2 OF 5");
    await expect(panel(page).getByRole("button", { name: /Queue and reserve/ })).toHaveAttribute("aria-current", "step");

    await playback.getByRole("button", { name: "Previous step" }).click();
    await expect(playback).toContainText("STEP 1 OF 5");
  });

  test("Rules: every rule with the snapshot's result, and the commit it ran for", async ({ page }) => {
    await open(page, "rules", 2);

    await expect(panel(page)).toContainText(/Snapshot for Part \d, commit [0-9a-f]{7}/);
    await expect(panel(page).locator(".bp-rule-card")).toHaveCount(9);
    const row = panel(page).locator("tr", { hasText: "UI HAS NO DEPENDENCY ON Landing, Trading App" });
    await expect(row).toContainText(/pass|fail/);
    await expect(row).not.toContainText("Arrives in Part");
    await expect(panel(page).getByRole("cell", { name: "check:arch", exact: true })).toBeVisible();
    await expect(panel(page).getByRole("cell", { name: "calm validate (part-02)" })).toBeVisible();
  });

  test("Decisions: an ADR opens in the modal, and closing it leaves you on the Decisions tab", async ({ page }) => {
    await page.goto("/architecture#decisions");
    await panel(page).locator(".bp-decisions-row", { hasText: "ADR-0002" }).click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("ADR-0002", { exact: true })).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/\/architecture#decisions$/);
    await expect(tab(page, "Decisions")).toHaveAttribute("aria-selected", "true");
  });

  test("an ADR link in the Overview's side panel opens that decision in the Decisions tab", async ({ page }) => {
    await page.goto("/architecture#overview");
    await atPart(page, 4);
    await page.getByRole("button", { name: "Bullpen Trading App, App" }).click();
    await panel(page).getByRole("complementary", { name: "Details" }).getByRole("link", { name: /ADR-0001/ }).click();

    await expect(tab(page, "Decisions")).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.getByRole("dialog").getByText("ADR-0001", { exact: true })).toBeVisible();
  });

  test("the arrow keys move between tabs", async ({ page }) => {
    await page.goto("/architecture");
    await expect(tab(page, "Overview")).toHaveAttribute("aria-selected", "true");
    await tab(page, "Overview").focus();

    await page.keyboard.press("ArrowRight");
    await expect(tab(page, "Services")).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("ArrowLeft");
    await expect(tab(page, "Overview")).toHaveAttribute("aria-selected", "true");
  });

  test("the scrubber's arrow keys and Play move through the parts", async ({ page }) => {
    await open(page, "services", 1);
    await scrubber(page).getByRole("button", { name: "PART 1" }).focus();

    await page.keyboard.press("ArrowRight");
    await expect(scrubber(page).getByRole("button", { name: "PART 2" })).toHaveAttribute("aria-current", "step");

    await page.getByRole("button", { name: "Play the series" }).click();
    await expect(page.getByRole("button", { name: "Pause the series" })).toBeVisible();
    await expect(scrubber(page).getByRole("button", { name: "PART 3" })).toHaveAttribute("aria-current", "step", { timeout: 6000 });
    await page.getByRole("button", { name: "Pause the series" }).click();
    await expect(page.getByRole("button", { name: "Play the series" })).toBeVisible();
  });

  test("the nav marks Architecture as the current page and links back to the home sections", async ({ page }) => {
    await page.goto("/architecture");
    const nav = page.getByRole("navigation", { name: "Page sections" });
    await expect(nav.getByRole("link", { name: "Architecture" })).toHaveAttribute("aria-current", "page");
    await expect(nav.getByRole("link", { name: "Decisions" })).toHaveAttribute("href", "/#decisions");
  });

  test("the home page's Architecture section links to the page", async ({ page }) => {
    await page.route("**/api/price/BTC-USD", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(priceMock) }));
    await page.goto("/");
    await page.locator("#architecture").getByRole("link", { name: "Open the full architecture page" }).click();
    await expect(page).toHaveURL(/\/architecture$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("The system, part by part");
  });
});

test.describe("Architecture page, metadata and content", () => {
  test("has its own title, description and canonical, and exactly one h1", async ({ request, page }) => {
    const res = await request.get("/architecture", { headers: { Host: "bullpen.tiarebalbi.com" } });
    expect(res.status()).toBe(200);
    const html = await res.text();
    expect(html).toContain("<title>Bullpen architecture: services, flows, decisions and rules</title>");
    expect(html).toContain('<link rel="canonical" href="https://bullpen.tiarebalbi.com/architecture"');
    expect(html).toMatch(/<meta name="description" content="How Bullpen is built, part by part/);

    await page.goto("/architecture");
    await expect(page.locator("h1")).toHaveCount(1);
  });

  test("every tab has an h2, and every h3 sits under one", async ({ page }) => {
    await page.goto("/architecture#overview");
    await atPart(page, expectedOpening().part);
    for (const t of TABS) {
      await page.goto(`/architecture#${t.id}`);
      await expect(tab(page, t.name)).toHaveAttribute("aria-selected", "true");
      await expect(panel(page).locator("h2")).toHaveCount(1);
      const outline = await page.evaluate(() => [...document.querySelectorAll("h1,h2,h3,h4")].map((h) => h.tagName));
      const firstH3 = outline.indexOf("H3");
      if (firstH3 !== -1) expect(outline.slice(0, firstH3)).toContain("H2");
    }
  });

  test("no sample text from the design appears on any tab, at the first part or the last", async ({ page, request }) => {
    const initial = await (await request.get("/architecture")).text();
    for (const sample of STRICT_SAMPLE_TEXT) expect(initial, `"${sample}" in the page HTML`).not.toContain(sample);
    for (const sample of SAMPLE_TEXT) expect(withoutScripts(initial), `"${sample}" in the page markup`).not.toContain(sample);

    await page.goto("/architecture#overview");
    for (const part of [1, 6]) {
      await toPart(page, part);
      for (const t of TABS) {
        await tab(page, t.name).click();
        await expect(tab(page, t.name)).toHaveAttribute("aria-selected", "true");
        const text = await page.locator("body").innerText();
        const html = await page.content();
        for (const sample of STRICT_SAMPLE_TEXT) expect(html, `"${sample}" in the HTML of #${t.id} at Part ${part}`).not.toContain(sample);
        for (const sample of SAMPLE_TEXT) {
          expect(text, `"${sample}" on #${t.id} at Part ${part}`).not.toContain(sample);
          expect(withoutScripts(html), `"${sample}" in the markup of #${t.id} at Part ${part}`).not.toContain(sample);
        }
      }
    }
  });

  test("copy is first person singular and names no one outside the byline", async ({ page }) => {
    await page.goto("/architecture#services");
    const text = await page.locator("main").innerText();
    expect(text).not.toMatch(/\bwe\b/i);
    expect(text).not.toMatch(/\bour\b/i);
    expect(text).not.toContain("Tiarê Balbi");
    expect(text).not.toContain("Tiare Balbi");
  });
});

// The bonus (ADR-0027): a diamond node on a short branch between Part 4 and Part 5, and a panel that says what changed in it.
const bonusNode = (page: Page) => scrubber(page).getByRole("button", { name: /BONUS/ });

for (const viewport of [
  { label: "1440px", width: 1440, height: 1000 },
  { label: "390px", width: 390, height: 844 },
]) {
  test.describe(`The bonus on the architecture page at ${viewport.label}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test("the scrubber has a BONUS node labelled 'Change request', built, after Part 4 and before Part 5, and still six part stops", async ({ page }) => {
      await page.goto("/architecture");
      await expect(bonusNode(page)).toHaveCount(1);
      await expect(bonusNode(page)).toContainText("BONUS · BUILT");
      await expect(bonusNode(page)).toContainText("Change request");
      await expect(bonusNode(page)).toHaveAttribute("data-status", "built");
      await expect(scrubber(page).locator(".bp-ap-scrub__stop")).toHaveCount(6);
      const order = await scrubber(page).getByRole("button").evaluateAll((buttons) => buttons.map((b) => (b.textContent ?? "").slice(0, 12)));
      expect(order.findIndex((t) => t.startsWith("BONUS"))).toBe(order.findIndex((t) => t.startsWith("PART 4")) + 1);
      expect(order.findIndex((t) => t.startsWith("PART 5"))).toBe(order.findIndex((t) => t.startsWith("BONUS")) + 1);
    });

    test("selecting it shows 'What changed in the bonus' and a Change request with Why now, In scope and Out of scope from ADR-0027", async ({ page }) => {
      await page.goto("/architecture#overview");
      await bonusNode(page).click();
      await expect(bonusNode(page)).toHaveAttribute("aria-current", "step");
      await expect(bonusNode(page)).toHaveAttribute("data-state", "current");
      await expect(scrubber(page).getByRole("button", { name: "PART 4" })).not.toHaveAttribute("aria-current", "step");
      await expect(panel(page)).toContainText("Overview · The bonus");
      await expect(panel(page)).toContainText("What changed in the bonus");
      const request = panel(page).getByRole("group", { name: "Change request" });
      for (const heading of ["Why now", "In scope", "Out of scope"]) await expect(request.getByRole("heading", { name: heading })).toBeVisible();
      await expect(request).toContainText("Part 4 left handles out on purpose");
      await expect(request).toContainText("Avatars, display names, profile pages");
      await expect(request.getByRole("link", { name: "ADR-0027" })).toHaveAttribute("href", /#adr-0027/);
    });

    test("the bonus's picture has the gateway, the handles schema and its published view, which Part 4's does not", async ({ page }) => {
      await page.goto("/architecture#overview");
      await bonusNode(page).click();
      const text = await panel(page).innerText();
      for (const name of ["Vercel AI Gateway", "handles schema", "handles.approved_v1"]) expect(text).toContain(name);
      await atPart(page, 4);
      for (const name of ["Vercel AI Gateway", "handles schema"]) expect(await panel(page).innerText()).not.toContain(name);
    });

    test("another tab says it follows the numbered parts and offers the way back, and a part pick leaves the bonus", async ({ page }) => {
      await page.goto("/architecture#overview");
      await bonusNode(page).click();
      await tab(page, "Services").click();
      await expect(panel(page).getByRole("status")).toContainText("The bonus is a detour between Part 4 and Part 5");
      await atPart(page, 5);
      await expect(bonusNode(page)).toHaveAttribute("data-state", "past");
      await expect(panel(page).getByRole("status")).toHaveCount(0);
    });

    test("it can be reached and picked from the keyboard, in order: Part 4, the bonus, Part 5", async ({ page }) => {
      await page.goto("/architecture#overview");
      await atPart(page, 4);
      await scrubber(page).getByRole("button", { name: "PART 4" }).focus();
      await page.keyboard.press("Tab");
      await expect(bonusNode(page)).toBeFocused();
      await expect(bonusNode(page)).toHaveCSS("outline-style", "solid");
      await page.keyboard.press("Enter");
      await expect(bonusNode(page)).toHaveAttribute("aria-current", "step");
      await page.keyboard.press("ArrowRight");
      await expect(scrubber(page).getByRole("button", { name: "PART 5" })).toHaveAttribute("aria-current", "step");
      await page.keyboard.press("ArrowLeft");
      await expect(bonusNode(page)).toHaveAttribute("aria-current", "step");
    });

    test("opened on the current moment, the bonus is selected with its highlight, its panel and its overview", async ({ page }) => {
      test.skip(!expectedOpening().bonus, "the timeline's current moment is not the bonus");
      await page.goto("/architecture");
      await expect(bonusNode(page)).toHaveAttribute("aria-current", "step");
      await expect(scrubber(page).getByRole("button", { name: "PART 4" })).toHaveAttribute("data-state", "past");
      await expect(page.getByTestId("legend-new")).toContainText("New in this part");
      await expect(page.locator('[role="button"][data-new="true"]').first()).toBeVisible();
      await expect(panel(page)).toContainText("What changed in the bonus");
      await expect(page.getByRole("heading", { level: 2 }).filter({ hasText: "Changing the plan mid-flight" })).toBeVisible();
    });

    test("Play stops on the bonus between Part 4 and Part 5, for the same interval as a part", async ({ page }) => {
      await page.clock.install();
      await page.goto("/architecture#overview");
      await atPart(page, 3);
      // `install` leaves the fake clock running with real time, so a slow runner would add steps of its own: pause it, and only runFor moves it.
      await page.clock.pauseAt(new Date(Date.now() + 1000));
      await page.getByRole("button", { name: "Play the series" }).click();
      await page.clock.runFor(2400);
      await expect(scrubber(page).getByRole("button", { name: "PART 4" })).toHaveAttribute("aria-current", "step");
      await page.clock.runFor(2400);
      await expect(bonusNode(page)).toHaveAttribute("aria-current", "step");
      await page.clock.runFor(2300);
      await expect(bonusNode(page)).toHaveAttribute("aria-current", "step");
      await page.clock.runFor(100);
      await expect(scrubber(page).getByRole("button", { name: "PART 5" })).toHaveAttribute("aria-current", "step");
    });

    test("the bonus's branch shows as reached, in the main line's accent, once the bonus is selected or past", async ({ page }) => {
      await page.goto("/architecture#overview");
      await atPart(page, 4);
      const stub = page.locator(".bp-ap-scrub__bonus .bp-ap-scrub__stub");
      const colour = (el: Element) => getComputedStyle(el).borderLeftColor;
      const fill = await page.locator(".bp-ap-scrub__fill").evaluate((el) => getComputedStyle(el).backgroundColor);
      const before = await stub.evaluate(colour);
      expect(before).not.toBe(fill);
      await bonusNode(page).click();
      await expect(bonusNode(page)).toHaveAttribute("data-reached", "true");
      await expect.poll(() => stub.evaluate(colour)).toBe(fill);
      await atPart(page, 5);
      await expect.poll(() => stub.evaluate(colour)).toBe(fill);
      await atPart(page, 3);
      await expect(bonusNode(page)).not.toHaveAttribute("data-reached");
    });

    test("with reduced motion the line's fill does not animate", async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/architecture#overview");
      await bonusNode(page).click();
      const duration = await page.locator(".bp-ap-scrub__fill").evaluate((el) => getComputedStyle(el).transitionDuration);
      expect(duration).toMatch(/^0s(, 0s)*$/);
    });
  });
}
