const { execFileSync } = require("child_process");
execFileSync("gh", ["issue", "comment", "1", "--edit-last", process.env.BODY]);
