# Changelog

## 0.7.1

Works with espyal 0.7.0 and later.

- Much faster on large repositories: the checks for approval gates, for conditions on accounts and for members of the
  event are several times faster.
- `injection/output-to-code` and the rules that build on it no longer fail on large repositories because the database
  runs out of memory.
- Findings do not change.

## 0.7.0

Needs espyal 0.7.0. Older engines refuse this pack.

- New `capabilities/code-execution` and `capabilities/repository-write`: what an outsider holds after a finding.
- New `consequences/pypi-publish`, `npm-publish`, `github-release` and `container-publish`: whether that reaches a job
  that publishes, in the attacked job, through files of the same run, or through the code of the default branch.
  Environments with reviewers, required reviews and switched-off workflows stop a chain; what was not read is unknown.
- These rules report chains, not findings: the findings of all other rules are the same as in 0.6.0.

## 0.6.0

Needs espyal 0.6.0 (graph schema 9). Older engines refuse this pack, and espyal 0.6.0 refuses older packs: upgrade both.

All of this needs a scan with the repository's settings (`espyal scan --github`). Without them, nothing changes.

- An `environment:` that needs no approval no longer counts as an approval gate: it does not lower the confidence of a
  finding, and `authorization/mutable-ref-after-approval` does not report it. One with reviewers is named as such.
- `permissions/undeclared-permissions` and `permissions/write-in-untrusted-job` are suppressed when the repository's
  default token permissions are read-only, and say so when they are not.
- `dependencies/unpinned-action`, `unpinned-first-party-action` and `unpinned-transitive-action` are suppressed for
  actions where the repository requires pinning.
- `runners/self-hosted-on-public-trigger` has a lower confidence when every outside contributor's pull request waits for
  an approval.
- Tests can have settings: `<case>.settings.json`.

## 0.5.0

Needs espyal 0.5.0 (graph schema 8). Older engines refuse this pack, and espyal 0.5.0 refuses older packs: upgrade both.

- Rules see the commands that package scripts, makefiles, task runners, hooks and similar configuration define.
- Untrusted checkout: the engine now says which commands run code or configuration of the repository, instead of a list of
  tool names here. New findings for `task`, `just`, `hatch`, `pre-commit install-hooks` and for linters and test runners
  whose configuration is code. `npm ci --ignore-scripts` is no longer reported.
- `artifacts/untrusted-artifact-published` and `permissions/excessive-permissions` look into configured scripts.
- `dependencies/remote-script-execution` leaves out the commands of image builds.
- New rule `injection/tool-variable`: untrusted text that make, just or a similar tool writes into a command before the
  shell parses it.
- New rule `dependencies/unpinned-hook` (strict): a pre-commit hook of another repository whose `rev` is not a commit.
- `npm test -- <rule-id>...` takes several rules.

## 0.4.2

- `red: true` on 20 rules whose violation can lead to a compromise that reaches others (Espyal Red). No rule reports
  anything different. The field needs the types of the next espyal release; older engines load the pack and ignore it.

## 0.4.1

- Espyal 0.3.0 and later download the pack from the `main` branch to `~/.espyal/espyal-queries` and update it when
  `version.txt` there is higher. The pack is not published to npm.
- Rule descriptions no longer cite internal decision numbers. No rule reports anything different.
- Package metadata links to the repository, the rule catalog and the issue tracker. There is a security policy.

## 0.4.0

Needs espyal 0.2.0 or later (same graph schema 7 and query API 1, so an older engine loads the pack without error but misses
these facts): unresolved script paths READ their file, `$(<file)` and variable-held
paths resolve, encoders are transforms, external commands printing to the log have a stdout, `docker login` writes
its credential file.

- `permissions/excessive-permissions` returns its evidence (the jobs) sorted: `collect` order is not fixed in
  LadybugDB.
- New rules: `permissions/excessive-permissions` (a write scope no step of the job uses, from a catalogue of API groups,
  gh subcommands and publish/push commands), `permissions/unscoped-app-token` (create-github-app-token without
  `permission-*` inputs), `artifacts/untrusted-artifact-published` (an untrusted artifact published by a later step of
  the downloading job; a same-repository check is a barrier).
