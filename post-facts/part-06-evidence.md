# Part 6: what held, what broke — evidence report

What this is: the repository's side of the evidence for the Part 6 post, "What Held, What Broke". Every figure below names the file, commit, pull request or decision record it comes from, and the command that reproduces it
(run from the repo root unless a directory is given). Nothing here is estimated. Anything the repository cannot show is listed in "What the repository cannot show" and left open; no value is filled in for it.

**As of `fecfad7`** (the merge of PR #73, the tip of `main` on 2026-12-10 12:04 UTC). Where the draft was written against 2026-12-03, that figure is shown beside the current one.

- All pull request numbers link to `tiarebalbi/bullpen` pull requests; dates are the pull request's merge time in UTC unless a column says otherwise. `git log` prints each commit in the time zone it was recorded in (merge commits at UTC-7, author-dated commits mostly in UTC), so a merge shown as
  2026-11-15 in `git log` can be 2026-11-16 UTC on GitHub (#64 to #69).
- The 2026-12-03 reference commits: `1d888c6` (PR #70, 08:38 local) and `82a2c0f` (PR #71, 09:12 local, the last change to `main` that day).

## Where the draft and the repository differ

Read these first; each is a number or a claim in the draft that the repository does not support as written. The code wins (CLAUDE.md), so the draft should change, not the repository.

| # | Draft says | Repository says | Source |
|---|---|---|---|
| 1 | Market-data code changed in 4 of 22 merges to `main` since it existed | **1, 3 or 4 of 22, depending on what counts as market-data code** (section 2). The service's own folder, `apps/market-data`, changed in 1; with its database package, 3; any path containing `market-data` or `market_data`, 4 | section 2 |
| 2 | The Update branch rebase of #65 re-created 18 commits with GitHub as the committer | 18 commits were re-created (PR #65 has 18), all stamped 2026-11-15 18:11 local, with a **committer name of the account's profile name, not `GitHub` and not the repo identity**. Two other pairs of identical changes on `main` have nothing to do with it | section 6 |
| 3 | 36 changes to `main` as of 2026-12-03 | 36 first-parent commits at `1d888c6` (#70); **37 at `82a2c0f` (#71)**; 39 today (33 of them merges). Say which commit the count is taken at | section 1 |
| 4 | Recovery took 309 ms after the stock feed returned | 309 ms is the **Postgres 16** run; the 18.7 run (the version Neon runs) recovered in **317 ms** | section 4 |
| 5 | 63 enforced architecture rules | True at `82a2c0f` (12 checks). **64 rules in 13 checks today**: PR #72 added the daemon-memory check | section 1 |
| 6 | Part 5's drain was 55.9 s locally | 55.9 s on Postgres 16; **56.1 s on 18.7** | section 4 |

## 1. Counts: the repository as of 3 December and today

| What | 2026-12-03 (`82a2c0f`) | Today (`fecfad7`) | Command |
|---|---|---|---|
| First-parent commits on `main` | 37 (36 at #70) | 39 | `git log <commit> --first-parent --oneline \| wc -l` |
| Of them, merge commits | 31 (30 at #70) | 33 | `git log <commit> --first-parent --merges --oneline \| wc -l` |
| Decision records | 33 | 34 | `git ls-tree --name-only <commit> architecture/adr/ \| grep -c '/00'` |
| Checks / rules enforced by `check:arch` | 12 / 63 | 13 / 64 | `pnpm check:arch` (the 2026-12-03 figure was run in a worktree of `82a2c0f`) |

The rule that was added is the daemon memory check, `architecture/fitness/src/daemon-memory-check.ts` (commit `04d525a`, PR #72, 2026-12-08). It reports that 1 GiB reserved around the clock needs 720 GB-hours against the quota's 420, and
that the quota allows 17.5 days of running a month. `vercel.json` now requests `1Gi` for the sweeper.

## 2. How often the market-data code changed

The draft's question: since the market-data service existed, in how many merges to `main` did its code change? It was first added by PR #43 (`e34efd3`, 2026-10-19). Merges after it: 22 at `82a2c0f`, 24 today.

| What counts as market-data code | Merges at `82a2c0f` (of 22) | Which |
|---|---|---|
| `apps/market-data` only (the service) | 1 | #53 |
| `apps/market-data` and `packages/db-market-data` (the service and its database package) | 3 | #53, #56, #65 |
| any changed path containing `market-data` or `market_data` | 4 | #53, #56, #58, #65 |

Today's figures are the same: #72 and #73 changed none of these paths (24 merges, same three or four).

Command, for each merge `m` after `e34efd3`: `git diff --name-only m^1 m -- <paths>`; the third row uses the pathspec `':(glob)**/*market-data*/**' ':(glob)**/*market_data*'`.
Honest wording for the post: the service's own code changed in one merge (#53, `apps/market-data/src/ingest.ts` and its test); the schema and the database package it owns changed in two more.

## 3. Week-one prediction against what was built

The prediction is frozen at the tag `predictions-week-1` (a tag and a file set that are never moved). Parts 2 to 6 are in `architecture/calm/planned/` at that tag.

| Layer | Week one's plan for Part 6 (`planned/part-06.architecture.json` at the tag) | The Part 5 moment (`architecture/calm/moments/part-05.architecture.json`) |
|---|---|---|
| Services | `prices-service`, `market-history-service`, `orders-service`, `ledger-service`, `leaderboard-service` | `trading-app`, `landing-app`, `market-data-service`, `sweeper` |
| Workflow and queue | `order-saga-workflow`, `market-open-queue` | none: the state machine is in Postgres (ADR-0017, ADR-0028) |
| Data | `prices-db`, `market-history-db` | `bullpen-database` with three schemas (`schema-market-data`, `schema-trading`, `schema-handles`) |
| Providers | `alpaca-provider`, `massive-provider`, `stripe-provider` | `market-data-provider` (CoinGecko), `stock-data-provider` (Alpha Vantage), `neon-auth`, `vercel-ai-gateway`, `google-analytics`, `microsoft-clarity` |
| Also built, never predicted | not in the plan | `sweeper`, `daily-ingest-cron`, `prices-v1`, `approved-handles-v1` |

Source: `git show predictions-week-1:architecture/calm/planned/part-06.architecture.json` and `architecture/calm/moments/part-05.architecture.json` (list the `unique-id` of every node). The Part 5 moment is the newest built one; `bullpen.timeline.json` still
lists Part 6 as planned, so the model has no Part 6 moment yet.

The boundary-ledger rows in the draft each rest on a decision record. The records, with their dates (`architecture/adr/`):

| ADR | Title | Date |
|---|---|---|
| 0003 | Monorepo | 2026-09-25 |
| 0008 | U.S. stock prices from Alpha Vantage, end of day | 2026-09-26 |
| 0009 | Guardrails are enforced, not requested | 2026-09-30 |
| 0010 | Product analytics with Google Analytics 4 and Microsoft Clarity, behind consent | 2026-10-01 |
| 0012 | One database, a schema and a role per transactional owner | 2026-10-13 |
| 0013 | One Market Data owner | 2026-10-13 |
| 0014 | The leaderboard as a materialized view | 2026-10-13 |
| 0017 | The order lifecycle is a Postgres state machine; the saga is for time, not for a new service | 2026-10-20 |
| 0018 | The sweeper is a daemon that calls a route in the Trading App | 2026-10-20 |
| 0020 | Sign-in is Neon's managed auth, GitHub only | 2026-10-21 |
| 0021 | The sweeper's idle wait is sixty minutes | 2026-10-21 |
| 0022 | Identity is the Neon Auth SDK's verified session | 2026-10-21 |
| 0023 | A production build applies the migrations before it deploys | 2026-10-22 |
| 0024 | How fresh a price must be depends on its kind | 2026-10-22 |
| 0027 | Player handles are moderated by a decision model and a review queue | 2026-11-01 |
| 0028 | Orders placed while the market is closed wait in Postgres and are admitted in batches at the open (amended by ADR-0034) | 2026-11-16 |
| 0029 | Live prices are server-sent events, one read per instance | 2026-11-16 |
| 0030 | Reads and orders get separate connection pools, on one compute | 2026-11-16 |
| 0031 | What switches off, and in what order, is decided in advance | 2026-11-16 |
| 0032 | The Hobby daemon quota is 5 Active CPU-hours | 2026-11-16 |
| 0033 | Until December 1, the sweep runs from GitHub Actions | 2026-11-16 |
| 0034 | A player's poll admits their own queued orders | 2026-12-08 (wording clarified 2026-12-10) |

## 4. What Part 5 measured (all local; none of it is Vercel or Neon)

Every number is from `post-facts/part-05.md` and the run files in `post-facts/part-05-runs/` (65 files; the Postgres 16 ones are in `pg16/`). All of it ran on one 4-core, 16 GB machine against a local Postgres, 16 for the first pass and 18.7
(Neon's major version) for the rerun. No run was made in the cloud, so none of it is a statement about 1,000 hosted users, and the report says so itself.

| Claim in the draft | Value in the repository | Where |
|---|---|---|
| 1,000 queued orders drained in 55.9 s | 55.9 s on 16, **56.1 s** on 18.7; order p95 29 ms on both | `post-facts/part-05.md`, "The 9:30 step in one line" and the prediction table |
| Stale feed: orders refused, nothing reserved, recovery 309 ms | `422 stale-price`, nothing reserved, 0 5xx; recovery **309 ms on 16, 317 ms on 18.7** | `post-facts/part-05.md`, section 6, "Stock feed down" |
| Separate pools kept 2,998 of 3,001 orders; a shared pool kept 2 | ADR-0030; p95 19 ms to 144 ms on separate pools; a quarter core stopped both | `architecture/adr/0030-reads-and-orders-get-separate-pools.md`, "Consequences" |
| 990 viewers held 1,131 descriptors; 0.33 reads a second against 100 | 1,131 on 16 and 1,130 on 18.7, 141 and 140 not viewers; 0.33 reads a second against 100 from polling | `post-facts/part-05.md`, SSE rows |
| Leaderboard view served about 1,500 requests a second at p95 2.0 to 2.3 ms | about 1,500 req/s on a full core, p95 2.0-2.3 ms on 16 and 1.9 ms on 18.7, 0 errors | `post-facts/part-05.md`, "Leaderboard stampede" |
| 566,272 operations, no multixact error | 70,784 order lifetimes and 566,272 operations (264,888 on 16 and 301,384 on 18.7), 0 errors of any kind. CI's one occurrence, on Postgres 17, was not reproduced on 16 or 18.7; CI's Postgres 17 was not run locally | `post-facts/part-05.md`, "Not reproduced, on Postgres 18.7" |
| Streams end between 240 and 270 s | `STREAM_BASE_MS = 240_000` plus jitter, held by a test | `apps/web/app/lib/trading/reads/priceStream.ts`, `priceHub.test.ts` |
| Provider budgets: 20 a day (5 on previews) of Alpha Vantage's 25; 9,000 a month of CoinGecko's 10,000 | `alphavantage: cap 20, nonProductionCap 5`; `coingecko: cap 9000, nonProductionCap 300` | `apps/market-data/src/budget.ts` |
| The account poll scanned three tables; four indexes fixed it | migration `0009_account_view_indexes.sql` has 4 `CREATE INDEX`; `account-view-indexes.int.test.ts` fails without them | `packages/db-trading/migrations/0009_account_view_indexes.sql` |
| Bounded hosted run: abort over p95 2 s, 2 % errors | `p(95)<2000`, `rate<0.02`, `dropped_iterations count<20`, each aborting; written and not run | `architecture/fitness/load/cloud.js` |

Predictions made before any run: `post-facts/part-05-predictions.md`, commit `d96f1ec` (2026-11-12), on `main`.

## 5. The change after Part 5: ADR-0034 and PR #73

This is the one change made to the order path after the post that described it, so the post's "Why a GET moves orders" paragraph and the ledger row for the Market Open Queue describe what ran before it.

| What | Value | Source |
|---|---|---|
| Why | The daemon stopped on its memory quota (ADR-0033) and was the only caller of `admitQueuedOrder`, so nothing admitted a `queued_for_open` order | ADR-0034, "Context" |
| Change | While the market is open, `advanceAccount` admits that account's own queued orders, oldest first, before dispatching `accepted` ones; an admitted order dispatches and fills in the same poll | `packages/db-trading/src/orders/player.ts` |
| One admission | `admitQueuedOrder` is reused unchanged: same row lock, same conditional update, same top-up or reject rule | `packages/db-trading/src/orders/lifecycle.ts` |
| Bound | `POLL_ADMIT_CAP = 10` per poll, no time budget. The sweep's bound is 100 a pass in 8 s (`ADMIT_BATCH_SIZE`, `ADMIT_BUDGET_MS`) | `player.ts`, `sweep.ts` |
| Where the 10 ms comes from | Worked out from Part 5's 100 admissions inside one second (about 10 ms or less each), not a separate measurement; ten admissions add about 100 ms or less to a poll | ADR-0034, "Decision" and "Consequences"; `post-facts/part-05.md` |
| Pool | Stays on the read pool, as `GET /api/orders` already was (ADR-0030). More writes land there at 9:30; no load measurement was made for this change | ADR-0034, "Consequences" |
| A failed admission | Counted in the poll's `errors`; the order stays queued and reserved; the poll still returns | `player.ts`, test "a lock timeout on the order is counted..." |
| The sweep | Unchanged. A poll and a sweep can race on one order; the second finds it already admitted | ADR-0034, "Decision" |
| Limits | A player who never opens the app waits until a sweep runs. It is the first step towards the January choice to run the daemon part-time or remove it, and does not make that choice | ADR-0034, "Consequences" |
| Pull request | [#73](https://github.com/tiarebalbi/bullpen/pull/73), merged 2026-12-10 as `fecfad7`; the change itself is `63398f8` | `git show fecfad7` |
| ADR-0028 | Carries the status line `Amended by ADR-0034`; its body is not edited | `architecture/adr/0028-...md`, `architecture/fitness/src/adr-amendments.test.ts` |
| Tests | 12 new database integration tests in `architecture/fitness/src/db-integration/orders-queued-poll.int.test.ts`: market closed; open with a fill in the same poll; top-up, exact-cent and one-cent-short; stale and missing price; account isolation; the cap; a held-lock race and a concurrent race between a poll and a sweep; failure isolation. Part 4's invariants are checked after every test | `pnpm --filter @bullpen/fitness-checks test:db src/db-integration/orders-queued-poll` |
| Existing tests changed | Two: the closed-market poll in `orders-queued.int.test.ts` now polls at a closed instant (it had polled at an open one and expected the order to stay queued); and the landing's exact list of Part 5's ADRs gained ADR-0034 | PR #73 description |
| Verified at merge | `check:arch`: 13 checks, 64 rules; all unit suites; 200 database tests on Postgres 16; the web and landing browser suites (141 and 393 passed). Run on a scratch Postgres 16, not on Neon | PR #73 description |
| Follow-up wording (PR 2) | The 10 ms wording in ADR-0034 and the `POLL_ADMIT_CAP` comment, and two comments in `orders-queued.int.test.ts`, were corrected in this pull request's first commit; the decision is unchanged | `git log -1 --format=%h -- architecture/adr/0034-*.md` |

What this change does not show: that production's stuck orders were admitted, how many there were, or how long they waited. Those need the production query in "The stuck-order query".

## 6. The agent-process incidents

### 6a. Session-link trailers

`commit-policy` checks the author and `Co-Authored-By` lines; it does not read a `Claude-Session` trailer.

| What | Value | Command |
|---|---|---|
| Commits with a `Claude-Session:` trailer, across all refs | **26** | `git log --all --format=%H --grep='^Claude-Session:' \| wc -l` |
| Of them, reachable from `main` | **23** (3 are on branches not merged: `5fb2b14`, `7f189e0`, `d3773e5`) | `git merge-base --is-ancestor <hash> origin/main` |
| Dates | 2026-10-26 (11 commits, 8 on `main`) and 2026-11-01 (15 commits, all on `main`). No other date | `git log --all --grep='^Claude-Session:' --format='%cd' --date=short \| sort \| uniq -c` |
| On `main` after PR #72 and #73 | 23 (none added; PR #73 carries no trailer) | same |

The trailer values (session links) are not reproduced here. Which pull request bodies carried the same footer cannot be read from git; see the open items.

### 6b. The Update branch rebase of PR #65

| What | Value | Source |
|---|---|---|
| Commits in PR #65 | 18 (merged 2026-11-16 02:25 UTC) | `gh api repos/tiarebalbi/bullpen/pulls/65 --jq .commits` |
| PR #67 (Publish Part 5) | 26 commits (merged 2026-11-16 02:55 UTC) | same, for 67 |
| Changes that appear twice on `main` (identical patch) | **20 pairs: 18 from #65's rebase** plus 2 unrelated pairs (`a2c05c5`/`0c97213`, "ci: the commit-policy job on main's side"; `9773c75`/`5445237`, "Pause the fake clock in the Play specs") | every non-merge commit's `git patch-id --stable`; groups with more than one commit |
| The rebased copies | All 18 carry the same committer time to the second, 2026-11-15 18:11:40 -0700, and the **account's profile name** as committer (not the repository identity, not `GitHub`); the originals keep their own author and committer times (2026-11-12 to 2026-11-16 UTC) and the repository identity | `git log -1 --format='%h %cn %cd' <hash>` |
| What ADR-0009 expected | That `commit-policy` would catch a commit made by the Update branch button | `architecture/adr/0009-guardrails-enforced-not-requested.md` |
| Why it did not | A rebase keeps the author and changes only the committer; the check reads authors | `.github/workflows/ci.yml`, job `commit-policy` |

## 7. Incidents, with the artefact that proves each

The draft's table lists dates and categories; this is the repository's side of each row. "Owner" means the repository holds no evidence of it and the owner's account of it is the only source.

| Date (UTC) | Row in the draft | Repository evidence |
|---|---|---|
| Oct 21 | Sign-in 401 | PRs [#49](https://github.com/tiarebalbi/bullpen/pull/49) and [#50](https://github.com/tiarebalbi/bullpen/pull/50) (2026-10-21), ADR-0022 |
| Oct 21-22 | Code ran before its tables existed | PR [#52](https://github.com/tiarebalbi/bullpen/pull/52) (2026-10-22), ADR-0023 |
| Oct 21-22 | Venue filled only on prices under 5 minutes old | PR [#53](https://github.com/tiarebalbi/bullpen/pull/53) (2026-10-22), ADR-0024 |
| Oct 26 | One `multixact has more than one updating member` in CI on Postgres 17 | `post-facts/part-05.md` ("Not reproduced"); still open |
| Nov 10 | `/account` and `/admin/handles` 500 | PR [#60](https://github.com/tiarebalbi/bullpen/pull/60) (2026-11-10) |
| Nov 10-16 | Terminal drifted from the design | PRs [#61](https://github.com/tiarebalbi/bullpen/pull/61), [#62](https://github.com/tiarebalbi/bullpen/pull/62) (2026-11-10), [#68](https://github.com/tiarebalbi/bullpen/pull/68) (2026-11-16) |
| Nov 12 | Pool `error` event ended the process | the fix is commit `cad8a55` (2026-11-12 23:22 UTC) and, after the rebase, its copy `c0b1dda`; both are on `main` (section 6b) |
| Nov 12 | Account poll scanned three tables | migration 0009, `post-facts/part-05.md` "What I found that nobody asked for" |
| Nov 15 | Daemon quota said 10 hours in three files; Vercel says 5 | ADR-0032 (2026-11-16) |
| Nov 9-15 | Daemon stopped at 420 GB-hours | ADR-0033 "Context" records the stop on 2026-11-15 and the memory arithmetic (2 GiB x 720 h = 1,440 GB-hours). The stop date (about Nov 9) and the usage chart are the owner's |
| Nov 16 | Stopgap at 5 minutes would cost about 1,400 runner-minutes a day | ADR-0033 "Schedule cut to match the work"; PR [#69](https://github.com/tiarebalbi/bullpen/pull/69) (2026-11-16) |
| Nov 16 | Part 5 marked published on a date it was not | PR [#71](https://github.com/tiarebalbi/bullpen/pull/71) (2026-12-03), `content/series.json` and README, with a guard against a future published date |
| Dec 3 | Stopgap workflow removed | PR [#70](https://github.com/tiarebalbi/bullpen/pull/70) (2026-12-03), commit `e628a22`; `.github/workflows/` now holds only `ci.yml` and `rules-snapshot.yml`; `workflows.test.ts` holds that no workflow runs the sweeper |
| Nov 26-30 | Daemon ran again, 644.1 GB-hours against 420 | Owner (Vercel usage chart); nothing in the repository |
| not dated | Image registry full; firewall 429 on the sweep calls; sweep token changed on one side only (Dec 3) | Owner. Nothing in the repository records these; the draft's statement about how the sweeper treats a 401 or a 429 was not traced here (`apps/sweeper/src/ticker.ts` holds the backoff) |
| Dec 8 | Daemon sized at 1 GiB, memory check added | PR [#72](https://github.com/tiarebalbi/bullpen/pull/72), ADR-0033's added section |

## 8. Cost files in the repository

| What | Value | Source |
|---|---|---|
| Weekly usage files in `cost/usage/` | **2**: `2026-w40.json` and `2026-w42.json`; none since (the last change to the folder is `1ade643`, 2026-10-16) | `ls cost/usage`; `git log -1 --format='%h %cd' -- cost/usage` |
| Their content | both have `"status": "pending"`; all 9 usage values in w40 and all 14 in w42 are `null`; no reading was ever filled in; w42's note records that Neon suspended the compute on 2026-10-16 after the project used its 5 GB monthly transfer | the files |
| Allowances and their sources | `cost/allowances.json` (the `vercel-daemons` entries hold 5 Active CPU-hours and 420 GB-hours) | the file; held equal by `apps/landing/lib/daemonQuota.test.ts` |

## 9. What held a check, and what did not

| What | Evidence |
|---|---|
| A rule that fails the build | `pnpm check:arch`: 13 checks, 64 rules, all held at `fecfad7` |
| A decision that was still Proposed when the model named it | the model-currency check, `architecture/fitness/src/model-currency-check.ts` (the bonus, ADR-0027) |
| Boundary rules that refuse code | Turborepo boundaries (ADR-0003); a read route may not import the order pool (ADR-0030, `structure.adl`) |
| A check as wide as its sentence | ADR-0032's test holds the daemon's CPU quota equal in three files; before PR #72 nothing compared the memory quota with what the daemon reserves (`daemon-memory-check.ts` now does) |
| The sweep secret | `SWEEP_SECRET` on the web service and `SWEEPER_TOKEN` on the daemon are held equal by ADR-0018 in prose; no check can read both (the secrets are in no file) |
| Metrics gate | PR #73's function metrics: 0 blocking; the gate's findings fixed earlier in `fbb393d` (2026-11-16) |

## What the repository cannot show

These are in the draft marked `NEEDS TIARE`. Each needs a dashboard, a billing page or production. None has a value in this report, and the check for the report holds that no figure for them is written here.

- Production deployment count since 2026-10-19 (Vercel, Project, Deployments).
- Neon cash charged for October, November and December to date (Neon, Billing).
- Vercel AI Gateway spend to date (Vercel, AI Gateway, Usage).
- Vercel Active CPU, provisioned memory and invocations for October and November, and the daemon's Active CPU (Vercel, Usage).
- GitHub Actions minutes used 2026-11-16 to 2026-11-30 (GitHub, Settings, Billing).
- The moderation review rate and the weekly review-queue size against the bonus's target of under 10 a week (read-only production query).
- Which pull request bodies carried the session-link footer, and the dates of the refused identity and amend requests, the `git add -A` and the tail-only test read.
- The date the daemon was stopped by hand in November, and whether it runs again before 2026-12-10.
- The dates of the registry-full and firewall incidents, and how the production image was restored.
- Whether the sweep token on the two sides now matches, and when it was changed.
- The estimated Active CPU of one hosted run, and the hosted run's result or the reason it was dropped.
- The leftover repository variables and secret from ADR-0033's workflow.
- The orders that were stuck in `queued_for_open` while the daemon was stopped: how many, for how long, and how they were admitted. The query is below.

## The stuck-order query

**Not run by the agent; result reported by the owner.** The agent has no access to production. The statements below are read-only (SELECT only). They were checked for syntax and types on a scratch Postgres 16 with stand-in tables
holding made-up rows, which are not part of this report. No count from them appears anywhere in this document.

They read `trading.orders` (`status`, `created_at`), `trading.order_events` (`kind`, `at`, `detail`; a queue admission is an `accepted` event with `detail.atOpen` true) and `trading.reservations`. The event does not record whether the sweep or a
player's poll admitted an order, so the query cannot say which path admitted it.

```sql
-- Read-only: every statement is a SELECT.
-- Times are UTC; "the open" is 09:30 America/New_York on the day the order was admitted.

-- 1. Right now: how many orders are still waiting for an open, and how long the oldest has waited.
SELECT count(*)                            AS queued_now,
       min(created_at)                     AS oldest_created_at,
       now() - min(created_at)             AS oldest_age
  FROM trading.orders
 WHERE status = 'queued_for_open';

-- 2. Still queued, by the day the order was placed (New York date).
SELECT (created_at AT TIME ZONE 'America/New_York')::date AS placed_on_et, count(*) AS orders
  FROM trading.orders
 WHERE status = 'queued_for_open'
 GROUP BY 1
 ORDER BY 1;

-- 3. Admitted at an open, by the day: how late after 09:30 ET each day's admissions ran.
WITH admitted AS (
  SELECT e.order_id,
         e.at,
         (e.at AT TIME ZONE 'America/New_York')::date AS day_et
    FROM trading.order_events e
   WHERE e.kind = 'accepted'
     AND e.detail->>'atOpen' = 'true'
), with_open AS (
  SELECT a.*, ((a.day_et + time '09:30') AT TIME ZONE 'America/New_York') AS open_at
    FROM admitted a
)
SELECT day_et,
       count(*)                                              AS admitted,
       min(at - open_at)                                     AS first_after_open,
       max(at - open_at)                                     AS last_after_open,
       count(*) FILTER (WHERE at - open_at > interval '10 minutes') AS more_than_10_min_after_open
  FROM with_open
 GROUP BY day_et
 ORDER BY day_et;

-- 4. Rejected at the open, by reason (no price, stale price, not enough buying power for a top-up).
SELECT e.detail->>'reason' AS reason, count(*) AS orders
  FROM trading.order_events e
 WHERE e.kind = 'rejected'
   AND e.detail->>'atOpen' = 'true'
 GROUP BY 1
 ORDER BY 2 DESC;

-- 5. Reservations still held by an order that is no longer open (should be none; each row is a problem).
SELECT o.status, count(*) AS orders, sum(r.reserved - r.spent - r.released) AS held
  FROM trading.orders o
  JOIN trading.reservations r USING (order_id)
 WHERE r.released_at IS NULL
   AND o.status IN ('filled', 'rejected', 'cancelled')
 GROUP BY o.status;
```

Statement 1 is the count of orders stuck now; statement 3 shows, by day, how long after 09:30 ET each day's queue was admitted, so a day with the daemon stopped shows up as a large `last_after_open`. Statement 5 should return no rows.
