/** 自分の範囲のSWとキャッシュだけを消す。非同期処理を、入力の消去を行うロックの外で完了させる。 */
import { CLEAR_MESSAGE, isOwnCache, STOPPED_MESSAGE } from '../../serviceWorker/logic';
import { offlineScope } from './serviceWorkerPolicy';

const CLEAR_TIMEOUT = 5000;
const unavailable = (error: unknown): boolean => error instanceof DOMException && error.name === 'SecurityError';

/** キャッシュの補充を止め、進行中の保存が終わったことを確認してから登録を解除する。 */
function stop(worker: ServiceWorker, milliseconds: number): Promise<boolean> {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const finish = (success: boolean) => {
      clearTimeout(timer);
      channel.port1.close();
      channel.port2.close();
      resolve(success);
    };
    const timer = setTimeout(() => finish(false), milliseconds);
    channel.port1.onmessage = (event) => { if (event.data === STOPPED_MESSAGE) finish(true); };
    try { worker.postMessage(CLEAR_MESSAGE, [channel.port2]); } catch { finish(false); }
  });
}

/** 5秒以内に決着しなければ失敗を返し、入力の消去は続けられるようにする。 */
export async function clearOfflineData(): Promise<boolean> {
  let expired = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = Date.now() + CLEAR_TIMEOUT;
  const operation = async (): Promise<boolean> => {
    const scope = offlineScope();
    let success = true;
    try {
      if ('serviceWorker' in navigator) {
        const registration = await navigator.serviceWorker.getRegistration(scope);
        if (expired) return false;
        if (registration?.scope === scope) {
          const workers = [...new Set([registration.active, registration.waiting, registration.installing].filter((worker): worker is ServiceWorker => worker !== null && worker.state !== 'redundant'))];
          const stopped = await Promise.all(workers.map((worker) => stop(worker, Math.max(1, deadline - Date.now()))));
          success = stopped.every(Boolean);
          if (expired) return false;
          await registration.unregister();
        }
      }
    } catch (error) { if (!unavailable(error)) success = false; }
    try {
      if (typeof caches !== 'undefined') {
        const names = await caches.keys();
        for (const name of names) {
          if (expired) return false;
          if (isOwnCache(name, scope)) await caches.delete(name);
        }
      }
    } catch (error) { if (!unavailable(error)) success = false; }
    return success;
  };
  try {
    return await Promise.race([operation(), new Promise<boolean>((resolve) => {
      timer = setTimeout(() => { expired = true; resolve(false); }, CLEAR_TIMEOUT);
    })]);
  } catch { return false; } finally { clearTimeout(timer); }
}
