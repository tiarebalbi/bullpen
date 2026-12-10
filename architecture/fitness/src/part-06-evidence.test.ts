import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { realRepoRoot } from "./test-helpers.js";

// The Part 6 evidence report (post-facts/part-06-evidence.md) is only worth citing if what it points at exists, if it says what it cannot show instead of filling it in,
// and if the one query it hands the owner can only read. These hold the report to that; they do not check any figure (the report names the command for each).
const report = readFileSync(join(realRepoRoot, "post-facts", "part-06-evidence.md"), "utf8");
const adrFiles = readdirSync(join(realRepoRoot, "architecture", "adr")).filter((f) => /^\d{4}-.*\.md$/.test(f));

const REPO_ROOTS = /^(architecture|apps|packages|post-facts|cost|content|docs|\.github)\//;
/** Backticked, single-token repo paths. A span with a space, a wildcard, an ellipsis or an angle bracket is a command or a pattern, not a file. */
const citedPaths = [...report.matchAll(/`([^`\s]+)`/g)]
  .map((m) => m[1]!.replace(/[.,;:]+$/, ""))
  .filter((p) => REPO_ROOTS.test(p) && !/[*<>]|\.\.\./.test(p));

const sqlBlock = /```sql\n([\s\S]*?)```/.exec(report)?.[1] ?? "";

describe("the Part 6 evidence report", () => {
  it("cites ADR-0034 and pull request #73, the change made after the Part 5 post", () => {
    expect(report).toContain("ADR-0034");
    expect(report).toContain("https://github.com/tiarebalbi/bullpen/pull/73");
    expect(report).toContain("fecfad7");
  });

  it("only cites decision records that exist", () => {
    const cited = new Set([...report.matchAll(/ADR-(\d{4})/g)].map((m) => m[1]!));
    expect(cited.size).toBeGreaterThan(10);
    const missing = [...cited].filter((n) => !adrFiles.some((f) => f.startsWith(`${n}-`)));
    expect(missing).toEqual([]);
  });

  it("only cites files and folders that exist in the repository", () => {
    expect(citedPaths.length).toBeGreaterThan(20);
    const missing = [...new Set(citedPaths)].filter((p) => !existsSync(join(realRepoRoot, p)));
    expect(missing).toEqual([]);
  });

  it("has no empty table cell: each figure has its source or its command beside it", () => {
    const rows = report.split("\n").filter((l) => l.startsWith("|") && !/^\|[\s:|-]+\|$/.test(l));
    const empty = rows.filter((l) => l.slice(1, -1).split("|").some((cell) => cell.trim() === ""));
    expect(empty).toEqual([]);
  });

  it("holds no email address and no session link", () => {
    expect(report).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.-]+/);
    expect(report).not.toMatch(/claude\.ai/i);
    expect(report).not.toMatch(/session_[0-9A-Za-z]{10,}/);
  });

  it("lists what the repository cannot show, and writes no figure for the stuck orders", () => {
    const open = report.slice(report.indexOf("## What the repository cannot show"), report.indexOf("## The stuck-order query"));
    expect(open).toContain("The orders that were stuck in `queued_for_open`");
    expect(open).toContain("Neon cash charged");
    const section = report.slice(report.indexOf("## The stuck-order query"));
    expect(section).toContain("Not run by the agent; result reported by the owner.");
    expect(section).toContain("No count from them appears anywhere in this document.");
  });

  it("hands the owner a query that only reads", () => {
    expect(sqlBlock).toMatch(/\bSELECT\b/);
    const statements = sqlBlock.replace(/--.*$/gm, "").split(";").map((s) => s.trim()).filter(Boolean);
    expect(statements.length).toBe(5);
    for (const statement of statements) expect(statement).toMatch(/^(SELECT|WITH)\b/);
    expect(sqlBlock).not.toMatch(/\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|TRUNCATE|GRANT|REVOKE|COPY|CALL|DO)\b/i);
  });
});
