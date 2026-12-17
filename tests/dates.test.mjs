import test from 'node:test';
import assert from 'node:assert/strict';
import { formatDate, parseSheetDate } from '../src/api.js';

test('sheet date and date-time values use Indonesia day/month order and Asia/Jakarta time', () => {
  assert.equal(parseSheetDate('16/12/2026').toISOString(), '2026-12-16T00:00:00.000Z');
  assert.equal(parseSheetDate('16/12/2026 16:00').toISOString(), '2026-12-16T09:00:00.000Z');
  assert.equal(parseSheetDate('46372').toISOString(), '2026-12-15T17:00:00.000Z');
  assert.equal(formatDate('16/12/2026 16:00', { hour: '2-digit', minute: '2-digit' }), '16.00');
});
