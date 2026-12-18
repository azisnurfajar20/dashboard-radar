export const visitStatuses = ['Planned', 'Done', 'Rescheduled', 'Cancelled'];
export const requestStatuses = ['Not Started', 'On Progress', 'Allowed', 'Rejected', 'Cancelled'];
export const presentationStatuses = ['Not Started', 'Scheduled', 'Done', 'Cancelled'];
export const presentationSystems = ['Kelas', 'Aula', 'Online', 'Edufair', 'Lainnya'];

export const presentationBadgeTones = {
  requestStatus: {
    'Not Started': 'gray', 'On Progress': 'yellow', Allowed: 'green', Rejected: 'red', Cancelled: 'dark-red',
  },
  system: {
    Kelas: 'blue', Aula: 'purple', Online: 'teal', Edufair: 'orange', Lainnya: 'gray',
  },
  presentationStatus: {
    'Not Started': 'gray', Scheduled: 'blue', Done: 'green', Cancelled: 'red',
  },
};

export function presentationBadgeTone(field, value) {
  if (!Object.hasOwn(presentationBadgeTones, field)) return null;
  const normalized = String(value ?? '').trim().toLocaleLowerCase('id-ID');
  const match = Object.entries(presentationBadgeTones[field])
    .find(([label]) => label.toLocaleLowerCase('id-ID') === normalized);
  return match?.[1] || 'gray';
}
