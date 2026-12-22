const fs = require("fs");
const { execFileSync } = require("child_process");
const event = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
execFileSync("echo", ["New issue:", event.issue.title]);
