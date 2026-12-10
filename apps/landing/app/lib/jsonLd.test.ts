import { readFileSync } from "node:fs";
import { join } from "node:path";
import { validateJsonLd } from "@bullpen/contracts";
import { describe, expect, it } from "vitest";
import { isPart, parseSeries, type SeriesEntry, type SeriesPart } from "../../lib/series.js";
import { buildJsonLd } from "./jsonLd.js";

const repoRoot = join(import.meta.dirname, "..", "..", "..", "..");
const real = parseSeries(readFileSync(join(repoRoot, "content", "series.json"), "utf8"));

type Node = Record<string, unknown>;
type Graph = { "@graph": Node[] };
const nodes = (page: Parameters<typeof buildJsonLd>[0], parts: SeriesEntry[]) => (buildJsonLd(page, parts) as Graph)["@graph"];
const types = (page: Parameters<typeof buildJsonLd>[0], parts: SeriesEntry[]) => nodes(page, parts).map((node) => node["@type"]);
const seriesNode = (parts: SeriesEntry[]) => nodes("home", parts).find((node) => node["@type"] === "CreativeWorkSeries")!;

const part = (n: number, status: SeriesPart["status"], headline?: string): SeriesPart => ({
  kind: "part",
  part: n,
  title: `Part ${n} title`,
  ...(headline === undefined ? {} : { headline }),
  status,
  url: status === "published" ? `https://tiarebalbi.com/en/blog/part-${n}` : "",
  introduced: "X",
  date: status === "published" ? `2026-10-0${n}` : null,
});

describe("buildJsonLd: home", () => {
  it("is a WebSite, a CreativeWorkSeries and the SoftwareSourceCode, and validates", () => {
    expect(types("home", real)).toEqual(["WebSite", "CreativeWorkSeries", "SoftwareSourceCode"]);
    expect(validateJsonLd(buildJsonLd("home", real)).valid).toBe(true);
  });

  it("lists the six published parts and the published bonus, each with a date", () => {
    expect(real.filter(isPart).filter((p) => p.status === "published").map((p) => [p.part, p.date])).toEqual([[1, "2026-10-04"], [2, "2026-10-11"], [3, "2026-10-19"], [4, "2026-10-26"], [5, "2026-12-03"], [6, "2026-12-10"]]);
    expect(real.filter((e) => !isPart(e) && e.status === "published").map((e) => e.date)).toEqual(["2026-11-11"]);
    expect((seriesNode(real).hasPart as Array<{ headline: string }>).map((p) => p.headline)).toHaveLength(7);
  });

  it("lists Parts 1 to 6 and the bonus with each post's real headline, URL and date, the bonus between Part 4 and Part 5", () => {
    expect(seriesNode(real).hasPart).toEqual([
      {
        "@type": "BlogPosting",
        headline: "When to Use Microservices in 2026: Scaling Alone Is No Longer the Reason",
        url: "https://tiarebalbi.com/en/blog/when-to-use-microservices-2026",
        datePublished: "2026-10-04",
      },
      {
        "@type": "BlogPosting",
        headline: "Architecture as Code Has Three Jobs: Describe, Govern, Remember",
        url: "https://tiarebalbi.com/en/blog/architecture-as-code-describe-govern-remember",
        datePublished: "2026-10-11",
      },
      {
        "@type": "BlogPosting",
        headline: "Database per Service Is Free Now. That Is Not a Reason to Use It",
        url: "https://tiarebalbi.com/en/blog/database-per-service-free-tier-data-ownership",
        datePublished: "2026-10-19",
      },
      {
        "@type": "BlogPosting",
        headline: "The Saga Pattern Is About Time, Not Services",
        url: "https://tiarebalbi.com/en/blog/saga-pattern-time-not-services",
        datePublished: "2026-10-26",
      },
      {
        "@type": "BlogPosting",
        headline: "Every New Requirement Has a Cost. Make It Visible.",
        url: "https://tiarebalbi.com/en/blog/every-new-requirement-has-a-cost",
        datePublished: "2026-11-11",
      },
      {
        "@type": "BlogPosting",
        headline: "The market open: where the work waits",
        url: "https://tiarebalbi.com/en/blog/market-open-where-the-work-waits",
        datePublished: "2026-12-03",
      },
      {
        "@type": "BlogPosting",
        headline: "What Held, What Broke",
        url: "https://tiarebalbi.com/en/blog/what-held-what-broke-architecting-2026",
        datePublished: "2026-12-10",
      },
    ]);
  });

  it("falls back to the short title when a part has no headline", () => {
    const parts = [part(1, "published", "The real headline"), part(2, "published")];
    expect((seriesNode(parts).hasPart as Array<{ headline: string }>).map((p) => p.headline)).toEqual(["The real headline", "Part 2 title"]);
  });

  it("lists a part only once it is published, in part order, and not the next one or the planned ones", () => {
    const parts = [part(2, "published"), part(1, "published"), part(3, "next"), part(4, "planned")];
    expect((seriesNode(parts).hasPart as Array<{ headline: string }>).map((p) => p.headline)).toEqual(["Part 1 title", "Part 2 title"]);
  });

  it("leaves hasPart out altogether when nothing is published, and the graph still validates", () => {
    const parts = [part(1, "next"), part(2, "planned")];
    expect(seriesNode(parts)).not.toHaveProperty("hasPart");
    expect(validateJsonLd(buildJsonLd("home", parts)).valid).toBe(true);
  });

  it("describes the code with its repository and language, and claims no license the repo does not declare", () => {
    const source = nodes("home", real).find((node) => node["@type"] === "SoftwareSourceCode")!;
    expect(source).toMatchObject({ codeRepository: "https://github.com/tiarebalbi/bullpen", programmingLanguage: "TypeScript" });
    expect(source).not.toHaveProperty("license");
  });

  it("names the author with the profiles the site itself links, and still links no series page that does not resolve", () => {
    expect(seriesNode(real)).toMatchObject({
      name: "Architecting Software in 2026",
      inLanguage: "en",
      author: { "@type": "Person", name: "Tiarê Balbi Bonamini", url: "https://tiarebalbi.com", sameAs: ["https://github.com/tiarebalbi"] },
    });
    expect(seriesNode(real)).not.toHaveProperty("url");
  });
});

