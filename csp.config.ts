/**
 * Content Security Policy（CSP）。
 *
 * GitHub Pages では HTTP レスポンスヘッダを設定できないため、本番ビルドの index.html に
 * <meta http-equiv="Content-Security-Policy"> として埋め込む（vite.config.ts）。
 *
 * このアプリは外部と通信しないので、fetch・WebSocket などの通信と外部リソースの読み込みを禁止している。
 * ただし、ページの移動や WebRTC は <meta> の CSP では防げない。XSS や依存ライブラリへの悪意あるコード混入で
 * ページ上のコードが動けば、入力内容が外へ出る可能性はある（SECURITY.md の「既知の制約」）。
 *
 * Trusted Types（require-trusted-types-for / trusted-types）で、innerHTML などへ文字列を代入する処理を
 * ブラウザに拒否させる。React で文字列を表示する限り使われないため、dangerouslySetInnerHTML などで
 * 入力内容が HTML として挿入される（偽のリンクやフォームの表示など）のを防ぐ。
 * 計算Worker用の2つと、固定のSW登録用の1つだけポリシーを許可する。
 * Workerはビルドしたコードから作るblob:、SWは現在のアプリ直下のsw.jsだけを完全一致で通す。
 * ポリシーは起動時に作る（src/trustedTypes.ts）。HTMLやスクリプト本文のポリシーは作らない。
 *
 * SWはblob:から登録できないため、worker-srcに公開先とE2Eプレビューのsw.jsだけを許可する。
 * マニフェストも同じ2配置先の固定パスだけを許可する。E2Eを通したdistをそのまま公開するためである。
 * SW・Workerのスクリプトは同じオリジンに限られるため、公開先でlocalhostの許可は使えない。
 * sw.jsは通常のWorkerとしても読めるが、SW用のイベントだけを処理し、入力を受け取らない。
 * blob:の計算WorkerはページのCSPを引き継ぐ。URLから読むSWにはmetaのCSPがかからないため、
 * 保存対象はビルド時の一覧だけに限り、画面の取得も同じ配置先に限る。静的検査と本文のハッシュ照合で確認する。
 * CSPのパス指定はクエリまで比較しない。対応ブラウザではTrusted Typesの完全一致でさらに制限する。
 * Trusted Types未対応でも、ほかの指定は有効。指定はsrc/csp.test.tsで完全一致を検査する。
 *
 * 注意：meta タグでは frame-ancestors（クリックジャッキング対策）と report-uri は効かない。
 * クリックジャッキングは、埋め込まれたときにアプリを表示しないことで防いでいる（src/main.tsx）。
 */
/** 許可するTrusted Typesポリシーの名前。Workerの起動とSWの登録に使う */
export const TRUSTED_TYPES_POLICIES = {
  /** 正規表現テスター（src/tools/regex/createWorker.ts） */
  regexWorker: 'dev-toolbox-regex-worker',
  /** 大容量の計算（src/calculation/createWorker.ts）。使うツールは src/calculation/protocol.ts の CalculationRequest にある */
  calculationWorker: 'dev-toolbox-calculation-worker',
  /** 固定のSWを登録する。 */
  serviceWorker: 'dev-toolbox-service-worker',
} as const;

export const PUBLIC_APP_URL = 'https://0naoki.github.io/page.developer-toolbox/';
export const PREVIEW_APP_URL = 'http://localhost:4173/dev-toolbox/';

export const CSP_DIRECTIVES: Record<string, string> = {
  'default-src': "'none'",
  'script-src': "'self'",
  'style-src': "'self'",
  'img-src': "'self'",
  'font-src': "'self'",
  'connect-src': "'none'",
  'worker-src': `blob: ${PUBLIC_APP_URL}sw.js ${PREVIEW_APP_URL}sw.js`,
  'manifest-src': `${PUBLIC_APP_URL}manifest.webmanifest ${PREVIEW_APP_URL}manifest.webmanifest`,
  'base-uri': "'none'",
  'form-action': "'none'",
  'object-src': "'none'",
  'require-trusted-types-for': "'script'",
  'trusted-types': Object.values(TRUSTED_TYPES_POLICIES).join(' '),
};

export const CSP = Object.entries(CSP_DIRECTIVES)
  .map(([k, v]) => `${k} ${v}`)
  .join('; ');