- Sources: `jq` of `$GITHUB_EVENT_PATH` selecting an attacker field (S-PAYLOAD-SH, gated by the file's triggers);
  `git show`/`cat-file` of `FETCH_HEAD` or a `pull/` ref after a pull request fetch (S-PR-FILE); gh output that prints
  only typed scalar fields (`--jq .number`, `--json number,additions`) is no source, and a PR number is no S-SEL.
- Sinks: K-SOURCED-FILE takes any script, interpreter or `source` command that READS a file version
  (`bash "$RUNNER_TEMP/x.sh"`); `secret-in-log` follows encoders as transforms (the encoder stdin sink is gone) and
  reports `curl -v -u`; `remote-script-execution` reports a downloaded archive extracted and put on `GITHUB_PATH`.
- Untrusted checkout: `git fetch` counts only when a later git command puts the fetched content into the working
  tree (checkout, switch, reset, merge, …, or `git show` redirected to a workspace file); execution evidence and fetch
  commands are followed one call level into repository scripts and local composite actions (a script given the
  checkout directory as an argument and running in a computed directory counts as running there).
- `authorization/mutable-ref-after-approval`: a `workflow_dispatch` is the approval of the pull request it checks
  out by ref. `authorization/spoofable-actor-check`: under issue_comment, `github.event.issue.author_association`
  guarding an element that does not use the pull request's content is the wrong subject.
- `permissions/undeclared-permissions`: workflows with only pull request triggers are reported as possible
  (same-repository pull requests get the default token) instead of never.
- `dependencies/known-vulnerable-action` (metadata set): a SHA pin an action summary verifies is matched by its
  resolved release.
- Barriers and cuts: a script check `[ head repository != $GITHUB_REPOSITORY ]` followed by a failing `exit` before
  the sink is a code-origin barrier (B-SAME-REPO-SCRIPT); a derived secret registered with `::add-mask::` earlier in
  the script is masked (`secret-in-log`); a checksum or signature check between download and `GITHUB_PATH` is a
  barrier of the archive form; a `gh api` REST write request (`-f`, `--method POST`) is no source (`graphql` stays one).
- The untrusted-checkout event gate judges a sink in a composite action or repository script by the workflows that
  call it directly.
- C-WSEXEC: `cargo bench`, `check`, `clippy`, `doc`.
- `npm test -- <id>` reports what ran and fails on an unknown id.

## 0.3.0

- Untrusted checkout and mutable ref: code-origin checks on every true branch of the sink's step or job `if:` are
  barriers (head repository equal to `github.repository`, pull request author equal to a constant or in a `fromJSON`
  list, author association limited to OWNER/MEMBER/COLLABORATOR); the commenter's association is a barrier of
  `comment-triggered`; a label the event applied with a checkout of the event's head SHA is a barrier of
  `pull-request-target` (Q26). `head.repo.fork` tests, actor checks and substring tests stay findings.
- `mutable-ref-after-approval`: a bare command word is not an approval.
- `self-hosted-on-public-trigger`: `<same-repository check> && <labels> || '<hosted label>'` runs on the hosted label
  for fork events.
- Sanitizers and checks on the path: one-line transforms (read, head -n 1, tr -cd, word splitting, jq first line) and
  fail-closed `[[ =~ ^…$ ]]` allowlists for `env-file`, `workflow-command` and `untrusted-artifact-to-code` records;
  `printf %q` for `file-to-code` and `shell-eval`; anchored grep allowlists of an environment dump for the secret rules;
  an allowlist without a leading dash and option value slots (gh, git) for `argument`.
- `workflow-command`: printf position; reported only where a forged command has an effect (outputs read later, unsecure
  commands enabled).
- `unneeded-privileged-trigger`: saving a dependency cache uses the trigger's privilege.
- Untrusted checkout: a script copied outside the workspace before the checkout is not the checked-out code.

## 0.2.0

- `lib/javascript.esq` (new): GitHub API responses (octokit REST/route/GraphQL, `fetch` of REST URLs) as untrusted
  sources, with numeric, SHA, enum, timestamp and login members cut (B-API-FIELD) and an X-UU-ONLY gate; numeric
  transforms as a cut (B-NUMERIC); JavaScript stderr and log sinks; argument-vector sinks and barriers; computed module
  loads; requires of files a download can overwrite; strong JavaScript random values as heredoc delimiters.
- New rule `injection/javascript-argument` (T-INJ-05).
- Shared rules hook the JavaScript selectors (injection, checkout, artifact, secret-in-log rules).
- `lib/checkout.esq` eventGate binds the source name before its subqueries, so a source without a name (a JavaScript
  call) is no longer always excluded.
- `permissions/write-in-untrusted-job` sorts its evidence ids, so the evidence order is deterministic.
- `lib/resources.esq`: untrusted artifact executions make download steps distinct before the job join (plan only,
  same findings).

## 0.1.0

- Repository initialized: MIT license, package manifest declaring Espyal query API 1 and graph schema 7, type-check,
  lint and test tooling.
