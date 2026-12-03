import { describe, expect, it } from 'vitest';
import { MAX_INPUT_LENGTH, MAX_LUHN_DIGITS, SAMPLES, validateCheckDigit, type CheckDigitMethod } from './logic';

/** 奇数・偶数の桁数、末尾0、先頭0、ISBN-10のXを含む既知の検証例。 */
const VECTORS: [CheckDigitMethod, string, string][] = [
  ['luhn', '79927398713', '3'],
  ['luhn', '6123451234567893', '3'],
  ['luhn', '059', '9'],
  ['luhn', '18', '8'],
  ['gtin', '96385074', '4'],
  ['gtin', '036000291452', '2'],
  ['gtin', '6291041500213', '3'],
  ['gtin', '10012345678902', '2'],
  ['gtin', '4006381333931', '1'],
  ['isbn', '0306406152', '2'],
  ['isbn', '080442957X', 'X'],
  ['isbn', '9510184357', '7'],
  ['isbn', '9780306406157', '7'],
  ['isbn', '9783161484100', '0'],
  ['isbn', '9789510184356', '6'],
  ['isbn', '9791090636071', '1'],
];

describe('validateCheckDigit', () => {
  it.each(VECTORS)('%sの既知の番号%sは末尾%sと一致する', (method, input, expected) => {
    expect(validateCheckDigit(input, method)).toMatchObject({ normalized: input, actual: expected, expected, valid: true });
  });

  it.each(VECTORS)('%sの%sは末尾を変えると不一致になり、元の期待値を返す', (method, input, expected) => {
    const wrong = expected === '0' ? '1' : '0';
    const changed = input.slice(0, -1) + wrong;
    expect(validateCheckDigit(changed, method)).toMatchObject({ normalized: changed, actual: wrong, expected, valid: false });
  });

  it('本体の1桁の誤りも検出する', () => {
    for (const [method, input] of VECTORS) {
      for (let index = method === 'isbn' && input.length === 13 ? 3 : 0; index < input.length - 1; index++) {
        const changed = input.slice(0, index) + String((Number(input.charAt(index)) + 1) % 10) + input.slice(index + 1);
        expect(validateCheckDigit(changed, method).valid, `${method}:${changed}`).toBe(false);
      }
    }
  });

  it('半角スペース・ハイフンだけを除き、先頭0を残して末尾xをXにする', () => {
    expect(validateCheckDigit(' 0-8044-2957-x ', 'isbn')).toMatchObject({ normalized: '080442957X', actual: 'X', expected: 'X', valid: true });
    expect(validateCheckDigit('0 36000-29145 2', 'gtin').normalized).toBe('036000291452');
    expect(validateCheckDigit('00-059', 'luhn')).toMatchObject({ normalized: '00059', valid: true });
  });

  it('同じ入力でも方式ごとに計算する', () => {
    expect(validateCheckDigit('9780306406157', 'isbn').valid).toBe(true);
    expect(validateCheckDigit('9780306406157', 'luhn').valid).toBe(false);
    expect(validateCheckDigit('6291041500213', 'gtin').format).toBe('GTIN-13');
    expect(() => validateCheckDigit('6291041500213', 'isbn')).toThrow('978または979');
  });

  it.each(['', '   ', '--'])('空の番号%sは拒否する', (input) => {
    expect(() => validateCheckDigit(input, 'gtin')).toThrow('番号を入力');
  });

  it.each(['１２３４５６７８', '1234\t5678', '1234\n5678', '1234\r5678', '1234\r\n5678', '1234\u00a05678', '1234\u200b5678', '1234−5678', '+12345678', '1234.5678', '12345678\n'])('数字と許可する区切り以外は拒否する：%j', (input) => {
    expect(() => validateCheckDigit(input, 'gtin')).toThrow('半角数字');
    expect(() => validateCheckDigit(input, 'luhn')).toThrow('半角数字');
  });

  it.each([1, 7, 9, 10, 11, 15])('GTINの非対応桁数%dは拒否する', (length) => {
    expect(() => validateCheckDigit('0'.repeat(length), 'gtin')).toThrow('8・12・13・14桁');
  });

  it.each(['08044X9570', '080442957A', 'X804429570', '978030640615X', '123456789', '12345678901', 'ISBN:0306406152'])('ISBNの形式が不正な入力%sは拒否する', (input) => {
    expect(() => validateCheckDigit(input, 'isbn')).toThrow();
  });

  it('ISBNの接頭辞はチェックディジットが合っていても検査する', () => {
    expect(validateCheckDigit('4006381333931', 'gtin').valid).toBe(true);
    expect(() => validateCheckDigit('4006381333931', 'isbn')).toThrow('978または979');
  });

  it('Luhnは2〜128桁の境界を受け付け、その外は拒否する', () => {
    expect(validateCheckDigit('00', 'luhn').valid).toBe(true);
    expect(validateCheckDigit('0'.repeat(MAX_LUHN_DIGITS), 'luhn').valid).toBe(true);
    expect(() => validateCheckDigit('0', 'luhn')).toThrow('2〜128桁');
    expect(() => validateCheckDigit('0'.repeat(MAX_LUHN_DIGITS + 1), 'luhn')).toThrow('2〜128桁');
  });

  it('区切り込みの上限は正規化前に検査し、超過入力を切り詰めて判定しない', () => {
    expect(validateCheckDigit(' '.repeat(MAX_INPUT_LENGTH - 8) + '96385074', 'gtin').valid).toBe(true);
    for (const input of [' '.repeat(MAX_INPUT_LENGTH - 7) + '96385074', '0'.repeat(1_000_000)]) {
      expect(() => validateCheckDigit(input, 'gtin')).toThrow('256単位以内');
    }
  });

  it('全0の番号は計算上の一致として扱い、実在性は判定しない', () => {
    expect(validateCheckDigit('00000000', 'gtin').valid).toBe(true);
    expect(validateCheckDigit('0000000000', 'isbn').valid).toBe(true);
  });

  it('各方式のサンプルが一致する', () => {
    for (const method of ['gtin', 'isbn', 'luhn'] as const) expect(validateCheckDigit(SAMPLES[method], method).valid).toBe(true);
  });
});
