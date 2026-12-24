import { songs } from './songs.js';
import { state, hooks, patch, savePacks, saveHistory, changed } from './store.js';

/* state.packs = [{name, code, type, parent, slots: [{code, id, title, artist, lv: [E, N, H, X], ver, xver}]}]
   Tên pack là khóa. parent: pack Ending thuộc về chương nào. */
const text = (v, n = 150) => typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, n) : '';
const cc = v => typeof v === 'number' && v >= 0 && v < 100 ? v : '';
const blank = (code, ver = '') => ({ code, id: null, title: '', artist: '', lv: ['', '', '', ''], ver, xver: '' });
export function clean(list) {
  const seen = new Set(), names = new Set(), out = [];
  for (const p of Array.isArray(list) ? list.slice(0, 1000) : []) {
    const name = text(p?.name); if (!name || names.has(name)) continue; names.add(name);
    const slots = (Array.isArray(p.slots) ? p.slots : []).slice(0, 300).map(s => {
      const id = Number.isInteger(s?.id) && s.id > 0 && !seen.has(s.id) ? s.id : null; if (id) seen.add(id);
      return { code: text(s?.code, 20), id, title: id ? text(s.title) : '', artist: id ? text(s.artist) : '', lv: [0, 1, 2, 3].map(i => cc(s?.lv?.[i])), ver: text(s?.ver, 12), xver: text(s?.xver, 12) };
    });
    out.push({ name, code: text(p.code, 20).split('–')[0] || slots[0]?.code || '', type: text(p.type, 40), parent: text(p.parent), slots });
  }
  for (const p of out) {           // dữ liệu cũ: "… Chapter 2 Ending" thuộc về "Story Chapter 2: …"
    const n = !p.parent && /\bChapter (\d+) Ending$/.exec(p.name)?.[1];
    if (n) p.parent = out.find(q => q !== p && new RegExp(`^Story Chapter ${n}\\b(?!.*Ending$)`).test(q.name))?.name || '';
    if (p.parent && !(names.has(p.parent) && p.parent !== p.name && !out.find(q => q.name === p.parent).parent)) p.parent = '';
  }
  return out;
}

export const packs = () => state.packs;
export const find = name => state.packs.find(p => p.name === name);
export const parentOf = p => p.parent ? find(p.parent) : undefined;
export const groups = () => state.packs.filter(p => !p.parent).map(p => [p, ...state.packs.filter(q => q.parent === p.name)]);
export const codeOf = p => { const a = p.slots[0]?.code || p.code, z = p.slots.at(-1)?.code || a; return a === z ? a : `${a}–${z}`; };
export const label = p => p.parent ? `${codeOf(parentOf(p))} · Ending` : [codeOf(p), p.name].filter(Boolean).join(' · ');
export const ids = p => p.slots.filter(s => s.id).map(s => s.id);
export const free = p => p.slots.filter(s => !s.id).length;
export const packInApp = id => state.where.get(id) || '';
export const packOf = m => packInApp(m.id) || m.pack || '';
export const slotName = s => songs.get(s.id)?.title || s.title || `Mã ${s.id}`;
export const songName = id => songs.get(id)?.title || state.packs.flatMap(p => p.slots).find(s => s.id === id)?.title || `Mã ${id}`;

const index = () => { state.where = new Map(state.packs.flatMap(p => ids(p).map(id => [id, p.name]))); };
const save = () => { index(); savePacks(); };
/* Ghi chú pack trong đánh giá luôn theo đúng vị trí thật của bài. */
function follow(before) {
  for (const m of [...state.marks.values()]) { const was = before.get(m.id) || '', now = packInApp(m.id); if (was !== now) patch(m.id, { pack: now }, true); }
}
const song = s => ({ id: s.id, title: s.title, artist: s.artist, lv: s.lv, xver: s.xver });
const empty = () => ({ id: null, title: '', artist: '', lv: ['', '', '', ''], xver: '' });
const has = lv => lv.some(x => x !== '');
function nextCode(p) {
  const last = p.slots.at(-1)?.code || p.code, m = /^(.*?)(\d+)$/.exec(last);
  return p.slots.length > 1 && p.slots[0].code !== last && m ? m[1] + String(+m[2] + 1).padStart(m[2].length, '0') : last;
}
const latest = () => state.packs.flatMap(p => p.slots.map(s => s.ver)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).at(-1) || '1.0';
const grow = p => { p.slots.push(blank(nextCode(p), p.slots.at(-1)?.ver || latest())); return p.slots.at(-1); };
const auto = new WeakSet();      // chỗ tự thêm khi pack đầy, gỡ bài ra thì bỏ luôn
const room = p => { const s = p.slots.find(s => !s.id && !has(s.lv)) || p.slots.find(s => !s.id); if (s) return s; const n = grow(p); auto.add(n); return n; };

