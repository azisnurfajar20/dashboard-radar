import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import test from 'node:test';
import { promisify } from 'node:util';

const exec = promisify(execFile);

test('startup reports an occupied port and exits without announcing readiness', async t => {
  const blocker = createServer().listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => blocker.close(resolve)));
  await once(blocker, 'listening');
  const { port } = blocker.address();

  await assert.rejects(exec(process.execPath, ['server/index.mjs'], {
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), VERCEL: '0' },
    timeout: 5000,
  }), error => {
    assert.equal(error.code, 1);
    assert.match(error.stderr, new RegExp(`port ${port} sudah dipakai`));
    assert.doesNotMatch(error.stdout, /RADAR API siap/);
    return true;
  });
});
