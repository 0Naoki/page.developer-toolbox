/** SWの登録先を、現在のアプリ直下の固定URLだけに制限するTrusted Typesポリシー。 */
import { TRUSTED_TYPES_POLICIES } from '../../../csp.config';

type Policy = { createScriptURL: (url: string) => unknown };
let policy: Policy | undefined;
export const offlineScope = (): string => new URL('./', document.baseURI).href;
export const serviceWorkerUrl = (): string => new URL('sw.js', offlineScope()).href;

/** 起動時に名前を確保し、他のコードが先に任意URL用のポリシーを作ることを防ぐ。 */
export function createServiceWorkerPolicy(): void {
  const types = (window as Window & { trustedTypes?: { createPolicy: (name: string, rules: { createScriptURL: (url: string) => string }) => Policy } }).trustedTypes;
  if (!types || policy) return;
  const allowed = serviceWorkerUrl();
  policy = types.createPolicy(TRUSTED_TYPES_POLICIES.serviceWorker, {
    createScriptURL(value) {
      if (value !== allowed) throw new TypeError('このアプリのSW以外は登録できません');
      return value;
    },
  });
}

/** DOMの型定義にTrustedScriptURLがなくても、実行時はポリシーが作った値をそのまま渡す。 */
export function trustedServiceWorkerUrl(): string {
  createServiceWorkerPolicy();
  const url = serviceWorkerUrl();
  return (policy ? policy.createScriptURL(url) : url) as string;
}
