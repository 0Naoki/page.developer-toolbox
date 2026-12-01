# オフライン対応の検証と実装（2026-12-01）

対象はコミット `8fe96d8` 上の作業ツリーです。添付のOFFLINE_PLANとOFFLINE_IMPLEMENTATIONを現行コードと照合しました。
Service Worker・マニフェスト・アイコンを追加し、既定でオフライン対応を登録します。
依存パッケージは増やしていません。公開先のサービス設定も変更していません。実装上の決まりは各担当文書に移しています。

## 計画の検証結果と補った点

| 点 | 検証結果と実装 |
|---|---|
| CSPとTrusted Types | 公開先とプレビューのSW・マニフェストだけを追加。ページの通信は禁止を維持する。[CSPの仕様](https://www.w3.org/TR/CSP3/)ではパス一致にクエリを含めないため、対応ブラウザでは登録URLをTrusted Typesでも完全一致に制限する |
| 応答の照合 | 本文だけのハッシュではRefreshなどのヘッダ変更を検出できない。本文を照合し、返却ヘッダを既知のファイル種別から作り直す |
| 全消去と補充 | 補充中にキャッシュを削除するだけでは、遅い保存が競合する。SWへ停止を通知し、進行中の処理の終了を確認してから解除・削除する |
| キャッシュの所属 | 固定の接頭辞だけでは同一オリジンの別の配置先と区別できない。名前には配置先パスも含める |
| 更新失敗 | SWだけ変わると一覧の版は同じになる。既存の同じ版のキャッシュは、更新のインストール失敗でも削除しない |
| 深い不明パス | オフラインのHTMLをそのまま返すと相対アセットの基準が変わる。固定の入口へリダイレクトしてから保存版を使う |
| クエリ付きの画面の読み込み | 一覧のファイルと同じ判定にすると、追跡用のクエリが付いた共有リンクをオフラインで開けない。画面の読み込みはクエリを見ずに範囲だけで判定し、保存版の選択はパスで行う（2026-12-02 に修正） |
| 照合に合わない項目 | 使わないだけでは、書き換えられた項目が補充まで残る。照合に合わなければ、その項目をキャッシュから削除する。消去の通知の後は、キャッシュを作り直さないよう削除もしない（2026-12-02 に修正） |
| 実行環境 | 添付にあるGit・WebKit未導入の記録は現在は当てはまらない。Git・Chromium・Firefox・WebKitが利用できる |
| Firefoxの自動化 | setOffline後もSWのfetchはネットワーク応答を取得していた。深いパスでHTMLが返り、ページの相対アセットだけがNS_ERROR_OFFLINEになったトレースで確認した。完全オフラインに依存する2ケースはskipし、実機確認へ分ける |

初回の登録では、開いている画面を強制的に制御しません。保存完了後の再読み込みが必要なことも利用ガイドに記載しました。

CSPに許可されていない計測用の別ポートなどでは、拒否されるSW登録を試みない条件も加えました。

## 主な変更ファイル

| 分野 | ファイル |
|---|---|
| SWの処理 | `src/serviceWorker/logic.ts`・`src/serviceWorker/sw.ts`・同フォルダの単体テスト |
| 登録・消去 | `src/lib/offline/` と各単体テスト、`src/lib/storage/clear.ts`・`clearState.ts` と対応するテスト |
| 起動・表示 | `src/main.tsx`・`src/trustedTypes.ts`・`src/App.tsx`・`src/app/PrivacySettings.tsx` |
| CSPと静的検査 | `csp.config.ts`・`src/architecture.test.ts`・`src/sourceRules.testing.ts`・CSPとTrusted Typesのテスト |
| ビルド | `scripts/service-worker-build.mjs`・型定義とテスト、`vite.config.ts`・`tsconfig.sw.json`・`tsconfig.json`・`package.json`・ビルド鮮度のスクリプトとテスト |
| PWA | `public/manifest.webmanifest`・`public/icons/`・`index.html`・HTML検査・アイコン生成と寸法検査のスクリプト |
| 実行検査 | `scripts/service-worker-runtime.test.mjs`・`e2e/offline.spec.ts`・`playwright.config.ts`・`e2e/browser-security.spec.ts` |
| 文書 | README・SECURITY・ARCHITECTURE・STORAGE・USAGE・PUBLISHING・TESTING・LOCAL_CHECK・AGENTS |

## 検査と制約

SWを実際にバンドルして、取得範囲・本文とヘッダの改ざん・インストール失敗・同じ版の更新失敗・消去と補充の競合を検査します。
オフライン専用E2Eは、ChromiumとWebKitで全ケースを検査します。
Firefoxでは登録・本文改ざんの拒否・全消去を検査します。完全オフラインと保存応答のヘッダ検査は自動化では除外します。

インストールのボタンの表示・実際のインストールと独立した画面・FirefoxとSafariの実機での通信断は未確認です。
手順は [手動確認](../LOCAL_CHECK.md#オフラインとインストールの手動確認) にあります。


## 自動検査の結果

- `VITEST_MAX_WORKERS=2` を指定した `npm run check`：成功。型チェック・単体テスト87ファイル1,427件・スクリプト検査19件・本番ビルドが通った。
- 高並列では、変更していないサブネットの100万行の性能テストが12秒を超えた。並列数2では通った。時間の期待値は変更していない。
- E2E全759件：753件成功、Trusted Typesの期待値更新漏れで3件失敗、全消去の確認で1件が初回失敗後に成功、Firefoxの2件を除外。
- 期待値を3つのポリシーに合わせ、全消去は再読み込みの完了を明示的に待つよう修正した。
- 最終ビルドでTrusted Typesとオフラインを3ブラウザで再検査：14件成功、Firefoxの2件除外。失敗とflakyはなかった。
- 再読み込み待ちを修正した全消去のケースは、Chromiumで単独実行を3回繰り返し、すべて成功した。
- 最終ソースから2回ビルドしたSWのSHA-256が一致した。

SWのSHA-256：`39a0e74a8177f725ade38962b9b7c46ce8c34f2a7521d1e8be5946e27db79895`。
保存対象は63ファイルで、入口とライセンスを含み、SW自体は含まない。
ブラウザ検査はPlaywright 1.64.1のChromium・Firefox・WebKitを使った。
