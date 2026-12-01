/** 一覧の対象と順序・SWの再現性を、使い捨ての配信フォルダで検査する。 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { offlineManifest, writeServiceWorker } from './service-worker-build.mjs';

test('静的ファイルを並べ替え、SW自身を除外し、同じ入力から同じSWを作る', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'dev-toolbox-offline-'));
  try {
    await mkdir(join(folder, 'assets'));
    await writeFile(join(folder, 'index.html'), '<!doctype html>');
    await writeFile(join(folder, 'assets/z.js'), 'const value = 1;');
    await writeFile(join(folder, 'a.txt'), 'hello');
    await writeFile(join(folder, 'sw.js'), 'old worker');
    const manifest = await offlineManifest(folder);
    assert.deepEqual(manifest.files.map((file) => file.path), ['a.txt', 'assets/z.js', 'index.html']);
    assert.match(manifest.version, /^[0-9a-f]{16}$/);
    assert.ok(manifest.files.every((file) => /^[0-9a-f]{64}$/.test(file.sha256)));
    await writeServiceWorker(process.cwd(), folder);
    const first = await readFile(join(folder, 'sw.js'), 'utf8');
    await writeServiceWorker(process.cwd(), folder);
    assert.equal(await readFile(join(folder, 'sw.js'), 'utf8'), first);
    assert.doesNotMatch(first, /^\s*(?:import|export)\s/m);
    assert.deepEqual(await offlineManifest(folder), manifest);
    await writeFile(join(folder, 'a.txt'), 'changed');
    assert.notEqual((await offlineManifest(folder)).version, manifest.version);
  } finally { await rm(folder, { recursive: true, force: true }); }
});
