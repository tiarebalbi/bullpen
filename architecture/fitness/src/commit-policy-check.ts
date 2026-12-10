import { execFileSync } from "node:child_process";
import { REPO_IDENTITY, emailFingerprint, type RepoIdentity } from "./identity.js";
import type { Violation } from "./violation.js";

const CHECK = "commit-policy";

/** Recorded in ADR-0009 and extended by ADR-0035 (there is no ADL line for it: it is about history, not structure). */
export const COMMIT_POLICY_RULE =
  "every commit in a pull request has the repo author and committer identity and no Co-Authored-By or Claude-Session line or session link";

export interface CommitRecord {
  sha: string;
  /** Number of parent commits: 2 or more is a merge commit. */
  parents: number;
  authorName: string;
  authorEmail: string;
  committerName: string;
  committerEmail: string;
  subject: string;
  hasCoAuthoredBy: boolean;
  hasClaudeSession: boolean;
  hasSessionLink: boolean;
}

const COMMIT_HEADER = /^commit ([0-9a-f]{40})\b/;
const PARENT_LINE = /^parent [0-9a-f]{40}\s*$/;
const AUTHOR_LINE = /^author (.*?)\s*<([^>]*)>(?:\s+\d+\s+[+-]\d{4})?\s*$/;
const COMMITTER_LINE = /^committer (.*?)\s*<([^>]*)>(?:\s+\d+\s+[+-]\d{4})?\s*$/;
const CO_AUTHOR_TRAILER = /^\s*co-authored-by\s*:/i;
const CLAUDE_SESSION_TRAILER = /^\s*claude-session\s*:/i;
const SESSION_LINK = /claude\.ai\/code\/session/i;

/** The committer GitHub puts on the merge commits it makes itself (ADR-0035). */
const GITHUB_COMMITTER_NAME = "GitHub";
const GITHUB_COMMITTER_EMAIL = "noreply@github.com";
const GITHUB_MERGE_SUBJECT = /^Merge (pull request|branch) /;

/**
 * Parses `git log --pretty=raw` output: a `commit <sha>` header, `parent`,
 * `author` and `committer` lines, then the message indented by four spaces.
 * A trailer is a message line that starts with `Co-Authored-By:` or
 * `Claude-Session:`, in any case; a sentence that only mentions the words is
 * not one. A session link is the `claude.ai/code/session` address anywhere in
 * the message.
 */
export function parseGitLog(raw: string): CommitRecord[] {
  const commits: CommitRecord[] = [];
  let current: CommitRecord | null = null;

  for (const line of raw.split("\n")) {
    const header = COMMIT_HEADER.exec(line);
    if (header) {
      current = emptyRecord(header[1]!);
      commits.push(current);
    } else if (current) {
      readLine(current, line);
    }
  }
  return commits;
}

function emptyRecord(sha: string): CommitRecord {
  return {
    sha,
    parents: 0,
    authorName: "",
    authorEmail: "",
    committerName: "",
    committerEmail: "",
    subject: "",
    hasCoAuthoredBy: false,
    hasClaudeSession: false,
    hasSessionLink: false,
  };
}

/** One line of one commit's `--pretty=raw` block: a message line (indented), a parent, the author or the committer. */
function readLine(commit: CommitRecord, line: string): void {
  if (line.startsWith("    ")) return readMessageLine(commit, line.slice(4));
  if (PARENT_LINE.test(line)) {
    commit.parents += 1;
    return;
  }
  const author = AUTHOR_LINE.exec(line);
  if (author) {
    commit.authorName = author[1]!.trim();
    commit.authorEmail = author[2]!.trim();
    return;
  }
  const committer = COMMITTER_LINE.exec(line);
  if (committer) {
    commit.committerName = committer[1]!.trim();
    commit.committerEmail = committer[2]!.trim();
  }
}

