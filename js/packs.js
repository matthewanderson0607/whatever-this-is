import { songs } from './songs.js';
import { state, saveSheet, changed } from './store.js';

/* Danh sách pack lấy từ Google Sheets. state.sheet = { url, packs: [{name, code, total, ids}], sent: {id: pack}, at } */
export const connected = () => !!state.sheet.url;
export const packs = () => state.sheet.packs;
/* "… Chapter 2 Ending" thuộc về "Story Chapter 2: …": hiện chung một pack, Sheets vẫn giữ hai tên. */
export const parentOf = p => { const n = /\bChapter (\d+) Ending$/.exec(p.name)?.[1]; return n ? packs().find(q => new RegExp(`^Story Chapter ${n}\\b(?!.*Ending$)`).test(q.name)) : undefined; };
export const groups = () => packs().filter(p => !parentOf(p)).map(p => [p, ...packs().filter(q => parentOf(q) === p)]);
let where = new Map();
function index() { where = new Map(packs().flatMap(p => p.ids.map(id => [id, p.name]))); state.inSheet = new Set(where.keys()); }
export const label = p => parentOf(p) ? `${parentOf(p).code} · Ending` : p.code ? `${p.code} · ${p.name}` : p.name;
export const packInSheet = id => where.get(id) || '';
export const packOf = m => m.pack || packInSheet(m.id);

function setPacks(list) {
  if (!Array.isArray(list)) throw new Error('Dữ liệu pack không đúng dạng');
  state.sheet.packs = list.filter(p => p && typeof p.name === 'string' && Array.isArray(p.ids)).map(p => ({ name: p.name, code: String(p.code ?? ''), total: +p.total || 0, ids: p.ids.filter(Number.isInteger) }));
  state.sheet.at = Date.now(); index(); saveSheet();
}
export async function loadPacks() {
  index();
  if (connected()) return void pull().catch(e => console.warn('Google Sheets:', e));
  // Bản chép trên máy, dùng khi chưa kết nối. Không có tệp này thì danh sách trống.
  try { const r = await fetch('data/packs.json'); if (r.ok) { setPacks(await r.json()); changed('packs'); } } catch { /* không sao */ }
}

/* Những bài khác với Sheets: thêm, chuyển pack hoặc gỡ bài do chính app đã xếp. */
export function pending() {
  const names = new Set(packs().map(p => p.name)), out = [], sent = state.sheet.sent;
  const want = m => m && ['keep', 'love'].includes(m.s) && names.has(m.pack) ? m.pack : '';
  for (const m of state.marks.values()) { const p = want(m); if (p && where.get(m.id) !== p) out.push({ id: m.id, pack: p, from: sent[m.id] || '' }); }
  for (const k of Object.keys(sent)) { const id = +k; if (!want(state.marks.get(id)) && where.get(id) === sent[k]) out.push({ id, pack: '', from: sent[k] }); }
  return out;
}
/* Số dòng còn trống, đã trừ cả bài đang chờ gửi. */
export function room(except) {
  const n = new Map(packs().map(p => [p.name, p.total - p.ids.length]));
  for (const { id, pack, from } of pending()) {
    if (id !== except && pack) n.set(pack, n.get(pack) - 1);
    if (from && where.get(id) === from) n.set(from, n.get(from) + 1);
  }
  return n;
}

export const validUrl = u => /^https:\/\/script\.google\.com\/(a\/macros\/[\w.-]+|macros)\/s\/[\w-]+\/exec$/.test(u);
async function call(url, items) {
  let r, d;
  try { r = await fetch(url, items ? { method: 'POST', body: JSON.stringify({ items }) } : undefined); } catch { throw new Error('Không gọi được Google Sheets. Kiểm tra mạng và quyền truy cập “Anyone” của mã.'); }
  try { d = await r.json(); } catch { throw new Error('Google không trả dữ liệu. Kiểm tra mục Who has access đã chọn “Anyone” chưa.'); }
  if (!d.ok) throw new Error(d.message || 'Google Sheets báo lỗi');
  return d;
}
export async function pull() { setPacks((await call(state.sheet.url)).packs); changed('packs'); }
export async function connect(url) { const d = await call(url); state.sheet.url = url; setPacks(d.packs); changed('packs'); }
export function disconnect() { state.sheet.url = ''; saveSheet(); changed('packs'); }

let busy = null;
export function push() {
  return busy ||= (async () => {
    const items = pending(); if (!items.length) return { done: 0, failed: [] };
    const d = await call(state.sheet.url, items), by = new Map(items.map(i => [i.id, i])), failed = [];
    for (const r of d.results) {
      const i = by.get(r.id); if (!i) continue;
      if (!r.ok) failed.push(r); else if (i.pack) state.sheet.sent[i.id] = i.pack; else delete state.sheet.sent[i.id];
    }
    setPacks(d.packs); changed('packs');
    return { done: items.length - failed.length, failed };
  })().finally(() => { busy = null; });
}
export const songName = id => songs.get(id)?.title || `Mã ${id}`;
