import test from 'node:test';
import assert from 'node:assert/strict';
import { calendarDayMarkers } from '../src/marketing-calendar.js';

test('calendar markers summarize each event once by date and type', () => {
  const events = [
    { date: '2026-12-17', type: 'visits' },
    { date: '2026-12-18', type: 'visits' }, { date: '2026-12-18', type: 'visits' },
    { date: '2026-12-18', type: 'presentations', tentative: false },
    { date: '2026-12-18', type: 'presentations', tentative: true },
    { date: '2026-12-19', type: 'presentations', tentative: true },
    { date: '', type: 'visits' }, { date: '2026-12-20', type: 'unknown' },
  ];
  const markers = calendarDayMarkers(events);
  assert.deepEqual(markers.get('2026-12-17'), [{ key: 'visits', label: 'Sowan', count: 1 }]);
  assert.deepEqual(markers.get('2026-12-18'), [
    { key: 'visits', label: 'Sowan', count: 2 },
    { key: 'presentations', label: 'Presentasi', count: 1 },
    { key: 'tentative', label: 'Tentatif', count: 1 },
  ]);
  assert.deepEqual(markers.get('2026-12-19'), [{ key: 'tentative', label: 'Tentatif', count: 1 }]);
  assert.equal(markers.has('2026-12-20'), false);
  assert.equal(calendarDayMarkers([]).size, 0);
});
