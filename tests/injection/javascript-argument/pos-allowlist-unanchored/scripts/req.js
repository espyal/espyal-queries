const { execFileSync } = require("child_process");
const want = (process.env.BODY || "").split(" ")[1];
if (!/[a-z0-9]+$/.test(want)) throw new Error("bad");
execFileSync("pip", ["install", want]);
