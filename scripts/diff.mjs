// Differential gate for plan-dependent query results (decision Q21): LadybugDB 0.21.2 can return other rows for one
// query as the graph grows, which the tiny per-rule test repositories never show. Every test case under tests/ is
// staged with its files moved apart (workflows to .github/workflows/c<i>__<name>, every other file to c<i>/<path>,
// top-level workflow `name:` to c<i>__<name>) and its local links rewritten to follow (`uses: ./…`, script paths,
// `workflow_run.workflows`, `workflow:` inputs); static artifact names and cache keys get a c<i>- prefix, since both are
// repository-wide namespaces that would join unrelated cases. A case with a tool's configuration at its root (package.json,
// Makefile) gets `defaults.run.working-directory` instead of rewritten paths: `npm run x` names no path to rewrite. The full pack runs on each staged case alone and on all
// of them merged into one repository, recording every query the engine runs. Compared, lost and added alike:
//   - relocation: a staged case keeps the original's node types, typed edges and test outcome (else it is excluded);
//   - ids: every node of a staged case is in the merged graph with its id, type and range (so rows compare by id);
//   - selectors (query level): each selector query's rows on the merged graph against the union over the cases, with
//     `uses` and `$flagged` bound as the engine bound them on that graph;
//   - exclusions and interceptors (query level): the ($sink, $source) bindings the engine ran each with, and the rows of
//     every binding of a case replayed with the same parameters on the merged graph;
//   - rules: the merged run's findings (rule, file, line, suppressed, confidence, status) against the union.
// A chain is compared by the rows of its links, not as a whole: only those within one case, because the capabilities of
// one case reach the sinks of every other one in the merged repository.
// A difference fails unless scripts/diff-allow.json lists it ({group, line, reason}). `npm run test:diff`.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { cypherParams, generate, isCommandConfig, loadQueryPack, NODE, openRepository, runRules } from "espyal";

const root = new URL("..", import.meta.url).pathname;
// `--worker <tmp> <k> <n>`: cases k, k+n, … against the merged repository staged in <tmp>.
const [, , mode, workerTmp, wk, wn] = process.argv;
const worker = mode === "--worker" ? { tmp: workerTmp, k: Number(wk), n: Number(wn) } : null;
const t0 = performance.now();
const secs = (t = t0) => `${((performance.now() - t) / 1000).toFixed(1)} s`;
const list = (x) => (x === undefined ? [] : Array.isArray(x) ? x : [x]);

const pack = await loadQueryPack(root);
if (pack.errors.length) {
    for (const e of pack.errors) console.error(`invalid: ${e}`);
    process.exit(1);
}
const rules = pack.rules;
if (!worker) {
    const git = (...a) => execFileSync("git", ["-C", root, ...a], { encoding: "utf8" }).trim();
    const dirty = git("status", "--short", "--", "lib", "rules", "tests").split("\n").filter(Boolean).length;
    console.log(`pack ${git("rev-parse", "--short", "HEAD")}${dirty ? ` + ${dirty} uncommitted file(s)` : ""}`);
}