describe("buildJsonLd: the other pages", () => {
  it("/architecture is a WebPage about Bullpen that is part of the series", () => {
    expect(types("architecture", real)).toEqual(["WebPage"]);
    const [page] = nodes("architecture", real);
    expect(page).toMatchObject({
      about: { "@type": "SoftwareSourceCode", name: "Bullpen" },
      isPartOf: { "@type": "CreativeWorkSeries", name: "Architecting Software in 2026" },
    });
  });

  it("/privacy is a plain WebPage, with no series", () => {
    expect(types("privacy", real)).toEqual(["WebPage"]);
    expect(JSON.stringify(buildJsonLd("privacy", real))).not.toContain("CreativeWorkSeries");
  });
});

describe("buildJsonLd: planned dates", () => {
  // No real entry is planned any more (the series is complete), so a planned Part 6 is made here, to keep the rule tested.
  const plannedPart: SeriesEntry = { kind: "part", part: 6, title: "What held, what broke", status: "planned", url: "", date: null, introduced: "The diff and the full bill", plannedDate: "2026-12-10" };
  const withPlan: SeriesEntry[] = [...real.filter((entry) => !(isPart(entry) && entry.part === 6)), plannedPart];
  const planned = withPlan.flatMap((entry) => (entry.plannedDate ? [entry.plannedDate] : []));

  it("never writes a planned date, or the word, anywhere in the graph", () => {
    expect(planned).toEqual(["2026-12-10"]);
    for (const page of ["home", "architecture", "privacy"] as const) {
      const text = JSON.stringify(buildJsonLd(page, withPlan));
      for (const date of planned) expect(text).not.toContain(date);
      expect(text).not.toMatch(/planned/i);
    }
  });

  it("is the same graph whatever the planned dates are, or whether there are any", () => {
    const moved = withPlan.map((entry) => (entry.plannedDate ? { ...entry, plannedDate: "2031-01-01" } : entry));
    const stripped = withPlan.map(({ plannedDate: _planned, ...entry }) => entry as SeriesEntry);
    expect(buildJsonLd("home", moved)).toEqual(buildJsonLd("home", withPlan));
    expect(buildJsonLd("home", stripped)).toEqual(buildJsonLd("home", withPlan));
  });

  it("lists a published bonus with its real date and headline, between Part 4 and Part 5, and an unpublished one not at all", () => {
    const bonus = (status: "next" | "published"): SeriesEntry => ({
      kind: "bonus",
      moment: "bonus-handles",
      title: "Changing the plan mid-flight",
      headline: "Every New Requirement Has a Cost. Make It Visible.",
      status,
      url: status === "published" ? "https://tiarebalbi.com/en/blog/the-bonus" : "",
      introduced: "X",
      date: status === "published" ? "2026-11-11" : null,
      ...(status === "next" ? { plannedDate: "2026-11-11" } : {}),
    });
    const series = [part(4, "published"), bonus("published"), part(5, "planned")];
    const parts = seriesNode(series).hasPart as Array<{ headline: string; datePublished: string }>;
    expect(parts.map((p) => p.headline)).toEqual(["Part 4 title", "Every New Requirement Has a Cost. Make It Visible."]);
    expect(parts[1]!.datePublished).toBe("2026-11-11");
    expect(seriesNode([part(4, "published"), bonus("next"), part(5, "planned")]).hasPart).toHaveLength(1);
  });
});
