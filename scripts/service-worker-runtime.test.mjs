/** 配布するSWそのものを隔離した実行環境で動かし、取得範囲・照合・消去との競合を検査する。 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { webcrypto } from 'node:crypto';
import { writeServiceWorker } from './service-worker-build.mjs';

async function environment(t) {
  const directory = await mkdtemp(join(tmpdir(), 'dev-toolbox-sw-runtime-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const html = '<!doctype html><title>offline</title>';
  await writeFile(join(directory, 'index.html'), html);
  await writeFile(join(directory, 'app.js'), 'self.original = true;');
  await writeServiceWorker(process.cwd(), directory);
  const storage = new Map();
  const scope = 'https://example.test/toolbox/';
  const handlers = new Map();
  const requests = [];
  let offline = false;
  let intercept;
  const self = { registration: { scope }, addEventListener: (type, fn) => handlers.set(type, fn) };
  const caches = {
    has: async (name) => storage.has(name),
    keys: async () => [...storage.keys()],
    delete: async (name) => storage.delete(name),
    open: async (name) => {
      if (!storage.has(name)) storage.set(name, new Map());
      const entries = storage.get(name);
      return { put: async (url, value) => entries.set(url, value.clone()), delete: async (url) => entries.delete(url) };
    },
    match: async (url, options) => storage.get(options.cacheName)?.get(url)?.clone(),
  };
  const fetch = async (request) => {
    requests.push(request);
    if (intercept) {
      const intercepted = intercept(request);
      if (intercepted) return intercepted;
    }
    if (offline || request.signal.aborted) throw new Error('offline');
    return new Response(request.url.endsWith('app.js') ? 'self.original = true;' : html);
  };
  runInNewContext(await readFile(join(directory, 'sw.js'), 'utf8'), { self, caches, fetch, URL, Request, Response, AbortController, crypto: webcrypto, Set, Map, Promise });
  const emit = (type, fields = {}) => {
    const tasks = [];
    let response;
    handlers.get(type)({ ...fields, waitUntil: (task) => tasks.push(task), respondWith: (task) => { response = task; } });
    return { done: Promise.all(tasks), response };
  };
  const request = (path, mode = 'cors', method = 'GET') => ({ url: new URL(path, scope).href, mode, method });
  return { storage, caches, emit, request, requests, scope, html, setOffline: (value) => { offline = value; }, intercept: (fn) => { intercept = fn; } };
}

test('SWは範囲外・POST・クエリを処理せず、本文とヘッダの改ざんを拒否する', async (t) => {
  const env = await environment(t);
  await env.emit('install').done;
  assert.equal(env.requests.length, 2);
  for (const request of env.requests) {
    assert.equal(request.credentials, 'omit');
    assert.equal(request.redirect, 'error');
    assert.equal(request.referrerPolicy, 'no-referrer');
  }
  for (const request of [env.request('app.js?q=input'), env.request('app.js', 'cors', 'POST'), env.request('https://other.test/app.js'), env.request('../other/app.js')]) {
    const event = env.emit('fetch', { request });
    assert.equal(event.response, undefined);
  }
  const entries = [...env.storage.values()][0];
  entries.set(env.scope + 'index.html', new Response(env.html, { headers: { Refresh: '0; url=https://other.test/' } }));
  env.setOffline(true);
  const page = env.emit('fetch', { request: env.request('./', 'navigate') });
  const response = await page.response;
  assert.equal(response.headers.get('Refresh'), null);
  assert.equal(await response.text(), env.html);
  await page.done;
  entries.set(env.scope + 'index.html', new Response('tampered'));
  const invalid = env.emit('fetch', { request: env.request('./', 'navigate') });
  assert.equal((await invalid.response).type, 'error');
  await invalid.done;
  const nested = env.emit('fetch', { request: env.request('unknown/nested', 'navigate') });
  assert.equal((await nested.response).headers.get('Location'), env.scope);
  await nested.done;
});

test('キャッシュの読み取りに失敗してもオンライン取得へ進み、オフラインではエラー応答にする', async (t) => {
  const env = await environment(t);
  await env.emit('install').done;
  for (const match of [
    async () => { throw new Error('cache unavailable'); },
    async () => ({ arrayBuffer: async () => { throw new Error('body unavailable'); } }),
  ]) {
    env.caches.match = match;
    const before = env.requests.length;
    const asset = env.emit('fetch', { request: env.request('app.js') });
    assert.equal(await (await asset.response).text(), 'self.original = true;');
    assert.equal(env.requests.length, before + 1);
    env.setOffline(true);
    const page = env.emit('fetch', { request: env.request('./', 'navigate') });
    assert.equal((await page.response).type, 'error');
    await page.done;
    env.setOffline(false);
  }
});

test('消去停止は遅い補充を打ち切り、確認応答の後にキャッシュを作り直さない', async (t) => {
  const env = await environment(t);
  await env.emit('install').done;
  [...env.storage.values()][0].delete(env.scope + 'app.js');
  let started;
  const waiting = new Promise((resolve) => { started = resolve; });
  env.intercept((request) => {
    if (!request.url.endsWith('app.js')) return undefined;
    started();
    return new Promise((_resolve, reject) => request.signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true }));
  });
  const navigation = env.emit('fetch', { request: env.request('./', 'navigate') });
  await navigation.response;
  await waiting;
  const replies = [];
  const port = { postMessage: (message) => replies.push(message) };
  /** 同じオリジンのほかの配置先のページからの通知では止めない */
  await env.emit('message', { data: 'dev-toolbox:offline:clear', origin: 'https://example.test', source: { url: 'https://example.test/other/' }, ports: [port] }).done;
  assert.deepEqual(replies, []);
  await env.emit('message', { data: 'dev-toolbox:offline:clear', origin: 'https://example.test', source: { url: env.scope + '#/json' }, ports: [port] }).done;
  await navigation.done;
  assert.deepEqual(replies, ['stopped']);
  env.storage.clear();
  const next = env.emit('fetch', { request: env.request('./', 'navigate') });
  await next.response;
  await next.done;
  assert.equal(env.storage.size, 0);
});

