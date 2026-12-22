const { execFileSync } = require("child_process");
const want = (process.env.BODY || "").split(" ")[1];

execFileSync("pip", ["install", want]);
