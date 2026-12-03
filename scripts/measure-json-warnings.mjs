/** 重複キーの多いJSONの画面用整形を、依存を含む固定コミットと比較する。 */
import { createHash } from 'node:crypto';
import { comparisonArguments, createComparison } from './benchmark.mjs';

if (typeof globalThis.gc !== 'function') throw new Error('node --expose-gcで実行してください');
const { outputPath, ...options } = comparisonArguments();
if (options.mode !== 'tree') throw new Error('パーサーの変更も比較するため、--comparison=treeを指定してください');
const comparison = await createComparison('src/tools/json-formatter/logic.ts', options);
const cases = [];
for (const entries of [10_000, 100_000, 250_000]) {
  const input = '{' + '"a":0,'.repeat(entries - 1) + '"a":0}';
  const versions = {};
  let expected;
  for (const [name, api] of Object.entries(comparison.versions)) {
    const runs = [];
    for (let repetition = -1; repetition < 3; repetition++) {
      globalThis.gc();
      const heapBefore = process.memoryUsage().heapUsed;
      const start = performance.now();
      const result = api.formatJsonForScreen(input, 'minify', false);
      const elapsedMs = performance.now() - start;
      const heapIncreaseBeforeGc = process.memoryUsage().heapUsed - heapBefore;
      if (!result.ok || result.warnings.length !== 6) throw new Error('画面用の整形結果が不正です');
      const outputSha256 = createHash('sha256').update(JSON.stringify(result)).digest('hex');
      expected ??= outputSha256;
      if (outputSha256 !== expected) throw new Error('出力と警告が比較元と一致しません');
      if (repetition >= 0) runs.push({ elapsedMs, heapIncreaseBeforeGc, outputSha256, returnedWarnings: result.warnings.length });
    }
    versions[name] = { runs };
  }
  cases.push({ entries, inputUtf16: input.length, versions });
}
comparison.writeReport({
  scope: '同じキーを繰り返すJSONから画面用の整形結果を作る。入力作成・GC・出力照合は計測外。ヒープ増加は呼出し前後の差で、ピークやブラウザ全体の使用量ではない。',
  cases,
}, outputPath);
