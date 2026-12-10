import { expect, test, type Page } from "@playwright/test";
import { validateJsonLd } from "@bullpen/contracts";

async function mockPriceRoute(page: Page): Promise<void> {
  await page.route("**/api/price/BTC-USD", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        symbol: "BTC-USD",
        price: 65432.1,
        changePercent: 2.34,
        time: new Date().toISOString(),
        source: "coingecko",
        fetchedAt: new Date().toISOString(),
      }),
    }),
  );
}

const PRODUCTION_HOST = "bullpen.tiarebalbi.com";
// The exact production .vercel.app alias is a redirect target (see
// next.config.ts), not a plain non-production host -- using it here would
// test the redirect, not noindex/robots. A preview-pattern host matches
// neither the redirect rule nor PRODUCTION_HOST.
const PREVIEW_HOST = "bullpen-landing-git-fix-landing-fidelity-tiare-balbis-projects.vercel.app";

test.describe("SEO metadata", () => {
  test("title, description, canonical and OG tags are present on production metadata", async ({ request }) => {
    const res = await request.get("/", { headers: { Host: PRODUCTION_HOST } });
    expect(res.status()).toBe(200);
    const html = await res.text();

    expect(html).toContain("<title>Bullpen: Architecting Software in 2026, Built in Public</title>");
    expect(html).toMatch(/<meta name="description" content="Bullpen is a paper-trading league/);
    expect(html).toContain(`<link rel="canonical" href="https://${PRODUCTION_HOST}/"`);
    expect(html).toContain('<meta property="og:type" content="website"');
    expect(html).toContain('<meta property="og:site_name" content="Bullpen"');
    expect(html).toContain('<meta property="og:locale" content="en_US"');
    expect(html).toMatch(/<meta property="og:image" content="https:\/\/bullpen\.tiarebalbi\.com\/opengraph-image\.png/);
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image"');
    expect(html).toMatch(/<meta name="twitter:image" content="https:\/\/bullpen\.tiarebalbi\.com\/opengraph-image\.png/);
    expect(html).toContain('<meta property="og:image:alt" content="Bullpen: Architecting Software in 2026, Built in Public"');
    expect(html).toContain('<meta name="twitter:image:alt" content="Bullpen: Architecting Software in 2026, Built in Public"');
  });

  test("the production .vercel.app alias redirects permanently to the custom domain", async ({ request }) => {
    const res = await request.get("/", { headers: { Host: "bullpen-landing.vercel.app" }, maxRedirects: 0 });
    expect(res.status()).toBe(308);
    expect(res.headers()["location"]).toBe(`https://${PRODUCTION_HOST}`);
  });

  test("noindex (X-Robots-Tag) appears on non-production hosts, not on production", async ({ request }) => {
    const prod = await request.get("/", { headers: { Host: PRODUCTION_HOST } });
    expect(prod.headers()["x-robots-tag"]).toBeUndefined();

    for (const host of [PREVIEW_HOST, "localhost:3000"]) {
      const res = await request.get("/", { headers: { Host: host } });
      expect(res.headers()["x-robots-tag"], `Host: ${host}`).toBe("noindex");
    }
  });

  test("robots.txt returns 200 with the right content per host", async ({ request }) => {
    const prod = await request.get("/robots.txt", { headers: { Host: PRODUCTION_HOST } });
    expect(prod.status()).toBe(200);
    const prodBody = await prod.text();
    expect(prodBody).toMatch(/Allow:\s*\//);
    expect(prodBody).toContain(`Sitemap: https://${PRODUCTION_HOST}/sitemap.xml`);

    const preview = await request.get("/robots.txt", { headers: { Host: PREVIEW_HOST } });
    expect(preview.status()).toBe(200);
    const previewBody = await preview.text();
    expect(previewBody).toMatch(/Disallow:\s*\//);
    expect(previewBody).not.toContain("Sitemap:");
  });

  test("sitemap.xml returns 200 with the production URL", async ({ request }) => {
    const res = await request.get("/sitemap.xml");
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("xml");
    const body = await res.text();
    expect(body).toContain(`<loc>https://${PRODUCTION_HOST}/</loc>`);
    expect(body).toContain(`<loc>https://${PRODUCTION_HOST}/architecture</loc>`);
    // Fragments aren't URLs -- only "/" and "/architecture" belong here.
    expect(body).not.toContain("#decisions");
    expect(body).not.toContain("#architecture");
    expect(body).not.toContain("#services");
  });

  test("JSON-LD parses and validates", async ({ page }) => {
    await mockPriceRoute(page);
    await page.goto("/");
    const raw = await page.locator('script[type="application/ld+json"]').textContent();
    expect(raw).toBeTruthy();
    const parsed = JSON.parse(raw!);
    const result = validateJsonLd(parsed);
    expect(result.errors).toBeNull();
    expect(result.valid).toBe(true);
  });

  test("JSON-LD lists exactly the published posts of the series, Parts 1 to 6 and the bonus after Part 4, each with its headline, URL and date", async ({ page }) => {
    await mockPriceRoute(page);
    await page.goto("/");
    const graph = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!) as { "@graph": Array<Record<string, unknown>> };
    const series = graph["@graph"].find((node) => node["@type"] === "CreativeWorkSeries")!;
    expect(series.hasPart).toEqual([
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

  test("no absolute local/CI file path appears in the rendered HTML", async ({ request }) => {
    const res = await request.get("/", { headers: { Host: PRODUCTION_HOST } });
    const html = await res.text();
    for (const leak of ["/Users/", "/vercel/", "/home/"]) {
      expect(html, `should not contain "${leak}"`).not.toContain(leak);
    }
  });

  test("the footer data line names CoinGecko, says U.S. stocks are end of day, and names no stock provider", async ({ page }) => {
    await mockPriceRoute(page);
    await page.goto("/");
    const footer = page.locator("footer");
    await expect(footer).toContainText("Market data: crypto by CoinGecko. U.S. stocks are end of day.");
    await expect(footer).not.toContainText("Alpaca");
    await expect(footer).not.toContainText("Alpha Vantage");
  });

  test("heading outline: exactly one h1, and every h3 sits inside a section that has its own h2", async ({ page }) => {
    await mockPriceRoute(page);
    await page.goto("/");
    const h1Count = await page.locator("h1").count();
    expect(h1Count).toBe(1);

    const violations = await page.evaluate(() => {
      const bad: string[] = [];
      document.querySelectorAll("h3").forEach((h3) => {
        const section = h3.closest("section");
        if (!section || !section.querySelector("h2")) {
          bad.push(h3.textContent ?? "(empty h3)");
        }
      });
      return bad;
    });
    expect(violations).toEqual([]);
  });

  test("no we/us/our pronoun or the third-person name appears outside the byline, metadata and JSON-LD", async ({
    page,
  }) => {
    await mockPriceRoute(page);
    await page.goto("/");

    const bodyText = await page.evaluate(() => {
      // Exclude the one allowed body-copy occurrence of the name (the nav
      // byline) before checking the rest of the visible body text.
      const clone = document.body.cloneNode(true) as HTMLElement;
      clone.querySelectorAll(".bp-nav__byline, script").forEach((el) => el.remove());
      return clone.innerText;
    });

    expect(bodyText).not.toMatch(/\bwe\b/i);
    // [Uu]s, not /\bus\b/i -- the voice rule bans the pronoun "us", not the
    // "US" abbreviation, which is real, correct text (e.g. "US stocks").
    expect(bodyText).not.toMatch(/\b[Uu]s\b/);
    expect(bodyText).not.toMatch(/\bour\b/i);
    expect(bodyText).not.toContain("Tiarê Balbi");
    expect(bodyText).not.toContain("Tiare Balbi");
  });

  test("opening every real ADR's modal renders no raw markdown (no backtick, no \"](\") and no we/us/our/third-person name", async ({
    page,
  }) => {
    await mockPriceRoute(page);
    for (const id of ["adr-0001", "adr-0002", "adr-0003", "adr-0005", "adr-0006", "adr-0007"]) {
      await page.goto(`/#${id}`);
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      const text = await dialog.innerText();
      expect(text, `${id} should have no literal backtick`).not.toContain("`");
      expect(text, `${id} should have no raw markdown link syntax`).not.toContain("](");
      expect(text, `${id} should not contain "we"`).not.toMatch(/\bwe\b/i);
      expect(text, `${id} should not contain "us"`).not.toMatch(/\b[Uu]s\b/);
      expect(text, `${id} should not contain "our"`).not.toMatch(/\bour\b/i);
      expect(text, `${id} should not name the author`).not.toContain("Tiarê Balbi");
      expect(text, `${id} should not name the author`).not.toContain("Tiare Balbi");
    }
  });
});
