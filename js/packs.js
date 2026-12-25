import { songs } from './songs.js';
import { state, hooks, patch, statusOf, savePacks, saveHistory, changed } from './store.js';

/* state.packs = [{name, code, type, parent, ver, slots: [{code, id, title, artist, lv: [E, N, H, X], ver, xver}]}]
   slots chỉ gồm bài có thật, dài ngắn tùy ý. code và ver của pack dùng cho bài đầu tiên. Tên pack là khóa. parent: pack Ending thuộc về chương nào. */
const text = (v, n = 150) => typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, n) : '';
const cc = v => typeof v === 'number' && v >= 0 && v < 100 ? v : '';
export function clean(list) {
  const seen = new Set(), names = new Set(), out = [];
  for (const p of Array.isArray(list) ? list.slice(0, 1000) : []) {
    const name = text(p?.name); if (!name || names.has(name)) continue; names.add(name);
    const slots = (Array.isArray(p.slots) ? p.slots : []).slice(0, 300).map(s => {
      const id = Number.isInteger(s?.id) && s.id > 0 && !seen.has(s.id) ? s.id : null; if (id) seen.add(id);
      return { code: text(s?.code, 20), id, title: id ? text(s.title) : '', artist: id ? text(s.artist) : '', lv: [0, 1, 2, 3].map(i => cc(s?.lv?.[i])), ver: text(s?.ver, 12), xver: text(s?.xver, 12) };
    });
    out.push({ name, code: text(p.code, 20).split('–')[0] || slots[0]?.code || '', type: text(p.type, 40), parent: text(p.parent), ver: text(p.ver, 12) || slots.find(s => s.ver)?.ver || '', slots: slots.filter(s => s.id) });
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
/* Có pack nghĩa là đã duyệt. Trả về trạng thái cũ để hoàn tác. */
const approved = id => !songs.has(id) || ['love', 'keep'].includes(statusOf(id));
function approve(before, at) {
  const old = [];
  for (const id of state.where.keys()) if (!before.has(id) && !approved(id)) {
    const m = state.marks.get(id); old.push([id, { s: m?.s || '', at: m?.at || null }]);
    patch(id, { s: 'keep', at, pack: packInApp(id) }, true); state.placed.add(id);
  }
  return old;
}
/* Lúc mở app và sau khi khôi phục: bài trong pack mà chưa chấm hoặc để sau thì tính là đã duyệt. */
function sweep() { for (const id of state.where.keys()) if (songs.has(id) && ['', 'later'].includes(statusOf(id))) patch(id, { s: 'keep', at: null, pack: packInApp(id) }, true); }
const song = s => ({ id: s.id, title: s.title, artist: s.artist, lv: s.lv, ver: s.ver, xver: s.xver });      // mã thuộc về vị trí, phần còn lại theo bài
function nextCode(p) {
  if (!p.slots.length) return p.code;
  const last = p.slots.at(-1).code, m = /^(.*?)(\d+)$/.exec(last);
  return p.slots.length > 1 && p.slots[0].code !== last && m ? m[1] + String(+m[2] + 1).padStart(m[2].length, '0') : last;
}
const latest = () => state.packs.flatMap(p => [p.ver, ...p.slots.map(s => s.ver)]).filter(Boolean).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).at(-1) || '1.0';
const add = (p, x) => { const s = { ...draft(p), ...x }; p.slots.push(s); return s; };
export const draft = p => ({ id: null, code: nextCode(p), title: '', artist: '', lv: ['', '', '', ''], ver: p.slots.at(-1)?.ver || p.ver || latest(), xver: '' });
/* Gỡ bài giữa pack: các bài sau dồn lên, mã vẫn liền mạch. */
function remove(p, i) {
  const codes = p.slots.map(s => s.code), [s] = p.slots.splice(i, 1); p.slots.forEach((x, k) => { x.code = codes[k]; });
  if (!p.slots.length) { p.code = codes[0]; p.ver = s.ver || p.ver; }
  return song(s);
}

/* Đặt bài vào pack khi duyệt hoặc đổi pack ở chi tiết bài. Level đi theo bài. */
function put(id, name) {
  if (packInApp(id) === name || (name && !find(name))) return;
  const from = find(packInApp(id)), carry = from && remove(from, from.slots.findIndex(s => s.id === id));
  if (name) add(find(name), carry || { id });
  save(); if (name && !approved(id)) patch(id, { s: 'keep', at: Date.now() }, true); changed('packs');
}
hooks.pack = put;
/* Đánh giá có ghi pack mà bài chưa nằm trong đó, ví dụ chọn từ bản trước. */
function adopt() { for (const m of [...state.marks.values()]) if (m.pack && !state.where.has(m.id) && find(m.pack)) put(m.id, m.pack); }
hooks.restore = (list, replace) => {
  const add = clean(list);
  if (add.length) {
    if (replace) state.packs = add;
    else for (const p of add) if (!find(p.name)) { p.slots = p.slots.filter(s => !state.where.has(s.id)); state.packs.push(p); }
    state.packs = clean(state.packs); save();
  }
  adopt(); sweep();
};
export function init() { state.packs = clean(state.packs); index(); adopt(); sweep(); }

/* ---------- Sửa pack ---------- */
const need = (v, what, n) => { v = text(v, n); if (!v) throw new Error(`${what} đang trống`); return v; };
const pack = name => { const p = find(name); if (!p) throw new Error('Không còn pack này'); return p; };
const slot = r => { const s = pack(r.name).slots[r.i]; if (!s) throw new Error('Bài này không còn trong pack'); return s; };
const lvs = lv => { if (lv.some(x => x !== '' && cc(x) === '')) throw new Error('CC phải là số, ví dụ 11,5'); return [...lv]; };
const fresh = (id, except) => {
  if (!Number.isInteger(id) || id < 1) throw new Error('Mã bài không hợp lệ');
  if (state.where.has(id) && id !== except) throw new Error(`${songName(id)} đã nằm ở ${packInApp(id)}`);
};
const OPS = {
  /* i bằng số bài đang có: thêm bài mới vào cuối. */
  slot(e) {
    const p = pack(e.name), old = p.slots[e.i]; if (!old && e.i !== p.slots.length) slot(e);
    fresh(e.id, old?.id); const lv = lvs(e.lv), code = need(e.code, 'Mã', 20), s = old || add(p, {});
    if (e.id !== s.id) { s.title = ''; s.artist = ''; }
    Object.assign(s, { id: e.id, code, lv, ver: text(e.ver, 12), xver: text(e.xver, 12) }); if (e.title != null) { s.title = text(e.title); s.artist = text(e.artist); }
  },
  move(e) { slot(e); const to = pack(e.to); add(to, remove(pack(e.name), e.i)); },
  swap(e) { const a = slot(e.a), b = slot(e.b), x = song(a); Object.assign(a, song(b)); Object.assign(b, x); },
  cc(e) { const l = e.rows.map(r => [slot(r), lvs(r.lv)]); for (const [s, lv] of l) s.lv = lv; },
  addSongs(e) {
    const p = pack(e.name); e.items.forEach(x => { fresh(x.id); if (x.lv) lvs(x.lv); if (x.id >= 10000 || !songs.has(x.id)) need(x.title, 'Tên bài'); });
    for (const x of e.items) add(p, { id: x.id, title: text(x.title), artist: text(x.artist), ...(x.lv && { lv: [...x.lv] }) });
  },
  delSlot(e) { const p = pack(e.name); slot(e); remove(p, e.i); if (p.parent && !p.slots.length) state.packs = state.packs.filter(q => q !== p); },
  addPack(e) {
    const name = need(e.name, 'Tên pack'), code = need(e.code, 'Mã', 20), type = need(e.type, 'Thư mục', 40);
    if (find(name)) throw new Error('Đã có pack tên này');
    state.packs.push({ name, code, type, parent: '', ver: text(e.ver, 12) || latest(), slots: [] });
  },
  addEnding(e) {
    const p = pack(e.name), name = `${p.name} Ending`; if (find(name)) throw new Error('Đã có pack tên này');
    state.packs.splice(state.packs.indexOf(p) + 1, 0, { name, code: 'END', type: 'End', parent: p.name, ver: p.slots.at(-1)?.ver || p.ver || latest(), slots: [] });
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
      for (const p of g) p.slots = p.slots.filter(s => !moved.has(s.id));
      out.push(...g);
    }
    state.packs = clean([...out, ...[...left.values()].flat()]);
  },
  replace(e) { const l = clean(e.list); if (!l.length) throw new Error('Không có pack nào để nhập'); state.packs = l; }
};
/* Trả về hàm hoàn tác. Lỗi giữa chừng thì giữ nguyên như cũ. */
export function edit(e) {
  const old = structuredClone(state.packs), before = state.where;
  let was = [];
  const set = list => { const w = state.where; state.packs = list; save(); follow(w); for (const [id, m] of was) { patch(id, m, true); state.placed.delete(id); } changed('packs'); changed('marks'); };
  try { OPS[e.op](e); } catch (err) { state.packs = old; throw err; }
  index(); savePacks(); follow(before); was = approve(before, ['replace', 'merge'].includes(e.op) ? null : Date.now()); changed('packs'); changed('marks');
  return () => set(old);
}

/* ---------- Chuyển pack sang máy khác bằng link. Phần sau dấu # không được gửi lên máy chủ. ---------- */
const pipe = (data, kind) => new Response(new Blob([data]).stream().pipeThrough(kind)).arrayBuffer().then(b => new Uint8Array(b));
export async function toLink() {
  const list = state.packs.map(p => [p.name, p.code, p.type, p.parent, p.slots.map(s => [s.code, s.id, s.title, s.artist, s.lv, s.ver, s.xver]), p.ver]);
  const b = await pipe(JSON.stringify(list), new CompressionStream('deflate'));
  let s = ''; for (const x of b) s += String.fromCharCode(x);
  return `${location.origin}${location.pathname}#pack=${btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}
export async function fromLink(code) {
  const b = Uint8Array.from(atob(code.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const list = JSON.parse(new TextDecoder().decode(await pipe(b, new DecompressionStream('deflate'))));
  return clean(list.map(([name, code, type, parent, slots, ver]) => ({ name, code, type, parent, ver, slots: slots.map(([code, id, title, artist, lv, ver, xver]) => ({ code, id, title, artist, lv, ver, xver })) })));
}
