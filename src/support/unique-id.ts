import { randomBytes } from 'node:crypto';

/**
 * Readable, collision-safe id for test data, e.g. `qa_1730290000000_3fa9c1`.
 *
 * Every test run creates its own data, so ids must stay unique across parallel CI
 * jobs and against shared demo apps that other people also write to. The timestamp
 * keeps them sortable and easy to find in logs; the random suffix covers two jobs
 * starting in the same millisecond.
 */
export function uniqueId(prefix = 'qa'): string {
  return `${prefix}_${String(Date.now())}_${randomBytes(3).toString('hex')}`;
}
