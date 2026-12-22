const fs = require("fs");
const crypto = require("crypto");
const event = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
const d = `EOF_${crypto.randomUUID()}`;
fs.appendFileSync(process.env.GITHUB_ENV, `NOTE<<${d}\n${event.issue.body}\n${d}\n`);
