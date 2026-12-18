export const calendarMarkerTypes = [
  { key: 'visits', label: 'Sowan' },
  { key: 'presentations', label: 'Presentasi' },
  { key: 'tentative', label: 'Tentatif' },
];

// Tentative presentations have their own category so each event is counted once.
export function calendarDayMarkers(events) {
  const days = new Map();
  for (const event of events) {
    const key = event.type === 'visits' ? 'visits' : event.type === 'presentations'
      ? (event.tentative ? 'tentative' : 'presentations') : null;
    if (!event.date || !key) continue;
    if (!days.has(event.date)) days.set(event.date, { visits: 0, presentations: 0, tentative: 0 });
    days.get(event.date)[key]++;
  }
  return new Map([...days].map(([date, counts]) => [date, calendarMarkerTypes
    .filter(type => counts[type.key] > 0)
    .map(type => ({ ...type, count: counts[type.key] }))]));
}
