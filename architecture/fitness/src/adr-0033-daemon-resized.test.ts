import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { realRepoRoot } from "./test-helpers.js";

// ADR-0033 is an accepted ADR, so the daemon's resize and the correction to its dates are added as dated text before "Links" and nothing above them is rewritten.
const adr = readFileSync(join(realRepoRoot, "architecture", "adr", "0033-until-december-1-the-sweep-runs-from-github-actions.md"), "utf8");
const section = adr.slice(adr.indexOf("## Daemon resized (2026-12-08)"), adr.indexOf("## Links"));

describe("ADR-0033's daemon resize", () => {
  it("has the dated correction and the section, in that order, before Links", () => {
    const correction = adr.indexOf("Correction, 2026-12-08: Vercel's usage chart");
    expect(correction).toBeGreaterThan(adr.indexOf("## Ended (2026-12-03)"));
    expect(adr.indexOf("## Daemon resized (2026-12-08)")).toBeGreaterThan(correction);
    expect(adr.indexOf("## Links")).toBeGreaterThan(adr.indexOf("## Daemon resized (2026-12-08)"));
  });

  it("corrects the stop date and says the 644.1 against 420 restart is unexplained", () => {
    expect(adr).toContain("around 2026-11-09");
    expect(adr).toContain('"Stopped 2026-11-15" is when the stop was noticed in the log, not when it happened.');
    expect(adr).toContain("644.1 for November against a 420 quota; the cause of that restart is unexplained.");
  });

  it("says 1 GiB, that Hobby allows only 1 or 2 GiB, and that 720 GB-hours is still over 420", () => {
    expect(section).toContain("`1Gi`");
    expect(section).toContain("Hobby allows only 1 or 2 GiB per daemon instance");
    expect(section).toContain("about 720 GB-hours");
    expect(section).toContain("against the 420 GB-hour quota");
    expect(section).toContain("halves the cost and does not fix the quota");
  });

  it("says the daemon is stopped, not expected to stop, and defers the decision to January", () => {
    expect(section).toContain("the daemon is stopped");
    expect(section).not.toMatch(/expected to stop|will stop/);
    expect(section).toContain("deferred to January");
  });

  it("writes no December usage figure and no stop date, and marks both as needing the owner", () => {
    expect(section).toContain("Daemon usage for December so far: needs Tiare");
    expect(section.match(/needs Tiare/g)!.length).toBeGreaterThanOrEqual(3);
    expect(section).not.toMatch(/GB-hours? (used|so far)[^.]*\d/);
  });

  it("leaves the text above it as it was", () => {
    expect(adr).toContain("What did not change: the daemon still runs at 2 GiB");
    expect(adr).toContain("## Status\n\nAccepted");
  });
});
