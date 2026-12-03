/**
 * チェックディジット検証のE2E。
 * 回帰テストとして残す検証（docs/TESTING.md の「既知不具合を守るテスト」で、このファイルが担当）。
 * - [R062] チェックディジット：方式・入力の変更時の再検証、先頭0とISBN-10のX、期待値のコピー、上限超過の拒否、入力を保存しないこと
 */
import { expect, test } from './fixtures';
import { CROSS_BROWSER } from './tags';
import { captureClipboard, copiedText } from './clipboard';

test('チェックディジット：一致・不一致と期待値を表示し、編集・クリアで古い結果を残さない', async ({ page }) => {
  await page.goto('./#/checkdigit');
  await page.getByRole('button', { name: 'サンプル', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('チェックディジットは一致しています。');
  const input = page.getByRole('textbox', { name: '検証する番号', exact: true });
  await input.fill('6291041500214');
  await expect(page.getByRole('status')).toHaveText('チェックディジットが一致しません。');
  await expect(page.getByRole('row', { name: /期待するチェックディジット/ })).toContainText('3');
  await input.fill('629104150021A');
  await expect(page.getByText('検証できません', { exact: true })).toBeVisible();
  await expect(page.getByRole('table', { name: '検証結果' })).toHaveCount(0);
  await page.getByRole('button', { name: 'クリア', exact: true }).click();
  await expect(input).toHaveValue('');
  await expect(page.locator('.error-box')).toHaveCount(0);
  await expect(page.getByRole('table', { name: '検証結果' })).toHaveCount(0);
});

test('チェックディジット：ISBNのX・方式切り替えとLuhnのサンプルを検証する', async ({ page }) => {
  await page.goto('./#/checkdigit');
  await page.getByRole('button', { name: 'ISBN', exact: true }).click();
  const input = page.getByRole('textbox', { name: '検証する番号', exact: true });
  await input.fill('0-8044-2957-x');
  await expect(page.getByRole('row', { name: /検証した番号/ })).toContainText('080442957X');
  await expect(page.getByRole('status')).toHaveText('チェックディジットは一致しています。');
  await input.fill('9780306406157');
  await expect(page.getByRole('status')).toHaveText('チェックディジットは一致しています。');
  await page.getByRole('button', { name: 'Luhn', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('チェックディジットが一致しません。');
  await page.getByRole('button', { name: 'サンプル', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('チェックディジットは一致しています。');
});

test('チェックディジット：先頭0を保持し、期待する末尾をコピーする', CROSS_BROWSER, async ({ page }) => {
  await captureClipboard(page);
  await page.goto('./#/checkdigit');
  await page.getByRole('textbox', { name: '検証する番号', exact: true }).fill('0 36000-29145 0');
  await expect(page.getByRole('row', { name: /検証した番号/ })).toContainText('036000291450');
  await page.getByRole('row', { name: /期待するチェックディジット/ }).getByRole('button').click();
  await expect.poll(() => copiedText(page)).toBe('2');
});

test('チェックディジット：長大入力を切り詰めて検証せず、エラー後に再検証できる', async ({ page }) => {
  await page.goto('./#/checkdigit');
  await page.getByRole('button', { name: 'サンプル', exact: true }).click();
  await page.getByRole('textbox', { name: '検証する番号', exact: true }).fill('0'.repeat(100_000));
  await expect(page.getByText('入力は区切りを含めて256単位以内にしてください。', { exact: true })).toBeVisible();
  await expect(page.getByRole('table', { name: '検証結果' })).toHaveCount(0);
  await page.getByRole('button', { name: 'クリア', exact: true }).click();
  await page.getByRole('textbox', { name: '検証する番号', exact: true }).fill('96385074');
  await expect(page.getByRole('status')).toHaveText('チェックディジットは一致しています。');
});

test('チェックディジット：入力を保存せず、検証方式だけ復元する', CROSS_BROWSER, async ({ page }) => {
  await page.goto('./#/checkdigit');
  await page.getByRole('button', { name: 'Luhn', exact: true }).click();
  const number = '6123451234567893';
  await page.getByRole('textbox', { name: '検証する番号', exact: true }).fill(number);
  await expect(page.getByRole('status')).toHaveText('チェックディジットは一致しています。');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('dev-toolbox:pref:checkdigit:method'))).toBe('"luhn"');
  const stored = await page.evaluate(() => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)]));
  expect(stored).not.toContain(number);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Luhn', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('textbox', { name: '検証する番号', exact: true })).toHaveValue('');
  await expect(page.getByRole('table', { name: '検証結果' })).toHaveCount(0);
});
