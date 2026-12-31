// Validate the pack, compile every query, then run each rule on its test repositories: tests/<rule-id>/pos-<case>/
// must be reported, neg-<case>/ must not (a neg-<case> named like a pos-<case> is that case's patched control, and every
// rule needs one). Optional <case>.expect.json: the exact findings, as sorted "file:line" strings ("file:line
// [suppressed]" for a finding a barrier suppresses). Optional <case>.settings.json: the repository's settings on GitHub;
// a finding they block does not count as reported ("file:line [blocked]"). A capability or consequence rule reports when
// it has a result that is not blocked; its strings are "file:line [state, interaction] from <rule of the finding>".
// `npm test -- <rule-id>...` runs only these rules.
import { mkdtempSync, readdirSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkCypher, loadQueryPack, openRepository, parseSettings, runRules, selectRules } from "espyal";

const root = new URL("..", import.meta.url).pathname;
const pack = await loadQueryPack(root);
let failed = pack.errors.length;
for (const e of pack.errors) console.error(`invalid: ${e}`);

const empty = mkdtempSync(join(tmpdir(), "esq-empty-"));
const scratch = await openRepository(empty);
for (const e of await checkCypher(scratch.db, pack.rules)) {
    console.error(`cypher: ${e}`);
    failed++;
}
await scratch.db.close();
rmSync(empty, { recursive: true });

const only = process.argv.slice(2);
for (const id of only.filter((id) => !pack.rules.some((r) => r.id === id))) {
    console.error(`unknown rule: ${id}`);
    failed++;
}
let ran = 0;
let casesRun = 0;
const where = (f) =>
    `${f.location.file}:${f.location.startLine}${f.suppression ? " [suppressed]" : ""}${f.blockedBy ? " [blocked]" : ""}`;
const step = (c) =>
    `${c.steps.at(-1).location.file}:${c.steps.at(-1).location.startLine} [${c.state}, ${c.interaction}] from ${c.steps[0].ruleId}`;
for (const rule of pack.rules) {
    if (only.length && !only.includes(rule.id)) continue;
    ran++;
    const dir = join(root, "tests", rule.id);
    const cases = existsSync(dir)
        ? readdirSync(dir, { withFileTypes: true })
              .filter((e) => e.isDirectory() && /^(pos|neg)-/.test(e.name))
              .map((e) => e.name)
              .sort()
        : [];
    const named = (kind) => cases.filter((c) => c.startsWith(`${kind}-`)).map((c) => c.slice(4));
    const missing = [
        !named("pos").length && "a pos-<case>",
        !named("neg").length && "a neg-<case>",
        !named("pos").some((c) => named("neg").includes(c)) && "a patched control (neg-<case> named like a pos-<case>)",
    ].filter(Boolean);
    if (missing.length) {
        console.error(`missing: tests/${rule.id}/ needs ${missing.join(", ")}`);
        failed++;
    }
    const { rules, report } = selectRules(pack.rules, rule.id);
    for (const name of cases) {
        casesRun++;
        const settingsFile = join(dir, `${name}.settings.json`);
        const settings = existsSync(settingsFile) ? parseSettings(readFileSync(settingsFile, "utf-8")) : undefined;
        const target = await openRepository(join(dir, name), { settings });
        try {
            const res = await runRules(target, rules, { report });
            const chain = { capability: res.capabilities, consequence: res.chains }[rule.kind];
            const mine = (chain ?? res.findings).filter((f) => f.ruleId === rule.id);
            const fired = mine.some((f) => (chain ? f.state !== "blocked" : !f.suppression && !f.blockedBy));
            const expectFile = join(dir, `${name}.expect.json`);
            const expect = existsSync(expectFile) ? JSON.parse(readFileSync(expectFile, "utf-8")).sort() : null;
            const got = mine.map(chain ? step : where).sort();
            const exact = !expect || JSON.stringify(got) === JSON.stringify(expect);
            const ok = !res.errors.length && fired === name.startsWith("pos-") && exact;
            if (!ok) failed++;
            console.log(
                `${ok ? "ok  " : "FAIL"} ${rule.id} ${name} (${got.length} ${chain ? "chain" : "finding"}(s))${res.errors.map((e) => ` ${e.message}`).join("")}`
            );
            if (!exact) console.log(`     findings: got ${JSON.stringify(got)}, want ${JSON.stringify(expect)}`);
            if (!ok && !exact) continue;
            if (!ok)
                for (const f of mine)
                    console.log(
                        chain
                            ? `     ${step(f)}: ${f.steps.map((x) => x.text).join(" > ")}`
                            : `     ${where(f)} ${f.confidence} ${f.status}: ${f.message}`
                    );
        } finally {
            await target.db.close();
        }
    }
}
const scope = `${ran} of ${pack.rules.length} rule(s), ${casesRun} case(s)`;
console.log(failed ? `${failed} failure(s) (${scope})` : `pass: ${scope}`);
process.exit(failed ? 1 : 0);
