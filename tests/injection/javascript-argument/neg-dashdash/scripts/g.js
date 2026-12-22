const { execFileSync } = require("child_process");
const ref = process.env.BODY;
execFileSync("git", ["fetch", "origin", "--", ref]);
