/** チェックディジットを含む入力全体の上限（UTF-16単位）。区切り文字も数える。 */
export const MAX_INPUT_LENGTH = 256;
/** Luhnで検証する番号の最大桁数。識別子全体を数値に変換せず、先頭の0を保持する。 */
export const MAX_LUHN_DIGITS = 128;

export type CheckDigitMethod = 'gtin' | 'isbn' | 'luhn';

/** 方式の表示名。 */
export const METHODS: { value: CheckDigitMethod; label: string }[] = [
  { value: 'gtin', label: 'JAN / GTIN' },
  { value: 'isbn', label: 'ISBN' },
  { value: 'luhn', label: 'Luhn' },
];
/** 方式ごとの、チェックディジットを含む公開例の入力。 */
export const SAMPLES: Record<CheckDigitMethod, string> = {
  gtin: '6291041500213',
  isbn: '0-8044-2957-X',
  luhn: '6123451234567893',
};

export const METHOD_HELP: Record<CheckDigitMethod, string> = {
  gtin: '8・12・13・14桁に対応します。JAN-8・JAN-13・UPC-Aも同じ計算方式です。',
  isbn: 'ISBN-10・ISBN-13に対応します。ISBN-10の末尾のXは小文字でも入力できます。ISBN-13は978・979から始まる番号が対象です。',
  luhn: `末尾を含む2〜${MAX_LUHN_DIGITS}桁の番号をLuhn（mod 10）方式で検証します。`,
};

type CheckDigitResult = {
  normalized: string;
  format: string;
  actual: string;
  expected: string;
  valid: boolean;
};

/** 本体の右端から3・1の重みを交互に掛け、GS1 mod 10の末尾桁を求める。 */
function gtinDigit(body: string): string {
  let sum = 0;
  let weight = 3;
  for (let i = body.length - 1; i >= 0; i--) {
    sum += (body.charCodeAt(i) - 48) * weight;
    weight = weight === 3 ? 1 : 3;
  }
  return String((10 - sum % 10) % 10);
}

/** 本体の右端から交互に2倍し、積の各桁を足してLuhnの末尾桁を求める。 */
function luhnDigit(body: string): string {
  let sum = 0;
  let double = true;
  for (let i = body.length - 1; i >= 0; i--) {
    let digit = body.charCodeAt(i) - 48;
    if (double) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    double = !double;
  }
  return String((10 - sum % 10) % 10);
}

/** ISBN-10の本体9桁に10〜2の重みを掛け、mod 11の末尾桁を求める。10はXで表す。 */
function isbn10Digit(body: string): string {
  let sum = 0;
  for (let i = 0; i < body.length; i++) sum += (body.charCodeAt(i) - 48) * (10 - i);
  const digit = (11 - sum % 11) % 11;
  return digit === 10 ? 'X' : String(digit);
}

/**
 * チェックディジットを含む番号1件を検証する。
 *
 * @remarks
 * 半角スペースと半角ハイフンだけを除き、先頭の0は保持する。ISBNのxはXへそろえる。
 * 形式の不備は例外にし、末尾桁の不一致は正常な検証結果として返す。
 * GS1の登録・ISBNの割当や区切り位置・カードの有効性は検証しない。
 * 入力長を正規化より先に制限するため、巨大な入力でも全文の走査や複製をしない。
 *
 * @throws 入力長・文字種・桁数・ISBN-13の接頭辞・方式が対応範囲外の場合。
 */
export function validateCheckDigit(input: string, method: CheckDigitMethod): CheckDigitResult {
  if (input.length > MAX_INPUT_LENGTH) throw new Error(`入力は区切りを含めて${MAX_INPUT_LENGTH}単位以内にしてください。`);
  const normalized = input.replace(/[ -]/g, '').toUpperCase();
  if (!normalized) throw new Error('末尾のチェックディジットを含む番号を入力してください。');
  const body = normalized.slice(0, -1);
  const actual = normalized.slice(-1);
  let expected: string;
  let format: string;
  switch (method) {
    case 'gtin':
      if (!/^[0-9]+$/.test(normalized)) throw new Error('JAN / GTINには半角数字を入力してください。');
      if (![8, 12, 13, 14].includes(normalized.length)) throw new Error('JAN / GTINは末尾を含む8・12・13・14桁で入力してください。');
      expected = gtinDigit(body);
      format = `GTIN-${normalized.length}`;
      break;
    case 'isbn':
      if (normalized.length === 10) {
        if (!/^[0-9]{9}[0-9X]$/.test(normalized)) throw new Error('ISBN-10は半角数字9桁と末尾の数字またはXで入力してください。');
        expected = isbn10Digit(body);
        format = 'ISBN-10';
      } else if (normalized.length === 13) {
        if (!/^[0-9]{13}$/.test(normalized)) throw new Error('ISBN-13には半角数字を入力してください。');
        if (!normalized.startsWith('978') && !normalized.startsWith('979')) throw new Error('ISBN-13は978または979から始まる番号を入力してください。');
        expected = gtinDigit(body);
        format = 'ISBN-13';
      } else {
        throw new Error('ISBNは末尾を含む10桁または13桁で入力してください。');
      }
      break;
    case 'luhn':
      if (!/^[0-9]+$/.test(normalized)) throw new Error('Luhnには半角数字を入力してください。');
      if (normalized.length < 2 || normalized.length > MAX_LUHN_DIGITS) throw new Error(`Luhnは末尾を含む2〜${MAX_LUHN_DIGITS}桁で入力してください。`);
      expected = luhnDigit(body);
      format = 'Luhn（mod 10）';
      break;
    default:
      throw new Error('対応していない検証方式です。');
  }
  return { normalized, format, actual, expected, valid: actual === expected };
}
