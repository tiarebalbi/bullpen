import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseSeries, type SeriesEntry } from "./series.js";
import { plannedInThePast, publishedInTheFuture, todayUtc } from "./seriesDates.js";

const entries = (...list: object[]): SeriesEntry[] => parseSeries(JSON.stringify(list));
const published = (date: string) => ({ part: 5, title: "T", introduced: "Y", status: "published", url: "https://x.test/a", date });
const planned = (plannedDate: string) => ({ part: 6, title: "T", introduced: "Y", status: "planned", url: "", date: null, plannedDate });

describe("publishedInTheFuture", () => {
  it("flags a published date after today, and only that", () => {
    expect(publishedInTheFuture(entries(published("2026-12-04")), "2026-12-03")).toHaveLength(1);
    expect(publishedInTheFuture(entries(published("2026-12-03")), "2026-12-03")).toEqual([]);
    expect(publishedInTheFuture(entries(published("2026-11-16")), "2026-12-03")).toEqual([]);
  });
  it("ignores a planned date, however far ahead", () => {
    expect(publishedInTheFuture(entries(planned("2030-01-01")), "2026-12-03")).toEqual([]);
  });
});

describe("plannedInThePast", () => {
  it("flags a planned date before today, and only that", () => {
    expect(plannedInThePast(entries(planned("2026-11-30")), "2026-12-03")).toHaveLength(1);
    expect(plannedInThePast(entries(planned("2026-12-03")), "2026-12-03")).toEqual([]);
    expect(plannedInThePast(entries(planned("2026-12-10")), "2026-12-03")).toEqual([]);
  });
  it("ignores a published entry", () => {
    expect(plannedInThePast(entries(published("2026-01-01")), "2026-12-03")).toEqual([]);
  });
});

describe("todayUtc", () => {
  it("is the UTC calendar day of the clock it is given", () => {
    expect(todayUtc(new Date("2026-12-03T23:59:00Z"))).toBe("2026-12-03");
    expect(todayUtc(new Date("2026-12-04T00:00:01Z"))).toBe("2026-12-04");
  });
});

describe("the real content/series.json", () => {
  const real = parseSeries(readFileSync(join(import.meta.dirname, "..", "..", "..", "content", "series.json"), "utf8"));
  // Only this half runs in CI: it cannot start failing because time passes. The stale-plan half is `pnpm check:series-dates`.
  it("has no published date later than today", () => {
    expect(publishedInTheFuture(real, todayUtc()).map((p) => p.message)).toEqual([]);
  });
});
