/** 登録する条件と範囲の完全一致、消去開始後の再登録防止、取得失敗時の継続を確認する。 */
import { afterEach, expect, it, vi } from 'vitest';
import { registerOffline } from './register';

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
function setup(existingScope?: string) {
  vi.stubEnv('PROD', true);
  vi.stubGlobal('document', { baseURI: 'http://localhost:4173/dev-toolbox/', readyState: 'complete' });
  vi.stubGlobal('window', {});
  const getRegistration = vi.fn(async () => existingScope ? { scope: existingScope } : undefined);
  const register = vi.fn(async () => undefined);
  vi.stubGlobal('navigator', { serviceWorker: { getRegistration, register } });
  return { getRegistration, register };
}

it('同じ範囲の登録は使い、親の範囲の登録を自分のものとは扱わない', async () => {
  const exact = setup('http://localhost:4173/dev-toolbox/');
  registerOffline(() => true);
  await vi.waitFor(() => expect(exact.getRegistration).toHaveBeenCalledOnce());
  expect(exact.register).not.toHaveBeenCalled();
  const parent = setup('http://localhost:4173/');
  registerOffline(() => true);
  await vi.waitFor(() => expect(parent.register).toHaveBeenCalledWith('http://localhost:4173/dev-toolbox/sw.js', { scope: 'http://localhost:4173/dev-toolbox/', updateViaCache: 'none' }));
});
it('開発時と、取得を待つ間に消去が始まったときは登録しない', async () => {
  const dev = setup();
  vi.stubEnv('PROD', false);
  registerOffline(() => true);
  expect(dev.getRegistration).not.toHaveBeenCalled();
  const clearing = setup();
  let allowed = true;
  clearing.getRegistration.mockImplementation(async () => { allowed = false; return undefined; });
  registerOffline(() => allowed);
  await vi.waitFor(() => expect(clearing.getRegistration).toHaveBeenCalledOnce());
  expect(clearing.register).not.toHaveBeenCalled();
});
it('取得や登録の失敗を画面の起動へ伝播させない', async () => {
  const io = setup();
  io.register.mockRejectedValue(new DOMException('denied', 'SecurityError'));
  registerOffline(() => true);
  await vi.waitFor(() => expect(io.register).toHaveBeenCalledOnce());
  io.getRegistration.mockRejectedValue(new Error('unavailable'));
  registerOffline(() => true);
  await vi.waitFor(() => expect(io.getRegistration).toHaveBeenCalledTimes(2));
  expect(io.register).toHaveBeenCalledOnce();
});

it('公開先とE2E以外の配置先では、CSPに拒否される登録を試みない', async () => {
  for (const baseURI of ['http://127.0.0.1:4174/', 'http://localhost:4173/', 'file:///tmp/index.html']) {
    const io = setup();
    vi.stubGlobal('document', { baseURI, readyState: 'complete' });
    registerOffline(() => true);
    expect(io.getRegistration).not.toHaveBeenCalled();
    expect(io.register).not.toHaveBeenCalled();
  }
  const production = setup();
  vi.stubGlobal('document', { baseURI: 'https://0naoki.github.io/page.developer-toolbox/', readyState: 'complete' });
  registerOffline(() => true);
  await vi.waitFor(() => expect(production.register).toHaveBeenCalledOnce());
});
