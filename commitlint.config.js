/** @type {import('@commitlint/types').UserConfig} */
export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    // The commit types used across all portfolio repos.
    'type-enum': [2, 'always', ['feat', 'fix', 'test', 'ci', 'docs', 'chore', 'refactor', 'perf']],
  },
};
