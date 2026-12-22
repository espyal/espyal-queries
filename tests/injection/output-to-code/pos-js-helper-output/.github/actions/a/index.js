const fs = require("fs");
const event = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
function put(name, value) {
    fs.appendFileSync(process.env.GITHUB_OUTPUT, `${name}<<END\n${value}\nEND\n`);
}
put("kind", "bug");
put("text", event.issue.body);
