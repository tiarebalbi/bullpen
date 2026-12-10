import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseAllowances } from "./cost.js";

// The sweeper's Hobby quota is stated in two places: the cost note on its node in every content/architecture/*.json, and the daemon entry in cost/allowances.json.
// They were found to disagree (10 against nothing, then 5 against 10), so this holds them equal. ADR-0032 is the record. The same page has a second limit, 420 GB-hours of
// provisioned memory, which stopped the daemon on 2026-11-15 (ADR-0033), so the note states both and the test holds both.

const repoRoot = join(import.meta.dirname, "..", "..", "..");
const allowances = parseAllowances(readFileSync(join(repoRoot, "cost", "allowances.json"), "utf8"));
const daemon = allowances.find((a) => a.service === "vercel-daemons" && a.metric === "active_cpu_time");
const memory = allowances.find((a) => a.service === "vercel-daemons" && a.metric === "provisioned_memory");
const size = allowances.find((a) => a.service === "vercel-daemons" && a.metric === "daemon_instance_memory");

const contentDir = join(repoRoot, "content", "architecture");
const files = readdirSync(contentDir).filter((f) => f.endsWith(".json")).map((f) => join(contentDir, f));

/** Every "Hobby quota: N Active CPU-hours, M GB-hours of memory" cost note, with the file it is in. */
function quotaNotes(): Array<{ file: string; hours: number; memory: number | null; size: number | null }> {
  const notes: Array<{ file: string; hours: number; memory: number | null; size: number | null }> = [];
  for (const file of files) {
    for (const m of readFileSync(file, "utf8").matchAll(/"costNote":\s*"Hobby quota: (\d+) Active CPU-hours(?:, (\d+) GB-hours of memory)?(?:; (\d+) GiB daemon)?"/g)) {
      notes.push({ file: file.slice(repoRoot.length + 1), hours: Number(m[1]), memory: m[2] === undefined ? null : Number(m[2]), size: m[3] === undefined ? null : Number(m[3]) });
    }
  }
  return notes;
}

describe("the sweeper's Hobby daemon quota", () => {
  it("has one entry in the cost ledger, from Vercel's daemon limits page, checked and dated", () => {
    expect(daemon).toBeDefined();
    expect(daemon!.allowance).toBe(5);
    expect(daemon!.unit).toBe("hours/month");
    expect(daemon!.source_url).toBe("https://vercel.com/docs/daemons/limits");
    expect(daemon!.checked_on).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("has its memory quota in the ledger too: 420 GB-hours a month, from the same page, checked and dated", () => {
    expect(memory).toBeDefined();
    expect(memory!.allowance).toBe(420);
    expect(memory!.unit).toBe("GB-hours/month");
    expect(memory!.source_url).toBe("https://vercel.com/docs/daemons/limits");
    expect(memory!.checked_on).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("is the same memory in every sweeper cost note as in the ledger, and the note reads 'Hobby quota: 5 Active CPU-hours, 420 GB-hours of memory'", () => {
    const notes = quotaNotes();
    for (const note of notes) expect(note.memory, `${note.file} does not state the memory quota`).toBe(memory!.allowance);
    expect(readFileSync(join(repoRoot, "content", "architecture", "part-05.json"), "utf8")).toContain('"costNote": "Hobby quota: 5 Active CPU-hours, 420 GB-hours of memory; 1 GiB daemon"');
  });

  it("has the configured daemon size in the ledger (1 GiB), the same as vercel.json, and every cost note states it", () => {
    const configured = JSON.parse(readFileSync(join(repoRoot, "vercel.json"), "utf8")).daemons.sweeper.resources.requests.memory;
    expect(configured).toBe("1Gi");
    expect(size).toBeDefined();
    expect(`${size!.allowance}Gi`).toBe(configured);
    expect(size!.source_url).toBe("https://vercel.com/docs/daemons/config-reference");
    expect(size!.checked_on).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    for (const note of quotaNotes()) expect(note.size, `${note.file} does not state the daemon size`).toBe(size!.allowance);
  });

  it("is the same number in every sweeper cost note as in the ledger", () => {
    const notes = quotaNotes();
    expect(notes.length).toBeGreaterThan(0);
    for (const note of notes) expect(note.hours, `${note.file} says ${note.hours}`).toBe(daemon!.allowance);
  });

  it("is stated by the notes of Part 4, the bonus, Part 5 and Part 6, which all show the sweeper", () => {
    expect(quotaNotes().map((n) => n.file).sort()).toEqual(["content/architecture/bonus-handles.json", "content/architecture/part-04.json", "content/architecture/part-05.json", "content/architecture/part-06.json"]);
  });

  it("no longer says the sweep runs from GitHub Actions: the ledger note says the workflow is removed", () => {
    const note = memory!.note ?? "";
    expect(note).toContain("that workflow is removed");
    expect(note).not.toMatch(/runs the sweep from GitHub Actions/);
  });

  it("is told apart from the other Hobby allowances: Active CPU for functions stays 4 hours", () => {
    expect(allowances.find((a) => a.service === "vercel-hobby" && a.metric === "active_cpu_time")!.allowance).toBe(4);
  });
});
