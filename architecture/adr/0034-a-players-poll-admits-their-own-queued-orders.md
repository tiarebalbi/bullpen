# ADR-0034: A player's poll admits their own queued orders

## Status

Accepted

## Date

2026-12-08

## Summary

A player's poll admits their own queued orders

## Part

5

## Context

ADR-0028 made the sweep the only thing that admits an order waiting in `queued_for_open`: `admitQueuedOrder` has one caller, the sweep. ADR-0018 made the sweeper a daemon, and ADR-0033 recorded that the daemon stopped when its memory quota ran out and that it is still stopped. With
the daemon stopped, nothing admits a queued order. A player's own poll, `advanceAccount`, moved only `accepted` orders along, so an order placed overnight stayed queued through the open and after it, reserved and not traded, until someone ran a sweep. The daemon must not be the only admission path.

## Decision

While the market is open, a player's status poll admits that account's own `queued_for_open` orders before it does the rest of its work.

- **In `advanceAccount`** (`packages/db-trading/src/orders/player.ts`), when the market is open at the poll's time, it selects the account's queued orders, oldest first, and calls `admitQueuedOrder` on each. An admitted order is `accepted`, so the poll's existing step
  dispatches it to the venue, the venue's fills are delivered and the reservation is released, all in the same poll.
- **One admission, not two.** `admitQueuedOrder` is unchanged: the same row lock, the same conditional update, the same top-up or reject rule when the new close is above the reserved ceiling (ADR-0028). Cash only moves between available and reserved, so Part 4's invariants hold on this path as on the sweep's.
- **Bounded: 10 admissions per poll** (`POLL_ADMIT_CAP`), oldest first. An admission is one short transaction. The figure of about 10 ms is worked out from Part 5's 100 admissions inside one second (about 10 ms or less each), not a separate measurement, so ten add about 100 ms or less to a poll. The sweep's 100 a pass, with its 8 s budget, fits a daemon, not a request. A player with more than ten
  queued orders has the rest admitted by their next poll, about three seconds later. There is no time budget: the poll is one account's work and the count bounds it.
- **A failed admission does not fail the poll.** It is counted and the order stays queued and reserved; the next poll or the sweep admits it.
- **The sweep is unchanged.** The poll and the sweep can run on the same order at once: both take the order's row lock and admit only if it is still queued, so one of them admits it and the other finds it already admitted. Dispatch after that was already idempotent.
- **The poll stays on the read pool**, as `GET /api/orders` already is (ADR-0030). It already writes there (dispatch, fills, releases); admission is the same kind of bounded write, and a poll runs its steps one after another, so it holds one of the pool's 4 connections at a time.

## Consequences

- With the daemon stopped, a queued order is admitted by its owner's next poll after 9:30 ET, with no sweep running. When the daemon or a scheduled sweep runs, it admits the rest.
- **A player who never opens the app waits.** Their queued order stays queued until a sweep runs. The poll is a second path, not a replacement for the first.
- **More writes land on the read pool at the busiest moment.** Every open screen polls at 9:30 and each poll may now admit up to ten orders. A poll that cannot get a connection within the pool's 2 s fails like any other read at the open, and its orders stay queued for the next poll
  or the sweep. This ADR adds no measurement of that: the Part 5 load figures were taken with the sweep as the only admitter and are not restated here.
- **This is the first step towards the January decision** recorded in ADR-0033, to run the daemon part-time or remove it. It makes removing it possible without orders waiting for ever. It does not make that decision.
- `advanceAccount` gains an optional fourth argument for the market-open test and the cap, so a test whose database clock is the real one can say whether the market is open, as the sweep's tests do. The route does not pass it.

## Alternatives

- **Move the poll's writes to the order pool.** Rejected: ADR-0030 put the account poll on the read pool on purpose, and a test pins which handler uses which pool. Changing that is a decision for its own ADR.
- **Admit in the poll without a cap.** Rejected: a poll must stay bounded, and an account can hold many queued orders.
- **A second admission implementation for the poll.** Rejected: two copies of the price rule would drift apart, and the conditional update on the order is what makes a race safe.
- **Run the sweep from a scheduled workflow again.** ADR-0033 ended on 2026-12-03 and the daemon is the owner's to restart; neither is changed here.

## What would flip it

- A measurement showing the read pool's connections are held too long at the open by polls that admit: admission would move to a path with its own bound.
- The daemon running again at the 9:30 open reliably: the poll's admission would then only cover the gap between sweeps, and could be removed or kept as the fallback.

Wording of the 10 ms figure clarified 2026-12-10; the decision is unchanged.

## Links

- ADR-0028 (queued orders are admitted in batches at the open; this adds a second path to it), ADR-0018 (the sweeper is a daemon that calls a route; the player's requests move a healthy order), ADR-0030 (reads and orders get separate pools), ADR-0033 (the daemon stopped; the January choice), ADR-0017 and ADR-0019 (the order lifecycle and its invariants).
- `packages/db-trading/src/orders/player.ts`, `architecture/fitness/src/db-integration/orders-queued-poll.int.test.ts`.
