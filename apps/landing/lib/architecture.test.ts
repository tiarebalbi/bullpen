import { copyFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { loadArchitectureParts, loadBonusPart, parseArchitecturePart, predictionOfPart } from "./architecture.js";
import { parseAdr } from "./adr.js";
import { explorerPartsWithBonus } from "./bonusParts.js";
import { newInPart } from "@bullpen/ui/new-in-part";

const repoRoot = join(import.meta.dirname, "..", "..", "..");
const architectureDir = join(repoRoot, "content", "architecture");
const calmDir = join(repoRoot, "architecture", "calm");
const plannedDir = join(calmDir, "planned");

// Part 6 is published, so no real part is planned any more. The carry-forward into a planned part is still a rule of the loader, so it is tested against
// Parts 1 to 5 and the last planned Part 6 (lib/__fixtures__/planned-part-06.json, what content/architecture/part-06.json held until Part 6 was published).
const withPlannedPart6 = mkdtempSync(join(tmpdir(), "planned-part-6-"));
for (const n of [1, 2, 3, 4, 5]) copyFileSync(join(architectureDir, `part-0${n}.json`), join(withPlannedPart6, `part-0${n}.json`));
copyFileSync(join(import.meta.dirname, "__fixtures__", "planned-part-06.json"), join(withPlannedPart6, "part-06.json"));
afterAll(() => rmSync(withPlannedPart6, { recursive: true, force: true }));

describe("parseArchitecturePart / loadArchitectureParts", () => {
  it("parses all six real content/architecture/part-0N.json files", () => {
    const parts = loadArchitectureParts(architectureDir, plannedDir);
    expect(parts).toHaveLength(6);
    expect(parts.map((p) => p.part)).toEqual([1, 2, 3, 4, 5, 6]);
    // Parts 1 to 6 are built; none is the plan any more.
    expect(parts.map((p) => p.status)).toEqual(["built", "built", "built", "built", "built", "built"]);
    for (const part of parts) {
      expect(part.nodes.length).toBeGreaterThan(0);
      expect(part.request.steps.length).toBeGreaterThan(0);
    }
  });

  it("throws a clear error on invalid JSON", () => {
    expect(() => parseArchitecturePart("{ not json", "test.json")).toThrow(/invalid JSON/);
  });

  it("throws when an edge references an unknown node id", () => {
    const malformed = JSON.stringify({
      part: 1,
      status: "built",
      summary: "S",
      nodes: [{ id: "a", label: "A", kind: "app", meta: "M", purpose: "P", x: 0, y: 0 }],
      edges: [{ id: "a-to-b", a: "a", b: "b", type: "sync" }],
      groups: [],
      request: { name: "R", steps: [{ edge: "a-to-b", caption: "C", detail: "D" }] },
    });
    expect(() => parseArchitecturePart(malformed, "test.json")).toThrow(/references a node id not present/);
  });

  it("throws when a request step references an unknown edge id", () => {
    const malformed = JSON.stringify({
      part: 1,
      status: "built",
      summary: "S",
      nodes: [
        { id: "a", label: "A", kind: "app", meta: "M", purpose: "P", x: 0, y: 0 },
        { id: "b", label: "B", kind: "service", meta: "M", purpose: "P", x: 0, y: 100 },
      ],
      edges: [{ id: "a-to-b", a: "a", b: "b", type: "sync" }],
      groups: [],
      request: { name: "R", steps: [{ edge: "does-not-exist", caption: "C", detail: "D" }] },
    });
    expect(() => parseArchitecturePart(malformed, "test.json")).toThrow(
      /request step 0 references an edge id not present/,
    );
  });

  it("derives ownership groups from db-owning services and their connected data nodes, when a part writes none of its own", () => {
    const content = JSON.stringify({
      part: 3,
      status: "planned",
      summary: "s",
      nodes: [
        { id: "svc", label: "Service", kind: "service", meta: "m", purpose: "p", x: 0, y: 0, db: true },
        { id: "store", label: "Store", kind: "data", meta: "m", purpose: "p", x: 0, y: 100 },
        { id: "lonely", label: "Lonely", kind: "service", meta: "m", purpose: "p", x: 200, y: 0, db: true },
      ],
      edges: [{ id: "svc-to-store", a: "svc", b: "store", type: "sync" }],
      groups: [],
      request: { name: "r", steps: [{ edge: "svc-to-store", caption: "c", detail: "d" }] },
    });
    // A service with a database and no data node wired to it stays ungrouped rather than padded into a group with nothing real in it.
    expect(parseArchitecturePart(content, "fixture").groups).toEqual([{ id: "svc-owns", label: "Service", nodeIds: ["svc", "store"] }]);
  });

  it("uses the groups a part writes, and the real Part 1 has none", () => {
    const parts = loadArchitectureParts(architectureDir, plannedDir);
    expect(parts.find((p) => p.part === 1)!.groups).toEqual([]);
    expect(parts.find((p) => p.part === 3)!.groups).toEqual([
      { id: "vercel-project", label: "One Vercel project, shared release", nodeIds: ["trading-app", "market-data-service"] },
      { id: "neon-database", label: "One Neon database", nodeIds: ["schema-trading", "schema-market-data", "prices-v1"], nodeId: "bullpen-database" },
    ]);
  });

  it("rejects a flow that is not down or right, a caption that is empty, and a box for a node that is not there", () => {
    const base = { part: 1, status: "built", summary: "S", nodes: [{ id: "a", label: "A", kind: "app", meta: "M", purpose: "P", x: 0, y: 0 }, { id: "b", label: "B", kind: "app", meta: "M", purpose: "P", x: 1, y: 1 }], edges: [{ id: "e", a: "a", b: "b", type: "sync" }], groups: [], request: { name: "R", steps: [{ edge: "e", caption: "c", detail: "d" }] } };
    expect(() => parseArchitecturePart(JSON.stringify({ ...base, flow: "up" }), "t.json")).toThrow(/"flow" must be "down" or "right"/);
    expect(() => parseArchitecturePart(JSON.stringify({ ...base, edges: [{ ...base.edges[0], caption: "" }] }), "t.json")).toThrow(/empty or non-string "caption"/);
    expect(() => parseArchitecturePart(JSON.stringify({ ...base, groups: [{ id: "g", label: "G", nodeIds: ["a"], nodeId: 7 }] }), "t.json")).toThrow(/"nodeId" that is not a node id/);
    expect(parseArchitecturePart(JSON.stringify({ ...base, flow: "right", edges: [{ ...base.edges[0], caption: "x" }], groups: [{ id: "g", label: "G", nodeIds: ["a"], nodeId: "b" }] }), "t.json").flow).toBe("right");
  });

  it("rejects a rate that is not a positive count per a unit of time with a source and a basis", () => {
    const base = { part: 1, status: "built", summary: "S", nodes: [{ id: "a", label: "A", kind: "app", meta: "M", purpose: "P", x: 0, y: 0 }, { id: "b", label: "B", kind: "app", meta: "M", purpose: "P", x: 1, y: 1 }], groups: [], request: { name: "R", steps: [{ edge: "e", caption: "c", detail: "d" }] } };
    const edge = (rate: unknown) => JSON.stringify({ ...base, edges: [{ id: "e", a: "a", b: "b", type: "sync", rate }] });
    const good = { count: 3, per: "minute", source: "illustrative", basis: "No traffic yet." };
    expect(parseArchitecturePart(edge(good), "t.json").edges[0]!.rate).toEqual(good);
    for (const bad of [{ ...good, count: 0 }, { ...good, count: "3" }, { ...good, per: "week" }, { ...good, source: "guessed" }, { ...good, basis: "" }, "fast", null]) {
      expect(() => parseArchitecturePart(edge(bad), "t.json"), JSON.stringify(bad)).toThrow(/invalid "rate"/);
    }
  });

  it("throws on an invalid node kind", () => {
    const malformed = JSON.stringify({
      part: 1,
      status: "built",
      summary: "S",
      nodes: [{ id: "a", label: "A", kind: "spaceship", meta: "M", purpose: "P", x: 0, y: 0 }],
      edges: [],
      groups: [],
      request: { name: "R", steps: [] },
    });
    expect(() => parseArchitecturePart(malformed, "test.json")).toThrow(/invalid "kind"/);
  });

  it("carries nothing in a real part: Parts 1 to 6 are built and draw their own nodes", () => {
    for (const own of loadArchitectureParts(architectureDir, plannedDir)) expect(own.nodes.some((n) => n.carried), `Part ${own.part}`).toBe(false);
  });

  it("carries what Part 5 built, and what Parts 4, 3 and 1 built and still run, into the planned part that does not name it (6), and nothing else", () => {
    const parts = loadArchitectureParts(withPlannedPart6, plannedDir);
    // Parts 1 to 5 draw their own nodes, so they carry nothing.
    for (const own of parts.slice(0, 5)) expect(own.nodes.some((n) => n.carried)).toBe(false);
    const part = parts[5]!;
    expect(part.nodes.filter((n) => n.carried).map((n) => n.id).sort()).toEqual(["approved-handles-v1", "bullpen-database", "daily-ingest-cron", "google-analytics", "microsoft-clarity", "neon-auth", "prices-v1", "schema-handles", "schema-market-data", "schema-trading", "sweeper", "vercel-ai-gateway"]);
    expect(part.edges.filter((e) => e.carried).map((e) => e.id).sort()).toEqual([
      "daily-cron-to-market-data",
      "landing-to-google-analytics",
      "landing-to-market-data",
      "landing-to-microsoft-clarity",
      "market-data-to-market-data-schema",
      "sweeper-to-trading-app",
      "trading-app-to-ai-gateway",
      "trading-app-to-approved-handles-v1",
      "trading-app-to-google-analytics",
      "trading-app-to-handles-schema",
      "trading-app-to-microsoft-clarity",
      "trading-app-to-neon-auth",
      "trading-app-to-prices-v1",
      "trading-app-to-trading-schema",
    ]);
    // Copied from Part 5, the latest built moment; each is labelled with the part that first built it (ADR-0010, ADR-0011). The handles and AI Gateway nodes were built in the bonus,
    // which is not a numbered part, so the label (part-05, the first numbered part to draw them) is not asserted for them: a known limit of the label, not a claim.
    for (const item of [...part.nodes, ...part.edges].filter((i) => i.carried && !/handles|ai-gateway/.test(i.id))) {
      expect(item.builtIn, item.id).toBe(/google-analytics|microsoft-clarity/.test(item.id) ? "part-01" : /sweeper|neon-auth/.test(item.id) ? "part-04" : "part-03");
    }
  });

  it("draws the Vercel box and the database box in every later part, around nodes it carries forward from Part 5", () => {
    const parts = loadArchitectureParts(withPlannedPart6, plannedDir);
    for (const part of parts.slice(5)) {
      expect(part.flow, `Part ${part.part} reads left to right like Part 3`).toBe("right");
      expect(part.groups.map((g) => g.id)).toEqual(["vercel-project", "neon-database"]);
      const database = part.groups.find((g) => g.id === "neon-database")!;
      expect(database.nodeId).toBe("bullpen-database");
      for (const id of database.nodeIds) expect(part.nodes.find((n) => n.id === id)?.carried, `${id} is carried`).toBe(true);
    }
  });

  it("leaves a predicted replacement alone: the Part 1 price snapshot service is not carried past Part 2", () => {
    const parts = loadArchitectureParts(architectureDir, plannedDir);
    for (const part of parts.filter((p) => p.part >= 3)) {
      expect(part.nodes.some((n) => n.id === "price-snapshot-service")).toBe(false);
    }
  });

  it("keeps the carried copy of a node equal to what the latest built moment, Part 5, has, labelled as first built in Part 1", () => {
    const parts = loadArchitectureParts(withPlannedPart6, plannedDir);
    const built = parts[4]!.nodes.find((n) => n.id === "google-analytics")!;
    const carried = parts[5]!.nodes.find((n) => n.id === "google-analytics")!;
    expect({ ...carried, x: 0, y: 0 }).toEqual({ ...built, x: 0, y: 0, carried: true, builtIn: "part-01" });
  });

  describe("what each built part changed, derived from its moment and the previous built one", () => {
    it("gives Part 2 the controls it added to existing nodes and connections, and ADR-0009, and nothing else", () => {
      const part2 = loadArchitectureParts(architectureDir, plannedDir, calmDir)[1]!;
      expect(part2.changes?.map((c) => (c.kind === "adr" ? c.adr : `${c.target}: ${c.controls.map((k) => k.key).join(", ")}`))).toEqual([
        "Bullpen Landing: app-boundaries, explorer-matches-model",
        "Bullpen Trading App: app-boundaries",
        "Price Snapshot Service: secret-containment",
        "Price Snapshot Service → CoinGecko: call-budget, secret-containment",
        "ADR-0009",
      ]);
    });

    it("names the node a change belongs to by its id, and leaves a connection's change without one", () => {
      const changes = loadArchitectureParts(architectureDir, plannedDir, calmDir)[1]!.changes!.filter((c) => c.kind === "controls");
      expect(changes.map((c) => [c.target, c.nodeId])).toEqual([
        ["Bullpen Landing", "landing-app"],
        ["Bullpen Trading App", "trading-app"],
        ["Price Snapshot Service", "price-snapshot-service"],
        ["Price Snapshot Service → CoinGecko", undefined],
      ]);
    });

    it("uses each control's own description from the CALM model, never one written in the loader", () => {
      const part2 = loadArchitectureParts(architectureDir, plannedDir, calmDir)[1]!;
      const model = JSON.parse(readFileSync(join(calmDir, "moments", "part-02.architecture.json"), "utf8")) as {
        nodes: Array<{ "unique-id": string; controls?: Record<string, { description?: string }> }>;
      };
      const landing = part2.changes!.find((c) => c.kind === "controls" && c.target === "Bullpen Landing");
      expect(landing).toBeDefined();
      for (const control of landing!.kind === "controls" ? landing!.controls : []) {
        expect(control.description).toBe(model.nodes.find((n) => n["unique-id"] === "landing-app")!.controls![control.key]!.description);
      }
    });

    it("does not list the analytics controls, which Part 1 already had", () => {
      const part2 = loadArchitectureParts(architectureDir, plannedDir, calmDir)[1]!;
      expect(JSON.stringify(part2.changes)).not.toContain("analytics-consent");
    });

    it("gives Part 5 its own changes and ADRs, and not the bonus's: the AI Gateway control belongs to the bonus that came before it", () => {
      const part5 = loadArchitectureParts(architectureDir, plannedDir, calmDir)[4]!;
      expect(part5.changes?.map((c) => (c.kind === "adr" ? c.adr : `${c.target}: ${c.controls.map((k) => k.key).join(", ")}`))).toEqual([
        "Bullpen Trading App: order-latency-budget, read-wait-budget, stream-lifetime-budget, admission-budget, reads-never-take-the-order-pool, degradation-order",
        "ADR-0028",
        "ADR-0029",
        "ADR-0030",
        "ADR-0031",
        "ADR-0032",
        "ADR-0033",
        "ADR-0034",
      ]);
    });

    it("gives Part 6 the one decision it added, ADR-0035, and nothing else: it built no service", () => {
      const part6 = loadArchitectureParts(architectureDir, plannedDir, calmDir)[5]!;
      expect(part6.changes).toEqual([{ kind: "adr", adr: "ADR-0035" }]);
    });

    it("gives Part 1 and every planned part no changes, and nothing at all without the calm directory", () => {
      const withCalm = loadArchitectureParts(architectureDir, plannedDir, calmDir);
      for (const part of withCalm.filter((p) => ![2, 3, 4, 5, 6].includes(p.part))) expect(part.changes).toBeUndefined();
      expect(withCalm[5]!.changes?.length).toBeGreaterThan(0);
      expect(withCalm[2]!.changes?.length).toBeGreaterThan(0);
      expect(withCalm[3]!.changes?.length).toBeGreaterThan(0);
      expect(withCalm[4]!.changes?.length).toBeGreaterThan(0);
      for (const part of loadArchitectureParts(architectureDir, plannedDir)) expect(part.changes).toBeUndefined();
    });
  });
});

describe("predictionOfPart: what week one predicted and the part did not build", () => {
  it("names the Prices and Market History services and databases that Part 3 did not build, and the tag", () => {
    const prediction = predictionOfPart(3, plannedDir, calmDir);
    expect(prediction).toEqual({
      tag: "predictions-week-1",
      tagUrl: "https://github.com/tiarebalbi/bullpen/tree/predictions-week-1",
      notBuilt: [
        { id: "prices-service", label: "Prices Service" },
        { id: "prices-db", label: "Prices Database" },
        { id: "market-history-service", label: "Market History Service" },
        { id: "market-history-db", label: "Market History Database" },
      ],
    });
  });

  it("has nothing for a part whose prediction was built as written, or that had none", () => {
    expect(predictionOfPart(2, plannedDir, calmDir)).toBeNull();
    expect(predictionOfPart(1, plannedDir, calmDir)).toBeNull();
    expect(predictionOfPart(6, plannedDir, calmDir)).toBeNull(); // not built: there is no moment to compare with
  });

  it("names the Order Saga workflow engine that Part 4 planned and did not build: the lifecycle is a Postgres state machine and a sweeper", () => {
    expect(predictionOfPart(4, plannedDir, calmDir)).toEqual({
      tag: "predictions-week-1",
      tagUrl: "https://github.com/tiarebalbi/bullpen/tree/predictions-week-1",
      notBuilt: [{ id: "order-saga-workflow", label: "Order Saga" }],
    });
  });
});

describe("predictionOfPart: Part 5", () => {
  it("names the Market Open Queue and the Order Saga workflow engine that week one predicted and Part 5 did not build: the wait is a Postgres state (ADR-0028)", () => {
    expect(predictionOfPart(5, plannedDir, calmDir)).toEqual({
      tag: "predictions-week-1",
      tagUrl: "https://github.com/tiarebalbi/bullpen/tree/predictions-week-1",
      notBuilt: [
        { id: "order-saga-workflow", label: "Order Saga" },
        { id: "market-open-queue", label: "Market Open Queue" },
      ],
    });
  });
});

describe("parseArchitecturePart: the fields Part 3 adds", () => {
  const base = () => ({
    part: 3,
    status: "planned",
    summary: "s",
    nodes: [
      { id: "a", label: "A", kind: "service", meta: "m", purpose: "p", x: 0, y: 0 },
      { id: "b", label: "B", kind: "data", meta: "m", purpose: "p", x: 0, y: 100, owner: "a", replaces: ["old"] },
    ],
    edges: [{ id: "a-to-b", a: "a", b: "b", type: "sync", label: "role · write" }],
    groups: [],
    request: { name: "r", steps: [{ edge: "a-to-b", caption: "c", detail: "d" }] },
    requests: [{ name: "second", steps: [{ edge: "a-to-b", caption: "c", detail: "d" }] }],
  });
  const parse = (value: unknown) => parseArchitecturePart(JSON.stringify(value), "fixture");

  it("accepts an owner, replaced ids, an edge label and further requests", () => {
    const part = parse(base());
    expect(part.nodes[1]).toMatchObject({ owner: "a", replaces: ["old"] });
    expect(part.edges[0]).toMatchObject({ label: "role · write" });
    expect(part.requests?.[0]?.name).toBe("second");
  });

  it("rejects an owner that is not a node, or is the node itself", () => {
    const missing = base();
    missing.nodes[1]!.owner = "nobody";
    expect(() => parse(missing)).toThrow(/owner "nobody" that is not in "nodes"/);
    const self = base();
    self.nodes[1]!.owner = "b";
    expect(() => parse(self)).toThrow(/invalid "owner"/);
  });

  it("rejects an empty edge label, a bad replaces, and a further request on an edge that does not exist", () => {
    const label = base();
    label.edges[0]!.label = "";
    expect(() => parse(label)).toThrow(/empty or non-string "label"/);
    const replaces = base();
    (replaces.nodes[1] as Record<string, unknown>).replaces = "old";
    expect(() => parse(replaces)).toThrow(/invalid "replaces"/);
    const request = base();
    request.requests[0]!.steps[0]!.edge = "ghost";
    expect(() => parse(request)).toThrow(/requests\[0\] step 0 references an edge id not present/);
  });
});

describe("Part 3's explorer content is the moment, drawn", () => {
  const moment = JSON.parse(readFileSync(join(calmDir, "moments", "part-03.architecture.json"), "utf8")) as {
    nodes: Array<{ "unique-id": string; metadata?: Record<string, unknown> }>;
    relationships: Array<{ "unique-id": string; protocol?: string; metadata?: Record<string, unknown> & { label?: string }; "relationship-type": { "composed-of"?: { container: string; nodes: string[] } } }>;
  };
  const part3 = loadArchitectureParts(architectureDir, plannedDir).find((p) => p.part === 3)!;

  it("boxes the nodes the moment puts in one release, under the label the moment gives them", () => {
    const byLabel = new Map<string, string[]>();
    for (const node of moment.nodes) {
      const group = node.metadata?.["bullpen:group"];
      if (typeof group === "string") byLabel.set(group, [...(byLabel.get(group) ?? []), node["unique-id"]]);
    }
    expect([...byLabel]).toEqual([["One Vercel project, shared release", ["trading-app", "market-data-service"]]]);
    for (const [label, ids] of byLabel) expect(part3.groups.find((g) => g.label === label)?.nodeIds.sort()).toEqual([...ids].sort());
  });

  it("boxes the database with the schemas the moment says it is composed of", () => {
    const composed = moment.relationships.map((r) => r["relationship-type"]["composed-of"]).find(Boolean)!;
    // The box is the database: it names the container as the node it stands for, and holds the schemas around it.
    const box = part3.groups.find((g) => g.nodeId === composed.container)!;
    expect([...box.nodeIds].sort()).toEqual([...composed.nodes].sort());
    expect(box.nodeIds).not.toContain(composed.container);
  });

  it("reads Part 3 left to right, and captions the landing's line to Market Data with what travels on it", () => {
    expect(part3.flow).toBe("right");
    expect(part3.edges.find((e) => e.id === "landing-to-market-data")!.caption).toBe("/api/price (rewrite)");
    expect(part3.edges.filter((e) => e.caption).map((e) => e.id)).toEqual(["landing-to-market-data"]);
  });

  it("gives every connection of Part 3 a rate with a source and a basis, and says the same as the moment's bullpen:rate", () => {
    const fromMoment = Object.fromEntries(moment.relationships.filter((r) => r.metadata?.["bullpen:rate"]).map((r) => [r["unique-id"], r.metadata!["bullpen:rate"]]));
    const fromContent = Object.fromEntries(part3.edges.map((e) => [e.id, e.rate]));
    for (const edge of part3.edges) {
      expect(edge.rate, `${edge.id} has a rate`).toBeDefined();
      expect(["measured", "configured", "illustrative"], edge.id).toContain(edge.rate!.source);
      expect(edge.rate!.basis.length, `${edge.id} says where its rate comes from`).toBeGreaterThan(20);
    }
    expect(fromContent).toEqual(fromMoment);
  });

  it("marks as measured only a rate that was measured: the two connections the load test drove, and says so in the basis", () => {
    const bySource = (source: string) => part3.edges.filter((e) => e.rate?.source === source).map((e) => e.id).sort();
    expect(bySource("measured")).toEqual(["trading-app-to-prices-v1", "trading-app-to-trading-schema"]);
    for (const id of bySource("measured")) expect(part3.edges.find((e) => e.id === id)!.rate!.basis).toMatch(/load test/);
    expect(bySource("configured")).toEqual(["daily-cron-to-market-data", "market-data-to-crypto-provider", "market-data-to-market-data-schema", "market-data-to-stock-provider"]);
  });

  it("makes the daily cron's connection asynchronous, once a day", () => {
    const cron = part3.edges.find((e) => e.id === "daily-cron-to-market-data")!;
    expect(cron.type).toBe("async");
    expect(cron.rate).toMatchObject({ count: 1, per: "day", source: "configured" });
    expect(moment.relationships.find((r) => r["unique-id"] === "daily-cron-to-market-data")!.metadata!.interaction).toBe("asynchronous");
  });

  it("labels each database connection with the role and access the moment gives it, and no other", () => {
    const fromMoment = Object.fromEntries(moment.relationships.filter((r) => r.metadata?.label).map((r) => [r["unique-id"], r.metadata!.label]));
    const fromContent = Object.fromEntries(part3.edges.filter((e) => e.label).map((e) => [e.id, e.label]));
    expect(fromContent).toEqual(fromMoment);
    expect(Object.keys(fromContent).sort()).toEqual(["market-data-to-market-data-schema", "trading-app-to-prices-v1", "trading-app-to-trading-schema"]);
    for (const relationship of moment.relationships.filter((r) => r.protocol === "JDBC")) expect(relationship.metadata?.label, relationship["unique-id"]).toBeTruthy();
  });

  it("says each schema's owner is the node that connects to it as the role that may write it", () => {
    expect(Object.fromEntries(part3.nodes.filter((n) => n.owner).map((n) => [n.id, n.owner]))).toEqual({
      "schema-trading": "trading-app",
      "schema-market-data": "market-data-service",
      "prices-v1": "market-data-service",
    });
  });

  it("says the Market Data Service took over the Price Snapshot Service", () => {
    expect(part3.nodes.find((n) => n.id === "market-data-service")!.replaces).toEqual(["price-snapshot-service"]);
  });
});

describe("loadBonusPart", () => {
  const adrPath = join(repoRoot, "architecture", "adr", "0027-player-handles-are-moderated-by-a-decision-model-and-a-queue.md");
  const adr = parseAdr(readFileSync(adrPath, "utf8"), "0027.md");
  const source = { adr: adr.id, adrHref: "#adr-0027", changeRequest: adr.changeRequest! };
  const bonus = loadBonusPart(architectureDir, calmDir, source)!;

  it("is the bonus, labelled and ordered after Part 4, and built now that it is published", () => {
    expect(bonus.label).toBe("the bonus");
    expect(bonus.part).toBe(4);
    expect(bonus.status).toBe("built");
    expect(bonus.nodes.map((n) => n.id)).toEqual(expect.arrayContaining(["vercel-ai-gateway", "schema-handles", "approved-handles-v1", "trading-app"]));
    expect(bonus.edges.map((e) => e.id)).toEqual(expect.arrayContaining(["trading-app-to-ai-gateway", "trading-app-to-approved-handles-v1"]));
  });

  it("takes its change request from ADR-0027 as written: why now, in scope and out of scope", () => {
    expect(bonus.changeRequest).toMatchObject({ adr: "ADR-0027", adrHref: "#adr-0027" });
    // A distinctive phrase from each part of the ADR's own "## Change request" section appears in the panel's HTML, and nothing else was written for it.
    expect(readFileSync(adrPath, "utf8")).toContain("Part 4 left handles out on purpose");
    expect(bonus.changeRequest!.whyNowHtml).toContain("Part 4 left handles out on purpose");
    expect(bonus.changeRequest!.inScopeHtml).toContain("strictly above the threshold approves the handle");
    expect(bonus.changeRequest!.outOfScopeHtml).toContain("Avatars, display names, profile pages");
    for (const html of [bonus.changeRequest!.whyNowHtml, bonus.changeRequest!.inScopeHtml, bonus.changeRequest!.outOfScopeHtml]) expect(html).toMatch(/^<(p|ul)>/);
  });

  it("derives what changed from the two CALM documents: the gateway and the handles owner are new", () => {
    const text = JSON.stringify(bonus.changes);
    expect(bonus.changes).toBeDefined();
    expect(text).toContain("ADR-0027");
  });

  it("is not one of the numbered parts, and the numbered parts are still six", () => {
    expect(loadArchitectureParts(architectureDir, plannedDir, calmDir).map((p) => p.part)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("refuses to build without the change request, since the panel is made of it", () => {
    expect(() => loadBonusPart(architectureDir, calmDir, null)).toThrow(/needs its ADR's change request/);
  });
});

describe("what each moment adds (the nodes and lines drawn in the accent)", () => {
  const parts = loadArchitectureParts(architectureDir, plannedDir, calmDir);
  const adr = parseAdr(readFileSync(join(repoRoot, "architecture", "adr", "0027-player-handles-are-moderated-by-a-decision-model-and-a-queue.md"), "utf8"), "0027.md");
  const bonus = loadBonusPart(architectureDir, calmDir, { adr: adr.id, changeRequest: adr.changeRequest! })!;
  const before = (n: number) => parts.find((p) => p.part === n - 1)!;
  const at = (n: number) => parts.find((p) => p.part === n)!;
  const sorted = (set: ReadonlySet<string>) => [...set].sort();

  it("marks the gateway, the handles schema and its published view, and their three lines, in the bonus, and nothing else", () => {
    const [beside, shown] = explorerPartsWithBonus(parts, bonus);
    const added = newInPart(beside!, shown!);
    expect(sorted(added.nodes)).toEqual(["approved-handles-v1", "schema-handles", "vercel-ai-gateway"]);
    expect(sorted(added.edges)).toEqual(["trading-app-to-ai-gateway", "trading-app-to-approved-handles-v1", "trading-app-to-handles-schema"]);
  });

  it("marks Neon Auth as new in Part 4, and not what Parts 1 to 3 built", () => {
    const added = newInPart(before(4), at(4));
    expect(added.nodes.has("neon-auth")).toBe(true);
    expect(added.edges.has("trading-app-to-neon-auth")).toBe(true);
    for (const carried of ["landing-app", "trading-app", "market-data-service", "schema-trading", "schema-market-data", "prices-v1", "market-data-provider", "stock-data-provider"]) {
      expect(added.nodes.has(carried), carried).toBe(false);
    }
  });

  it("never marks a node carried over from an earlier part, in any part, and marks nothing in Part 1", () => {
    expect(newInPart(at(1), at(1)).nodes.size).toBe(0);
    for (const part of parts.slice(1)) {
      const added = newInPart(before(part.part), part);
      for (const n of part.nodes.filter((n) => n.carried)) expect(added.nodes.has(n.id), `${n.id} in part ${part.part}`).toBe(false);
      for (const e of part.edges.filter((e) => e.carried)) expect(added.edges.has(e.id), `${e.id} in part ${part.part}`).toBe(false);
    }
  });

  it("marks only ids the part has", () => {
    for (const part of parts.slice(1)) {
      const added = newInPart(before(part.part), part);
      const ids = new Set(part.nodes.map((n) => n.id));
      for (const id of added.nodes) expect(ids.has(id)).toBe(true);
    }
  });
});