/* Đặt bài vào pack khi duyệt hoặc đổi pack ở chi tiết bài. Level đi theo bài. */
function put(id, name) {
  if (packInApp(id) === name || (name && !find(name))) return;
  const old = state.packs.flatMap(p => p.slots).find(s => s.id === id), carry = old && song(old);
  if (old) { Object.assign(old, empty()); const p = find(packInApp(id)); if (auto.has(old) && p.slots.at(-1) === old) p.slots.pop(); }
  if (name) { const s = room(find(name)); Object.assign(s, carry || { id, title: '', artist: '' }, { lv: carry && has(carry.lv) ? carry.lv : s.lv }); }
  save(); changed('packs');
}
hooks.pack = put;
/* Đánh giá có ghi pack mà bài chưa nằm trong đó, ví dụ chọn từ bản trước. */
function adopt() { for (const m of [...state.marks.values()]) if (m.pack && !state.where.has(m.id) && find(m.pack)) put(m.id, m.pack); }
hooks.restore = (list, replace) => {
  const add = clean(list);
  if (add.length) {
    if (replace) state.packs = add;
    else for (const p of add) if (!find(p.name)) { for (const s of p.slots) if (state.where.has(s.id)) Object.assign(s, empty()); state.packs.push(p); }
    state.packs = clean(state.packs); save();
  }
  adopt();
};
export function init() { state.packs = clean(state.packs); index(); adopt(); }

