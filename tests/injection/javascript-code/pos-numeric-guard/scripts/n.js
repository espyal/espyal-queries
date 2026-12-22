const fs = require("fs");
const { execSync } = require("child_process");
const event = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
const title = event.issue.title;
if (Number(title)) execSync("echo " + title);