test('インストールで1ファイルでも版が違えば、作りかけのキャッシュを残さない', async (t) => {
  const env = await environment(t);
  env.intercept((request) => request.url.endsWith('app.js') ? Promise.resolve(new Response('wrong version')) : undefined);
  await assert.rejects(env.emit('install').done, /版が一致/);
  assert.equal(env.storage.size, 0);
});

test('同じ一覧のSWの更新に失敗しても、使用中のキャッシュを消さない', async (t) => {
  const env = await environment(t);
  await env.emit('install').done;
  const originalName = [...env.storage.keys()][0];
  env.intercept((request) => request.url.endsWith('app.js') ? Promise.resolve(new Response('wrong version')) : undefined);
  await assert.rejects(env.emit('install').done, /版が一致/);
  assert.equal(env.storage.has(originalName), true);
  env.setOffline(true);
  const navigation = env.emit('fetch', { request: env.request('./', 'navigate') });
  assert.equal(await (await navigation.response).text(), env.html);
  await navigation.done;
});

test('追跡用のクエリが付いた画面の読み込みも、オンラインではそのまま取得し、オフラインでは保存版を返す', async (t) => {
  const env = await environment(t);
  await env.emit('install').done;
  const online = env.emit('fetch', { request: env.request('./?utm_source=share', 'navigate') });
  assert.equal(await (await online.response).text(), env.html);
  await online.done;
  assert.equal(env.requests.at(-1).url, env.scope + '?utm_source=share');
  env.setOffline(true);
  for (const path of ['./?utm_source=share', 'index.html?x=1']) {
    const page = env.emit('fetch', { request: env.request(path, 'navigate') });
    assert.equal(await (await page.response).text(), env.html);
    await page.done;
  }
  const nested = env.emit('fetch', { request: env.request('unknown/nested?x=1', 'navigate') });
  assert.equal((await nested.response).headers.get('Location'), env.scope);
  await nested.done;
});

test('照合に合わないキャッシュの項目を消し、ネットワークの応答で入れ直さない', async (t) => {
  const env = await environment(t);
  await env.emit('install').done;
  const entries = [...env.storage.values()][0];
  entries.set(env.scope + 'app.js', new Response('self.tampered = true;'));
  const asset = env.emit('fetch', { request: env.request('app.js') });
  assert.equal(await (await asset.response).text(), 'self.original = true;');
  assert.equal(entries.has(env.scope + 'app.js'), false);
  assert.equal(env.storage.size, 1);
});
