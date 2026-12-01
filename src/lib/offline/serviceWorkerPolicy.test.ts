/** 登録用のポリシーは固定URLだけを通し、任意のパスやクエリを許可しない。 */
import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => vi.unstubAllGlobals());
it('起動時に一度だけ作り、完全一致以外のURLを拒否する', async () => {
  vi.resetModules();
  vi.stubGlobal('document', { baseURI: 'https://example.test/toolbox/index.html' });
  let check: (url: string) => string = () => '';
  const createPolicy = vi.fn((_name: string, rules: { createScriptURL: (url: string) => string }) => {
    check = rules.createScriptURL;
    return { createScriptURL: (url: string) => ({ trusted: check(url) }) };
  });
  vi.stubGlobal('window', { trustedTypes: { createPolicy } });
  const { createServiceWorkerPolicy, trustedServiceWorkerUrl } = await import('./serviceWorkerPolicy');
  createServiceWorkerPolicy(); createServiceWorkerPolicy();
  expect(createPolicy).toHaveBeenCalledOnce();
  expect(trustedServiceWorkerUrl()).toEqual({ trusted: 'https://example.test/toolbox/sw.js' });
  for (const url of ['https://example.test/toolbox/sw.js?x=1', 'https://example.test/other/sw.js', 'https://other.test/toolbox/sw.js', './sw.js']) expect(() => check(url)).toThrow();
});
it('Trusted Typesがない環境では固定のURL文字列を使う', async () => {
  vi.resetModules();
  vi.stubGlobal('document', { baseURI: 'https://example.test/toolbox/' });
  vi.stubGlobal('window', {});
  const { trustedServiceWorkerUrl } = await import('./serviceWorkerPolicy');
  expect(trustedServiceWorkerUrl()).toBe('https://example.test/toolbox/sw.js');
});
