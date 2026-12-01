/** 配置先の境界・保存を拒否する環境・消去失敗と打ち切りを検査する。 */
import { afterEach, expect, it, vi } from 'vitest';
import { clearOfflineData } from './clear';
import { cacheName } from '../../serviceWorker/logic';

const scope = 'https://example.test/toolbox/';
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

function setup() {
  vi.stubGlobal('document', { baseURI: scope });
  const unregister = vi.fn(async () => true);
  const registration = { scope, active: null, waiting: null, installing: null, unregister };
  const getRegistration = vi.fn(async () => registration);
  const remove = vi.fn(async () => true);
  vi.stubGlobal('navigator', { serviceWorker: { getRegistration } });
  vi.stubGlobal('caches', { keys: async () => [cacheName(scope, 'v1'), cacheName('https://example.test/other/', 'v1'), 'other-site:e2e'], delete: remove });
  return { registration, getRegistration, unregister, remove };
}

it('自分の登録と配置先のキャッシュだけを消す', async () => {
  const { unregister, remove } = setup();
  expect(await clearOfflineData()).toBe(true);
  expect(unregister).toHaveBeenCalledOnce();
  expect(remove.mock.calls).toEqual([[cacheName(scope, 'v1')]]);
});
it('親の範囲のSWには触れず、自分のキャッシュは消す', async () => {
  const { registration, unregister, remove } = setup();
  registration.scope = 'https://example.test/';
  expect(await clearOfflineData()).toBe(true);
  expect(unregister).not.toHaveBeenCalled();
  expect(remove).toHaveBeenCalledOnce();
});
it('進行中の保存を止めた応答の後に、登録とキャッシュを消す', async () => {
  const { registration, unregister, remove } = setup();
  let reply: (() => void) | undefined;
  const worker = { state: 'activated', postMessage: (_message: string, ports: MessagePort[]) => { reply = () => ports[0]?.postMessage('stopped'); } };
  Object.assign(registration, { active: worker });
  const pending = clearOfflineData();
  await vi.waitFor(() => expect(reply).toBeTypeOf('function'));
  expect(unregister).not.toHaveBeenCalled();
  expect(remove).not.toHaveBeenCalled();
  reply!();
  expect(await pending).toBe(true);
  expect(unregister).toHaveBeenCalledOnce();
});
it('保存できない環境は成功とし、他のエラーでは失敗を返して残りの消去も試す', async () => {
  for (const [name, success] of [['SecurityError', true], ['UnknownError', false]] as const) {
    const { getRegistration, remove } = setup();
    getRegistration.mockRejectedValue(new DOMException('denied', name));
    expect(await clearOfflineData()).toBe(success);
    expect(remove).toHaveBeenCalledOnce();
  }
  setup();
  vi.stubGlobal('navigator', {});
  vi.stubGlobal('caches', undefined);
  expect(await clearOfflineData()).toBe(true);
  Reflect.deleteProperty(globalThis, 'caches');
  expect(await clearOfflineData()).toBe(true);
});
it('5秒で打ち切り、遅い取得が解決しても後から登録を解除しない', async () => {
  vi.useFakeTimers();
  const { getRegistration, registration, unregister } = setup();
  let complete: (value: typeof registration) => void = () => undefined;
  getRegistration.mockImplementation(() => new Promise((resolve) => { complete = resolve; }));
  const pending = clearOfflineData();
  await vi.advanceTimersByTimeAsync(5000);
  expect(await pending).toBe(false);
  complete(registration);
  await Promise.resolve();
  expect(unregister).not.toHaveBeenCalled();
});
