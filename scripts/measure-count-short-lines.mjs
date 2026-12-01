/** 短い行が多い入力で、書記素の集計を変更する前後を比較する。 */
import { comparisonArguments, createComparison, measure } from './benchmark.mjs';

const { outputPath, ...options } = comparisonArguments();
const comparison = await createComparison('src/tools/text-count/count.ts', options);
const cases = [];
for (const lines of [100_000, 1_000_000, 4_000_000]) {
  const input = 'a\n'.repeat(lines);
  const versions = {};
  for (const [name, api] of Object.entries(comparison.versions)) {
    versions[name] = measure(() => {
      const result = api.countText(input, { newline: 'lf' });
      if (result.graphemes !== lines * 2 || result.lines !== lines + 1) throw new Error('文字数または行数が一致しません');
    });
  }
  cases.push({ lines, inputUtf16: input.length, versions });
}
comparison.writeReport({
  input: 'ASCII 1文字と LF の反復。最大800万UTF-16単位。',
  scope: 'countText の純粋関数だけを比較する。Worker転送・行別集計・不可視文字検査・描画は含めない。',
  cases,
}, outputPath);
