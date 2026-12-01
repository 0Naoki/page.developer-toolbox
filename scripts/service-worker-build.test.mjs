/** 一覧の対象と順序・SWの再現性を、使い捨ての配信フォルダで検査する。 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { offlineManifest, urlPathOf, writeServiceWorker } from './service-worker-build.mjs';

test('一覧のパスは、ブラウザがそのファイルを要求するときの pathname と同じ表記にする', () => {
  const base = 'https://example.test/toolbox/';
  /** HTML などからファイル名のまま参照したときに、ブラウザが要求する URL の pathname（範囲からの相対） */
  const requested = (reference) => new URL(`./${reference}`, base).pathname.slice(new URL(base).pathname.length);
  for (const name of ['index.html', 'icons/[logo].png', 'a+b,c@d:e.txt', 'a:b.txt', 'icons/c:d.png', "it's (1)!~*.txt", 'space name.txt', '日本語.txt']) {
    assert.equal(urlPathOf(name), requested(name), name);
  }
  /** ファイル名のままでは区切りと読まれる文字は、符号化した参照と一致させる */
  for (const [name, reference] of [['100%.txt', '100%25.txt'], ['q?.txt', 'q%3F.txt'], ['h#.txt', 'h%23.txt'], ['back\\slash.txt', 'back%5Cslash.txt'], ['trailing ', 'trailing%20'], ['tab\tname.txt', 'tab%09name.txt'], ['line\nbreak.txt', 'line%0Abreak.txt']]) {
    assert.equal(urlPathOf(name), requested(reference), name);
  }
});

test('一覧は配信フォルダのファイル名から作り、名前の記号を区切りやスキームと読まない', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'dev-toolbox-offline-names-'));
  try {
    await mkdir(join(folder, 'icons'));
    await writeFile(join(folder, 'icons/[logo].png'), 'png');
    await writeFile(join(folder, 'a+b@c.txt'), 'text');
    const expected = ['a+b@c.txt', 'icons/[logo].png'];
    /** Windows ではファイル名に `:`・`\`・制御文字・末尾の空白を使えないため、POSIX でだけ作る */
    if (process.platform !== 'win32') {
      for (const [name, path] of [['a:b.txt', 'a:b.txt'], ['back\\slash.txt', 'back%5Cslash.txt'], ['trailing ', 'trailing%20'], ['tab\tname.txt', 'tab%09name.txt'], ['line\nbreak.txt', 'line%0Abreak.txt']]) {
        await writeFile(join(folder, name), name);
        expected.push(path);
      }
    }
    assert.deepEqual((await offlineManifest(folder)).files.map((file) => file.path), expected.sort());
  } finally { await rm(folder, { recursive: true, force: true }); }
});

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
