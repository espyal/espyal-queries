const github = require("@actions/github");
const { execFileSync } = require("child_process");
async function main() {
    const octokit = github.getOctokit(process.env.INPUT_TOKEN);
    const { data } = await octokit.rest.pulls.get({ ...github.context.repo, pull_number: 1 });
    execFileSync("git", ["fetch", "origin", data.head.sha]);
}
main();
