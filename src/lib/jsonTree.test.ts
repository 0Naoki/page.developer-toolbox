/** 共通JSONパーサーの警告収集。文言を制限しても構文検証と重複の総数を失わないことを確かめる。 */
import { afterEach, expect, it, vi } from 'vitest';
import { JsonSyntaxError, parseJsonSource, parseJsonTree } from './jsonTree';
import * as preview from './text/textPreview';

afterEach(() => vi.restoreAllMocks());

it('警告の文言と位置情報は指定件数に限り、総数と出現順を保つ', () => {
  const detail = vi.spyOn(preview, 'detailPreview');
  const input = '{\r\n"a":0,\r"b":{"x":0,\n"x":1},\r\n"a":1,\n' + '"a":2,'.repeat(25_000) + '"z":0}';
  const parsed = parseJsonSource(input, 2);
  expect(parsed.warningTotal).toBe(25_002);
  expect(parsed.warnings).toEqual(['キー「x」が重複しています（4行目）', 'キー「a」が重複しています（5行目）']);
  expect(detail).toHaveBeenCalledTimes(2);
  expect(parsed.root).toMatchObject({ kind: 'object' });
});

it('収集なしでも値の表記と重複キーを保ち、0件指定では総数だけ数える', () => {
  const detail = vi.spyOn(preview, 'detailPreview');
  const input = '{"a":9007199254740993,"a":1.10}';
  const skipped = parseJsonTree(input, null);
  expect(skipped).toMatchObject({ warnings: [], warningTotal: 0 });
  expect(parseJsonTree(input, 0)).toMatchObject({ root: skipped.root, warnings: [], warningTotal: 1 });
  expect(detail).not.toHaveBeenCalled();
  expect(parseJsonTree(input)).toMatchObject({ root: skipped.root, warnings: ['キー「a」が重複しています（1行目）'], warningTotal: 1 });
});

it('警告を省略した後も、入力末尾まで構文を検証する', () => {
  for (const limit of [null, 0, 1]) {
    expect(() => parseJsonSource('{"a":1,"a":2,"a":3,}', limit)).toThrow(JsonSyntaxError);
    expect(() => parseJsonTree('{"a":1,"a":2} trailing', limit)).toThrow('JSONの後ろに余分な文字');
  }
});
