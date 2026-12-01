/** マニフェストと実際のPNGの大きさが一致し、相対パスの範囲に収まることを確認する。 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('マニフェストの相対URL・アイコンの寸法とPNG形式を確認する', async () => {
  const manifest = JSON.parse(await readFile(new URL('../public/manifest.webmanifest', import.meta.url), 'utf8'));
  for (const field of ['id', 'start_url', 'scope']) assert.equal(manifest[field], './');
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.icons.some((icon) => icon.purpose === 'maskable'));
  const icons = [...manifest.icons, { src: 'icons/apple-touch-icon.png', sizes: '180x180' }];
  for (const icon of icons) {
    assert.match(icon.src, /^icons\/[a-z0-9-]+\.png$/);
    const bytes = await readFile(new URL(`../public/${icon.src}`, import.meta.url));
    assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(bytes.subarray(12, 16).toString(), 'IHDR');
    assert.equal(`${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`, icon.sizes);
  }
});
