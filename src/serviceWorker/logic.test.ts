/** オフラインで保存・返却してよい要求と、配置先ごとのキャッシュ境界を検査する。 */
import { describe, expect, it } from 'vitest';
import { cacheName, classifyRequest, fileUrl, isOwnCache, isOwnClient, matchesHash, navigationFile, pathInScope, relativePath, trustedHeaders } from './logic';

const scope = 'https://example.test/toolbox/';
const files = new Set(['index.html', 'assets/main.js', 'THIRD_PARTY_LICENSES.txt']);
const request = (path: string, mode = 'cors', method = 'GET') => ({ url: new URL(path, scope).href, mode, method });

describe('要求とキャッシュの境界', () => {
  it('一覧にあるGETと画面の読み込みだけを扱う', () => {
    expect(classifyRequest(request('./', 'navigate'), scope, files)).toBe('navigate');
    expect(classifyRequest(request('assets/main.js'), scope, files)).toBe('precached');
    for (const path of ['/toolbox', '/toolbox-other/', '../other/', 'assets/main.js?token=secret', 'https://other.test/toolbox/assets/main.js', 'missing.js']) {
      expect(classifyRequest(request(path), scope, files)).toBe('passthrough');
    }
    expect(classifyRequest(request('assets/main.js', 'cors', 'POST'), scope, files)).toBe('passthrough');
    /** 共有リンクに付く追跡用のクエリがあっても、範囲内の画面の読み込みはオフラインで開ける */
    for (const path of ['./?utm_source=share', 'index.html?x=1', 'unknown/nested?x=1']) expect(classifyRequest(request(path, 'navigate'), scope, files)).toBe('navigate');
    for (const path of ['/toolbox?x=1', '/toolbox-other/', 'https://other.test/toolbox/']) expect(classifyRequest(request(path, 'navigate'), scope, files)).toBe('passthrough');
    expect(classifyRequest(request('./', 'navigate', 'POST'), scope, files)).toBe('passthrough');
    expect(pathInScope(new URL('index.html?x=1', scope).href, scope)).toBe('index.html');
    expect(relativePath(new URL('index.html?x=1', scope).href, scope)).toBeNull();
    expect(relativePath(new URL('./', scope).href, scope)).toBe('');
    expect(navigationFile('THIRD_PARTY_LICENSES.txt', files)).toBe('THIRD_PARTY_LICENSES.txt');
    expect(navigationFile('unknown', files)).toBe('index.html');
    /** コロンを含む名前もスキームと読まず、要求の pathname と同じパスに戻る */
    for (const path of ['a:b.txt', 'icons/[logo].png', 'index.html']) {
      expect(fileUrl(path, scope)).toBe(`${scope}${path}`);
      expect(classifyRequest({ url: fileUrl(path, scope), mode: 'cors', method: 'GET' }, scope, new Set([path]))).toBe('precached');
    }
  });
  it('消去の通知は、同じ配置先のページからだけ受け付ける', () => {
    expect(isOwnClient('https://example.test', 'https://example.test/toolbox/#/json', scope)).toBe(true);
    expect(isOwnClient('https://example.test', 'https://example.test/other/', scope)).toBe(false);
    expect(isOwnClient('https://example.test', 'https://example.test/toolbox-other/', scope)).toBe(false);
    expect(isOwnClient('https://other.test', 'https://example.test/toolbox/', scope)).toBe(false);
    expect(isOwnClient('https://example.test', null, scope)).toBe(false);
  });
  it('別サイトと、同じアプリの別の配置先のキャッシュを消さない', () => {
    expect(isOwnCache(cacheName(scope, 'v1'), scope)).toBe(true);
    for (const name of ['offline', 'other-site:e2e', 'dev-toolbox-other', cacheName('https://example.test/other/', 'v1')]) expect(isOwnCache(name, scope)).toBe(false);
  });
  it('本文の一致を照合し、応答ヘッダは信頼できる値だけから作る', async () => {
    const bytes = new TextEncoder().encode('abc').buffer;
    expect(await matchesHash(bytes, 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')).toBe(true);
    expect(await matchesHash(bytes, '0'.repeat(64))).toBe(false);
    expect(trustedHeaders('index.html')).toEqual({ 'Content-Type': 'text/html; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
    expect(trustedHeaders('assets/main.js')['Content-Type']).toContain('javascript');
  });
});
