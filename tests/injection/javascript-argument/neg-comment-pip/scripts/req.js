const { execFileSync } = require("child_process");
const want = (process.env.BODY || "").split(" ")[1];
if (!/^[a-z][a-z0-9_.=-]*$/.test(want)) {
    console.log("refused");
    process.exit(1);
}
execFileSync("pip", ["install", want]);
