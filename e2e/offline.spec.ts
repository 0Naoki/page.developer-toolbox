/**
 * 回帰テストとして残す検証。
 * - [R060] オフライン：全ツールの表示、本文・ヘッダの改ざんの拒否、配置先の登録・キャッシュだけの全消去、マニフェストの読み込み。
 */
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { CROSS_BROWSER } from './tags';
import { toolCatalog } from '../src/toolCatalog';

test.use({ serviceWorkers: 'allow' });

/** installが全ファイルの保存を終えてから有効化され、次の読み込みを制御できることを待つ。 */
async function ready(page: Page) {
  await page.goto('./');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
}

test('オフラインで、まだ開いていない全ツールとライセンスを表示できる', CROSS_BROWSER, async ({ page, context, browserName }) => {
  /** FirefoxのsetOfflineはSW内の取得まで止めず、実際にはオンライン応答で合格してしまう。 */
  test.skip(browserName === 'firefox', 'PlaywrightのFirefoxではsetOfflineがSW内のfetchを止めないため、実機のネットワーク切断で確認する');
  await ready(page);
  await context.setOffline(true);
  const offlineResponse = await page.reload();
  expect(offlineResponse?.headers()['x-content-type-options']).toBe('nosniff');
  /** 共有リンクに付く追跡用のクエリがあっても開ける */
  await page.goto('./?utm_source=share');
  await expect(page.getByRole('heading', { level: 1, name: '開発者向けユーティリティ', exact: true })).toBeVisible();
  await page.goto('./unknown/nested/path');
  await expect(page.getByRole('heading', { level: 1, name: '開発者向けユーティリティ', exact: true })).toBeVisible();
  for (const tool of toolCatalog) {
    await page.goto(`./#/${tool.id}`);
    await expect(page.getByRole('heading', { level: 1, name: tool.name, exact: true })).toBeVisible();
  }
  await page.goto('./THIRD_PARTY_LICENSES.txt');
  await expect(page.locator('body')).toContainText('React');
});

test('書き換えられた入口JSを実行せず、オンラインから取得する', CROSS_BROWSER, async ({ page }) => {
  await ready(page);
  await page.evaluate(async () => {
    const script = document.querySelector<HTMLScriptElement>('script[type="module"][src]')!.src;
    const name = (await caches.keys()).find((key) => key.startsWith('dev-toolbox:offline:'))!;
    const cache = await caches.open(name);
    await cache.put(script, new Response('window.__tampered = true;', { headers: { 'Content-Type': 'text/javascript' } }));
  });
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: '開発者向けユーティリティ', exact: true })).toBeVisible();
  expect(await page.evaluate(() => '__tampered' in window)).toBe(false);
});

test('本文が同じでも、キャッシュに足されたRefreshヘッダを返さない', CROSS_BROWSER, async ({ page, context, browserName }) => {
  /** オフラインの保存応答を読めた証明が必要なため、Firefoxの自動化では偽の成功にしない。 */
  test.skip(browserName === 'firefox', 'PlaywrightのFirefoxではSW内のfetchがオンラインのまま。ヘッダの拒否はSW実行テストでも検査する');
  await ready(page);
  await page.evaluate(async () => {
    const name = (await caches.keys()).find((key) => key.startsWith('dev-toolbox:offline:'))!;
    const cache = await caches.open(name);
    const url = new URL('index.html', document.baseURI).href;
    const response = (await cache.match(url))!;
    const headers = new Headers(response.headers);
    headers.set('Refresh', '0; url=/tampered/');
    await cache.put(url, new Response(await response.arrayBuffer(), { headers }));
  });
  await context.setOffline(true);
  const response = await page.reload();
  expect(response?.headers()['refresh']).toBeUndefined();
  await expect(page.getByRole('heading', { level: 1, name: '開発者向けユーティリティ', exact: true })).toBeVisible();
});

test('全消去で自分の登録とキャッシュを消し、他サイトのキャッシュは残す', CROSS_BROWSER, async ({ page, context }) => {
  await ready(page);
  await page.evaluate(async () => {
    await caches.open('other-site:e2e');
    await caches.open('dev-toolbox:offline:%2Fother%2F:e2e');
  });
  await context.addInitScript(() => {
    ServiceWorkerContainer.prototype.register = async () => undefined as unknown as ServiceWorkerRegistration;
  });
  await page.getByRole('button', { name: '保存データをすべて消去', exact: true }).click();
  await Promise.all([
    page.waitForEvent('framenavigated', (frame) => frame === page.mainFrame()),
    page.getByRole('button', { name: 'もう一度押すと消去します', exact: true }).click(),
  ]);
  await page.waitForLoadState('load');
  await expect.poll(() => page.evaluate(async () => ({
    registered: Boolean(await navigator.serviceWorker.getRegistration(new URL('./', document.baseURI).href)),
    controlled: navigator.serviceWorker.controller !== null,
    keys: (await caches.keys()).sort(),
  }))).toEqual({ registered: false, controlled: false, keys: ['dev-toolbox:offline:%2Fother%2F:e2e', 'other-site:e2e'] });
});

test('Chromiumが固定URLのマニフェストとアイコンを読める', async ({ page, context, baseURL }) => {
  await page.goto('./');
  const session = await context.newCDPSession(page);
  const manifest = await session.send('Page.getAppManifest');
  expect(manifest.url).toBe(new URL('manifest.webmanifest', baseURL).href);
  expect(manifest.errors).toEqual([]);
  const parsed = JSON.parse(manifest.data!);
  expect(parsed.icons).toHaveLength(3);
  expect(parsed.icons.some((icon: { purpose: string }) => icon.purpose === 'maskable')).toBe(true);
});
