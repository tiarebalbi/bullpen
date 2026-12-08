# ADR-0033: Until December 1, the sweep runs from GitHub Actions

## Status

Accepted

## Date

2026-11-16

## Summary

Until Dec 1 a scheduled workflow runs the sweep

## Part

5

## Context

The production sweeper daemon stopped on 2026-11-15 with "Daemon stopped: this team used its Hobby Daemons quota of 420 GB-hours of provisioned memory for this month." ADR-0032 recorded the Hobby daemon quota as 5 Active CPU-hours and noted
the second limit on the same page, 420 GB-hours of provisioned memory a month, per team, without checking it against `vercel.json`. The sweeper is given 2 GiB per instance and provisioned around the clock: 2 GiB × 720 h is 1,440 GB-hours
a month, more than three times the 420. ADR-0018 and ADR-0032 tracked Active CPU only, and that was the gap.

At the quota Vercel stops every daemon on the team until the first of the next month (UTC). Until 2026-12-01 nothing admits queued orders at the open (ADR-0028), nothing advances open orders, and nothing releases reservations. Nothing is
lost: orders keep their state in Postgres, and the sweep route is idempotent, so a sweep that runs late does everything it would have done on time.

## Decision

Until 2026-12-01 a GitHub Actions workflow (`.github/workflows/sweep.yml`) runs the same sweeper code (`apps/sweeper/src/main.ts`) against the same production route, on a five-minute schedule. Nothing in the sweeper, the route or `vercel.json` changes.

- It runs `main` only, so a branch can never run against production, and it has no repository permissions beyond the checkout.
- Each run is `timeout --signal=TERM 280 node apps/sweeper/src/main.ts`. The sweeper loops every five seconds while orders are open, waits for the open when it is near, and leaves cleanly on SIGTERM; `timeout` ends it before the next run starts, and exit code 124 is that ending. Runs do not overlap (`concurrency`, no cancelling).
- The address is the repository variable `SWEEPER_TARGET_URL` and the token the repository secret `SWEEPER_TOKEN`. Neither is written in the file, and a fitness test fails if either is. The sweeper logs only the address's origin, never the token.
- The owner switches it on and off with the repository variable `SWEEP_FROM_ACTIONS`: only the value `on` runs it, and deleting the variable stops it with no commit. A guard step skips every run on or after 2026-12-01 UTC, so it cannot outlive the quota reset by accident.

A fitness test (`architecture/fitness/src/sweep-workflow-check.test.ts`) holds these rules against the file.

## Consequences

- **GitHub may start a scheduled run late or skip one under load.** Scheduled workflows are not a clock: a run can start several minutes after its time, and a busy period can drop runs. A queued order can therefore be admitted several minutes after 9:30 ET, and open orders advance in bursts, not every five seconds, with gaps between runs. This is worse than the daemon at its best, and it is the reason this is a stopgap.
- The stopgap spends GitHub Actions minutes: a run lasts up to 280 s every five minutes, around the clock, about 80 hours a day of runner time at the worst. On a public repository these are free; on a private one they count against the plan. The owner checks which applies before turning it on.
- It runs only after this ADR's workflow is on `main`, because it checks out `main`.
- The sweeper's `costNote` now states both Hobby daemon limits, 5 Active CPU-hours and 420 GB-hours of memory, and a test holds the note to the ledger for both.
- The lasting fix is a memory size that fits the quota, which is the owner's decision and is not made here. The sweeper's measured resident memory is reported separately.

## Alternatives

- **Vercel Pro.** Rejected for now: it spends money to cover a few weeks, and the project's rule is that cost is a check on the design and not a bill it grows into.
- **Leave it off until December.** Rejected: a queued order would not be admitted at the open for two weeks, which is what Part 5 is about.
- **Resize the daemon now.** Not done in this change: the size is the owner's decision, and a redeploy is the owner's to make.

## What would flip it

- 2026-12-01 (UTC), when the quota resets: the workflow's guard ends it and the variable is deleted.
- A sweeper sized to fit the memory quota is deployed and running: the workflow is then switched off and removed.

## Schedule cut to match the work (2026-11-16)

The first schedule ran the sweeper every five minutes, for up to 280 seconds, around the clock: about 1,400 runner-minutes a day, which the owner's GitHub Actions allowance cannot carry until December. The Decision above stands (the same sweeper, the same route, `main` only, the same gate and end date); only when it runs changes. This section supersedes "every five minutes" in it.

Every run is now `SWEEPER_EXIT_WHEN_IDLE=1`: it leaves as soon as a reply says nothing is open and no open is within 15 minutes. A queued order counts as open only while the market is open, so an empty reply before 9:30 is not the end of the work; the exit reads the reply's next open as well, and an open run waits for it. Three schedules, in UTC (the US is on standard time until December, so 9:30 ET is 14:30 UTC), with minutes off the hour because GitHub delays top-of-hour runs most:

| Cron | ET | Run |
|---|---|---|
| `22 14 * * 1-5` | 9:22 on weekdays | The open run: waits for 9:30, admits the queue in batches while orders are open, leaves when it is drained. `timeout 900`, job limit 17 minutes. |
| `7,37 15-20 * * 1-5` | 10:07 to 15:37, every 30 minutes | One pass in market hours for what is stuck: cancels, releases. `timeout 120`, job limit 4 minutes. |
| `17 */6 * * *` | every 6 hours, all week | One pass for recovery. The same limits. |

