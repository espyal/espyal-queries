const { execSync } = require("child_process");
async function main() {
    const res = await fetch(`${process.env.GITHUB_API_URL}/repos/${process.env.GITHUB_REPOSITORY}/pulls/1/files`);
    const files = await res.json();
    execSync(`echo ${files.map((f) => f.filename).join(" ")}`);
}
main();
