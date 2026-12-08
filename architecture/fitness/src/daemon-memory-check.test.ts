import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DAEMON_MEMORY_RULE, checkDaemonMemory, configuredDaemonMemory, daemonMemoryReport, gibOf, quotaHours } from "./daemon-memory-check.js";
import { expectFailureFormat, realRepoRoot } from "./test-helpers.js";

function makeRepo(sweeper: Record<string, unknown> | null, quota = 420): string {
  const root = mkdtempSync(join(tmpdir(), "daemon-memory-"));
  const config = { daemons: sweeper === null ? {} : { sweeper: { root: "apps/sweeper/", entrypoint: "Dockerfile", ...sweeper } } };
  writeFileSync(join(root, "vercel.json"), JSON.stringify(config));
  mkdirSync(join(root, "cost"));
  writeFileSync(join(root, "cost", "allowances.json"), JSON.stringify([{ service: "vercel-daemons", metric: "provisioned_memory", allowance: quota }]));
  return root;
}
const withMemory = (memory: unknown) => ({ resources: { requests: { memory } } });

describe("checkDaemonMemory", () => {
  it("passes the Hobby sizes 1Gi and 2Gi", () => {
    expect(checkDaemonMemory(makeRepo(withMemory("1Gi")))).toEqual([]);
    expect(checkDaemonMemory(makeRepo(withMemory("2Gi")))).toEqual([]);
  });

  it("fails when the memory setting is removed, in the shared failure format", () => {
    const violations = checkDaemonMemory(makeRepo({ instances: { iad1: 1 } }));
    expect(violations).toHaveLength(1);
    expect(violations[0]!.rule).toBe(DAEMON_MEMORY_RULE);
    const text = expectFailureFormat(violations[0]!, "daemon memory");
    expect(text).toContain("no memory setting");
    expect(text).toContain("daemons.sweeper.resources.requests.memory");
  });

  it("fails when resources is there but requests or memory is not", () => {
    expect(checkDaemonMemory(makeRepo({ resources: {} }))).toHaveLength(1);
    expect(checkDaemonMemory(makeRepo({ resources: { requests: {} } }))).toHaveLength(1);
  });

  it("fails when the sweeper is not declared, or memory is not a string", () => {
    expect(checkDaemonMemory(makeRepo(null))).toHaveLength(1);
    expect(checkDaemonMemory(makeRepo(withMemory(1)))).toHaveLength(1);
  });

  it("fails on a size Hobby does not allow: 4Gi, 8Gi, 512Mi, a bare number", () => {
    for (const size of ["4Gi", "8Gi", "512Mi", "2", "1GiB", "1gi"]) {
      const violations = checkDaemonMemory(makeRepo(withMemory(size)));
      expect(violations, size).toHaveLength(1);
      expectFailureFormat(violations[0]!, "daemon memory");
      expect(violations[0]!.why).toContain(JSON.stringify(size));
    }
  });

  it("does not fail because the month does not fit: 1Gi (720 GB-hours) against 420 passes", () => {
    expect(checkDaemonMemory(makeRepo(withMemory("1Gi"), 420))).toEqual([]);
  });
});

describe("daemonMemoryReport", () => {
  it("reports 17.5 days at 1Gi and 8.75 days at 2Gi against 420 GB-hours", () => {
    expect(daemonMemoryReport(makeRepo(withMemory("1Gi")))).toBe("daemon memory: 1Gi needs 720 GB-hours for 720 h against the quota's 420; the quota allows 17.5 days of running a month");
    expect(daemonMemoryReport(makeRepo(withMemory("2Gi")))).toContain("needs 1440 GB-hours");
    expect(daemonMemoryReport(makeRepo(withMemory("2Gi")))).toContain("allows 8.8 days");
  });

  it("reports nothing when there is no valid setting to report on", () => {
    expect(daemonMemoryReport(makeRepo({}))).toBeNull();
    expect(daemonMemoryReport(makeRepo(withMemory("4Gi")))).toBeNull();
  });
});

describe("helpers", () => {
  it("reads whole GiB only, and divides the quota by the size", () => {
    expect(gibOf("1Gi")).toBe(1);
    expect(gibOf("512Mi")).toBeNull();
    expect(quotaHours(1, 420)).toBe(420);
    expect(quotaHours(2, 420)).toBe(210);
    expect(configuredDaemonMemory(makeRepo({}))).toBeNull();
  });
});

describe("the real repo", () => {
  it("sizes the sweeper at 1Gi, a size Hobby allows", () => {
    expect(configuredDaemonMemory(realRepoRoot)).toBe("1Gi");
    expect(checkDaemonMemory(realRepoRoot)).toEqual([]);
  });
});
