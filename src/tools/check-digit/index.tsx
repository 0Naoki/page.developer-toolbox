/**
 * チェックディジット検証の画面。
 * - `logic.ts`：入力形式の検査と、各方式の末尾桁の計算
 */
import { useMemo, useState } from 'react';
import { ErrorBox } from '../../components/ErrorMessage';
import { KvRow } from '../../components/KvRow';
import { Notice } from '../../components/Notice';
import { Pane } from '../../components/Pane';
import { Segmented } from '../../components/Segmented';
import { ToolShell } from '../../components/ToolShell';
import { usePreference } from '../../hooks/usePreference';
import { attempt } from '../../lib/errors';
import { formatNumber } from '../../lib/number';
import { oneOf } from '../../lib/settings';
import { MAX_INPUT_LENGTH, METHODS, METHOD_HELP, SAMPLES, validateCheckDigit, type CheckDigitMethod } from './logic';

export default function CheckDigitTool() {
  const [method, setMethod] = usePreference<CheckDigitMethod>('checkdigit:method', 'gtin', oneOf('gtin', 'isbn', 'luhn'));
  /** カード番号などの機密値を扱う可能性があるため、入力は保存しない。1件の番号だけなので、編集履歴を持つ大きな入力欄は使わない。 */
  const [input, setInput] = useState('');
  const result = useMemo(() => input === '' ? null : attempt(() => ({ info: validateCheckDigit(input, method) })), [input, method]);

  return (
    <ToolShell description="末尾のチェックディジットを検証します。入力はブラウザ内で処理し、保存しません。">
      <div className="toolbar">
        <Segmented label="検証方式" value={method} onChange={setMethod} options={METHODS} />
        <button type="button" className="btn btn-ghost" onClick={() => setInput(SAMPLES[method])}>サンプル</button>
        <button type="button" className="btn btn-ghost" onClick={() => setInput('')}>クリア</button>
      </div>
      <p className="hint">{METHOD_HELP[method]}</p>
      <Pane title="検証する番号（末尾のチェックディジットを含む）">
        <input
          aria-label="検証する番号"
          className="input mono"
          spellCheck={false}
          autoComplete="off"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="チェックディジットを含む番号を1件入力"
        />
        <p className="hint">{formatNumber(input.length)} / {formatNumber(MAX_INPUT_LENGTH)} 単位</p>
      </Pane>
      <p className="hint">半角スペースと半角ハイフンは除いて検証します。全角文字・タブは使用できません。</p>
      {result && !result.ok && <ErrorBox title="検証できません" message={result.error} />}
      {result?.ok && (
        <>
          <Notice tone={result.info.valid ? 'good' : 'bad'} role="status"
            message={result.info.valid ? 'チェックディジットは一致しています。' : 'チェックディジットが一致しません。'} />
          <table className="kv" aria-label="検証結果">
            <tbody>
              <KvRow label="形式" value={result.info.format} copy={false} mono={false} />
              <KvRow label="検証した番号" value={result.info.normalized} />
              <KvRow label="入力のチェックディジット" value={result.info.actual} />
              <KvRow label="期待するチェックディジット" value={result.info.expected} />
            </tbody>
          </table>
        </>
      )}
      <p className="hint">一致は計算上の整合性を示します。番号の実在・割当・利用可能性や、ISBNの区切り位置は確認しません。</p>
    </ToolShell>
  );
}
