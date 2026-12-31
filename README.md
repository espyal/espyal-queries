# espyal-queries

Security queries for [Espyal](https://espyal.com), the graph-based static analysis engine for CI/CD configuration. Espyal
builds a neutral program-analysis graph of a repository's GitHub Actions workflows, actions, shell and JavaScript; the
queries here decide what in that graph is a vulnerability.

Full documentation: [query authoring](https://espyal.com/queries/authoring),
[installation and development](https://espyal.com/queries/packages), [rule metadata](https://espyal.com/queries/metadata).

## Install and run

Espyal 0.3.0 and later download this pack themselves:

```bash
npm install -g @espyal/espyal
espyal scan ./some-repo                   # text summary
espyal scan ./some-repo --format sarif    # SARIF 2.1.0
espyal rules list
```

The first run downloads the `main` branch to `~/.espyal/espyal-queries`. Each later run compares `version.txt` with the
one on `main`, and downloads the pack again when `main` has a higher version. If that fails, or if the new pack needs a
newer Espyal, the downloaded pack stays in use.

To use a pack you choose, such as a checkout at a fixed version, pass `--queries <dir>` or set `ESPYAL_QUERIES=<dir>`.
Nothing is downloaded then. This is also how to use an older espyal, which needs the pack of its graph schema (before
espyal 0.5.0: v0.4.0):

```bash
git clone --branch v0.4.0 https://github.com/espyal/espyal-queries.git   # no npm install needed to use it
espyal scan ./some-repo --queries ./espyal-queries
```

Espyal refuses a pack inside the repository it scans.

## Compatibility

`package.json` declares what the pack needs:

```json
"espyal": { "queryApi": 1, "graphSchema": [9] }
```

Espyal refuses to run a pack whose `queryApi` differs from its own or whose `graphSchema` list lacks the graph's schema
version, and says which versions it found. The pack's own version (`version.txt`, repeated in `package.json`) moves
independently of the engine's.

## Layout

| Path                                             | What's there                                                                                                                         |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| `lib/*.esq`                                      | Shared specifications, imported by rules: untrusted sources, sinks, barriers, execution contexts, Cypher helpers                     |
| `rules/<category>/<slug>.esq`                    | One rule per file, default-exported; its id is `<category>/<slug>`                                                                   |
| `tests/<category>/<slug>/pos-<case>/`            | A small repository the rule must report                                                                                              |
| `tests/<category>/<slug>/neg-<case>/`            | A repository it must not report. A `neg-<case>` with the same `<case>` as a `pos-<case>` is that case's patched control              |
| `tests/<category>/<slug>/pos-<case>.expect.json` | Optional: the exact findings expected, as `"file:line"` strings. For capabilities and chains also `[state, interaction] from <rule>` |

An `.esq` file is TypeScript that builds data: Cypher selectors and flow options. It imports types with
`import type { … } from "espyal/query"` and other `.esq` files by relative path. Exports must be plain data; functions
are rejected. Espyal loads the files with Node's type stripping in a sandboxed process that can read only this pack.
`.vscode/settings.json` makes VS Code treat `.esq` as TypeScript.

## Testing

Requires Node.js 22.18 or newer, and Espyal built next to this checkout (`devDependencies` has `"espyal": "file:../espyal"`;
run `npm ci` in `../espyal` first).

```bash
npm test                          # validate the pack, then run every rule on its test repositories
npm test -- injection/expression-in-run   # one rule
npm run typecheck                 # type-check every .esq against espyal/query
npm run lint
npm run test:diff                 # differential gate: all test cases merged into one repository (about 12 minutes)
```

`npm run test:diff` (`scripts/diff.mjs`) guards against plan-dependent query results: LadybugDB can return other rows
for the same query as a graph grows, which small test repositories never show. It stages every test case under its own
prefix (local `uses:`, script paths and `workflow_run` names rewritten to follow, artifact names and cache keys
prefixed so that cases do not share them), runs the whole pack on each case and
on all of them merged into one repository, and fails on any selector, exclusion or interceptor row or finding that the
merged run loses or adds. A case whose staging changes its graph or test outcome is excluded and listed. Differences
that are repository-wide by design go in `scripts/diff-allow.json`, each with a one-line reason.

Test repositories are inert input: nothing in them is ever executed, and GitHub does not run workflows outside the
root `.github/workflows/`.

## Contributing

- Each rule needs a stable id (never reused or renamed once released), the metadata the rule-metadata reference lists
  (description, invariant, severity, remediation, references, CWE where one applies), and at least one `pos-`, one
  `neg-` and one patched control. Write test cases from the rule's semantics, never copied from a benchmark.
- Put definitions two rules share in `lib/` instead of repeating them.
- A barrier needs a `reason` that says why the value cannot violate the rule there, with a citation. A transformation
  is not a sanitizer unless its effect in that sink context is established.
- `npm test`, `npm run typecheck` and `npm run lint` must pass. Record user-visible changes in `CHANGELOG.md`.

## Branches and release

Work goes to `dev`. `main` is what every Espyal installation downloads, so a push to `main` is a release:

1. On `dev`, set the new version in `version.txt` and `package.json`, and add it to `CHANGELOG.md`. CI fails when `lib/`
   or `rules/` differ from `main` and the version is not higher: installations would never get the change.
2. When CI has passed on `dev`, fast-forward `main`: `git push origin dev:main`.

## License

MIT. See [LICENSE](LICENSE).
