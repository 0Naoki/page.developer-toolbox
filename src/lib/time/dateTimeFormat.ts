/** 日時の表示の書式（タイムゾーンを明示した表示と、今からの相対的な表示）。 */
import { JST_OFFSET_MS, JST_ZONE, offsetMs, wallOf, type Wall, type Zone } from './timezone';
import { formatNumber } from '../number';

/** UTC からのずれを「+09:00」の形にする */
export function formatOffset(minutes: number): string {
  const sign = minutes < 0 ? '-' : '+';
  const abs = Math.abs(minutes);
  return `${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
}

const displayFormatters = new Map<string, Intl.DateTimeFormat>();

/** これより前の日時は、下の書式では年が4桁にならず、紀元前も正の年になる（タイムゾーンの差を見込んで2日の余裕をとる） */
const MIN_DISPLAY_FORMAT_MS = Date.UTC(1000, 0, 3);

/** これより後の日時は、下の書式では年が5桁以上になり、符号が付かない（タイムゾーンの差を見込んで2日の余裕をとる） */
const MAX_DISPLAY_FORMAT_MS = Date.UTC(9999, 11, 30);

/**
 * 壁時計の日時を「0999-01-02 03:04:05」の形にする。年は ISO8601 と同じく、紀元前1年が 0 で、その前が負の数。
 * 0〜9999年の外は、ISO8601 の拡張年（「+010000」「-000001」）で書き、parseDateTime で読み戻せるようにする
 */
function formatWall({ y, mo, d, h, mi, s }: Wall): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const year = y >= 0 && y <= 9999 ? String(y).padStart(4, '0') : `${y < 0 ? '-' : '+'}${String(Math.abs(y)).padStart(6, '0')}`;
  return `${year}-${pad(mo)}-${pad(d)} ${pad(h)}:${pad(mi)}:${pad(s)}`;
}

/**
 * 「2026-10-02 09:00:00」の形。書式のオブジェクトは作るのが重い（ログの一括変換で数万回呼ぶと、
 * 作り直すだけで1秒以上かかる）ため、タイムゾーンごとに使い回す
 */
export function formatInZone(date: Date, zone: Zone): string {
  if (date.getTime() < MIN_DISPLAY_FORMAT_MS || date.getTime() > MAX_DISPLAY_FORMAT_MS) return formatWall(wallOf(date.getTime(), zone));
  let f = displayFormatters.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat('sv-SE', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    displayFormatters.set(zone, f);
  }
  return f.format(date);
}

/** 日本時間の「2026-10-02 09:00:00」の形（末尾に「JST」は付けない。見出しや表の列で JST と示す画面向け） */
export const formatJst = (date: Date): string => formatInZone(date, JST_ZONE);

/** ミリ秒の表記（「.123」）。withMillis でなければ空文字。負の時刻（1970年より前）も 0〜999 で書く */
const millisSuffix = (ms: number, withMillis: boolean): string =>
  withMillis ? `.${String(((ms % 1000) + 1000) % 1000).padStart(3, '0')}` : '';

/**
 * formatJst の日時の後ろに付ける、タイムゾーンの表記。ずれが +09:00 なら「JST」、そうでなければ「+09:18:59」のようなオフセット。
 *
 * @remarks
 * 日時入力（parseDateTime）は「JST」を +09:00 として読むため、1888年より前の日時に「JST」と付けると、貼り戻したときに18分59秒ずれる。
 */
export const jstZoneLabel = (date: Date): string => {
  const offset = offsetMs(date.getTime(), JST_ZONE);
  return offset === JST_OFFSET_MS ? 'JST' : offsetLabel(offset);
};

/** 日本時間の日時部分とゾーン表記。別々の欄に表示するときも、ラベル付き文字列を切り分けずに使う。 */
export const formatJstParts = (date: Date, withMillis = false): { text: string; zone: string } => ({
  text: `${formatJst(date)}${millisSuffix(date.getTime(), withMillis)}`,
  zone: jstZoneLabel(date),
});

/**
 * 日本時間の「2026-10-02 09:00:00 JST」の形（1つの値だけで日本時間と分かるように示す画面向け）。
 * withMillis ならミリ秒も付ける（「09:00:00.123 JST」。showsMillis で決める）。
 * ずれが +09:00 でない時刻（1888年より前）は、「JST」の代わりにオフセット（「+09:18:59」）を付ける（{@link jstZoneLabel}）
 */
export const formatJstLabeled = (date: Date, withMillis = false): string => {
  const { text, zone } = formatJstParts(date, withMillis);
  return `${text} ${zone}`;
};

/**
 * 日時の表示にミリ秒を含めるか。画面・一括変換のどちらもこれで決める。
 *
 * @remarks
 * 1秒未満の端数がある時刻は必ず含め、表示をコピーして日時入力に貼り戻しても端数を失わないようにする。
 * 端数がなくても、入力がミリ秒以上の精度で書かれていた場合（ミリ秒単位のエポック、小数部を書いた秒・日時）は、
 * 入力と同じ精度で「.000」まで表示する（ログの一括変換で桁をそろえるため）。
 *
 * @param subSecondInput 入力がミリ秒以上の精度で書かれていたか
 */
export const showsMillis = (date: Date, subSecondInput = false): boolean => subSecondInput || date.getTime() % 1000 !== 0;

/** 日時の文字列に、秒の小数部が書かれているか（「09:00:00.000」など） */
export const hasWrittenFraction = (input: string): boolean => /:\d{2}\.\d/.test(input);

/** 「2026-10-02 09:00:00 +09:00」の形。withMillis ならミリ秒も付ける（showsMillis で決める） */
export function formatWithOffset(date: Date, zone: Zone, withMillis = false): string {
  const ms = date.getTime();
  return `${formatInZone(date, zone)}${millisSuffix(ms, withMillis)} ${offsetLabel(offsetMs(ms, zone))}`;
}

/** UTCからのずれ（ミリ秒）を「+09:00」の形にする。秒を含むずれは「+09:18:59」のように残す。 */
function offsetLabel(offset: number): string {
  const minutes = formatOffset(Math.floor(Math.abs(offset) / 60000)).slice(1);
  const seconds = Math.floor(Math.abs(offset) / 1000) % 60;
  const suffix = seconds ? `:${String(seconds).padStart(2, '0')}` : '';
  return `${offset < 0 ? '-' : '+'}${minutes}${suffix}`;
}

/** 今からの差を「3時間後」「2日前」の形にする。日数は3桁ごとに区切る（日時入力には貼り戻さない表示のため） */
export function relativeFrom(date: Date, now: number): string {
  const diff = Math.round((date.getTime() - now) / 1000);
  const abs = Math.abs(diff);
  const suffix = diff >= 0 ? '後' : '前';
  if (abs < 60) return abs === 0 ? '現在' : `${abs}秒${suffix}`;
  if (abs < 3600) return `${Math.floor(abs / 60)}分${suffix}`;
  if (abs < 86400) return `${Math.floor(abs / 3600)}時間${suffix}`;
  return `${formatNumber(Math.floor(abs / 86400))}日${suffix}`;
}
