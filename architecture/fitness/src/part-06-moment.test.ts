import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { realRepoRoot } from "./test-helpers.js";

/**
 * Part 6's built moment and its explorer content, published: the timeline points Part 6 at moments/part-06.architecture.json and current-moment is part-06.
 * The generic checks hold the explorer to its CALM document; this holds what is specific to Part 6: what changed after Part 5, and what was not claimed.
 * The prediction for Part 6 stays in planned/part-06.architecture.json, like the other planned files.
 */
const read = (path: string) => JSON.parse(readFileSync(join(realRepoRoot, path), "utf8")) as Record<string, any>;
const moment = read("architecture/calm/moments/part-06.architecture.json");
const content = read("content/architecture/part-06.json");
const timeline = read("architecture/calm/bullpen.timeline.json");
const entry = timeline.moments.find((m: { "unique-id": string }) => m["unique-id"] === "part-06");
const node = (doc: Record<string, any>, id: string) => doc.nodes.find((n: Record<string, string>) => (n["unique-id"] ?? n.id) === id);

describe("the Part 6 moment and explorer content", () => {
  it("draw the same nodes and the same edges", () => {
    expect(content.nodes.map((n: { id: string }) => n.id).sort()).toEqual(moment.nodes.map((n: { "unique-id": string }) => n["unique-id"]).sort());
    const relationships = moment.relationships.map((r: { "unique-id": string }) => r["unique-id"]).filter((id: string) => id !== "database-composition");
    expect(content.edges.map((e: { id: string }) => e.id).sort()).toEqual(relationships.sort());
  });

  it("say Part 6, are built, and are what the timeline points at and calls current", () => {
    expect(content.part).toBe(6);
    expect(content.status).toBe("built");
    expect(moment.metadata).toEqual({ status: "current", part: 6 });
    expect(timeline["current-moment"]).toBe("part-06");
    expect(entry.details["detailed-architecture"]).toBe("moments/part-06.architecture.json");
    expect(entry.name).toBe("Part 6 — What held, what broke");
    expect(entry.description).toBe(moment.description);
    expect(content.summary).toBe(moment.description);
  });

  it("keeps the week-one prediction where it was, and the planned moment is no longer the one the timeline reads", () => {
    const planned = read("architecture/calm/planned/part-06.architecture.json");
    expect(planned.metadata).toEqual({ status: "planned", part: 6 });
    expect(entry.details["detailed-architecture"]).not.toContain("planned/");
  });

  it("say that the numbers are a local run, and claim no hosted run", () => {
    for (const text of [content.summary, moment.description, entry.description]) {
      expect(text).toContain("local run on one machine");
      expect(text).toContain("says nothing about Vercel or Neon");
      expect(text).not.toContain("come in Part 6");
    }
  });

  it("say the hosted 1,000-player run and the cost table promised in Part 5 were not done, in the moment, the content and the timeline", () => {
    const sentence = "The hosted 1,000-player run and the cost table promised in Part 5 were not done; the Part 6 post says why.";
    for (const text of [content.summary, moment.description, entry.description]) expect(text.endsWith(sentence)).toBe(true);
  });

  it("leave Part 5's moment as the historical record: it still says the hosted run and the cost table come in Part 6", () => {
    const five = read("architecture/calm/moments/part-05.architecture.json");
    expect(five.description).toContain("the hosted 1,000-player run and the cost table come in Part 6");
  });

  it("link ADR-0035 from the Part 6 moment, and keep ADR-0034 in the model it changed", () => {
    expect(entry.adrs).toEqual([expect.stringContaining("0035-")]);
    expect(moment.adrs).toEqual(expect.arrayContaining([expect.stringContaining("0034-"), expect.stringContaining("0035-")]));
  });

  it("describe the daemon as it is: 1 GiB in vercel.json, scaled to zero by the owner's manual stop on the dashboard, no GitHub Actions stopgap", () => {
    for (const text of [node(moment, "sweeper").description, node(content, "sweeper").purpose]) {
      expect(text).toContain("1 GiB");
      expect(text).toContain("scaled to zero instances since the owner's manual stop");
      expect(text).toContain("not in vercel.json");
      expect(text).toContain("is removed (ADR-0033)");
      expect(text).toContain("a player's own poll admits that player's queued orders");
      expect(text).toContain("(ADR-0034)");
      expect(text).not.toContain("Until 2026-12-01");
      expect(text).not.toContain("is running again");
    }
    for (const text of [content.summary, moment.description, entry.description]) expect(text).toContain("scaled to zero instances since the owner's manual stop");
    expect(node(content, "sweeper").adrs).toContain("ADR-0034");
  });

  it("say a player's own poll admits their queued orders (ADR-0034)", () => {
    expect(node(moment, "trading-app").description).toContain("ADR-0034");
    expect(moment.description).toContain("ADR-0034");
  });

  it("add no node and no relationship to Part 5's: Part 6 built no service", () => {
    const five = read("architecture/calm/moments/part-05.architecture.json");
    expect(moment.nodes.map((n: { "unique-id": string }) => n["unique-id"])).toEqual(five.nodes.map((n: { "unique-id": string }) => n["unique-id"]));
    expect(moment.relationships.map((r: { "unique-id": string }) => r["unique-id"])).toEqual(five.relationships.map((r: { "unique-id": string }) => r["unique-id"]));
  });
});
