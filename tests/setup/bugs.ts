/**
 * Unit tests run in the same bug mode as the app: BUGS=on switches the planted bugs on in
 * the core rules, which is how the bug-proof job checks the unit layer catches them.
 */
import { bugsFromEnv, setBugs } from '@stakehouse/core';

setBugs(bugsFromEnv(process.env.BUGS));
