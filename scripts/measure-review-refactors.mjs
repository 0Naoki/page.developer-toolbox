/** 圧縮した差分のパッチ生成と、選択済みの行のページ送りを固定コミットと比較する。 */
import { createHash } from 'node:crypto';
import { comparisonArguments, createComparison, measure } from './benchmark.mjs';

const [kind, ...args] = process.argv.slice(2);
if (kind !== 'diff' && kind !== 'count') throw new Error('対象にdiffまたはcountを指定してください');
if (kind === 'diff' && typeof globalThis.gc !== 'function') throw new Error('ヒープの観測にはnode --expose-gcを指定してください');
const { outputPath, ...options } = comparisonArguments(args);
const entry = kind === 'diff' ? 'src/tools/text-diff/calculation.ts' : 'src/tools/text-count/logic.ts';
const comparison = await createComparison(entry, options);
const cases = [];

if (kind === 'diff') {
  for (const lines of [10_000, 100_000, 500_000]) for (const shape of ['same', 'one']) {
    const input = 'a\n'.repeat(lines);
    const middle = Math.floor(lines / 2);
    const starts = Uint32Array.from({ length: lines + 1 }, (_, i) => i * 2);
    const packed = {
      blocks: shape === 'same'
        ? [{ kind: 'range', leftNo: 1, rightNo: 1, count: lines + 1, from: 0 }]
        : [
          { kind: 'range', leftNo: 1, rightNo: 1, count: middle, from: 0 },
          { kind: 'change', left: { no: middle + 1, text: 'a' }, right: { no: middle + 1, text: 'b' } },
          { kind: 'range', leftNo: middle + 2, rightNo: middle + 2, count: lines - middle, from: middle + 1 },
        ],
      before: input, after: shape === 'same' ? input : input.slice(0, middle * 2) + 'b\n' + input.slice((middle + 1) * 2),
      leftStarts: starts, rightStarts: starts, length: lines + 1,
    };
    const versions = {};
    let expected;
    for (const [name, api] of Object.entries(comparison.versions)) {
      const runs = [];
      for (let repetition = -1; repetition < 3; repetition++) {
        globalThis.gc();
        const before = process.memoryUsage().heapUsed;
        const start = performance.now();
        const output = api.unifiedFromPacked(packed);
        const elapsedMs = performance.now() - start;
        const heapIncreaseBeforeGc = process.memoryUsage().heapUsed - before;
        const outputSha256 = createHash('sha256').update(output).digest('hex');
        expected ??= outputSha256;
        if (outputSha256 !== expected) throw new Error('全文パッチが比較元と一致しません');
        if (repetition >= 0) runs.push({ elapsedMs, heapIncreaseBeforeGc, outputUtf16: output.length, outputSha256 });
      }
      versions[name] = { runs };
    }
    cases.push({ lines, inputUtf16: input.length, shape, versions });
  }
} else {
  for (const lines of [100_000, 1_000_000, 4_000_000]) for (const onlyOver of [false, true]) {
    const input = 'a\n'.repeat(lines);
    const starts = Uint32Array.from({ length: lines + 1 }, (_, i) => i * 2);
    const measurement = {
      values: new Float64Array(lines + 1).fill(1), starts,
      ends: Uint32Array.from(starts, (start) => Math.min(start + 1, input.length)), measure: 'utf8',
    };
    measurement.values[lines] = 0;
    const settings = { limit: onlyOver ? 0 : null, onlyOver, page: 1 };
    const versions = {};
    for (const [name, api] of Object.entries(comparison.versions)) {
      const selection = api.selectLines?.(measurement, settings);
      const selectionTime = api.selectLines ? measure(() => api.selectLines(measurement, settings)) : null;
      const paging = measure(() => {
        const result = api.linesPage(input, measurement, settings, selection);
        if (result.visible.length !== 100 || result.visible[0]?.no !== 101 || result.matchingLines !== lines + (onlyOver ? 0 : 1)) {
          throw new Error('選択した行や件数が一致しません');
        }
      });
      versions[name] = { selection: selectionTime, paging };
    }
    cases.push({ lines, inputUtf16: input.length, onlyOver, versions });
  }
}
comparison.writeReport({
  scope: kind === 'diff'
    ? '圧縮済みの同一内容または中央1行変更から全文パッチを作る。入力・圧縮結果の作成とGCは計測外。ヒープ増加は呼出し前後の差であり、ピークやブラウザのメモリではない。'
    : '計測済みのASCIIとLFの行から第2ページ100行を復元する。行選択の準備とページ送りを分け、本文計測・Worker転送・描画は含めない。比較元はページごとに選択も行う。',
  cases,
}, outputPath);
