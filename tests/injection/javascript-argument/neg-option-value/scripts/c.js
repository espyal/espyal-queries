const { execFileSync } = require("child_process");
execFileSync("gh", ["issue", "comment", "1", "--body", process.env.BODY]);
