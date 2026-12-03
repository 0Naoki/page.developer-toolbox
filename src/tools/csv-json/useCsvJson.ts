import { useLayoutEffect, useMemo } from 'react';
import { useTextReplacement } from '../../hooks/useTextReplacement';
import { useInput } from '../../hooks/useInput';
import { useFileLoader } from '../../hooks/useFileLoader';
import { usePreference } from '../../hooks/usePreference';
import { useCalculation } from '../../hooks/useCalculation';
import { INPUT_TOO_LARGE, MAX_CALCULATION_FILE_BYTES, MAX_CALCULATION_INPUT } from '../../lib/worker/calculationLimits';
import { isBoolean, oneOf } from '../../lib/settings';
import { decodeText, FileInputError, type TextEncodingName } from '../../lib/file';
import { DEFAULT_CSV_TO_JSON, isCsvToJsonOptions, isEmptyConversionInput, type CsvToJsonOptions } from './logic';
import { DEFAULT_JSON_TO_CSV, isJsonToCsvOptions, type JsonToCsvOptions } from './writeCsv';
import { optionsForFile, optionsForSwap } from './fileOptions';
import type { Direction } from './csvFormat';

/**
 * CSV ⇔ JSON の画面の状態（入力・変換の向きと設定・ファイルの読み込み）と、計算の結果。
 *
 * @remarks
 * 入力を置き換えるとき（クリア・サンプル・入れ替え・ファイルの読み込み）は、入力欄の編集履歴を作り直し、前の入力に戻れないようにする。
 * 入力欄の編集では、読み込み中のファイルの結果を破棄する。
 * 変換の向き・設定・文字コードを変えたときは、古い設定で始めた読み込みの結果（とファイル名から選んだ設定）を反映しない。
 * 入力は sessionStorage に保存し（useInput）、設定は localStorage に保存する（usePreference）。
 */
export function useCsvJson() {
  const [direction, setDirection] = usePreference<Direction>('csv:dir', 'csv2json', oneOf('csv2json', 'json2csv'));
  const [input, setInput] = useInput('csv');
  const [csvOptions, saveCsvOptions] = usePreference<CsvToJsonOptions>('csv:c2j', DEFAULT_CSV_TO_JSON, isCsvToJsonOptions);
  const [jsonOptions, saveJsonOptions] = usePreference<JsonToCsvOptions>('csv:j2c', DEFAULT_JSON_TO_CSV, isJsonToCsvOptions);
  const updateCsvOptions = (patch: Partial<CsvToJsonOptions>) => saveCsvOptions((previous) => ({ ...previous, ...patch }));
  const updateJsonOptions = (patch: Partial<JsonToCsvOptions>) => saveJsonOptions((previous) => ({ ...previous, ...patch }));
  const [encoding, setEncoding] = usePreference<TextEncodingName>('csv:encoding', 'utf-8', oneOf('utf-8', 'shift_jis'));
  const [bom, setBom] = usePreference('csv:bom', true, isBoolean);
  /** 編集履歴を作り直して入力を置き換える。読み終えたファイルの内容にも使うため、ファイルの読み込みは止めない */
  const [replaceValue, inputRevision] = useTextReplacement(setInput);

  const fileLoader = useFileLoader({
    limit: MAX_CALCULATION_FILE_BYTES,
    tooLargeHint: '。分割して読み込んでください。',
    decode: (bytes) => {
      const text = decodeText(bytes, encoding);
      if (text.length > MAX_CALCULATION_INPUT) throw new FileInputError(INPUT_TOO_LARGE);
      return text;
    },
    /** 読めなかったときは共通の文言、読めた後に文字コードとして不正だったときは文字コードの確認を案内する */
    decodeErrorMessage: () => 'ファイルを読み込めません。選んだ文字コードと、ファイルの文字コードが合っているか確認してください。',
    onLoaded: (text, file) => {
      replaceValue(text);
      /** 拡張子で決まる項目だけを保存値へ適用し、拡張子が決めない項目は他タブの最新値を保つ。 */
      const fromFile = optionsForFile(file.name);
      if (fromFile.direction) setDirection(fromFile.direction);
      if (fromFile.delimiter) updateCsvOptions({ delimiter: fromFile.delimiter });
    },
  });

  /** 入力欄での編集。読み込み中のファイルの結果は破棄する */
  const editInput = (value: string) => {
    fileLoader.clear();
    setInput(value);
  };
  /** クリア・サンプル・入れ替えで入力を置き換える。編集履歴も作り直す */
  const replaceInput = (value: string) => {
    fileLoader.clear();
    replaceValue(value);
  };
  /** 設定変更後に、古い設定で始めた読込結果やファイル名由来の設定を反映しない。 */
  const cancelRead = fileLoader.cancel;
  useLayoutEffect(() => { cancelRead(); }, [cancelRead, direction, csvOptions, jsonOptions, encoding]);

  /** 空の入力は変換しない（結果を使わない Worker を、画面を開くたび・クリアのたびに起動しないように） */
  const request = useMemo(
    () => (isEmptyConversionInput(input, direction) ? null : { tool: 'csv' as const, input, direction, csvOptions, jsonOptions }),
    [input, direction, csvOptions, jsonOptions],
  );
  const calculation = useCalculation(request);
  const result = calculation.result;
  /** 変換結果が逆方向の入力上限を超えるときは、入れ替えられない */
  const swapTooLarge = result !== null && result.output.length > MAX_CALCULATION_INPUT;

  /** 出力を入力に移し、変換の向きを反転する。元の向きの区切り文字を、移る先の向きの設定に引き継ぐ */
  const swap = () => {
    if (!result || swapTooLarge) return;
    replaceInput(result.output);
    const next = optionsForSwap(direction, { csv2json: csvOptions.delimiter, json2csv: jsonOptions.delimiter });
    setDirection(next.direction);
    if (next.direction === 'csv2json') updateCsvOptions({ delimiter: next.delimiter });
    else updateJsonOptions({ delimiter: next.delimiter });
  };

  return {
    direction, setDirection,
    input, editInput, replaceInput, inputRevision, fileLoader,
    csvOptions, updateCsvOptions, jsonOptions, updateJsonOptions,
    encoding, setEncoding, bom, setBom,
    calculation, result, swapTooLarge, swap,
  };
}
