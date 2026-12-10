const swc = [
  '@swc/jest',
  {
    jsc: { parser: { syntax: 'typescript', importAttributes: true }, target: 'es2023' },
    module: { type: 'commonjs' },
  },
];

/** @type {import('jest').Config} */
export default {
  projects: [
    {
      displayName: 'unit',
      testMatch: ['<rootDir>/tests/unit/**/*.test.ts'],
      transform: { '^.+\\.ts$': swc },
      // Core is ESM TypeScript; let SWC compile it like the tests.
      transformIgnorePatterns: ['/node_modules/(?!@stakehouse/)'],
      setupFiles: ['<rootDir>/tests/setup/bugs.ts'],
    },
    {
      displayName: 'api',
      testMatch: ['<rootDir>/tests/api/**/*.spec.ts'],
      transform: { '^.+\\.ts$': swc },
      transformIgnorePatterns: ['/node_modules/(?!@stakehouse/)'],
      testTimeout: 30_000,
    },
    {
      displayName: 'contract',
      testMatch: ['<rootDir>/tests/contract/**/*.pact.ts'],
      transform: { '^.+\\.ts$': swc },
      transformIgnorePatterns: ['/node_modules/(?!@stakehouse/)'],
      testTimeout: 60_000,
    },
  ],
};
