/**
 * 差分のパッチの生成。共通範囲は展開せず、ハンクに含む行だけを元の改行で取り出す。
 */
import type { DiffLine, DiffRow } from './logic';
import { equalRowAt, type PackedRows } from './packed';

type CommonRow = Extract<DiffRow, { kind: 'equal' }>;
type UnifiedItem = { mark: ' '; a: DiffLine; b: DiffLine } | { mark: '-'; a: DiffLine } | { mark: '+'; b: DiffLine };
type Chunk = { kind: 'equal'; count: number; at: (offset: number) => CommonRow } | { kind: 'changes'; items: UnifiedItem[] };
type Endings = { a?: DiffLine; b?: DiffLine };
type Hunk = { aStart: number; bStart: number; aLength: number; bLength: number; items: UnifiedItem[] };

const NO_NEWLINE = '\\ No newline at end of file';
/** 変更の前後に残す共通行の数（git diffの既定と同じ）。 */
const CONTEXT = 3;

/** 末尾の空行と、末尾改行なしの行を識別する。共通範囲は末尾の1行だけ読む。 */
function endingsOf(packed: PackedRows): Endings {
  const last: Endings = {};
  for (const block of packed.blocks) {
    const row = block.kind === 'range' ? equalRowAt(packed, block, block.count - 1) : block;
    if (row.left) last.a = row.left;
    if (row.right) last.b = row.right;
  }
  return last;
}

const phantom = (line: DiffLine | undefined, last: DiffLine | undefined) => last?.text === '' && line?.no === last.no;
const lacksNewline = (line: DiffLine, last: DiffLine | undefined) => last?.text !== '' && line.no === last?.no;

/** 共通範囲と変更のかたまりを順に返す。連続する変更は削除を先、追加を後にそろえる。 */
function* chunksOf(packed: PackedRows, endings: Endings): Generator<Chunk> {
  let deleted: UnifiedItem[] = [];
  let added: UnifiedItem[] = [];
  const changes = (): Chunk | null => {
    if (!deleted.length && !added.length) return null;
    const chunk: Chunk = { kind: 'changes', items: deleted.concat(added) };
    deleted = [];
    added = [];
    return chunk;
  };
  for (const block of packed.blocks) {
    let row: DiffRow;
    if (block.kind === 'range') {
      /** 末尾の1行だけは、ファイル末尾の空行・改行の有無を確かめる。 */
      const count = block.count - 1;
      if (count > 0) {
        const pending = changes();
        if (pending) yield pending;
        yield { kind: 'equal', count, at: (offset) => equalRowAt(packed, block, offset) };
      }
      row = equalRowAt(packed, block, count);
    } else row = block;
    const a = phantom(row.left, endings.a) ? undefined : row.left;
    const b = phantom(row.right, endings.b) ? undefined : row.right;
    if (row.kind === 'equal' && a && b && lacksNewline(a, endings.a) === lacksNewline(b, endings.b)) {
      const pending = changes();
      if (pending) yield pending;
      const common: CommonRow = { kind: 'equal', left: a, right: b };
      yield { kind: 'equal', count: 1, at: () => common };
    } else {
      if (a) deleted.push({ mark: '-', a });
      if (b) added.push({ mark: '+', b });
    }
  }
  const pending = changes();
  if (pending) yield pending;
}

const commonItem = (row: CommonRow): UnifiedItem => ({ mark: ' ', a: row.left, b: row.right });
const rangeLabel = (start: number, count: number) => `${count === 0 ? start : start + 1}${count === 1 ? '' : `,${count}`}`;

/**
 * 圧縮した行の対応からunified形式を作る。探索をやり直さず、変更前の共通行を出力する。
 *
 * @remarks
 * ハンク間の共通部分は前後3行だけを復元する。変更のない長い範囲も、本文の配列へ展開しない。
 * 末尾改行の有無、CRLF、空白・大文字小文字を無視した行の対応を維持する。
 */
export function toUnifiedPacked(packed: PackedRows): string {
  const endings = endingsOf(packed);
  const output: string[] = [];
  let aSeen = 0;
  let bSeen = 0;
  let leading: CommonRow[] = [];
  let gap: CommonRow[] = [];
  let hunk: Hunk | null = null;
  const append = (item: UnifiedItem) => {
    if (!hunk) return;
    hunk.items.push(item);
    if (item.mark !== '+') hunk.aLength++;
    if (item.mark !== '-') hunk.bLength++;
  };
  const finish = () => {
    if (!hunk) return;
    if (!output.length) output.push('--- before', '+++ after');
    output.push(`@@ -${rangeLabel(hunk.aStart, hunk.aLength)} +${rangeLabel(hunk.bStart, hunk.bLength)} @@`);
    for (const item of hunk.items) {
      const line = item.mark === '+' ? item.b : item.a;
      output.push(item.mark + line.text + (line.crlf ? '\r' : ''));
      if (lacksNewline(line, item.mark === '+' ? endings.b : endings.a)) output.push(NO_NEWLINE);
    }
    hunk = null;
  };
  for (const chunk of chunksOf(packed, endings)) {
    if (chunk.kind === 'equal') {
      if (hunk && gap.length + chunk.count <= CONTEXT * 2) {
        for (let i = 0; i < chunk.count; i++) gap.push(chunk.at(i));
      } else {
        const previous = hunk ? gap : leading;
        if (hunk) {
          for (const row of gap.slice(0, CONTEXT)) append(commonItem(row));
          for (let i = 0; i < Math.min(chunk.count, Math.max(0, CONTEXT - gap.length)); i++) append(commonItem(chunk.at(i)));
          finish();
        }
        leading = chunk.count >= CONTEXT ? [] : previous.slice(-CONTEXT);
        for (let i = Math.max(0, chunk.count - CONTEXT); i < chunk.count; i++) leading.push(chunk.at(i));
        leading = leading.slice(-CONTEXT);
        gap = [];
      }
      aSeen += chunk.count;
      bSeen += chunk.count;
    } else {
      if (!hunk) {
        hunk = { aStart: aSeen - leading.length, bStart: bSeen - leading.length, aLength: 0, bLength: 0, items: [] };
        for (const row of leading) append(commonItem(row));
      } else {
        for (const row of gap) append(commonItem(row));
      }
      leading = [];
      gap = [];
      for (const item of chunk.items) {
        append(item);
        if (item.mark !== '+') aSeen++;
        if (item.mark !== '-') bSeen++;
      }
    }
  }
  for (const row of gap.slice(0, CONTEXT)) append(commonItem(row));
  finish();
  return output.length ? output.join('\n') + '\n' : '';
}
