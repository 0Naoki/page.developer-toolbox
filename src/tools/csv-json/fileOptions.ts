import type { Delimiter, Direction } from './csvFormat';

/**
 * 入れ替え（出力を入力に移して向きを反転する）の後の変換方向と、移る先の向きの設定に使う区切り文字。
 * 出力は元の向きで選んだ区切り文字で書かれている（JSON→CSV）か、その区切り文字で読んだ結果（CSV→JSON）なので、
 * 移る先の向きにも同じ区切り文字を使う（タブ区切りで書いた CSV を、カンマ区切りとして1列に読まないように）。
 */
export function optionsForSwap(direction: Direction, delimiters: Record<Direction, Delimiter>): { direction: Direction; delimiter: Delimiter } {
  return direction === 'csv2json'
    ? { direction: 'json2csv', delimiter: delimiters.csv2json }
    : { direction: 'csv2json', delimiter: delimiters.json2csv };
}

/**
 * ファイルの拡張子が決める変換設定だけを返す。.json と .txt は方向だけ、.csv と .tsv は方向と区切り文字を決める。
 * 未知の拡張子では何も返さず、呼び出し側は返らなかった項目の現在の設定を保つ。
 */
export function optionsForFile(name: string): { direction?: Direction; delimiter?: Delimiter } {
  const extension = /\.(json|csv|tsv|txt)$/i.exec(name)?.[1]?.toLowerCase();
  if (extension === 'json') return { direction: 'json2csv' };
  if (extension === 'csv') return { direction: 'csv2json', delimiter: ',' };
  if (extension === 'tsv') return { direction: 'csv2json', delimiter: '\t' };
  if (extension === 'txt') return { direction: 'csv2json' };
  return {};
}
