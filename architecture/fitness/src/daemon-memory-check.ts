import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Violation } from "./violation.js";

const CHECK = "daemon memory";
const CONFIG_FILE = "vercel.json";
const LEDGER_FILE = "cost/allowances.json";
const HOURS_IN_MONTH = 720;

/** The sizes Vercel's daemon docs allow on Hobby (https://vercel.com/docs/daemons/limits, read 2026-12-08). Bigger sizes are Pro. */
export const HOBBY_DAEMON_SIZES = ["1Gi", "2Gi"] as const;

/** Recorded in ADR-0033 (its "Daemon resized" section): there is no ADL line for a value Vercel reads from vercel.json. */
export const DAEMON_MEMORY_RULE = `the sweeper daemon sets resources.requests.memory in ${CONFIG_FILE} to one of the Hobby sizes (${HOBBY_DAEMON_SIZES.join(" or ")}), never the 2Gi default by omission`;

function violation(where: string, why: string, fix: string): Violation {
  return { check: CHECK, rule: DAEMON_MEMORY_RULE, where, why, fix };
}

/** The configured memory string of the sweeper daemon, or null when any level of the setting is missing. */
export function configuredDaemonMemory(repoRoot: string): string | null {
  const path = join(repoRoot, CONFIG_FILE);
  if (!existsSync(path)) return null;
  const config = JSON.parse(readFileSync(path, "utf8")) as { daemons?: { sweeper?: { resources?: { requests?: { memory?: unknown } } } } };
  const memory = config.daemons?.sweeper?.resources?.requests?.memory;
  return typeof memory === "string" ? memory : null;
}

/** "1Gi" is 1 GiB; returns null for anything that is not a whole number of GiB. */
export function gibOf(memory: string): number | null {
  const match = /^(\d+)Gi$/.exec(memory);
  return match ? Number(match[1]) : null;
}

/** Hours a daemon of `gib` GiB can be provisioned in a month before `quotaGbHours` is spent. */
export function quotaHours(gib: number, quotaGbHours: number): number {
  return quotaGbHours / gib;
}

/**
 * The daemon's memory held to what Vercel accepts on Hobby. It does not fail because the month does not fit: at 1 GiB around the
 * clock the daemon needs 720 GB-hours against 420, and no Hobby size can fit (ADR-0033). That is reported instead (see daemonMemoryReport).
 */
export function checkDaemonMemory(repoRoot: string): Violation[] {
  const memory = configuredDaemonMemory(repoRoot);
  if (memory === null) {
    return [
      violation(
        `${CONFIG_FILE} (daemons.sweeper.resources.requests.memory)`,
        "The sweeper has no memory setting, so Vercel gives it the 2 GiB default and the quota is spent in about nine days (ADR-0033).",
        `Add "resources": { "requests": { "memory": "1Gi" } } to daemons.sweeper in ${CONFIG_FILE}.`,
      ),
    ];
  }
  if (!(HOBBY_DAEMON_SIZES as readonly string[]).includes(memory)) {
    return [
      violation(
        `${CONFIG_FILE} (daemons.sweeper.resources.requests.memory)`,
        `The sweeper asks for ${JSON.stringify(memory)}, which is not a size Hobby allows (ADR-0033).`,
        `Set daemons.sweeper.resources.requests.memory to "1Gi" (or "2Gi") in ${CONFIG_FILE}.`,
      ),
    ];
  }
  return [];
}

/** One line for `check:arch` to print: the configured size, what a month around the clock needs, and the days the quota allows. */
export function daemonMemoryReport(repoRoot: string): string | null {
  const memory = configuredDaemonMemory(repoRoot);
  const gib = memory === null || !(HOBBY_DAEMON_SIZES as readonly string[]).includes(memory) ? null : gibOf(memory);
  if (gib === null || !existsSync(join(repoRoot, LEDGER_FILE))) return null;
  const ledger = JSON.parse(readFileSync(join(repoRoot, LEDGER_FILE), "utf8")) as Array<{ service: string; metric: string; allowance: number }>;
  const quota = ledger.find((entry) => entry.service === "vercel-daemons" && entry.metric === "provisioned_memory")?.allowance;
  if (quota === undefined) return null;
  const days = quotaHours(gib, quota) / 24;
  return `daemon memory: ${memory} needs ${gib * HOURS_IN_MONTH} GB-hours for ${HOURS_IN_MONTH} h against the quota's ${quota}; the quota allows ${days.toFixed(1)} days of running a month`;
}
