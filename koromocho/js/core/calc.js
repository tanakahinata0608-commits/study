// 純粋な計算だけ。
import { diffDays } from './dates.js';

export function costPerWear(price, wears) {
  if (price == null || !(wears >= 1)) return null;
  return Math.round(price / wears);
}

export function defaultFilter() {
  return {
    tagIds: [], brandIds: [], seasons: [], colors: [], patterns: [], materials: [], sizes: [],
    ratingMin: 0, text: '', notWornDays: null,
  };
}

const norm = (s) => String(s ?? '').normalize('NFKC').toLowerCase().trim();

export function isFiltered(f) {
  const x = { ...defaultFilter(), ...f };
  return Object.values(x).some((v) => Array.isArray(v) && v.length > 0)
    || x.ratingMin > 0 || norm(x.text) !== '' || x.notWornDays != null;
}

const anyOf = (want, have) => want.length === 0 || have.some((v) => want.includes(v));
const oneOf = (want, have) => want.length === 0 || want.includes(have);

export function filterItems(items, filter, today) {
  const f = { ...defaultFilter(), ...filter };
  const text = norm(f.text);
  return items.filter((it) =>
    anyOf(f.tagIds, it.tagIds) && anyOf(f.seasons, it.seasons) && anyOf(f.colors, it.colors)
    && oneOf(f.brandIds, it.brandId) && oneOf(f.patterns, it.pattern)
    && oneOf(f.materials, it.material) && oneOf(f.sizes, it.size)
    && it.rating >= f.ratingMin
    && (text === '' || norm(it.memo).includes(text))
    && wornOk(it, f.notWornDays, today));
}
function wornOk(it, days, today) {
  if (days == null) return true;
  if (days === 'never') return it.lastWornOn == null;
  return it.lastWornOn != null && diffDays(today, it.lastWornOn) >= days;
}

/** 通常順(手で並べた順) */
export function compareManual(a, b) {
  return a.sortIndex - b.sortIndex || b.createdAt - a.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

const cpw = (i) => costPerWear(i.price, i.wears);
const SORTS = {
  new: [(i) => i.createdAt, -1], old: [(i) => i.createdAt, 1],
  wearsDesc: [(i) => i.wears, -1], wearsAsc: [(i) => i.wears, 1],
  lastWornDesc: [(i) => i.lastWornOn, -1], lastWornAsc: [(i) => i.lastWornOn, 1],
  cpwAsc: [cpw, 1], cpwDesc: [cpw, -1],
  priceDesc: [(i) => i.price, -1], priceAsc: [(i) => i.price, 1],
};
export function sortItems(items, key) {
  const s = SORTS[key];
  if (!s) return [...items].sort(compareManual);
  const [val, dir] = s;
  return items.map((it) => [val(it), it]).sort(([a, x], [b, y]) => {
    if (a == null || b == null) return (a == null) - (b == null) || compareManual(x, y);
    return a < b ? -dir : a > b ? dir : compareManual(x, y);
  }).map((e) => e[1]);
}

export function filterCoords(coords, { tagIds = [], seasons = [], weathers = [] } = {}) {
  return coords.filter((c) =>
    anyOf(tagIds, c.tagIds) && anyOf(seasons, c.seasons) && anyOf(weathers, c.weathers));
}
