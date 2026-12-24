// 日付はすべて端末の現地時間の 'YYYY-MM-DD'。UTC に直す関数は使わない(1日ずれるため)。
const p2 = (n) => String(n).padStart(2, '0');

export function toYmd(d) {
  return `${String(d.getFullYear()).padStart(4, '0')}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
}
export function today() {
  return toYmd(new Date());
}
function split(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) throw new Error('BAD_DATE');
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}
export function fromYmd(s) {
  const [y, m, d] = split(s);
  return new Date(y, m - 1, d, 12);
}
/** a − b の日数 */
export function diffDays(a, b) {
  const [y1, m1, d1] = split(a);
  const [y2, m2, d2] = split(b);
  return Math.round((Date.UTC(y1, m1 - 1, d1) - Date.UTC(y2, m2 - 1, d2)) / 86400000);
}
export function fmtJa(s) {
  const [y, m, d] = split(s);
  return `${y}年${m}月${d}日`;
}
export function stamp() {
  return today().replaceAll('-', '');
}
/** 実在する日付の 'YYYY-MM-DD' か */
export function isYmd(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && toYmd(fromYmd(s)) === s;
}
