# Changelog

## Unreleased

## 0.3.0 (Phase 9 checkpoint 4: track T1, precision; rule semantics changed, decision Q32)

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

## 0.2.0 (Phase 9 checkpoint 3)

- `lib/javascript.esq` (new): GitHub API responses (octokit REST/route/GraphQL, `fetch` of REST URLs) as untrusted
  sources, with numeric, SHA, enum, timestamp and login members cut (B-API-FIELD) and an X-UU-ONLY gate; numeric
  transforms as a cut (B-NUMERIC); JavaScript stderr and log sinks; argument-vector sinks and barriers; computed module
  loads; requires of files a download can overwrite; strong JavaScript random values as heredoc delimiters.
- New rule `injection/javascript-argument` (T-INJ-05).
- Shared rules hook the JavaScript selectors (injection, checkout, artifact, secret-in-log rules).
- `lib/checkout.esq` eventGate binds the source name before its subqueries, so a source without a name (a JavaScript
  call) is no longer always excluded.
- `permissions/write-in-untrusted-job` sorts its evidence ids, so the evidence order is deterministic.
- `lib/resources.esq`: untrusted artifact executions make download steps distinct before the job join (O7; plan only,
  same findings).

## 0.1.0 (Phase 8 freeze)

- Repository initialized: MIT license, package manifest declaring Espyal query API 1 and graph schema 7, type-check,
  lint and test tooling.