A hand run (`workflow_dispatch`) takes a `mode`: `single` (the default) gets a single pass's limits and `open` gets the open run's. On a holiday the open run reads the route's next open, finds it more than 15 minutes away, and leaves after one call. The expected cost for 16 to 30 November is about 280 runner-minutes (at most 350), from about 90 for the open runs, 132 for the market-hours passes and 59 for recovery.

What this costs, in plain words:

- **Reservations are released later.** A market buy placed during market hours still fills at once without the sweeper: the order route places it, hands it to the venue, books the fill and releases the unused reservation in the same request, and the screen's poll does the same (`placePlayerOrder` and `advanceAccount`). What waits for the sweeper is what no player's request moves: a cancel's unused reservation can stay held up to 30 minutes in market hours and up to 6 hours outside them.
- **The 15-minute cancel of idle orders now happens later as well**, up to 30 minutes in market hours and up to 6 hours outside them, since the sweeper is what notices an order that has seen no fill.
- **The open run can start late if GitHub delays it.** A late start still admits the queue, because from 9:30 the queue counts as open work, but an order is admitted later than 9:30 by as long as the delay lasts. A run that starts more than 15 minutes late has the same limit of 900 seconds, which is enough for a queue of a thousand orders (50 seconds at 100 a pass).
- **A skipped scheduled run is not retried.** The next run is the next entry in the table.

## Ended (2026-12-03)

The quota reset on 2026-12-01 and the daemon is running again: a Vercel instance started on 2026-12-03 reports `idle` replies from the production route. The workflow is removed, together with its fitness check, so nothing in the repository runs the sweeper from GitHub Actions any more. The Decision and the schedule above are left as written; they record what ran from 2026-11-16 to 2026-11-30. The owner deletes the repository variables `SWEEP_FROM_ACTIONS` and `SWEEPER_TARGET_URL` and the secret `SWEEPER_TOKEN` in GitHub, which this change cannot reach.

What did not change: the daemon still runs at 2 GiB, which is 48 GB-hours a day against the 420 GB-hour monthly quota, so the quota is spent in about nine days and the daemon stops again around 2026-12-09 unless its memory or its hours are cut. The cause that ADR-0033 was written for is still there. This section does not decide what to do about it; that is a new ADR, with the options named in the section above this one and in ADR-0032.

Correction, 2026-12-08: Vercel's usage chart shows the daemon reached about 420 GB-hours around 2026-11-09 and used nothing from Nov 10 to 25. "Stopped 2026-11-15" is when the stop was noticed in the log, not when it happened. The chart then shows about 225 GB-hours from Nov 26 to 30, 644.1 for November against a 420 quota; the cause of that restart is unexplained. The owner then stopped the daemon manually because of the usage (date: needs Tiare).

## Daemon resized (2026-12-08)

`vercel.json` now sets `daemons.sweeper.resources.requests.memory` to `1Gi`. Before this the sweeper had no memory setting and Vercel gave it the 2 GiB default. Vercel's daemon documentation ([config reference](https://vercel.com/docs/daemons/config-reference), [limits](https://vercel.com/docs/daemons/limits), read 2026-12-08) lists 1, 2, 4 and 8 GiB, and says Hobby allows only 1 or 2 GiB per daemon instance. 1 GiB is therefore the smallest size there is, and the sweeper's measured peak of about 230 MB (Vercel dashboard, 2026-12-03) fits in it with room to spare.

This halves the cost and does not fix the quota. At 1 GiB, a month around the clock is about 720 GB-hours (720 h x 1 GiB) against the 420 GB-hour quota; at 2 GiB it was 1,440. The quota allows 17.5 days of running a month at 1 GiB, and allowed 8.75 at 2 GiB. No Hobby size fits a whole month, so a daemon provisioned around the clock still stops before the month ends.

A fitness check (`architecture/fitness/src/daemon-memory-check.ts`) fails if the memory setting is missing or the size is not `1Gi` or `2Gi`, and `check:arch` prints the days the quota allows. It does not fail because 720 is more than 420, which cannot pass on Hobby.

What this section does not know:

- Daemon usage for December so far: needs Tiare. No figure is written here, and no expected stop date is derived from one.
- The date the owner stopped the daemon: needs Tiare.

Where it stands: the daemon is stopped (manually by the owner, date: needs Tiare), not running. The resize takes effect when it is next deployed and started; that is the owner's to do, and this change does not touch the daemon's state. The decision to run it part-time (through per-region instance-count overrides, which are not tested here) or to remove it is not made here; it is deferred to January, and it is a new ADR. While the daemon is stopped nothing runs the sweep.

## Links

- ADR-0018 (the sweeper is a daemon that calls a route), ADR-0032 (the Hobby daemon quota; it recorded the memory limit but tracked only Active CPU), ADR-0028 (queued orders are admitted at the open).
- Vercel, [Daemons limits](https://vercel.com/docs/daemons/limits), read 2026-11-15.
- `.github/workflows/sweep.yml`, `cost/allowances.json` (the `vercel-daemons` entries).
