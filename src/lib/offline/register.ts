/** 通常起動の本番ビルドだけ、画面の読み込み後にオフライン対応を準備する。 */
import { offlineScope, trustedServiceWorkerUrl } from './serviceWorkerPolicy';
import { PUBLIC_APP_URL, PREVIEW_APP_URL } from '../../../csp.config';

export function registerOffline(canRegister: () => boolean): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const register = async () => {
    try {
      if (!canRegister()) return;
      const scope = offlineScope();
      /** 性能計測など別ポートのプレビューでは、CSPに拒否される登録を試みてコンソールエラーを出さない。 */
      if (scope !== PUBLIC_APP_URL && scope !== PREVIEW_APP_URL) return;
      const existing = await navigator.serviceWorker.getRegistration(scope);
      if (!canRegister() || existing?.scope === scope) return;
      await navigator.serviceWorker.register(trustedServiceWorkerUrl(), { scope, updateViaCache: 'none' });
    } catch {
      /** 保存できない環境でも、通常のアプリの利用を妨げない。 */
    }
  };
  if (document.readyState === 'complete') void register();
  else window.addEventListener('load', () => { void register(); }, { once: true });
}
