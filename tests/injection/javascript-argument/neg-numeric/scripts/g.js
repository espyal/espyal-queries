const { execFileSync } = require("child_process");
const ref = process.env.BODY;
execFileSync("git", ["log", "-n", String(parseInt(ref, 10))]);
