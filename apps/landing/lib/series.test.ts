import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { INTRODUCED_MAX_LENGTH, PUBLISH_DATE_PLACEHOLDER, TITLE_MAX_LENGTH, formatPlannedDate, formatPublishDate, isBonus, isPart, isSeriesComplete, nameOf, parseSeries, partsOf } from "./series.js";

const repoRoot = join(import.meta.dirname, "..", "..", "..");

describe("parseSeries", () => {
  it("parses the real content/series.json, within the design's card copy budget", () => {
    const content = readFileSync(join(repoRoot, "content", "series.json"), "utf8");
    const parts = parseSeries(content);

    // Six parts and the bonus between Part 4 and Part 5.
    expect(parts).toHaveLength(7);
    expect(partsOf(parts).map((p) => p.part)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(parts[0]).toMatchObject({
      part: 1,
      status: "published",
      url: "https://tiarebalbi.com/en/blog/when-to-use-microservices-2026",
      date: "2026-10-04",
    });
    expect(parts[1]).toMatchObject({
      part: 2,
      status: "published",
      url: "https://tiarebalbi.com/en/blog/architecture-as-code-describe-govern-remember",
      date: "2026-10-11",
    });
    // Part 3 is published, with its post's address and its publish date.
    expect(parts[2]).toMatchObject({ part: 3, status: "published", url: "https://tiarebalbi.com/en/blog/database-per-service-free-tier-data-ownership", date: "2026-10-19" });
    expect(parts[2]).toMatchObject({ title: "Who owns the data", headline: "Database per Service Is Free Now. That Is Not a Reason to Use It", introduced: "One owner per transaction, one Market Data service" });
    // Part 4 is published, with its post's address, headline and publish date; the bonus after it is published too, and Part 5 is published after it.
    expect(parts[3]).toMatchObject({ part: 4, status: "published", url: "https://tiarebalbi.com/en/blog/saga-pattern-time-not-services", date: "2026-10-26", headline: "The Saga Pattern Is About Time, Not Services" });
    // The bonus is published, has no part number and no planned date, and carries its post's address, headline and publish date; Part 5 is published with its post's address, headline and publish date, and Part 6 is published too, with its post address, headline, publish date and the date it missed.
    expect(parts[4]).toEqual({ kind: "bonus", moment: "bonus-handles", title: "Changing the plan mid-flight", headline: "Every New Requirement Has a Cost. Make It Visible.", status: "published", url: "https://tiarebalbi.com/en/blog/every-new-requirement-has-a-cost", date: "2026-11-11", introduced: "Player handles, moderated through a planned change" });
    expect(parts[5]).toEqual({ kind: "part", part: 5, title: "The market open", headline: "The market open: where the work waits", status: "published", url: "https://tiarebalbi.com/en/blog/market-open-where-the-work-waits", date: "2026-12-03", missedDate: "2026-11-16", introduced: "Queued orders, live prices and a local load test" });
    expect(parts[6]).toEqual({ kind: "part", part: 6, title: "What held, what broke", headline: "What Held, What Broke", status: "published", url: "https://tiarebalbi.com/en/blog/what-held-what-broke-architecting-2026", date: "2026-12-10", missedDate: "2026-11-30", introduced: "The diff and the full bill" });
    expect(isSeriesComplete(parts)).toBe(true);
    for (const part of parts) {
      expect(part.title.length).toBeGreaterThan(0);
      expect(part.introduced.length).toBeGreaterThan(0);
    }
    for (const part of parts) {
      expect(part.title.length).toBeLessThanOrEqual(TITLE_MAX_LENGTH);
      expect(part.introduced.length).toBeLessThanOrEqual(INTRODUCED_MAX_LENGTH);
    }
  });

  it("throws when a title exceeds the card's title budget", () => {
    const malformed = JSON.stringify([
      {
        part: 1,
        title: "A title so long it will never fit the design's two-line card",
        status: "next",
        url: "",
        introduced: "Y",
        date: null,
      },
    ]);
    expect(() => parseSeries(malformed)).toThrow(/over the 28-character card budget/);
  });

  it("throws when an introduced line exceeds the card's introduced budget", () => {
    const malformed = JSON.stringify([
      {
        part: 1,
        title: "X",
        status: "next",
        url: "",
        introduced:
          "An introduced line so long it will never fit inside the design's two-line budget for this card",
        date: null,
      },
    ]);
    expect(() => parseSeries(malformed)).toThrow(/over the 60-character card budget/);
  });

  it("throws a clear error on invalid JSON", () => {
    expect(() => parseSeries("{ not json")).toThrow(/invalid JSON/);
  });

  it("throws a clear error when the top level isn't an array", () => {
    expect(() => parseSeries(JSON.stringify({ part: 1 }))).toThrow(/expected a JSON array/);
  });

  it("throws a clear error on an invalid status value", () => {
    const malformed = JSON.stringify([
      { part: 1, title: "X", status: "shipped", url: "", introduced: "Y", date: null },
    ]);
    expect(() => parseSeries(malformed)).toThrow(/invalid "status"/);
  });

  it("accepts the 'published' status", () => {
    const valid = JSON.stringify([
      { part: 1, title: "X", status: "published", url: "https://x.test", introduced: "Y", date: "2026-10-04" },
    ]);
    expect(() => parseSeries(valid)).not.toThrow();
  });

  it("throws a clear error when part is out of range", () => {
    const malformed = JSON.stringify([
      { part: 9, title: "X", status: "planned", url: "", introduced: "Y", date: null },
    ]);
    expect(() => parseSeries(malformed)).toThrow(/invalid "part"/);
  });

  it("throws a clear error when title is missing", () => {
    const malformed = JSON.stringify([{ part: 1, status: "next", url: "", introduced: "Y", date: null }]);
    expect(() => parseSeries(malformed)).toThrow(/missing a non-empty "title"/);
  });

  it("throws a clear error when introduced is missing", () => {
    const malformed = JSON.stringify([{ part: 1, title: "X", status: "next", url: "", date: null }]);
    expect(() => parseSeries(malformed)).toThrow(/missing a non-empty "introduced"/);
  });

  it("throws when a part has a date but no url", () => {
    const malformed = JSON.stringify([
      { part: 1, title: "X", status: "next", url: "", introduced: "Y", date: "2026-10-04" },
    ]);
    expect(() => parseSeries(malformed)).toThrow(/has a "date" but no "url"/);
  });

  it("throws when a part has a url but no date", () => {
    const malformed = JSON.stringify([
      { part: 1, title: "X", status: "published", url: "https://x.test", introduced: "Y", date: null },
    ]);
    expect(() => parseSeries(malformed)).toThrow(/has a "url" but no "date"/);
  });

  it("throws when a published part has neither a url nor a date: it has to link its post and say when", () => {
    const malformed = JSON.stringify([{ part: 1, title: "X", status: "published", url: "", introduced: "Y", date: null }]);
    expect(() => parseSeries(malformed)).toThrow(/is "published" but has no "url" and "date"/);
  });

  it("throws when a part that is not published has a url and a date", () => {
    for (const status of ["next", "planned"]) {
      const malformed = JSON.stringify([{ part: 1, title: "X", status, url: "https://x.test", introduced: "Y", date: "2026-10-04" }]);
      expect(() => parseSeries(malformed), status).toThrow(new RegExp(`is "${status}" but has a "url" and "date" -- only a published part has them`));
    }
  });

  it("throws when more than one part is next", () => {
    const malformed = JSON.stringify([
      { part: 1, title: "X", status: "next", url: "", introduced: "Y", date: null },
      { part: 2, title: "X", status: "next", url: "", introduced: "Y", date: null },
    ]);
    expect(() => parseSeries(malformed)).toThrow(/part 1 and part 2 are all "next" -- only one entry is next/);
  });

  it("accepts a published part followed by the next one and then the planned ones", () => {
    const valid = JSON.stringify([
      { part: 1, title: "A", status: "published", url: "https://x.test/a", introduced: "Y", date: "2026-10-04" },
      { part: 2, title: "B", status: "next", url: "", introduced: "Y", date: null },
      { part: 3, title: "C", status: "planned", url: "", introduced: "Y", date: null },
    ]);
    expect(parseSeries(valid).map((part) => part.status)).toEqual(["published", "next", "planned"]);
  });
});

describe("isSeriesComplete", () => {
  const entry = (part: number, status: "published" | "next" | "planned") =>
    parseSeries(JSON.stringify([{ part, title: "A", status, url: status === "published" ? "https://x.test/a" : "", introduced: "Y", date: status === "published" ? "2026-10-04" : null }]))[0]!;

  it("is true when every entry is published", () => {
    expect(isSeriesComplete([entry(1, "published"), entry(2, "published")])).toBe(true);
  });

  it("is false while any entry is next or planned", () => {
    expect(isSeriesComplete([entry(1, "published"), entry(2, "next")])).toBe(false);
    expect(isSeriesComplete([entry(1, "published"), entry(2, "planned")])).toBe(false);
  });

  it("is false for an empty series, which has nothing to complete", () => {
    expect(isSeriesComplete([])).toBe(false);
  });
});

describe("formatPublishDate", () => {
  it("writes a calendar date as the card shows it", () => {
    expect(formatPublishDate("2026-10-04")).toBe("Oct 4, 2026");
    expect(formatPublishDate("2026-10-11")).toBe("Oct 11, 2026");
  });

  it("is the same day in every time zone, west of UTC and east of it", () => {
    const original = process.env.TZ;
    try {
      for (const zone of ["UTC", "America/Los_Angeles", "America/Sao_Paulo", "Pacific/Honolulu", "Asia/Tokyo", "Pacific/Kiritimati"]) {
        process.env.TZ = zone;
        expect(formatPublishDate("2026-10-04"), zone).toBe("Oct 4, 2026");
      }
    } finally {
      if (original === undefined) delete process.env.TZ;
      else process.env.TZ = original;
    }
  });

  describe("the publish-date placeholder", () => {
    const entry = (overrides: Record<string, unknown>) => JSON.stringify([{ part: 3, title: "Who owns the data", status: "published", url: "https://example.test/post", introduced: "One owner", date: PUBLISH_DATE_PLACEHOLDER, ...overrides }]);

    it("is read as no date yet for a published part, so the card shows none and nothing false is published", () => {
      const [part] = parseSeries(entry({}));
      expect(part).toMatchObject({ status: "published", url: "https://example.test/post", date: null });
    });

    it("is refused for a part that is not published", () => {
      expect(() => parseSeries(entry({ status: "next", url: "" }))).toThrow(/placeholder but is "next"/);
    });

    it("still takes a real date, and still refuses a made-up one", () => {
      expect(parseSeries(entry({ date: "2026-10-18" }))[0]).toMatchObject({ date: "2026-10-18" });
      expect(() => parseSeries(entry({ date: "soon" }))).toThrow(/invalid "date"/);
    });
  });
});

describe("parseSeries: the bonus and planned dates", () => {
  const base = { title: "T", introduced: "Y", url: "", date: null };
  const bonus = { kind: "bonus", moment: "bonus-handles", ...base, status: "next" };
  const entries = (...list: unknown[]) => JSON.stringify(list);

  it("reads a bonus entry between two parts, with no part number", () => {
    const parsed = parseSeries(entries({ part: 4, ...base, status: "planned" }, bonus, { part: 5, ...base, status: "planned" }));
    expect(parsed.map((e) => (isBonus(e) ? "bonus" : e.part))).toEqual([4, "bonus", 5]);
    expect(isPart(parsed[1]!)).toBe(false);
    expect(nameOf(parsed[1]!)).toBe("the bonus");
    expect(nameOf(parsed[0]!)).toBe("part 4");
    expect("part" in parsed[1]!).toBe(false);
  });

  it("refuses a bonus with a part number, without a moment, with a bad moment, or twice", () => {
    expect(() => parseSeries(entries({ ...bonus, part: 4 }))).toThrow(/the bonus has no part number/);
    expect(() => parseSeries(entries({ ...bonus, moment: undefined }))).toThrow(/missing a "moment" id/);
    expect(() => parseSeries(entries({ ...bonus, moment: "Bonus Handles" }))).toThrow(/missing a "moment" id/);
    expect(() => parseSeries(entries(bonus, { ...bonus, status: "planned" }))).toThrow(/more than one bonus/);
  });

  it("refuses a moment on a numbered part, and an unknown kind", () => {
    expect(() => parseSeries(entries({ part: 1, moment: "x", ...base, status: "planned" }))).toThrow(/only the bonus names a moment/);
    expect(() => parseSeries(entries({ kind: "extra", ...base, status: "planned" }))).toThrow(/invalid "kind"/);
  });

  it("holds the bonus to the same title and introduced budgets as a part, and counts it among the 'next' entries", () => {
    expect(() => parseSeries(entries({ ...bonus, title: "x".repeat(TITLE_MAX_LENGTH + 1) }))).toThrow(/card budget/);
    expect(() => parseSeries(entries({ ...bonus, introduced: "x".repeat(INTRODUCED_MAX_LENGTH + 1) }))).toThrow(/card budget/);
    expect(() => parseSeries(entries(bonus, { part: 5, ...base, status: "next" }))).toThrow(/the bonus and part 5 are all "next"/);
  });

  it("keeps the numbered parts in increasing order", () => {
    expect(() => parseSeries(entries({ part: 2, ...base, status: "planned" }, { part: 1, ...base, status: "planned" }))).toThrow(/not in increasing order/);
  });

  it("accepts a planned date on an unpublished entry, and keeps it apart from the real date", () => {
    const [part] = parseSeries(entries({ part: 5, ...base, status: "planned", plannedDate: "2026-11-23" }));
    expect(part).toMatchObject({ date: null, plannedDate: "2026-11-23" });
    const [none] = parseSeries(entries({ part: 5, ...base, status: "planned" }));
    expect("plannedDate" in none!).toBe(false);
  });

  it("refuses a planned date that is not a date, or that sits on a published entry", () => {
    for (const plannedDate of ["Nov 23", "2026-13-40", 20261123, null]) {
      expect(() => parseSeries(entries({ part: 5, ...base, status: "planned", plannedDate }))).toThrow(/invalid "plannedDate"/);
    }
    const published = { part: 1, title: "T", introduced: "Y", status: "published", url: "https://x.test/a", date: "2026-10-04" };
    expect(() => parseSeries(entries({ ...published, plannedDate: "2026-10-04" }))).toThrow(/has a "plannedDate" but is published/);
  });
});

describe("parseSeries: the missed date", () => {
  const entries = (...list: object[]) => JSON.stringify(list);
  const published = { part: 5, title: "T", introduced: "Y", status: "published", url: "https://x.test/a", date: "2026-12-03" };
  const planned = { part: 6, title: "T", introduced: "Y", status: "planned", url: "", date: null, plannedDate: "2026-12-10" };

  it("keeps a valid missedDate on a published and on a planned entry", () => {
    expect(parseSeries(entries({ ...published, missedDate: "2026-11-16" }))[0]).toMatchObject({ date: "2026-12-03", missedDate: "2026-11-16" });
    expect(parseSeries(entries({ ...planned, missedDate: "2026-11-30" }))[0]).toMatchObject({ plannedDate: "2026-12-10", missedDate: "2026-11-30" });
  });

  it("leaves it out when the entry has none", () => {
    expect("missedDate" in parseSeries(entries(published))[0]!).toBe(false);
    expect("missedDate" in parseSeries(entries(planned))[0]!).toBe(false);
  });

  it("refuses a missedDate that is not a real YYYY-MM-DD date", () => {
    for (const missedDate of ["Nov 16", "2026-13-40", "2026-1-5", 20261116, null, ""]) {
      expect(() => parseSeries(entries({ ...published, missedDate }))).toThrow(/invalid "missedDate"/);
    }
  });

  it("refuses a missedDate on or after the current date or planned date", () => {
    expect(() => parseSeries(entries({ ...published, missedDate: "2026-12-03" }))).toThrow(/on or after its date/);
    expect(() => parseSeries(entries({ ...published, missedDate: "2026-12-04" }))).toThrow(/on or after its date/);
    expect(() => parseSeries(entries({ ...planned, missedDate: "2026-12-10" }))).toThrow(/on or after its plannedDate/);
    expect(() => parseSeries(entries({ ...planned, missedDate: "2027-01-01" }))).toThrow(/on or after its plannedDate/);
  });

  it("refuses a missedDate on an entry with no date to have moved to", () => {
    expect(() => parseSeries(entries({ ...planned, plannedDate: undefined, missedDate: "2026-11-30" }))).toThrow(/no "date" or "plannedDate"/);
  });
});

describe("formatPlannedDate", () => {
  it("shows the day without a year, in UTC, with the bonus's prefix on request", () => {
    expect(formatPlannedDate("2026-11-23")).toBe("Nov 23");
    expect(formatPlannedDate("2026-11-11", true)).toBe("Planned · Nov 11");
    expect(formatPlannedDate("2026-11-30")).toBe("Nov 30");
  });
});
