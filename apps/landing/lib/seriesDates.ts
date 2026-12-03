import type { SeriesEntry } from "./series.js";

export interface DateProblem {
  entry: string;
  rule: "published-in-the-future" | "planned-in-the-past";
  message: string;
}

const name = (entry: SeriesEntry): string => (entry.kind === "bonus" ? "the bonus" : `part ${entry.part}`);

/** A published entry whose `date` is later than `today` (ISO, YYYY-MM-DD): the post is not live yet, so the card would show a date that has not happened. */
export function publishedInTheFuture(series: readonly SeriesEntry[], today: string): DateProblem[] {
  return series
    .filter((entry) => entry.status === "published" && entry.date !== null && entry.date > today)
    .map((entry) => ({ entry: name(entry), rule: "published-in-the-future", message: `${name(entry)} is published with date ${entry.date}, after today (${today})` }));
}

/** An unpublished entry whose `plannedDate` is before `today`: the plan has passed and the date needs moving, with the old one as `missedDate`. */
export function plannedInThePast(series: readonly SeriesEntry[], today: string): DateProblem[] {
  return series
    .filter((entry) => entry.status !== "published" && entry.plannedDate !== undefined && entry.plannedDate < today)
    .map((entry) => ({ entry: name(entry), rule: "planned-in-the-past", message: `${name(entry)} is planned for ${entry.plannedDate}, before today (${today}); move it and keep the old date as missedDate` }));
}

/** Today as a UTC calendar date, the day format the series uses. Injectable everywhere it is needed so a test never reads the clock. */
export const todayUtc = (now: Date = new Date()): string => now.toISOString().slice(0, 10);
