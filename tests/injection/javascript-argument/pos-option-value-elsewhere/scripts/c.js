const { execFileSync } = require("child_process");
execFileSync("gh", ["issue", "comment", "1", "--body", "done", "--repo", process.env.BODY]);
