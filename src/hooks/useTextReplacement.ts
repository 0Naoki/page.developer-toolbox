import { useCallback, useState } from 'react';

/**
 * 入力を明示的に置き換え、`LargeTextInput`の編集履歴を破棄する番号も更新する。
 *
 * @remarks
 * 同じ値へのサンプルの再適用や、すでに空の欄のクリアでも番号を更新する。
 * 通常の編集は元の更新関数を使い、サンプル・クリア・ファイル読込・入れ替えだけをこの関数へ渡す。
 * 保存先は呼び出し側の更新関数が決める。このフックは入力を保存しない。
 *
 * @returns 置き換え関数と、`LargeTextInput`の`resetKey`へ渡す番号。
 */
export function useTextReplacement(onChange: (value: string) => void) {
  const [revision, setRevision] = useState(0);
  const replace = useCallback((value: string) => {
    onChange(value);
    setRevision((current) => current + 1);
  }, [onChange]);
  return [replace, revision] as const;
}
