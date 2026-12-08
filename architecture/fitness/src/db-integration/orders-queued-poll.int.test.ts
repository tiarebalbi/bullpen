/**
 * A player's own poll admits their queued orders (ADR-0034). The daemon stopped and was the only admission path; advanceAccount now admits the account's own
 * `queued_for_open` orders, oldest first, up to POLL_ADMIT_CAP, through the same admitQueuedOrder the sweep uses. Every test runs against real Postgres, and after
 * every test Part 4's invariants (ADR-0017, ADR-0019) are checked on every account the test made.
 */
import pg from "pg";
import { afterAll, afterEach, describe, expect, inject, it } from "vitest";
import { DerivedVenue, POLL_ADMIT_CAP, advanceAccount, dbPriceSource, placePlayerOrder, requestCancel, tick, type Hooks } from "@bullpen/db-trading";
import { world } from "./orders-harness.js";

const w = world(inject("dbUrls"));
afterAll(() => w.close());
afterEach(async () => {
  // Leave nothing queued for the next test's sweep: cancel what is still waiting, through the lifecycle, then check the invariants.
  const left = await w.trading.query<{ order_id: string }>("SELECT order_id FROM trading.orders WHERE status = 'queued_for_open'");
  for (const row of left.rows) await requestCancel(w.trading, row.order_id, new Date());
  await w.assertInvariants();
});

// Saturday 2026-11-14 10:00 ET: closed. Orders are placed then; the polls below run on the real clock with the market treated as open or closed, because the
// database stamps rows with its own now() (the same reason the sweep's tests pass `isOpen`).
const SATURDAY = new Date("2026-11-14T15:00:00Z");
const OPEN = { isOpen: () => true };
const CLOSED = { isOpen: () => false };

const place = (accountId: string, symbol: string, quantity: string, key: string) => placePlayerOrder(w.trading, accountId, { symbol, quantity, clientOrderId: key }, SATURDAY);
const poll = (accountId: string, options: Parameters<typeof advanceAccount>[3] = OPEN) => advanceAccount(w.trading, accountId, new Date(), options);
const sweepPass = (hooks: Hooks = {}) => tick(w.trading, new DerivedVenue(w.trading, { seed: 1, prices: dbPriceSource(w.marketData), partialRate: 0 }), new Date(), hooks, { isOpen: () => true });
const state = async (orderId: string): Promise<string> => String((await w.order(orderId)).status);
/** The order's event kinds in order, with a run of the same kind (a venue that fills in parts) counted once. */
const kinds = async (orderId: string): Promise<string[]> => (await w.trading.query("SELECT kind FROM trading.order_events WHERE order_id = $1 ORDER BY event_id", [orderId])).rows.map((r) => r.kind as string).filter((k, i, all) => k !== all[i - 1]);
const acceptedEvents = async (orderId: string): Promise<number> => Number((await w.trading.query("SELECT count(*) AS n FROM trading.order_events WHERE order_id = $1 AND kind = 'accepted'", [orderId])).rows[0].n);
async function pollUntilFilled(accountId: string, orderId: string): Promise<void> {
  for (let i = 0; i < 20 && (await state(orderId)) !== "filled"; i += 1) await poll(accountId);
}

/** A stock whose last close is 100 and a player with `cash`. */
async function stock(cash: string, close = "100"): Promise<{ symbol: string; accountId: string }> {
  const symbol = w.symbol();
  await w.endOfDayPrice(symbol, close, { ageHours: 20 });
  return { symbol, accountId: await w.account(cash) };
}

describe("the market is closed", () => {
  it("a poll leaves a queued order queued: no events, no fills, the reservation untouched", async () => {
    const { symbol, accountId } = await stock("10000");
    const { orderId } = await place(accountId, symbol, "10", "c1");
    const result = await poll(accountId, CLOSED);
    expect(result).toMatchObject({ admitted: 0, toppedUp: 0, admissionRejected: 0, placed: 0, errors: 0 });
    expect(await state(orderId)).toBe("queued_for_open");
    expect(await kinds(orderId)).toEqual(["queued_for_open"]);
    expect(await w.count("fills", orderId)).toBe(0);
    expect(await w.reservation(orderId)).toMatchObject({ reserved: "1050.00000000", released_at: null });
    expect(await w.buyingPower(accountId)).toBe("8950.00000000");
  });
});

