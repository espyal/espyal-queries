module.exports = async ({ github, context }) => {
    await github.rest.issues.addLabels({ ...context.repo, issue_number: 1, labels: ["done"] });
};
