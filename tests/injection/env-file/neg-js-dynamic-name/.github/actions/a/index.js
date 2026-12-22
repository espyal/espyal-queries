const core = require("@actions/core");
const fs = require("fs");
const event = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
core.exportVariable(`LABEL_${event.issue.number}`, "1");
