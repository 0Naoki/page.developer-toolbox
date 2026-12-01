/** オフライン用の一覧・要求の振り分け・キャッシュの所属と本文の照合。ブラウザの画面や保存処理には依存しない。 */
export type OfflineManifest = { version: string; files: { path: string; sha256: string }[] };
const OFFLINE_CACHE_PREFIX = 'dev-toolbox:offline:';

/** 全消去を始めたタブがSWへ補充の停止を求める通知と、進行中の保存を終えたSWの応答。 */
export const CLEAR_MESSAGE = 'dev-toolbox:offline:clear';
export const STOPPED_MESSAGE = 'stopped';

/** Cache Storage はオリジンで共有するため、同じアプリの別の配置先も区別する。 */
const cachePrefix = (scope: string): string => `${OFFLINE_CACHE_PREFIX}${encodeURIComponent(new URL(scope).pathname)}:`;
export const cacheName = (scope: string, version: string): string => `${cachePrefix(scope)}${version}`;
export const isOwnCache = (name: string, scope: string): boolean => name.startsWith(cachePrefix(scope));

/** 同じオリジンで範囲内のURLだけ、範囲からの相対パスを返す。クエリは見ない（画面の読み込みの判定に使う）。 */
export function pathInScope(url: string, scope: string): string | null {
  const parsed = new URL(url);
  const base = new URL(scope);
  if (parsed.origin !== base.origin || !parsed.pathname.startsWith(base.pathname)) return null;
  return parsed.pathname.slice(base.pathname.length);
}

/** クエリ・フラグメント・範囲外の要求は一覧のファイルと同一視しない。 */
export function relativePath(url: string, scope: string): string | null {
  const parsed = new URL(url);
  if (parsed.search || parsed.hash) return null;
  return pathInScope(url, scope);
}

/** 画面の読み込みは、共有リンクに付く追跡用のクエリがあってもオフラインで開けるよう、クエリを見ずに範囲だけで判定する。 */
export function classifyRequest(request: { url: string; method: string; mode: string }, scope: string, files: ReadonlySet<string>): 'navigate' | 'precached' | 'passthrough' {
  if (request.method !== 'GET') return 'passthrough';
  if (request.mode === 'navigate') return pathInScope(request.url, scope) === null ? 'passthrough' : 'navigate';
  const path = relativePath(request.url, scope);
  return path !== null && files.has(path) ? 'precached' : 'passthrough';
}

/**
 * 消去の通知を受け付けてよい送り元か。SWへの通知は同じオリジンのページからしか届かないが、
 * 同じオリジンのほかの配置先（同じアカウントのほかの Pages サイト）のページからも届くため、送り元のページが範囲内かも確かめる。
 *
 * @param origin - 通知の origin。
 * @param clientUrl - 送り元のページの URL。ページ以外（SW・MessagePort）や不明なら null。
 */
export function isOwnClient(origin: string, clientUrl: string | null, scope: string): boolean {
  return origin === new URL(scope).origin && clientUrl !== null && pathInScope(clientUrl, scope) !== null;
}

/** 一覧のパスの絶対 URL。`a:b.txt` の `a:` をスキームと読まないよう、範囲からの相対パスとして解決する。 */
export const fileUrl = (path: string, scope: string): string => new URL(`./${path}`, scope).href;

/** 一覧にある文書の直接表示はその文書を返し、画面の入口と未知のパスには入口のHTMLを返す。 */
export const navigationFile = (path: string, files: ReadonlySet<string>): string => files.has(path) ? path : 'index.html';

/** 比較の基準はSWに埋め込んだ値だけを使い、Cache Storage の値を信用しない。 */
export async function matchesHash(bytes: ArrayBuffer, expected: string): Promise<boolean> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  let hex = '';
  for (const byte of hash) hex += byte.toString(16).padStart(2, '0');
  return hex === expected;
}

/** 未検証のキャッシュヘッダ（Refreshなど）を返さず、ビルド対象の拡張子から安全な型を決める。 */
export function trustedHeaders(path: string): Record<string, string> {
  const types: Record<string, string> = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', svg: 'image/svg+xml', png: 'image/png', webmanifest: 'application/manifest+json', txt: 'text/plain; charset=utf-8', ico: 'image/x-icon' };
  return { 'Content-Type': types[path.split('.').at(-1) ?? ''] ?? 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' };
}
