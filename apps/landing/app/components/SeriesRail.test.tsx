import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { parseSeries } from "../../lib/series.js";
import { SeriesRail } from "./SeriesRail.js";

const parts = [{ kind: "part" as const, part: 1, title: "Why distribute at all", status: "planned" as const, url: "", date: null, introduced: "One deployable" }];
const real = parseSeries(readFileSync(join(import.meta.dirname, "..", "..", "..", "..", "content", "series.json"), "utf8"));

describe("SeriesRail", () => {
  const markup = renderToStaticMarkup(<SeriesRail parts={parts} />);
  const text = markup.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

  it("says each part changes the architecture for a reason you can see, with a new data owner and no split database", () => {
    expect(text).toContain("a new service, a new data owner, an event where there used to be a call");
    expect(text).not.toMatch(/split database/i);
  });
});

describe("SeriesRail with the real series", () => {
  const markup = renderToStaticMarkup(<SeriesRail parts={real} />);
  const text = markup.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  const cards = markup.split("<li>").slice(1);

  it("is headed 'Six parts and a bonus, one system'", () => {
    expect(markup).toContain(">Six parts and a bonus, one system</h2>");
    expect(text).not.toContain("Six parts, one system");
  });

  it("has seven cards, with the bonus between Part 4 and Part 5", () => {
    expect(cards).toHaveLength(7);
    const labels = cards.map((card) => (card.includes('data-kind="bonus"') ? "bonus" : /Part (\d)/.exec(card)?.[1]));
    expect(labels).toEqual(["1", "2", "3", "4", "bonus", "5", "6"]);
  });

  it("shows the bonus as published on Nov 11, 2026 with a link, Part 5 as published on Dec 3, 2026 (Nov 16, 2026 struck through) with a link, and Part 6 as published on Dec 10, 2026 (Nov 30, 2026 struck through) with a link", () => {
    expect(cards[4]).toContain("Bonus · Detour");
    expect(cards[4]).toContain("Published");
    expect(cards[4]).toContain("Nov 11, 2026");
    expect(cards[4]).toContain('href="https://tiarebalbi.com/en/blog/every-new-requirement-has-a-cost"');
    expect(cards[4]).not.toContain("Next");
    expect(cards[4]).not.toContain("Planned");
    expect(cards[5]).toContain("Published");
    expect(cards[5]).toContain("Dec 3, 2026");
    expect(cards[5]).toMatch(/<del style="[^"]*line-through[^"]*"><time dateTime="2026-11-16">Nov 16, 2026<\/time><\/del>/);
    expect(cards[5]).toContain('href="https://tiarebalbi.com/en/blog/market-open-where-the-work-waits"');
    expect(cards[5]).not.toContain("Next");
    expect(cards[5]).not.toContain("Planned");
    expect(cards[6]).toContain("Published");
    expect(cards[6]).toContain("Dec 10, 2026");
    expect(cards[6]).toMatch(/<del style="[^"]*line-through[^"]*"><time dateTime="2026-11-30">Nov 30, 2026<\/time><\/del>/);
    expect(cards[6]).toContain('href="https://tiarebalbi.com/en/blog/what-held-what-broke-architecting-2026"');
    expect(cards[6]).not.toContain("Next");
    expect(cards[6]).not.toContain("Planned");
  });

  it("says the series is complete and Bullpen keeps running, once every card is published", () => {
    expect(text).toContain("The series is complete, and Bullpen keeps running.");
  });

  it("says nothing of completion while a part is still planned", () => {
    const incomplete = renderToStaticMarkup(<SeriesRail parts={[{ kind: "part", part: 1, title: "A", status: "published", url: "https://x.test/a", date: "2026-10-04", introduced: "B" }, { kind: "part", part: 2, title: "C", status: "planned", url: "", date: null, introduced: "D" }]} />);
    expect(incomplete).not.toContain("series is complete");
  });

  it("shows a published date only for a published card, and no planned date on one", () => {
    for (const card of cards) {
      expect(card).toContain("Published");
      expect(card).not.toContain("Planned");
    }
    expect(text).toContain("Oct 26, 2026");
    expect(text.match(/Nov \d+, 2026/g)).toEqual(["Nov 11, 2026", "Nov 16, 2026", "Nov 30, 2026"]);
  });
});
