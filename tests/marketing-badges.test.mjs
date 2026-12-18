import test from 'node:test';
import assert from 'node:assert/strict';
import { presentationBadgeTone, presentationBadgeTones, presentationStatuses, presentationSystems, requestStatuses } from '../src/marketing-fields.js';

test('presentation badge colors cover every dropdown option', () => {
  const expected = {
    requestStatus: ['gray', 'yellow', 'green', 'red', 'dark-red'],
    system: ['blue', 'purple', 'teal', 'orange', 'gray'],
    presentationStatus: ['gray', 'blue', 'green', 'red'],
  };
  for (const [field, options] of Object.entries({ requestStatus: requestStatuses, system: presentationSystems, presentationStatus: presentationStatuses })) {
    assert.deepEqual(Object.keys(presentationBadgeTones[field]), options);
    assert.deepEqual(options.map(value => presentationBadgeTone(field, value)), expected[field]);
    assert.equal(presentationBadgeTone(field, '  nilai lama  '), 'gray');
    assert.equal(presentationBadgeTone(field, null), 'gray');
  }
  assert.equal(presentationBadgeTone('requestStatus', '  ALLOWED  '), 'green');
  assert.equal(presentationBadgeTone('notes', 'Allowed'), null);
  assert.equal(presentationBadgeTone('__proto__', 'Allowed'), null);
});