describe("the market is open", () => {
  it("one poll admits the order and hands it to the venue; later polls fill it and the reservation is spent and released to the cent", async () => {
    const { symbol, accountId } = await stock("10000");
    const { orderId } = await place(accountId, symbol, "10", "o1");
    const first = await poll(accountId);
    expect(first).toMatchObject({ admitted: 1, toppedUp: 0, admissionRejected: 0, placed: 1, errors: 0 });
    expect(await state(orderId)).not.toBe("queued_for_open");
    expect(await state(orderId)).not.toBe("accepted"); // dispatched in the same poll
    await pollUntilFilled(accountId, orderId);
    expect(await state(orderId)).toBe("filled");
    expect(await kinds(orderId)).toEqual(["queued_for_open", "accepted", "working", "fill", "released"]);
    // 10 shares at 100: 1,000 spent, the 50 held above it comes back.
    expect(await w.reservation(orderId)).toMatchObject({ reserved: "1050.00000000", spent: "1000.00000000", released: "50.00000000" });
    expect(await w.buyingPower(accountId)).toBe("9000.00000000");
    expect(await w.position(accountId, symbol)).toBe("10.00000000");
  });
});

describe("the price rule through the poll (the sweep's edge cases)", () => {
  it("a gap above the ceiling (a new close of 120) tops the reservation up to the cent and the order fills at 120", async () => {
    const { symbol, accountId } = await stock("10000");
    const { orderId } = await place(accountId, symbol, "10", "g1");
    await w.endOfDayPrice(symbol, "120", { ageHours: 1 });
    expect(await poll(accountId)).toMatchObject({ admitted: 1, toppedUp: 1, admissionRejected: 0 });
    expect(await w.reservation(orderId)).toMatchObject({ reserved: "1260.00000000" });
    await pollUntilFilled(accountId, orderId);
    // Held 1,260, spent 1,200 at 120: 60 comes back, so 10,000 - 1,200.
    expect(await w.reservation(orderId)).toMatchObject({ reserved: "1260.00000000", spent: "1200.00000000", released: "60.00000000" });
    expect(await w.buyingPower(accountId)).toBe("8800.00000000");
    expect((await w.trading.query("SELECT price::text FROM trading.fills WHERE order_id = $1", [orderId])).rows[0].price).toBe("120.00000000");
    expect(await kinds(orderId)).toEqual(["queued_for_open", "topped_up", "accepted", "working", "fill", "released"]);
  });

  it("a gap inside the ceiling (104 against 105) needs no top-up", async () => {
    const { symbol, accountId } = await stock("10000");
    const { orderId } = await place(accountId, symbol, "10", "g2");
    await w.endOfDayPrice(symbol, "104", { ageHours: 1 });
    expect(await poll(accountId)).toMatchObject({ admitted: 1, toppedUp: 0 });
    expect(await w.reservation(orderId)).toMatchObject({ reserved: "1050.00000000" });
  });

  it("a top-up that is exactly the buying power left is admitted; a hundredth short is rejected and the whole reservation returns", async () => {
    const exact = await stock("1260");
    const a = await place(exact.accountId, exact.symbol, "10", "g3");
    await w.endOfDayPrice(exact.symbol, "120", { ageHours: 1 });
    expect(await poll(exact.accountId)).toMatchObject({ admitted: 1, toppedUp: 1, admissionRejected: 0 });
    expect(await state(a.orderId)).not.toBe("queued_for_open");
    expect(await w.reservation(a.orderId)).toMatchObject({ reserved: "1260.00000000" }); // every cent of the 1,260 went to the reservation
    await pollUntilFilled(exact.accountId, a.orderId);
    expect(await w.buyingPower(exact.accountId)).toBe("60.00000000"); // 1,260 - 1,200 spent at 120

    const short = await stock("1259.99");
    const b = await place(short.accountId, short.symbol, "10", "g4");
    await w.endOfDayPrice(short.symbol, "120", { ageHours: 1 });
    expect(await poll(short.accountId)).toMatchObject({ admitted: 0, toppedUp: 0, admissionRejected: 1 });
    expect(await state(b.orderId)).toBe("rejected");
    expect(await w.reservation(b.orderId)).toMatchObject({ reserved: "1050.00000000", spent: "0.00000000", released: "1050.00000000" });
    expect(await w.buyingPower(short.accountId)).toBe("1259.99000000");
    expect(await w.count("fills", b.orderId)).toBe(0);
  });

  it("a stale close, and a missing price, reject the order and release the reservation", async () => {
    const stale = await stock("10000");
    const a = await place(stale.accountId, stale.symbol, "10", "g5");
    await w.endOfDayPrice(stale.symbol, "100", { ageHours: 1, staleClose: true });
    expect(await poll(stale.accountId)).toMatchObject({ admitted: 0, admissionRejected: 1 });
    expect(await state(a.orderId)).toBe("rejected");
    expect(await w.buyingPower(stale.accountId)).toBe("10000.00000000");

    const missing = await stock("10000");
    const b = await place(missing.accountId, missing.symbol, "10", "g6");
    await w.marketData.query("DELETE FROM market_data.quotes WHERE symbol = $1", [missing.symbol]);
    expect(await poll(missing.accountId)).toMatchObject({ admitted: 0, admissionRejected: 1 });
    expect(await state(b.orderId)).toBe("rejected");
    expect(await w.reservation(b.orderId)).toMatchObject({ released: "1050.00000000" });
    expect(await w.buyingPower(missing.accountId)).toBe("10000.00000000");
  });
});

