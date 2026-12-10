import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { uniqueId } from './unique-id.ts';

describe('uniqueId', () => {
  it('uses the prefix, a timestamp and a 6-char hex suffix', () => {
    assert.match(uniqueId('user'), /^user_\d{13}_[0-9a-f]{6}$/);
  });

  it('defaults the prefix to qa', () => {
    assert.ok(uniqueId().startsWith('qa_'));
  });

  it('does not repeat across 1,000 calls in the same millisecond window', () => {
    const ids = new Set(Array.from({ length: 1000 }, () => uniqueId()));
    assert.equal(ids.size, 1000);
  });
});
