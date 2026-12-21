// tsc does not know the .esq extension, so mirror lib/ and rules/ to .typecheck/ as .ts (rewriting relative .esq
// imports to .ts) and type-check the mirror. .typecheck/ sits inside the pack so `espyal/query` resolves from
// node_modules. Line numbers are unchanged, so errors map back by replacing `.typecheck/` and `.ts`.
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const out = join(root, ".typecheck");
rmSync(out, { recursive: true, force: true });

const walk = (dir) =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? walk(join(dir, e.name)) : e.name.endsWith(".esq") ? [join(dir, e.name)] : []
    );
const files = ["lib", "rules"].flatMap((d) => walk(join(root, d)));
for (const file of files) {
    const target = join(out, relative(root, file)).replace(/\.esq$/, ".ts");
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, readFileSync(file, "utf-8").replace(/(from\s+["']\.{1,2}\/[^"']*)\.esq(["'])/g, "$1.ts$2"));
}

const tsc = spawnSync(process.execPath, [join(root, "node_modules/typescript/bin/tsc"), "-p", root], {
    encoding: "utf-8",
});
process.stdout.write(tsc.stdout.replaceAll(".typecheck/", "").replace(/\.ts(?=\(\d+,\d+\))/g, ".esq"));
process.stderr.write(tsc.stderr);
console.log(tsc.status ? "typecheck failed" : `typecheck: ${files.length} .esq file(s) ok`);
process.exit(tsc.status ?? 1);
