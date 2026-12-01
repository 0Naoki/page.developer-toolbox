/** 一覧の静的ファイルだけを保存するSW。消去通知を受けた後は、補充・保存を再開しない。 */
import { cacheName, classifyRequest, CLEAR_MESSAGE, isOwnCache, isOwnClient, matchesHash, navigationFile, pathInScope, STOPPED_MESSAGE, trustedHeaders, type OfflineManifest } from './logic';

declare const __OFFLINE_MANIFEST__: OfflineManifest;
declare const self: ServiceWorkerGlobalScope;
const manifest = __OFFLINE_MANIFEST__;
const scope = self.registration.scope;
const name = cacheName(scope, manifest.version);
const files = new Map(manifest.files.map((file) => [file.path, file.sha256]));
const paths = new Set(files.keys());
const pending = new Set<Promise<unknown>>();
let clearing = false;
let repaired = false;
const abort = new AbortController();

/** ネットワーク経由の取得も同じ範囲に限り、リダイレクト・Cookie・リファラーを送らない。画面の読み込みのクエリはそのまま送る。 */
function network(url: string): Promise<Response> {
  if (pathInScope(url, scope) === null) return Promise.reject(new Error('範囲外の取得です'));
  return fetch(new Request(url, { cache: 'reload', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal: abort.signal }));
}

/** 読めないキャッシュは未取得として扱う。読み出しでは空のキャッシュを作らない。 */
async function verified(path: string): Promise<Response | undefined> {
  try {
    const url = new URL(path, scope).href;
    const response = await caches.match(url, { cacheName: name });
    if (!response) return undefined;
    const bytes = await response.arrayBuffer();
    if (!await matchesHash(bytes, files.get(path) ?? '')) {
      await discard(url);
      return undefined;
    }
    return new Response(bytes, { headers: trustedHeaders(path) });
  } catch { return undefined; }
}

/**
 * 照合に合わない項目を消す。消去の通知の後は、削除したキャッシュを開き直して作り直さないよう何もしない。
 * 確認と登録を同期で行うため、消去の通知は、この削除が終わってから応答する。
 */
function discard(url: string): Promise<unknown> {
  if (clearing) return Promise.resolve();
  return track((async () => { await (await caches.open(name)).delete(url); })());
}

/** 全ファイルを照合して保存する。削除後に遅い補充が名前を作り直さないよう、消去時は完了まで待つ。 */
async function populate(install: boolean): Promise<void> {
  if (clearing) return;
  const cache = await caches.open(name);
  for (const [path, hash] of files) {
    if (clearing) return;
    if (!install && await verified(path)) continue;
    const url = new URL(path, scope).href;
    const response = await network(url);
    if (!response.ok) throw new Error('静的ファイルを取得できません');
    const bytes = await response.arrayBuffer();
    if (!await matchesHash(bytes, hash)) throw new Error('静的ファイルの版が一致しません');
    if (clearing) return;
    await cache.put(url, new Response(bytes, { headers: trustedHeaders(path) }));
  }
}

/** 消去の応答を返す前に、開始済みの保存をすべて完了させる。 */
function track<T>(task: Promise<T>): Promise<T> {
  pending.add(task);
  void task.then(() => pending.delete(task), () => pending.delete(task));
  return task;
}

self.addEventListener('install', (event) => {
  event.waitUntil(track((async () => {
    /** SWの処理だけを更新した場合は一覧の版が同じになる。失敗時に使用中の同じキャッシュを消さない。 */
    const existing = await caches.has(name);
    try { await populate(true); }
    catch (error) { if (!existing) await caches.delete(name); throw error; }
  })()));
});
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== name && isOwnCache(key, scope)) await caches.delete(key);
  })());
});
self.addEventListener('message', (event) => {
  /** 同じオリジンのほかの配置先のページから補充を止められないよう、送り元が自分の範囲のページのときだけ受け付ける */
  const clientUrl = event.source !== null && 'url' in event.source ? event.source.url : null;
  if (event.data !== CLEAR_MESSAGE || !isOwnClient(event.origin, clientUrl, scope)) return;
  clearing = true;
  abort.abort();
  event.waitUntil(Promise.allSettled([...pending]).then(() => { event.ports[0]?.postMessage(STOPPED_MESSAGE); }));
});
self.addEventListener('fetch', (event) => {
  const kind = classifyRequest(event.request, scope, paths);
  if (kind === 'passthrough') return;
  const path = pathInScope(event.request.url, scope) ?? '';
  if (kind === 'precached') {
    event.respondWith((async () => (await verified(path)) ?? network(event.request.url))());
    return;
  }
  /** waitUntil はイベントの配送中に登録する。非同期処理の完了後に初めて呼ぶと無効になる。 */
  let online = false;
  const response = network(event.request.url).then((value) => { online = true; return value; }, async () => {
    /** 未知の深いパスでは相対アセットの基準が変わるため、固定の入口へ戻してから保存版を読む。 */
    if (path !== '' && !paths.has(path)) return Response.redirect(scope, 302);
    return (await verified(navigationFile(path, paths))) ?? Response.error();
  });
  event.respondWith(response);
  event.waitUntil(response.then(async () => {
    if (!online || repaired || clearing) return;
    repaired = true;
    await track(populate(false)).catch(() => undefined);
  }));
});
