import { plugin as cypressGrepPlugin } from '@cypress/grep/plugin';
import { defineConfig } from 'cypress';

const webUrl = process.env.WEB_URL ?? 'http://localhost:3000';
const apiUrl = process.env.API_URL ?? 'http://localhost:4000';

export default defineConfig({
  e2e: {
    baseUrl: webUrl,
    specPattern: 'cypress/e2e/**/*.cy.ts',
    supportFile: 'cypress/support/e2e.ts',
    setupNodeEvents(_on, config) {
      cypressGrepPlugin(config);
      return config;
    },
  },
  expose: {
    apiUrl,
    adminToken: process.env.ADMIN_TOKEN ?? 'dev-admin-token',
  },
  // One retry in CI for infrastructure flake only; a test that needs it gets fixed.
  retries: { runMode: 1, openMode: 0 },
  defaultCommandTimeout: 10_000,
  viewportWidth: 1280,
  viewportHeight: 900,
  video: false,
  screenshotOnRunFailure: true,
  screenshotsFolder: 'reports/raw/screenshots',
  reporter: 'mochawesome',
  reporterOptions: {
    reportDir: 'reports/raw/e2e',
    overwrite: false,
    html: false,
    json: true,
    code: false,
  },
});
