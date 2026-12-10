import { expect, test, type Page } from "@playwright/test";

// The series section as it stands: Parts 1 to 6 published, each with its date and a link that opens its post; the bonus (ADR-0027) published too, between
// Part 4 and Part 5, on Nov 11, 2026; Part 5 published on Dec 3, 2026 (it was due Nov 16), and Part 6 published on Dec 10, 2026 (it was due Nov 30), which completes the series. The facts are the ones in content/series.json.

const POST_1 = "https://tiarebalbi.com/en/blog/when-to-use-microservices-2026";
const POST_2 = "https://tiarebalbi.com/en/blog/architecture-as-code-describe-govern-remember";
const POST_3 = "https://tiarebalbi.com/en/blog/database-per-service-free-tier-data-ownership";
const POST_4 = "https://tiarebalbi.com/en/blog/saga-pattern-time-not-services";
const POST_BONUS = "https://tiarebalbi.com/en/blog/every-new-requirement-has-a-cost";
const POST_5 = "https://tiarebalbi.com/en/blog/market-open-where-the-work-waits";
const POST_6 = "https://tiarebalbi.com/en/blog/what-held-what-broke-architecting-2026";

async function mockPrice(page: Page): Promise<void> {
  await page.route("**/api/price/BTC-USD", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ symbol: "BTC-USD", price: 65432.1, changePercent: 2.34, time: new Date().toISOString(), source: "coingecko", fetchedAt: new Date().toISOString() }),
    }),
  );
}

