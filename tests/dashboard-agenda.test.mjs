import test from 'node:test';
import assert from 'node:assert/strict';
import { createDomain } from '../server/domain.mjs';
import { createSheetFixture, period } from './helpers.mjs';

test('dashboard returns every upcoming activity for the selected period in date order', async () => {
  const sizes = [0, 1, 5, 20];
  const { sheets } = createSheetFixture({
    periods: sizes.map(count => period({ id_periode: `prd_${count}`, nama_periode: `Agenda ${count}` })),
    visits: sizes.flatMap(count => Array.from({ length: count }, (_, index) => ({
      id_sowan: `sow_${count}_${index}`, id_periode: `prd_${count}`, nama_sekolah_sumber: `Sekolah ${index}`,
      tanggal: new Date(Date.now() + (count - index + 2) * 86_400_000).toISOString(),
    }))),
  });
  const domain = createDomain({ sheets });
  for (const count of sizes) {
    const { agenda } = await domain.bootstrap(`prd_${count}`);
    assert.equal(agenda.length, count);
    assert.ok(agenda.every(item => item.id.startsWith(`sow_${count}_`)));
    assert.deepEqual(agenda.map(item => item.date), agenda.map(item => item.date).sort());
  }
});