describe("whose orders a poll touches", () => {
  it("a poll never touches another account's queued orders, reservations or buying power", async () => {
    const mine = await stock("10000");
    const theirs = await stock("10000");
    const m = await place(mine.accountId, mine.symbol, "10", "i1");
    const t = await place(theirs.accountId, theirs.symbol, "10", "i2");
    expect(await poll(mine.accountId)).toMatchObject({ admitted: 1 });
    expect(await state(m.orderId)).not.toBe("queued_for_open");
    expect(await state(t.orderId)).toBe("queued_for_open");
    expect(await kinds(t.orderId)).toEqual(["queued_for_open"]);
    expect(await w.reservation(t.orderId)).toMatchObject({ reserved: "1050.00000000", released_at: null });
    expect(await w.buyingPower(theirs.accountId)).toBe("8950.00000000");
  });
});

describe("the per-poll cap", () => {
  it("admits at most POLL_ADMIT_CAP orders, the oldest first; later polls take the rest, each order once", async () => {
    expect(POLL_ADMIT_CAP).toBe(10);
    const { symbol, accountId } = await stock("1000000");
    const ids: string[] = [];
    for (let i = 0; i < POLL_ADMIT_CAP + 3; i += 1) ids.push((await place(accountId, symbol, "1", `cap${i}`)).orderId);

    expect(await poll(accountId)).toMatchObject({ admitted: POLL_ADMIT_CAP });
    const states = await Promise.all(ids.map(state));
    expect(states.slice(0, POLL_ADMIT_CAP).every((s) => s !== "queued_for_open")).toBe(true);
    expect(states.slice(POLL_ADMIT_CAP)).toEqual(["queued_for_open", "queued_for_open", "queued_for_open"]);

    expect(await poll(accountId)).toMatchObject({ admitted: 3 });
    expect((await Promise.all(ids.map(state))).includes("queued_for_open")).toBe(false);
    for (const id of ids) expect(await acceptedEvents(id)).toBe(1);
  });

  it("takes a smaller cap when asked", async () => {
    const { symbol, accountId } = await stock("1000000");
    const ids: string[] = [];
    for (let i = 0; i < 5; i += 1) ids.push((await place(accountId, symbol, "1", `small${i}`)).orderId);
    expect(await poll(accountId, { ...OPEN, admitCap: 2 })).toMatchObject({ admitted: 2 });
    expect((await Promise.all(ids.map(state))).filter((s) => s === "queued_for_open")).toHaveLength(3);
  });
});

