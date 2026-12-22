const { exec } = require("child_process");
const branch = process.env.GITHUB_HEAD_REF;
exec("git status --short", branch);
