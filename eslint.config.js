import tseslint from "typescript-eslint";

export default tseslint.config(
    // Fixture repositories are analysed input, not pack code.
    { ignores: ["node_modules/**", ".typecheck/**", "tests/**"] },
    {
        files: ["**/*.esq", "scripts/**/*.mjs"],
        extends: [...tseslint.configs.recommended],
        rules: {
            "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_" }],
        },
    }
);