for (const viewport of [
  { label: "1440px", width: 1440, height: 1000 },
  { label: "390px", width: 390, height: 844 },
]) {
  test.describe(`The series cards at ${viewport.label}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test.beforeEach(async ({ page }) => {
      await mockPrice(page);
      await page.goto("/");
    });

    // A numbered part's card, found by its label: the bonus sits between Part 4 and Part 5, so a card's place is not its part number.
    const card = (page: Page, part: number) => page.locator(".bp-series-grid > li", { hasText: new RegExp(`Part ${part}(?!\\d)`) });
    const bonus = (page: Page) => page.locator('.bp-series-grid > li:has([data-kind="bonus"])');

    for (const published of [
      { part: 1, date: "Oct 4, 2026", post: POST_1 },
      { part: 2, date: "Oct 11, 2026", post: POST_2 },
    ]) {
      test(`Part ${published.part} is published: the chip, the date, and a See it → link that opens the post`, async ({ page }) => {
        const published_ = card(page, published.part);
        await expect(published_).toContainText(`Part ${published.part}`);
        await expect(published_.locator(".bp-chip")).toHaveText("Published");
        await expect(published_).toContainText(published.date);
        await expect(published_).not.toContainText("Not yet published");

        const link = published_.getByRole("link", { name: "See it →" });
        await expect(link).toHaveCount(1);
        await expect(link).toHaveAttribute("href", published.post);
      });
    }

    test("the Published chips are the design's lime, not grey", async ({ page }) => {
      const colours = await page.evaluate(() => {
        const resolve = (value: string, property: "backgroundColor" | "color"): string => {
          const probe = document.createElement("span");
          probe.style[property] = value;
          document.body.appendChild(probe);
          const resolved = getComputedStyle(probe)[property];
          probe.remove();
          return resolved;
        };
        const lime = resolve("var(--lime-glow)", "backgroundColor");
        const limeForeground = resolve("var(--lime-glow-foreground)", "color");
        return [1, 2, 3].map((part) => {
          const style = getComputedStyle(document.querySelector(`.bp-series-grid > li:nth-child(${part}) .bp-chip`)!);
          return { background: style.backgroundColor, color: style.color, lime, limeForeground };
        });
      });
      for (const chip of colours) {
        expect(chip.background).toBe(chip.lime);
        expect(chip.color).toBe(chip.limeForeground);
      }
    });

    test("Part 3 is published, links its post and shows its publish date", async ({ page }) => {
      const part3 = card(page, 3);
      await expect(part3).toContainText("Part 3");
      await expect(part3.locator(".bp-chip")).toHaveText("Published");
      await expect(part3.getByRole("link")).toHaveAttribute("href", POST_3);
      await expect(part3).not.toContainText("Not yet published");
      await expect(part3).toContainText("Oct 19, 2026");
      await expect(part3).not.toContainText("PUBLISH_DATE_PLACEHOLDER");
      await expect(part3).not.toContainText(/Invalid|NaN/);
    });

    test("Part 4 is published, links its post and shows its publish date", async ({ page }) => {
      const part4 = card(page, 4);
      await expect(part4).toContainText("Part 4");
      await expect(part4.locator(".bp-chip")).toHaveText("Published");
      await expect(part4.getByRole("link")).toHaveAttribute("href", POST_4);
      await expect(part4).not.toContainText("Not yet published");
      await expect(part4).toContainText("Oct 26, 2026");
      await expect(part4).not.toContainText(/Invalid|NaN/);
    });

    test("Part 5 is published, links its post and shows its publish date", async ({ page }) => {
      const part5 = card(page, 5);
      await expect(part5).toContainText("Part 5");
      await expect(part5.locator(".bp-chip")).toHaveText("Published");
      await expect(part5.getByRole("link")).toHaveAttribute("href", POST_5);
      await expect(part5).not.toContainText("Not yet published");
      await expect(part5).toContainText("Dec 3, 2026");
      await expect(part5).toContainText("Queued orders, live prices and a local load test");
      await expect(part5).not.toContainText(/Invalid|NaN/);
    });

    test("Part 5 shows the date it missed, struck through, next to the real one, and does not make the card taller or clip", async ({ page }) => {
      const part5 = card(page, 5);
      const del = part5.locator("del");
      await expect(del).toHaveText("Nov 16, 2026");
      await expect(del.locator("time")).toHaveAttribute("datetime", "2026-11-16");
      await expect(del).toHaveCSS("text-decoration-line", "line-through");
      await expect(part5.locator("[data-missed]")).toContainText("Originally Nov 16, 2026, published Dec 3, 2026");
      const measured = await page.evaluate(() => {
        const cards = [...document.querySelectorAll<HTMLElement>(".bp-series-card")];
        const part5 = cards.find((c) => /Part 5/.test(c.textContent ?? ""))!;
        const group = part5.querySelector<HTMLElement>("[data-missed]")!;
        const link = part5.querySelector<HTMLElement>("a")!;
        const box = part5.getBoundingClientRect();
        return { groupRight: group.getBoundingClientRect().right, groupScroll: group.scrollWidth - group.clientWidth, linkRight: link.getBoundingClientRect().right, cardRight: box.right, height: part5.getBoundingClientRect().height, others: cards.filter((c) => c !== part5).map((c) => c.getBoundingClientRect().height) };
      });
      // Nothing is clipped or pushed out of the card, and the card is the height of its neighbours: the dates wrap before the card grows.
      expect(measured.groupRight).toBeLessThanOrEqual(measured.cardRight);
      expect(measured.linkRight).toBeLessThanOrEqual(measured.cardRight);
      expect(measured.groupScroll).toBeLessThanOrEqual(0);
      expect(new Set([measured.height, ...measured.others]).size).toBe(1);
    });

    test("the heading is 'Six parts and a bonus, one system'", async ({ page }) => {
      await expect(page.getByRole("heading", { level: 2, name: "Six parts and a bonus, one system" })).toBeVisible();
    });

    test("there are seven cards, with the bonus between Part 4 and Part 5", async ({ page }) => {
      const cards = page.locator(".bp-series-grid > li");
      await expect(cards).toHaveCount(7);
      await expect(cards.nth(3)).toContainText("Part 4");
      await expect(cards.nth(4).locator('[data-kind="bonus"]')).toHaveCount(1);
      await expect(cards.nth(5)).toContainText("Part 5");
    });

    test("the bonus is published: a diamond and 'Bonus · Detour' instead of a part number, its publish date, and a See it → link that opens the post", async ({ page }) => {
      const card_ = bonus(page);
      await expect(card_).toContainText("Bonus · Detour");
      await expect(card_.locator("svg[aria-hidden='true']")).toHaveCount(1);
      await expect(card_).not.toContainText(/Part \d/);
      await expect(card_).toContainText("Changing the plan mid-flight");
      await expect(card_).toContainText("Player handles, moderated through a planned change");
      await expect(card_.locator(".bp-chip")).toHaveText("Published");
      await expect(card_).toContainText("Nov 11, 2026");
      await expect(card_).not.toContainText("Planned");
      await expect(card_).not.toContainText("Not yet published");
      await expect(card_).not.toContainText(/Invalid|NaN/);
      const link = card_.getByRole("link", { name: "See it →" });
      await expect(link).toHaveCount(1);
      await expect(link).toHaveAttribute("href", POST_BONUS);
    });

    test("the bonus wears the accent as a dashed border, in a card the same height as its neighbours", async ({ page }) => {
      const measured = await page.evaluate(() => {
        const bonusCard = document.querySelector<HTMLElement>('.bp-series-card[data-kind="bonus"]')!;
        const partCard = document.querySelector<HTMLElement>('.bp-series-card[data-kind="part"]')!;
        const probe = document.createElement("span");
        probe.style.color = "var(--ember)";
        document.body.appendChild(probe);
        const ember = getComputedStyle(probe).color;
        probe.remove();
        const style = getComputedStyle(bonusCard);
        return { borderStyle: style.borderTopStyle, borderColor: style.borderTopColor, ember, partBorderStyle: getComputedStyle(partCard).borderTopStyle, bonusHeight: bonusCard.getBoundingClientRect().height, partHeight: partCard.getBoundingClientRect().height };
      });
      expect(measured.borderStyle).toBe("dashed");
      expect(measured.borderColor).toBe(measured.ember);
      expect(measured.partBorderStyle).toBe("solid");
      expect(measured.bonusHeight).toBe(measured.partHeight);
    });

    test("Part 6 is published, links its post, shows its publish date and the date it missed struck through, and says the series is complete", async ({ page }) => {
      const part6 = card(page, 6);
      await expect(part6.locator(".bp-chip")).toHaveText("Published");
      await expect(part6.getByRole("link")).toHaveAttribute("href", POST_6);
      await expect(part6).toContainText("Dec 10, 2026");
      await expect(part6.locator("del")).toHaveText("Nov 30, 2026");
      await expect(part6.locator("del")).toHaveCSS("text-decoration-line", "line-through");
      await expect(part6.locator("[data-missed]")).toContainText("Originally Nov 30, 2026, published Dec 10, 2026");
      await expect(part6).not.toContainText("Planned");
      await expect(page.locator("#series")).toContainText("The series is complete, and Bullpen keeps running.");
    });

    test("a published card shows no planned date", async ({ page }) => {
      for (const part of [1, 2, 3, 4, 5, 6]) await expect(card(page, part).locator("time[data-planned]")).toHaveCount(0);
      await expect(bonus(page).locator("time")).toHaveCount(0);
    });

    test("the six posts and the bonus's post are the only links out of the series cards, in series order", async ({ page }) => {
      const hrefs = await page.locator(".bp-series-grid a").evaluateAll((anchors) => anchors.map((a) => a.getAttribute("href")));
      expect(hrefs).toEqual([POST_1, POST_2, POST_3, POST_4, POST_BONUS, POST_5, POST_6]);
    });
  });
}
