import { register as registerCypressGrep } from '@cypress/grep';
import './commands.ts';

// Filters by title: `--expose grep=@smoke` or `--expose grep=@bug:`.
registerCypressGrep();
