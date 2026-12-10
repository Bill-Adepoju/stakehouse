import { register as registerCypressGrep } from '@cypress/grep';
import { addMatchImageSnapshotCommand } from '@simonsmith/cypress-image-snapshot/command';
import './commands.ts';

// Filters by title: `--expose grep=@smoke` or `--expose grep=@bug:`.
registerCypressGrep();

// Visual snapshots: fail on more than 0.1% of pixels changed (anti-aliasing noise is less).
addMatchImageSnapshotCommand({
  failureThreshold: 0.001,
  failureThresholdType: 'percent',
  customSnapshotsDir: 'cypress/snapshots',
  customDiffDir: 'reports/visual/diffs',
});
