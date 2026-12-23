# Changelog

## Unreleased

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

- Repository initialized: MIT license, package manifest declaring Espyal query API 1 and graph schema 7, type-check,
  lint and test tooling.