describe("a poll and a sweep on the same order", () => {
  it("a sweep's admission held before its commit: the poll waits on the row lock and finds it already admitted; one admission, one fill", async () => {
    const { symbol, accountId } = await stock("10000");
    const { orderId } = await place(accountId, symbol, "10", "r1");

    let release!: () => void;
    let entered!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const inside = new Promise<void>((resolve) => { entered = resolve; });
    const held: Hooks = { at: async (b) => { if (b === "admit:before-commit") { entered(); await gate; } } };

    const sweeping = sweepPass(held);
    await inside; // the sweep holds the order's row lock, admitted but not committed
    const polling = poll(accountId);
    await new Promise((r) => setTimeout(r, 150)); // the poll is now waiting on that lock
    release();
    const [swept, polled] = await Promise.all([sweeping, polling]);

    expect(swept.admitted + polled.admitted).toBe(1);
    expect(swept.admitted).toBe(1);
    expect(polled.admitted).toBe(0);
    expect(await acceptedEvents(orderId)).toBe(1);
    await pollUntilFilled(accountId, orderId);
    expect(await state(orderId)).toBe("filled");
    expect((await w.trading.query("SELECT COALESCE(sum(quantity), 0)::text AS q FROM trading.fills WHERE order_id = $1", [orderId])).rows[0].q).toBe("10.00000000"); // booked once, whatever the parts
    expect(await w.reservation(orderId)).toMatchObject({ reserved: "1050.00000000", spent: "1000.00000000", released: "50.00000000" });
  });

  it("polls and sweeps at once, over and over: each order is admitted once and filled once, and the money adds up", async () => {
    const { symbol, accountId } = await stock("1000000");
    const ids: string[] = [];
    for (let i = 0; i < 6; i += 1) ids.push((await place(accountId, symbol, "2", `rr${i}`)).orderId);
    let admitted = 0;
    for (let round = 0; round < 4; round += 1) {
      const [a, s, b] = await Promise.all([poll(accountId), sweepPass(), poll(accountId)]);
      admitted += a.admitted + s.admitted + b.admitted;
    }
    expect(admitted).toBe(6);
    for (let i = 0; i < 10; i += 1) await Promise.all([poll(accountId), sweepPass()]);
    for (const id of ids) {
      expect(await acceptedEvents(id)).toBe(1);
      // The venue may fill in parts; what must hold is that the fills add up to the quantity once, not twice.
      expect((await w.trading.query("SELECT COALESCE(sum(quantity), 0)::text AS q FROM trading.fills WHERE order_id = $1", [id])).rows[0].q).toBe("2.00000000");
      expect(await state(id)).toBe("filled");
    }
  });
});

describe("a failed admission does not fail the poll", () => {
  it("a lock timeout on the order is counted, the order stays queued and reserved, and the next poll admits it", async () => {
    const { symbol, accountId } = await stock("10000");
    const { orderId } = await place(accountId, symbol, "10", "f1");
    const impatient = new pg.Pool({ connectionString: inject("dbUrls").tradingOwner, options: "-c lock_timeout=200", max: 2 });
    const blocker = await w.trading.connect();
    try {
      await blocker.query("BEGIN");
      await blocker.query("SELECT 1 FROM trading.orders WHERE order_id = $1 FOR UPDATE", [orderId]);
      const result = await advanceAccount(impatient, accountId, new Date(), OPEN);
      expect(result).toMatchObject({ admitted: 0, errors: 1 });
    } finally {
      await blocker.query("ROLLBACK");
      blocker.release();
      await impatient.end();
    }
    expect(await state(orderId)).toBe("queued_for_open");
    expect(await w.buyingPower(accountId)).toBe("8950.00000000");
    expect(await poll(accountId)).toMatchObject({ admitted: 1, errors: 0 });
  });
});