function readMessageLine(commit: CommitRecord, message: string): void {
  if (commit.subject === "" && message.trim() !== "") commit.subject = message.trim();
  if (CO_AUTHOR_TRAILER.test(message)) commit.hasCoAuthoredBy = true;
  if (CLAUDE_SESSION_TRAILER.test(message)) commit.hasClaudeSession = true;
  if (SESSION_LINK.test(message)) commit.hasSessionLink = true;
}

/**
 * A merge commit GitHub made itself (the Merge button, or "Update branch"):
 * committer exactly `GitHub <noreply@github.com>`, two or more parents and a
 * `Merge pull request` or `Merge branch` subject. Its author is whoever
 * clicked, under their profile name, so identity is not checked on it; the
 * trailer and session-link rules still are (ADR-0035). The committer string is
 * self-declared, so a hand-made merge could forge it: that limit is recorded.
 */
export function isGitHubMerge(commit: CommitRecord): boolean {
  return (
    commit.committerName === GITHUB_COMMITTER_NAME &&
    commit.committerEmail.toLowerCase() === GITHUB_COMMITTER_EMAIL &&
    commit.parents >= 2 &&
    GITHUB_MERGE_SUBJECT.test(commit.subject)
  );
}

/**
 * One violation per offending commit, each naming the SHA and what is wrong
 * with it. The CI log is public, so when an offending commit carries the
 * repo's own email (the right address under the wrong name) the address is
 * never printed, only described.
 */
export function checkCommitPolicy(commits: CommitRecord[], identity: RepoIdentity = REPO_IDENTITY): Violation[] {
  const violations: Violation[] = [];
  const person = (name: string, email: string) => `"${name} <${emailFingerprint(email) === identity.emailSha256 ? "the repo email" : email}>"`;
  const isRepoIdentity = (name: string, email: string) => name === identity.name && emailFingerprint(email) === identity.emailSha256;

  for (const commit of commits) {
    const problems: string[] = [];

    if (!isGitHubMerge(commit)) {
      if (!isRepoIdentity(commit.authorName, commit.authorEmail)) {
        problems.push(`its author is ${person(commit.authorName, commit.authorEmail)}, not the repo identity`);
      }
      if (!isRepoIdentity(commit.committerName, commit.committerEmail)) {
        problems.push(`its committer is ${person(commit.committerName, commit.committerEmail)}, not the repo identity`);
      }
    }
    if (commit.hasCoAuthoredBy) problems.push("its message has a Co-Authored-By line");
    if (commit.hasClaudeSession) problems.push("its message has a Claude-Session line");
    if (commit.hasSessionLink) problems.push("its message has a claude.ai/code/session link");
    if (problems.length === 0) continue;

    violations.push({
      check: CHECK,
      rule: COMMIT_POLICY_RULE,
      where: `commit ${commit.sha} (${commit.subject || "no subject"})`,
      why: `This commit breaks the rule because ${problems.join(" and ")} (ADR-0009, ADR-0035).`,
      fix: [
        "Do not rewrite the pushed commit: stop and ask Tiare.",
        "The usual fix is a fresh branch from main with the same changes re-committed (no trailers, no session links) after",
        `\`git config --local user.name "${identity.name}"\` and \`git config --local user.email\` set to the repo email,`,
        "then a new pull request.",
      ].join(" "),
    });
  }
  return violations;
}

/** Reads the commits in `base..head` from the repo at `cwd`. Throws if git cannot resolve either end. */
export function readCommits(cwd: string, base: string, head: string): CommitRecord[] {
  const raw = execFileSync("git", ["log", "--no-color", "--no-decorate", "--pretty=raw", `${base}..${head}`], {
    cwd,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
  return parseGitLog(raw);
}

/** The whole check for one PR range: read the commits, then judge them. */
export function runCommitPolicy(
  cwd: string,
  base: string,
  head: string,
  identity: RepoIdentity = REPO_IDENTITY,
): { commits: CommitRecord[]; violations: Violation[] } {
  const commits = readCommits(cwd, base, head);
  return { commits, violations: checkCommitPolicy(commits, identity) };
}
