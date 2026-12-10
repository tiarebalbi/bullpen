# ADR-0035: commit-policy checks the committer and rejects agent session lines

## Status

Accepted

## Date

2026-12-10

## Summary

commit-policy checks committers and agent session lines

## Part

6

## Context

ADR-0009 made `commit-policy` fail a pull request when a commit has the wrong author or a `Co-Authored-By` line. Part 6 looked at what that check let through, and found two gaps, both written about in the post.

- **Agent session lines.** Between 2026-10-26 and 2026-11-01 an agent's own attribution reached `main` as `Claude-Session:` trailers, each followed by a `claude.ai/code/session` link, in commit messages. The check looked only for `Co-Authored-By`, so nothing failed. 26 commits carry one, 23 of them on `main`. Removing them would mean rewriting pushed history, which ADR-0009 rules out, so they stay.
- **The committer.** The check read only the author. A rebase keeps the author and changes the committer: the 18 rebased copies of PR #65's commits carry my GitHub profile name as committer, and the check passed them.

One thing the author check cannot tell apart is a commit I made in the wrong way and a merge commit GitHub made for me. GitHub's merge button and its "Update branch" button both make a merge commit whose committer is `GitHub <noreply@github.com>` and whose author is whoever clicked, under their profile name. ADR-0009 treated the second as a failure for "Update branch". All 34 merge commits on `main` today have that committer.

## Decision

`commit-policy` checks four more things on every commit in the pull request's range (`BASE..HEAD`, as before):

1. **Its message has no `Claude-Session:` line**, in any case, and no `claude.ai/code/session` link anywhere in it.
2. **Its committer is the repo identity**, the same name and the same fingerprinted email as the author.
3. **GitHub's own merge commits are exempt from the identity check, and from nothing else.** A commit is one when all three hold: the committer is exactly `GitHub <noreply@github.com>`, it has two or more parents, and its subject starts with `Merge pull request` or `Merge branch`. That covers the merge button and "Update branch". Its author and committer are not compared with the repo identity, but its message is still checked for `Co-Authored-By`, `Claude-Session` and session links.
4. **A commit by GitHub that is not a merge is not exempt.** A squash or an edit in the web UI still fails, as ADR-0009 says.

The check reads `git log --pretty=raw` for the range. The failure format and the fix line are unchanged, and the check still never prints the repo email.

**Old history is not touched.** The check reads only the range of the pull request, never `main`'s history, so the 26 existing trailers and the 18 rebased committers are not failed and not rewritten.

## Consequences

- An agent that is told to add a session trailer or a link fails the check in CI, as well as by the Claude Code hook's instruction not to.
- A rebase by someone else, or by a tool that changes the committer, fails. This is why the old check let the 18 copies through.
- **The GitHub exemption can be forged.** The committer name and email are written by whoever makes the commit, so a hand-made merge commit that names `GitHub <noreply@github.com>` as its committer passes the identity check, with two parents and a `Merge branch` subject. Closing that needs GitHub's commit signature, checked through the API, and this decision does not add it. What a forged merge cannot do is carry a trailer or a session link past the check.
- "Update branch" no longer fails when it makes a merge commit, so the ADR-0009 workaround of merging `main` into the branch locally is not required for that. "Update branch" by rebase still fails, because it re-creates the commits with the account's profile name as committer, as it did for PR #65. Merging locally works for both.
- The 26 old trailers stay on `main`.

## Alternatives

- **Exempt every commit committed by GitHub** — rejected. A web-UI squash is committed by GitHub too, and it is the case ADR-0009 set out to fail.
- **Check GitHub's signature on merge commits** — rejected for now. It closes the forgery above, but it adds an API call and a token to a job that reads only git history.
- **Check all of `main`'s history** — rejected. The 26 old trailers would fail every run for ever, and the only fix is a force-push.
- **Leave the committer unchecked** — rejected. It is the field a rebase changes.

## Links

- ADR-0009 (guardrails are enforced, not requested) — amended by this decision.
- `architecture/fitness/src/commit-policy-check.ts` and `architecture/fitness/src/commit-policy-check.test.ts`.
- `post-facts/part-06-evidence.md` — the 26 trailers and the 18 rebased committers, with the commands that count them.
