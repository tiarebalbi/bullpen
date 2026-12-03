import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SeriesCard } from "./SeriesCard.js";

describe("SeriesCard", () => {
  it("renders part, title, status and introduced text", () => {
    render(
      <SeriesCard
        part={1}
        title="Why distribute at all"
        status="next"
        introduced="Monorepo skeleton, architecture-as-code, and BTC-USD live via CoinGecko."
      />,
    );
    expect(screen.getByText("Part 1")).toBeInTheDocument();
    expect(screen.getByText("Next")).toBeInTheDocument();
    expect(screen.getByText("Why distribute at all")).toBeInTheDocument();
    expect(screen.getByText(/Monorepo skeleton/)).toBeInTheDocument();
  });

  it("shows 'Not yet published' and no link when there's no date/href", () => {
    render(<SeriesCard part={2} title="Architecture as code" status="planned" introduced="X" />);
    expect(screen.getByText("Not yet published")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("shows the real date and a 'See it →' link when published", () => {
    render(
      <SeriesCard
        part={1}
        title="Why distribute at all"
        status="published"
        introduced="X"
        date="2026-10-04"
        dateLabel="Oct 4, 2026"
        href="https://tiarebalbi.com/part-1"
      />,
    );
    expect(screen.queryByText("Not yet published")).not.toBeInTheDocument();
    expect(screen.getByText("Oct 4, 2026")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "See it →" });
    expect(link).toHaveAttribute("href", "https://tiarebalbi.com/part-1");
  });

  it("shows the link but no date, and not 'Not yet published', for a published part whose date is not written in yet", () => {
    render(<SeriesCard part={3} title="Who owns the data" status="published" introduced="X" date={null} href="https://tiarebalbi.com/part-3" />);
    expect(screen.getByText("Published")).toBeInTheDocument();
    expect(screen.queryByText("Not yet published")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See it →" })).toHaveAttribute("href", "https://tiarebalbi.com/part-3");
  });

  describe("a slipped date", () => {
    const hidden = (text: string) => screen.getByText(text, { exact: false });

    it("strikes the missed date before the real one on a published card, with text a screen reader hears", () => {
      const { container } = render(
        <SeriesCard part={5} title="T" status="published" introduced="X" date="2026-12-03" dateLabel="Dec 3, 2026" missedDate="2026-11-16" missedLabel="Nov 16, 2026" href="https://x.test" />,
      );
      const del = container.querySelector("del")!;
      expect(del.querySelector("time")).toHaveAttribute("datetime", "2026-11-16");
      expect(del).toHaveTextContent("Nov 16, 2026");
      expect(del.getAttribute("style")).toContain("line-through");
      expect(del.getAttribute("style")).toContain("var(--foreground-muted)");
      expect(hidden("Originally")).toBeInTheDocument();
      expect(container.querySelector("[data-missed]")).toHaveTextContent("Originally Nov 16, 2026, published Dec 3, 2026");
      expect(screen.getByText("Dec 3, 2026").getAttribute("style")).not.toContain("line-through");
    });

    it("strikes it before the planned date on a planned card", () => {
      const { container } = render(
        <SeriesCard part={6} title="T" status="planned" introduced="X" plannedLabel="Dec 10" plannedDate="2026-12-10" missedDate="2026-11-30" missedLabel="Nov 30" />,
      );
      expect(container.querySelector("del time")).toHaveAttribute("datetime", "2026-11-30");
      expect(container.querySelector("[data-planned]")).toHaveAttribute("datetime", "2026-12-10");
      expect(container.querySelector("[data-missed]")).toHaveTextContent("Originally Nov 30, now planned for Dec 10");
    });

    it("renders a card without a missed date exactly as before", () => {
      const props = { part: 5, title: "T", status: "published" as const, introduced: "X", date: "2026-12-03", dateLabel: "Dec 3, 2026", href: "https://x.test" };
      const plain = render(<SeriesCard {...props} />).container.innerHTML;
      expect(plain).not.toContain("<del");
      expect(plain).not.toContain("data-missed");
      expect(plain).toContain('<span style="font: 500 11.5px/1 var(--font-mono); color: var(--foreground-muted); white-space: nowrap;">Dec 3, 2026</span>');
      const planned = render(<SeriesCard part={6} title="T" status="planned" introduced="X" plannedLabel="Dec 10" plannedDate="2026-12-10" />).container.innerHTML;
      expect(planned).toContain("Planned for ");
      expect(planned).not.toContain("<del");
      expect(planned).not.toContain("now planned for");
    });

    it("ignores a missedDate without its label", () => {
      const { container } = render(<SeriesCard part={5} title="T" status="published" introduced="X" date="2026-12-03" dateLabel="Dec 3, 2026" missedDate="2026-11-16" />);
      expect(container.querySelector("del")).toBeNull();
    });
  });

  describe("the status chip, as the design draws it", () => {
    const styleOf = (label: string) => screen.getByText(label).getAttribute("style") ?? "";

    it("draws Published in lime, Next in the accent and Planned dashed", () => {
      const { rerender } = render(<SeriesCard part={1} title="T" status="published" introduced="X" date="2026-10-04" dateLabel="Oct 4, 2026" href="https://x.test" />);
      expect(styleOf("Published")).toContain("var(--lime-glow)");
      expect(styleOf("Published")).toContain("var(--lime-glow-foreground)");

      rerender(<SeriesCard part={2} title="T" status="next" introduced="X" />);
      expect(styleOf("Next")).toContain("var(--ember)");

      rerender(<SeriesCard part={3} title="T" status="planned" introduced="X" />);
      expect(styleOf("Planned")).toContain("dashed");
    });
  });

  it("links 'See it →' to the post for a published part, and shows 'Next' with no link and no date for the next one", () => {
    const { rerender } = render(<SeriesCard part={1} title="T" status="published" introduced="X" date="2026-10-04" dateLabel="Oct 4, 2026" href="https://tiarebalbi.com/en/blog/a-post" />);
    expect(screen.getByText("Published")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See it →" })).toHaveAttribute("href", "https://tiarebalbi.com/en/blog/a-post");

    rerender(<SeriesCard part={2} title="T" status="next" introduced="X" />);
    expect(screen.getByText("Next")).toBeInTheDocument();
    expect(screen.getByText("Not yet published")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});

describe("SeriesCard: the bonus", () => {
  const styleOf = (element: HTMLElement) => element.getAttribute("style") ?? "";
  const card = (container: HTMLElement) => container.querySelector(".bp-series-card") as HTMLElement;

  it("has a diamond and 'Bonus · Detour' where a part has its number, and no part number", () => {
    const { container } = render(<SeriesCard bonus title="Changing the plan mid-flight" status="next" introduced="X" plannedLabel="Planned · Nov 11" plannedDate="2026-11-11" />);
    expect(screen.getByText("Bonus · Detour")).toBeInTheDocument();
    expect(container.querySelector("svg[aria-hidden='true']")).not.toBeNull();
    expect(screen.queryByText(/^Part \d/)).not.toBeInTheDocument();
    expect(card(container)).toHaveAttribute("data-kind", "bonus");
  });

  it("draws the accent as a dashed border, with more weight than a part's card and the same box", () => {
    const { container, rerender } = render(<SeriesCard bonus title="T" status="next" introduced="X" />);
    const bonus = styleOf(card(container));
    expect(bonus).toContain("dashed");
    expect(bonus).toContain("var(--ember)");
    expect(bonus).toContain("min-height: 280px");
    rerender(<SeriesCard part={4} title="T" status="published" introduced="X" />);
    const part = styleOf(card(container));
    expect(part).not.toContain("dashed");
    expect(part).toContain("min-height: 280px");
    expect(card(container)).toHaveAttribute("data-kind", "part");
  });

  it("next: the Next chip, a planned date that says Planned, no link and no 'Not yet published'", () => {
    render(<SeriesCard bonus title="T" status="next" introduced="X" plannedLabel="Planned · Nov 11" plannedDate="2026-11-11" />);
    expect(screen.getByText("Next")).toBeInTheDocument();
    const planned = screen.getByText("Planned · Nov 11");
    expect(planned.tagName).toBe("TIME");
    expect(planned).toHaveAttribute("datetime", "2026-11-11");
    expect(screen.queryByText("Not yet published")).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("published: the real date and the link, and no planned date even if one is passed", () => {
    render(<SeriesCard bonus title="T" status="published" introduced="X" date="2026-11-11" dateLabel="Nov 11, 2026" href="https://tiarebalbi.com/en/blog/the-bonus" plannedLabel="Planned · Nov 11" plannedDate="2026-11-11" />);
    expect(screen.getByText("Published")).toBeInTheDocument();
    expect(screen.getByText("Nov 11, 2026")).toBeInTheDocument();
    expect(screen.queryByText(/Planned · /)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See it →" })).toHaveAttribute("href", "https://tiarebalbi.com/en/blog/the-bonus");
  });

  it("planned: the Planned chip and a date that is set apart from a published one", () => {
    render(<SeriesCard bonus title="T" status="planned" introduced="X" plannedLabel="Planned · Nov 11" plannedDate="2026-11-11" />);
    expect(screen.getAllByText("Planned")).toHaveLength(1);
    const planned = screen.getByText("Planned · Nov 11");
    expect(styleOf(planned)).toContain("dashed");
    expect(styleOf(planned)).toContain("italic");
  });
});

describe("SeriesCard: a planned date on a numbered part", () => {
  it("shows the date alone, set apart, with 'Planned for' for a screen reader", () => {
    render(<SeriesCard part={5} title="T" status="planned" introduced="X" plannedLabel="Nov 23" plannedDate="2026-11-23" />);
    const time = screen.getByText("Nov 23", { exact: false });
    expect(time.closest("time")).toHaveAttribute("datetime", "2026-11-23");
    expect(time.closest("time")!.textContent).toBe("Planned for Nov 23");
    expect(screen.queryByText("Not yet published")).not.toBeInTheDocument();
    expect(styleOf2(time.closest("time")!)).toContain("dashed");
    // the hidden text is placed against the date, which is positioned, so it cannot widen a scrolling rail
    expect(styleOf2(time.closest("time")!)).toContain("position: relative");
  });

  it("never shows a planned date as a published one: a part with a real date shows only that", () => {
    render(<SeriesCard part={1} title="T" status="published" introduced="X" date="2026-10-04" dateLabel="Oct 4, 2026" plannedLabel="Nov 23" plannedDate="2026-11-23" href="https://x.test" />);
    expect(screen.getByText("Oct 4, 2026")).toBeInTheDocument();
    expect(screen.queryByText(/Nov 23/)).not.toBeInTheDocument();
  });
});

const styleOf2 = (element: Element): string => element.getAttribute("style") ?? "";