/* ---------- Sửa pack ---------- */
const need = (v, what, n) => { v = text(v, n); if (!v) throw new Error(`${what} đang trống`); return v; };
const pack = name => { const p = find(name); if (!p) throw new Error('Không còn pack này'); return p; };
const slot = r => { const s = pack(r.name).slots[r.i]; if (!s) throw new Error('Không còn chỗ này'); return s; };
const lvs = lv => { if (lv.some(x => x !== '' && cc(x) === '')) throw new Error('CC phải là số, ví dụ 11,5'); return [...lv]; };
const fresh = (id, except) => {
  if (!Number.isInteger(id) || id < 1) throw new Error('Mã bài không hợp lệ');
  if (state.where.has(id) && id !== except) throw new Error(`${songName(id)} đã nằm ở ${packInApp(id)}`);
};
const OPS = {
  slot(e) {
    const s = slot(e); if (e.id !== null) fresh(e.id, s.id); const lv = lvs(e.lv), code = need(e.code, 'Mã', 20);
    if (e.id !== s.id) Object.assign(s, empty());
    Object.assign(s, { id: e.id, code, lv, ver: text(e.ver, 12), xver: text(e.xver, 12) }); if (e.title != null && s.id) { s.title = text(e.title); s.artist = text(e.artist); }
  },
  move(e) { const s = slot(e), to = room(pack(e.to)), x = song(s), keep = song(to); Object.assign(to, x, { lv: has(x.lv) ? x.lv : keep.lv }); Object.assign(s, empty()); },
  swap(e) { const a = slot(e.a), b = slot(e.b), x = song(a); Object.assign(a, song(b)); Object.assign(b, x); },
  cc(e) { const l = e.rows.map(r => [slot(r), lvs(r.lv)]); for (const [s, lv] of l) s.lv = lv; },
  addSongs(e) {
    const p = pack(e.name); e.items.forEach(x => { fresh(x.id); if (x.lv) lvs(x.lv); if (x.id >= 10000 || !songs.has(x.id)) need(x.title, 'Tên bài'); });
    for (const x of e.items) { const s = room(p); Object.assign(s, { id: x.id, title: text(x.title), artist: text(x.artist), lv: x.lv && has(x.lv) ? [...x.lv] : s.lv }); }
  },
  addSlot(e) { grow(pack(e.name)); },
  delSlot(e) { const p = pack(e.name); slot(e); p.slots.splice(e.i, 1); if (p.parent && !p.slots.length) state.packs = state.packs.filter(q => q !== p); },
  addPack(e) {
    const name = need(e.name, 'Tên pack'), n = Number(e.count), code = need(e.code, 'Mã', 20), type = need(e.type, 'Thư mục', 40);
    if (find(name)) throw new Error('Đã có pack tên này'); if (!Number.isInteger(n) || n < 0 || n > 99) throw new Error('Số bài phải từ 0 đến 99');
    state.packs.push({ name, code, type, parent: '', slots: Array.from({ length: n }, () => blank(code, text(e.ver, 12) || latest())) });
  },
  addEnding(e) {
    const p = pack(e.name), name = `${p.name} Ending`; if (find(name)) throw new Error('Đã có pack tên này');
    state.packs.splice(state.packs.indexOf(p) + 1, 0, { name, code: 'END', type: 'End', parent: p.name, slots: [blank('END', p.slots.at(-1)?.ver || latest())] });
  },
  rename(e) {
    const p = pack(e.name), to = need(e.to, 'Tên pack'), type = need(e.type, 'Thư mục', 40); if (to !== p.name && find(to)) throw new Error('Đã có pack tên này');
    for (const q of state.packs) if (q.parent === p.name) q.parent = to;
    for (const h of state.history) if (h.tags?.pack === p.name) h.tags.pack = to;
    p.name = to; p.type = type; saveHistory();
  },
  renameType(e) { const to = need(e.to, 'Tên thư mục', 40); if (state.packs.some(p => !p.parent && p.type === to)) throw new Error('Đã có thư mục tên này'); for (const p of state.packs) if (!p.parent && p.type === e.type) p.type = to; },
  delPack(e) { pack(e.name); state.packs = state.packs.filter(p => p.name !== e.name && p.parent !== e.name); },
  clear() { state.packs = []; },
  /* Pack trùng tên lấy theo tệp (kèm Ending), pack khác giữ nguyên. Bài trong tệp được rút khỏi pack khác. */
  merge(e) {
    const l = clean(e.list), left = new Map(l.filter(p => !p.parent).map(p => [p.name, [p, ...l.filter(q => q.parent === p.name)]])), moved = new Set(l.flatMap(ids)), out = [];
    if (!l.length) throw new Error('Không có pack nào để nhập');
    for (const g of groups()) {
      const now = left.get(g[0].name); if (now) { out.push(...now); left.delete(g[0].name); continue; }
      for (const s of g.flatMap(p => p.slots)) if (moved.has(s.id)) Object.assign(s, empty());
      out.push(...g);
    }
    state.packs = clean([...out, ...[...left.values()].flat()]);
  },
  replace(e) { const l = clean(e.list); if (!l.length) throw new Error('Không có pack nào để nhập'); state.packs = l; }
};
/* Trả về hàm hoàn tác. Lỗi giữa chừng thì giữ nguyên như cũ. */
export function edit(e) {
  const old = structuredClone(state.packs), before = state.where;
  const set = list => { const w = state.where; state.packs = list; save(); follow(w); changed('packs'); changed('marks'); };
  try { OPS[e.op](e); } catch (err) { state.packs = old; throw err; }
  index(); savePacks(); follow(before); changed('packs'); changed('marks');
  return () => set(old);
}

/* ---------- Chuyển pack sang máy khác bằng link. Phần sau dấu # không được gửi lên máy chủ. ---------- */
const pipe = (data, kind) => new Response(new Blob([data]).stream().pipeThrough(kind)).arrayBuffer().then(b => new Uint8Array(b));
export async function toLink() {
  const list = state.packs.map(p => [p.name, p.code, p.type, p.parent, p.slots.map(s => [s.code, s.id, s.title, s.artist, s.lv, s.ver, s.xver])]);
  const b = await pipe(JSON.stringify(list), new CompressionStream('deflate'));
  let s = ''; for (const x of b) s += String.fromCharCode(x);
  return `${location.origin}${location.pathname}#pack=${btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}
export async function fromLink(code) {
  const b = Uint8Array.from(atob(code.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const list = JSON.parse(new TextDecoder().decode(await pipe(b, new DecompressionStream('deflate'))));
  return clean(list.map(([name, code, type, parent, slots]) => ({ name, code, type, parent, slots: slots.map(([code, id, title, artist, lv, ver, xver]) => ({ code, id, title, artist, lv, ver, xver })) })));
}