// ---- Staging -------------------------------------------------------------------------------------------------------
const isWorkflow = (p) => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(p);
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const unquote = (s) => s.replace(/^(['"])(.*)\1$/, "$2");
/** Case `tag`'s staged paths, and a rewrite of each of its texts so that its local references follow them. */
function stager(tag, files, read, rooted = false) {
    const to = (p) => (isWorkflow(p) ? `.github/workflows/${tag}__${basename(p)}` : `${tag}/${p}`);
    const links = new Map(); // a path as written -> its staged form
    const names = new Map(); // a workflow_run.workflows entry -> its staged form
    for (const p of files)
        if (isWorkflow(p)) {
            links.set(`./${p}`, `./${to(p)}`).set(basename(p), basename(to(p))); // also `workflow: build.yml` inputs
            names.set(p, to(p)).set(basename(p), basename(to(p)));
            const name = /^name:[ \t]*(.*?)[ \t]*$/m.exec(read(p))?.[1];
            if (name) names.set(unquote(name), `${tag}__${unquote(name)}`);
        } else {
            if (!rooted) links.set(p, to(p));
            if (/(^|\/)action\.ya?ml$/.test(p) && dirname(p) !== ".") links.set(dirname(p), to(dirname(p)));
        }
    // Whole path tokens only (not a remote `owner/repo/<path>@ref`); one pass, so nothing is rewritten twice.
    const keys = [...links.keys()].sort((a, b) => b.length - a.length);
    const re = keys.length && new RegExp(`(?<![\\w.@-])(${keys.map(esc).join("|")})(?![\\w.@-])`, "g");
    const entry = (x) => {
        const q = /^(['"]?)(.*?)\1$/.exec(x.trim());
        return names.has(q[2]) ? `${q[1]}${names.get(q[2])}${q[1]}` : x.trim();
    };
    const rewrite = (p, text) => {
        let out = re ? text.replace(re, (m) => links.get(m)) : text;
        if (/\.ya?ml$/.test(p)) out = scoped(out, tag);
        if (!isWorkflow(p)) return out;
        out = out.replace(/^name:[ \t]*(.*?)[ \t]*$/m, (_, n) => `name: ${entry(n)}`);
        // `workflows: [a, b]`, `workflows: a`, or a block list under `workflows:`.
        return out.replace(
            /^([ \t]*workflows:[ \t]*)(\[[^\]\n]*\]|[^\s#][^\n#]*)?((?:\n[ \t]*-[ \t]*[^\n]*)*)/gm,
            (_, key, value, block) =>
                key +
                (value === undefined
                    ? block.replace(/(-[ \t]*)([^\n]*)/g, (__, dash, x) => dash + entry(x))
                    : (value.startsWith("[")
                          ? `[${value.slice(1, -1).split(",").map(entry).join(", ")}]`
                          : entry(value)) + block)
        );
    };
    return { to, rewrite };
}
/** Artifact names and cache keys are repository-wide: prefix the static ones of `tag`'s artifact and cache steps (the
 * `with:` entries name, pattern, key and restore-keys) so that cases do not share them when merged. */
function scoped(text, tag) {
    const lines = text.split("\n");
    const indent = (l) => l.length - l.trimStart().length;
    const NAMED =
        /^\s*(?:-\s+)?uses:\s*['"]?(actions\/(cache|upload-artifact|download-artifact)|dawidd6\/action-download-artifact)\b/i;
    for (let i = 0; i < lines.length; i++) {
        const item = /^(\s*)-\s/.exec(lines[i]);
        if (!item) continue;
        const d = item[1].length;
        let end = i + 1;
        while (end < lines.length && (!lines[end].trim() || indent(lines[end]) > d)) end++;
        if (!lines.slice(i, end).some((l) => NAMED.test(l))) continue;
        for (let j = i; j < end; j++) {
            const w = /^(\s*(?:-\s+)?)with:\s*$/.exec(lines[j]);
            if (!w) continue;
            const wi = w[1].length;
            let block = -1; // indent of a restore-keys block scalar's header
            for (let k = j + 1; k < end && (!lines[k].trim() || indent(lines[k]) > wi); k++) {
                if (block >= 0 && lines[k].trim() && indent(lines[k]) > block) {
                    lines[k] = lines[k].replace(/^(\s*)(\S)/, `$1${tag}-$2`);
                    continue;
                }
                block = -1;
                const e = /^(\s*)(name|pattern|key|restore-keys):[ \t]*(['"]?)(.*)$/.exec(lines[k]);
                if (!e) continue;
                if (/^[|>]/.test(e[4])) block = e[1].length;
                else if (e[4]) lines[k] = `${e[1]}${e[2]}: ${e[3]}${tag}-${e[4]}`;
            }
        }
    }
    return lines.join("\n");
}
{
    const y =
        "    steps:\n      - name: Save\n        uses: actions/cache@v4\n        with:\n          path: x\n          key: deps-${{ hashFiles('a') }}\n" +
        "          restore-keys: |\n            deps-\n      - uses: actions/upload-artifact@v4\n        with:\n          name: 'site'\n      - uses: o/other@v1\n        with:\n          name: keep\n";
    const want =
        "    steps:\n      - name: Save\n        uses: actions/cache@v4\n        with:\n          path: x\n          key: c7-deps-${{ hashFiles('a') }}\n" +
        "          restore-keys: |\n            c7-deps-\n      - uses: actions/upload-artifact@v4\n        with:\n          name: 'c7-site'\n      - uses: o/other@v1\n        with:\n          name: keep\n";
    if (scoped(y, "c7") !== want) throw new Error(`scoped self-check failed:\n${scoped(y, "c7")}`);
}
{
    const texts = { ".github/workflows/ci.yml": "name: ci\non:\n  workflow_run:\n    workflows: [ci, 'ci.yml']\n" };
    const s = stager(
        "c7",
        [".github/workflows/ci.yml", ".github/actions/setup/action.yml", "scripts/a.sh"],
        (p) => texts[p]
    );
    const got = s.rewrite(
        ".github/workflows/ci.yml",
        "name: ci\non:\n  workflow_run:\n    workflows: [ci, 'ci.yml']\n  w:\n    workflows:\n      - ci\njobs:\n  a:\n    name: ci\n" +
            "    uses: ./.github/workflows/ci.yml\n    uses: ./.github/actions/setup\n    uses: o/r/.github/actions/setup@v1\n" +
            "    run: ./scripts/a.sh; bash head/scripts/a.sh x/scripts/a.shx\n"
    );
    const want =
        "name: c7__ci\non:\n  workflow_run:\n    workflows: [c7__ci, 'c7__ci.yml']\n  w:\n    workflows:\n      - c7__ci\njobs:\n  a:\n    name: ci\n" +
        "    uses: ./.github/workflows/c7__ci.yml\n    uses: ./c7/.github/actions/setup\n    uses: o/r/.github/actions/setup@v1\n" +
        "    run: ./c7/scripts/a.sh; bash head/c7/scripts/a.sh x/scripts/a.shx\n";
    if (got !== want) throw new Error(`stager self-check failed:\n${got}`);
}

const walk = (d, rel = "") =>
    readdirSync(join(d, rel), { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? walk(d, `${rel}${e.name}/`) : [`${rel}${e.name}`]
    );
const cases = [];
for (const cat of readdirSync(join(root, "tests")).sort())
    for (const slug of readdirSync(join(root, "tests", cat)).sort())
        for (const c of readdirSync(join(root, "tests", cat, slug), { withFileTypes: true }))
            // A repository has one set of settings, so cases with their own cannot be merged.
            if (
                c.isDirectory() &&
                /^(pos|neg)-/.test(c.name) &&
                !existsSync(join(root, "tests", cat, slug, `${c.name}.settings.json`))
            ) {
                const dir = join(root, "tests", cat, slug, c.name);
                cases.push({ name: `${cat}/${slug}/${c.name}`, dir, files: walk(dir).sort() });
            }
/** Whether commands find the configuration of their tool at the root, which staging moves; and the default that follows it. */
const isRooted = (files) => files.some((p) => !p.includes("/") && isCommandConfig(p));
const startingIn = (dir) => `\ndefaults:\n  run:\n    working-directory: ${dir}\n`;
const tmp = worker?.tmp ?? mkdtempSync(join(tmpdir(), "esq-diff-"));
const mergedDir = join(tmp, "merged");
cases.forEach((c, i) => {
    c.tag = `c${i}`;
    c.staged = join(tmp, c.tag);
    const rooted = isRooted(c.files);
    const s = stager(c.tag, c.files, (p) => readFileSync(join(c.dir, p), "utf8"), rooted);
    // What the staged graph is compared with: the case, with the same default where one was added.
    c.plain = rooted ? join(tmp, `${c.tag}-plain`) : c.dir;
    c.back = new Map(c.files.map((p) => [s.to(p), p]));
    if (!worker)
        for (const p of c.files) {
            const own = readFileSync(join(c.dir, p), "utf8");
            const starts = (dir) => (rooted && isWorkflow(p) ? startingIn(dir) : "");
            const text = s.rewrite(p, own) + starts(c.tag);
            const put = (path, content) => {
                mkdirSync(dirname(path), { recursive: true });
                writeFileSync(path, content);
            };
            for (const d of [c.staged, mergedDir]) put(join(d, s.to(p)), text);
            if (rooted) put(join(c.plain, p), own + starts("."));
        }
});
const caseOf = (file) => {
    const m = file && /^(?:c(\d+)\/|\.github\/workflows\/c(\d+)__)/.exec(file);
    return m ? cases[Number(m[1] ?? m[2])] : undefined;
};
/** A staged path as its case wrote it, after the case's name. */
const orig = (file) => {
    const c = caseOf(file);
    return c ? `${c.name} ${c.back.get(file) ?? file}` : `${file}`;
};
if (!worker) console.log(`${cases.length} cases staged in ${tmp} (${secs()})`);

// ---- Queries -------------------------------------------------------------------------------------------------------
// Each query text with a label (its first rule and place) and whether it is a selector or an annotation query.
const labels = new Map();
const label = (q, at, kind) => {
    const l = labels.get(q);
    if (l) l.also++;
    else labels.set(q, { at, kind, also: 0 });
};
const visit = (s, at) => {
    list(s.cypher).forEach((q, i) => label(q, Array.isArray(s.cypher) ? `${at}.cypher[${i}]` : at, "selector"));
    for (const [k, u] of Object.entries(s.uses ?? {})) visit(u, `${at}.uses.${k}`);
};
for (const r of rules) {
    for (const k of ["match", "sinks", "sources", "barriers", "links"])
        list(r[k]).forEach((s, i) => visit(s, `${r.id} ${k}[${i}]`));
    for (const k of ["exclusions", "interceptors"])
        (r[k] ?? []).forEach((q, i) => label(q, `${r.id} ${k}[${i}]`, "annotation"));
}
const group = (q) => `query ${labels.get(q).at}${labels.get(q).also ? ` (+${labels.get(q).also} more uses)` : ""}`;

/** The pack run on one repository, with every selector and annotation query the engine ran: rows by query text
 * (selectors), and [query, params, rows] per call (annotations). */
async function analyse(dir) {
    const target = await openRepository(dir);
    const rows = new Map();
    const calls = [];
    const db = {
        query: async (q, params) => {
            const out = await target.db.query(q, params);
            const l = labels.get(q);
            if (l?.kind === "selector") {
                if (!rows.has(q)) rows.set(q, new Set());
                for (const r of out) rows.get(q).add(JSON.stringify(r));
            } else if (l) calls.push([q, params ?? {}, out.map((r) => JSON.stringify(r))]);
            return out;
        },
    };
    const res = await runRules({ db, flow: target.flow }, rules);
    return { target, res, rows, calls };
}
const run = (db, q, all) => {
    const named = Object.fromEntries(cypherParams(q).map((p) => [p, all[p]]));
    return db.query(q, Object.keys(named).length ? named : undefined);
};
const nodesOf = async (db) =>
    new Map(
        (
            await db.query(
                `MATCH (n:${NODE}) RETURN n.id AS id, n.type AS type, n.file AS file, n.startOffset AS s, n.endOffset AS e`
            )
        ).map((n) => [n.id, n])
    );
const findingKey = (f) =>
    [f.ruleId, f.location.file ?? f.location.node, f.location.startLine, f.suppression ? "suppressed" : "-"]
        .concat([f.confidence, f.status])
        .join("|");
const unknownKey = (u) => JSON.stringify([u.ruleId, u.end?.node ?? null, u.boundary.detail]);
const bindingKey = (q, p) => JSON.stringify([q, p.sink ?? null, p.source ?? null]);
/** Node types and typed edges of a graph, as counts. */
const shape = (g) => {
    const m = new Map();
    const add = (k) => m.set(k, (m.get(k) ?? 0) + 1);
    for (const n of g.nodes.values()) add(n.type);
    for (const e of g.edges) add(`${g.nodes.get(e.from)?.type}-${e.rel}->${g.nodes.get(e.to)?.type}`);
    return m;
};

const diffs = []; // { group, line }
const differ = (g, line) => diffs.push({ group: g, line });

// ---- Worker: the cases -------------------------------------------------------------------------------------------
if (worker) {
    const merged = await openRepository(mergedDir);
    const mergedNodes = await nodesOf(merged.db);
    const out = { findings: [], rows: {}, bindings: [], unknowns: [], excluded: [], replays: 0 };
    for (const [i, c] of cases.entries()) {
        if (i % worker.n !== worker.k) continue;
        const tc = performance.now();
        // Relocation: staging must keep the graph's shape (node types, typed edges) and the case's test outcome
        // (as scripts/test.mjs decides it); a case that does not is excluded from the comparison.
        const lost = [];
        const [a, b] = [shape(generate(c.plain).graph), shape(generate(c.staged).graph)];
        for (const k of new Set([...a.keys(), ...b.keys()]))
            if (a.get(k) !== b.get(k)) lost.push(`${k} ${a.get(k) ?? 0} -> ${b.get(k) ?? 0}`);
        const st = await analyse(c.staged);
        const rule = c.name.split("/").slice(0, 2).join("/");
        const chain = { capabilities: st.res.capabilities, consequences: st.res.chains }[rule.split("/")[0]];
        const mine = (chain ?? st.res.findings).filter((f) => f.ruleId === rule);
        const fired = mine.some((f) => (chain ? f.state !== "blocked" : !f.suppression));
        if (fired !== basename(c.dir).startsWith("pos-"))
            lost.push(`${rule} ${mine.length ? "fires" : "does not fire"}`);
        if (existsSync(`${c.dir}.expect.json`)) {
            const want = JSON.parse(readFileSync(`${c.dir}.expect.json`, "utf8")).sort();
            const got = mine.map((f) => {
                const l = chain ? f.steps.at(-1).location : f.location;
                const more = chain
                    ? ` [${f.state}, ${f.interaction}] from ${f.steps[0].ruleId}`
                    : f.suppression
                      ? " [suppressed]"
                      : "";
                return `${c.back.get(l.file)}:${l.startLine}${more}`;
            });
            if (JSON.stringify(got.sort()) !== JSON.stringify(want))
                lost.push(`${rule} reports ${JSON.stringify(got)}`);
        }
        for (const e of st.res.errors) differ(`rule ${e.ruleId}`, `error on ${c.name}: ${e.message}`);
        const moved = [...(await nodesOf(st.target.db)).values()].filter((x) => {
            const m = mergedNodes.get(x.id);
            return !m || m.type !== x.type || m.file !== x.file || m.s !== x.s || m.e !== x.e;
        });
        if (moved.length) lost.push(`${moved.length} node(s) not in the merged graph by id, e.g. ${moved[0].type}`);
        if (lost.length) {
            for (const l of lost) differ("relocation (case excluded from the comparison)", `${c.name}: ${l}`);
            out.excluded.push(i);
            await st.target.db.close();
            continue;
        }
        for (const f of st.res.findings) out.findings.push([findingKey(f), i]);
        for (const u of st.res.unknowns) if (u.reason === "truncated") out.unknowns.push([unknownKey(u), i]);
        for (const [q, rows] of st.rows) (out.rows[q] ??= []).push(...[...rows].map((r) => [r, i]));
        // Exclusions and interceptors: the same parameters on the merged graph.
        const done = new Set();
        for (const [q, params, rows] of st.calls) {
            out.bindings.push([bindingKey(q, params), i]);
            const key = JSON.stringify([q, params]);
            if (done.has(key)) continue;
            done.add(key);
            out.replays++;
            const there = new Set((await run(merged.db, q, params)).map((r) => JSON.stringify(r)));
            const at = `${c.name} sink ${params.sink}`;
            for (const r of rows) if (!there.has(r)) differ(group(q), `lost (${at}): ${r}`);
            for (const r of there) if (!rows.includes(r)) differ(group(q), `added (${at}): ${r}`);
        }
        await st.target.db.close();
        console.error(`  ${c.name} (${secs(tc)})`);
    }
    await merged.db.close();
    writeFileSync(join(tmp, `w${worker.k}.json`), JSON.stringify({ ...out, diffs }));
    process.exit(0);
}

// ---- Main: the merged repository, then the comparison -------------------------------------------------------------
const nw = Number(process.env.ESQ_DIFF_WORKERS) || Math.max(1, Math.min(4, availableParallelism() - 1));
const workers = Array.from(
    { length: nw },
    (_, w) =>
        new Promise((ok, fail) =>
            spawn(process.execPath, [new URL(import.meta.url).pathname, "--worker", tmp, String(w), String(nw)], {
                stdio: ["ignore", "inherit", "inherit"],
            }).on("exit", (code, signal) =>
                code || signal ? fail(new Error(`worker ${w} exited with ${code ?? signal}`)) : ok()
            )
        )
);
let t = performance.now();
const merged = await analyse(mergedDir);
const mergedNodes = await nodesOf(merged.target.db);
console.log(`merged repository: ${mergedNodes.size} nodes, ${merged.res.findings.length} findings (${secs(t)})`);
for (const e of merged.res.errors) differ(`rule ${e.ruleId}`, `error on the merged repository: ${e.message}`);
// Where cases meet in the merged graph (for classifying differences): edges between two cases' files, and file-less
// nodes (external references, globals) linked to more than one case.
{
    const g = generate(mergedDir).graph;
    const cross = new Map();
    const shared = new Map(); // file-less node -> cases
    const count = (k) => cross.set(k, (cross.get(k) ?? 0) + 1);
    for (const e of g.edges) {
        const [a, b] = [g.nodes.get(e.from), g.nodes.get(e.to)];
        const [ca, cb] = [caseOf(a.file), caseOf(b.file)];
        if (ca && cb && ca !== cb) count(`${a.type}-${e.rel}->${b.type}`);
        for (const [x, c] of [
            [a, cb],
            [b, ca],
        ])
            if (!x.file && c) shared.set(x, (shared.get(x) ?? new Set()).add(c));
    }
    for (const [x, cs] of shared) if (cs.size > 1) count(`shared ${x.type}`);
    console.log(`cases meet at: ${[...cross].map(([k, n]) => `${k} ${n}`).join(", ") || "nothing"}`);
}
t = performance.now();
await Promise.all(workers);
const unionRows = new Map(); // query -> row -> case
const unionFindings = new Map(); // finding key -> case
const unionBindings = new Map(); // binding -> case
const unionUnknowns = new Map(); // truncated unknown -> case
const excluded = new Set();
let replays = 0;
for (let w = 0; w < nw; w++) {
    const o = JSON.parse(readFileSync(join(tmp, `w${w}.json`), "utf8"));
    diffs.push(...o.diffs);
    replays += o.replays;
    for (const [f, i] of o.findings) unionFindings.set(f, cases[i]);
    for (const [u, i] of o.unknowns) unionUnknowns.set(u, cases[i]);
    for (const i of o.excluded) excluded.add(cases[i]);
    for (const [b, i] of o.bindings) unionBindings.set(b, cases[i]);
    for (const [q, rows] of Object.entries(o.rows)) {
        if (!unionRows.has(q)) unionRows.set(q, new Map());
        for (const [r, i] of rows) unionRows.get(q).set(r, cases[i]);
    }
}
console.log(`${cases.length} cases in ${nw} workers, ${replays} exclusion/interceptor replays (${secs(t)} more)`);

const where = (id) => {
    const x = mergedNodes.get(id);
    return x ? `${x.type} ${orig(x.file)}@${x.s}-${x.e}` : id;
};
const showRow = (r) => {
    const { id, anchor, from, ...rest } = JSON.parse(r);
    const more = Object.entries(rest).map(([k, v]) => ` ${k}=${JSON.stringify(v)}`);
    return `${from ? `${where(from)} to ` : ""}${where(id)}${anchor && anchor !== id ? ` anchor ${where(anchor)}` : ""}${more.join("")}`;
};
// Merged rows of an excluded case's files are not compared (its staged rows are not in the union).
const out = (id) => excluded.has(caseOf(mergedNodes.get(id)?.file));
for (const q of new Set([...unionRows.keys(), ...merged.rows.keys()])) {
    const [u, m] = [unionRows.get(q) ?? new Map(), merged.rows.get(q) ?? new Set()];
    for (const [r, c] of u) if (!m.has(r)) differ(group(q), `lost (${c.name}): ${showRow(r)}`);
    for (const r of m) {
        const { id, from } = JSON.parse(r);
        // One case's repository-wide capability reaches the sinks of all others in the merged repository.
        if (from && caseOf(mergedNodes.get(from)?.file) !== caseOf(mergedNodes.get(id)?.file)) continue;
        if (!u.has(r) && !out(id)) differ(group(q), `added: ${showRow(r)}`);
    }
}
const mergedBindings = new Set(merged.calls.map(([q, p]) => bindingKey(q, p)));
const showBinding = (b) => {
    const [, sink, source] = JSON.parse(b);
    return `sink ${where(sink)}${source ? ` source ${where(source)}` : ""}`;
};
for (const [b, c] of unionBindings)
    if (!mergedBindings.has(b)) differ(group(JSON.parse(b)[0]), `binding lost (${c.name}): ${showBinding(b)}`);
for (const b of mergedBindings)
    if (!unionBindings.has(b) && !out(JSON.parse(b)[1]))
        differ(group(JSON.parse(b)[0]), `binding added: ${showBinding(b)}`);
const mergedFindings = new Map(merged.res.findings.map((f) => [findingKey(f), f]));
const showFinding = (k) => {
    const [, file, line, ...rest] = k.split("|");
    return `${orig(file)}:${line} ${rest.join(" ")}`;
};
for (const [k, c] of unionFindings)
    if (!mergedFindings.has(k)) differ(`rule ${k.split("|")[0]}`, `lost (${c.name}): ${showFinding(k)}`);
for (const [k, f] of mergedFindings)
    if (!unionFindings.has(k) && !out(f.location.node)) differ(`rule ${f.ruleId}`, `added: ${showFinding(k)}`);
const mergedUnknowns = new Map(
    merged.res.unknowns
        .filter((u) => u.reason === "truncated" && !/^consequences\//.test(u.ruleId))
        .map((u) => [unknownKey(u), u])
);
for (const [k, c] of unionUnknowns)
    if (!mergedUnknowns.has(k)) differ(`rule ${JSON.parse(k)[0]}`, `truncation lost (${c.name}): ${k}`);
for (const [k, u] of mergedUnknowns)
    if (!unionUnknowns.has(k) && !(u.end && out(u.end.node)))
        differ(`rule ${u.ruleId}`, `truncated on the merged repository only: ${u.boundary.detail}`);

// ---- Report -------------------------------------------------------------------------------------------------------
const allow = JSON.parse(readFileSync(join(root, "scripts/diff-allow.json"), "utf8"));
for (const a of allow)
    if (!a.group || !a.line || !a.reason?.trim())
        throw new Error(`diff-allow.json: ${JSON.stringify(a)} needs group, line and reason`);
const used = new Set();
const open = diffs.filter((d) => {
    const i = allow.findIndex((a) => a.group === d.group && a.line === d.line);
    if (i >= 0) used.add(i);
    return i < 0;
});
const groups = Map.groupBy(open, (d) => d.group);
for (const g of [...groups.keys()].sort()) {
    console.log(`\n${g}`);
    for (const d of [...new Set(groups.get(g).map((x) => x.line))].sort()) console.log(`  ${d}`);
}
const stale = allow.filter((_, i) => !used.has(i));
for (const a of stale) console.log(`\nunused allow-list entry: ${a.group}: ${a.line}`);
console.log(
    `\n${open.length} unexplained difference(s) in ${groups.size} group(s), ${diffs.length - open.length} allowed, ${stale.length} unused allow-list entr(ies); ${cases.length} cases, ${labels.size} queries (${secs()})`
);
await merged.target.db.close();
rmSync(tmp, { recursive: true });
process.exit(open.length ? 1 : 0); // a stale entry is reported, not failed: it hides nothing
