/** フォントに依存しないSVGから、インストールとホーム画面用のPNGを作る。ビルド時には実行しない。 */
import { chromium } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const browser = await chromium.launch();
try {
  for (const [source, output, size] of [
    ['icon.svg', 'icon-192.png', 192], ['icon.svg', 'icon-512.png', 512],
    ['icon-maskable.svg', 'icon-maskable-512.png', 512], ['icon.svg', 'apple-touch-icon.png', 180],
  ]) {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    const svg = await readFile(new URL(`../public/icons/${source}`, import.meta.url), 'utf8');
    await page.setContent(`<style>html,body{margin:0}svg{display:block;width:100%;height:100%}</style>${svg}`);
    await page.screenshot({ path: fileURLToPath(new URL(`../public/icons/${output}`, import.meta.url)), omitBackground: true });
    await page.close();
  }
} finally { await browser.close(); }
