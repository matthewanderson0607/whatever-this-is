import { songs, byOldId, emptyFilter, applyFix, cleanFix } from './songs.js';

export const STATUS = {
  love: { name: 'Yêu thích', icon: 'favorite' }, keep: { name: 'Duyệt', icon: 'check' },
  later: { name: 'Để sau', icon: 'schedule' }, reject: { name: 'Không duyệt', icon: 'close' }
};
export const MOODS = {
  vui: 'Vui tươi', soi: 'Sôi động', cute: 'Dễ thương', hung: 'Hùng tráng', drama: 'Dramatic',
  du: 'Dữ dội', loan: 'Hỗn loạn', toi: 'U tối', bian: 'Bí ẩn', buon: 'Buồn bã',
  nho: 'Hoài niệm', yeu: 'Lãng mạn', duong: 'Du dương', mo: 'Mơ mộng', chill: 'Thư giãn'
};
export const moodText = m => (m.moods || []).map(k => MOODS[k]).filter(Boolean).join(', ');
export const DEFAULTS = {
  theme: 'auto', color: 'dynamic', length: 30, startPreview: 35, startFull: 0, onEnd: 'stop',
  autoNext: true, skipBroken: true, haptics: true
};
export const state = {
  marks: new Map(),      // id → {id, s, at, diff, moods, note, pack, level}
  broken: new Map(),     // id → {code, at}
  used: new Set(),       // mã bài đã có trong game
  packs: [],             // xem packs.js
  fixes: new Map(),      // mã bài → thông tin tự sửa {title, artist, genre, bpmMin, bpmMax}
  placed: new Set(),     // bài vừa được duyệt do thêm vào pack, để màn hình Nghe bỏ qua
  where: new Map(),      // mã bài → tên pack đang chứa
  settings: { ...DEFAULTS },
  deck: { source: 'new', filter: emptyFilter(), current: null, upcoming: [] },
  history: []            // thao tác để hoàn tác
};

export const hooks = { pack: null, restore: null };   // packs.js gắn vào, tránh vòng import
const listeners = new Set();
export const onChange = fn => listeners.add(fn);
export const changed = what => listeners.forEach(fn => fn(what));

let db = null;
export let saveError = null;
const wrap = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
function fail(e) { console.error('Lưu trữ:', e); if (!saveError) { saveError = e; changed('saveError'); } }

function open() {
  return new Promise((ok, no) => {
    const r = indexedDB.open('tham-nhac-bms', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('marks', { keyPath: 'id' }); r.result.createObjectStore('kv'); };
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
    r.onblocked = () => no(new Error('IndexedDB đang bị khóa'));
  });
}
export async function loadStore() {
  try {
    db = await open();
    db.onversionchange = () => db.close();
    const tx = db.transaction(['marks', 'kv']), kv = tx.objectStore('kv');
    const [marks, settings, deck, broken, used, history, migrated, packs, sheet, fixes] = await Promise.all([
      wrap(tx.objectStore('marks').getAll()), ...['settings', 'deck', 'broken', 'used', 'history', 'migrated', 'packs', 'sheet', 'fixes'].map(k => wrap(kv.get(k)))]);
    for (const m of marks) if (songs.has(m.id)) state.marks.set(m.id, m);
    putFixes(fixes);
    Object.assign(state.settings, settings); state.packs = packs || (sheet?.packs || []).filter(p => p.slots?.length);
    if (sheet) { put('packs', state.packs); drop('sheet'); }      // bản trước nối Google Sheets, giờ bỏ
    if (deck) Object.assign(state.deck, deck, { filter: { ...emptyFilter(), ...deck.filter } });
    state.broken = new Map(broken || []); state.used = new Set(used || []); state.history = history || [];
    if (!migrated) {               // bản cũ mở cùng địa chỉ thì tự chuyển dữ liệu
      let old; try { old = JSON.parse(localStorage.getItem('bof-fr01-v1')); } catch { /* không có */ }
      if (old && Object.keys(old).length) mergeMarks(convertOld(old, Date.now()));
      put('migrated', true);
    }
  } catch (e) { fail(e); }
}
function put(key, value) {
  if (!db) return;
  try { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(value, key); tx.onerror = tx.onabort = () => fail(tx.error); } catch (e) { fail(e); }
}
export const saveSettings = () => put('settings', { ...state.settings });
export const saveDeck = () => put('deck', structuredClone(state.deck));
export const saveBroken = () => put('broken', [...state.broken]);
export const saveUsed = () => put('used', [...state.used]);
function drop(key) { try { db.transaction('kv', 'readwrite').objectStore('kv').delete(key); } catch (e) { fail(e); } }
export const savePacks = () => put('packs', structuredClone(state.packs));
const saveFixes = () => put('fixes', [...state.fixes]);
function putFixes(list) {
  for (const e of Array.isArray(list) ? list : []) { const fix = Array.isArray(e) && cleanFix(e[0], e[1]); if (fix) { state.fixes.set(e[0], fix); applyFix(e[0], fix); } }
}
export function setFix(id, raw) {
  const fix = cleanFix(id, raw); fix ? state.fixes.set(id, fix) : state.fixes.delete(id);
  applyFix(id, fix); saveFixes(); changed('all');
}
export const saveHistory = () => put('history', state.history);

let persistAsked = false;
function saveMarks(ids) {
  if (!db) return;
  try {
    const tx = db.transaction('marks', 'readwrite'), os = tx.objectStore('marks');
    for (const id of ids) { const m = state.marks.get(id); m ? os.put(m) : os.delete(id); }
    tx.onerror = tx.onabort = () => fail(tx.error);
  } catch (e) { fail(e); }
  if (!persistAsked) { persistAsked = true; navigator.storage?.persist?.().catch(() => {}); }
}

export const mark = id => state.marks.get(id) || { id };
export const statusOf = id => state.marks.get(id)?.s || '';
export const isRated = id => ['love', 'keep', 'reject'].includes(statusOf(id));
export function patch(id, values, silent) {
  const m = { ...mark(id), ...values, id };
  for (const k of Object.keys(m)) if (m[k] === '' || m[k] == null || m[k].length === 0) delete m[k];
  if (!m.s) delete m.at;
  if (m.s || m.note || m.pack || m.level || m.diff || m.moods) state.marks.set(id, m); else state.marks.delete(id);
  saveMarks([id]);
  if ('pack' in values) hooks.pack?.(id, values.pack || '');
  if (!silent) changed('marks');
}
/* deck: true nếu đánh giá trong lúc nghe, để hoàn tác sẽ quay lại bài đó. */
export function rate(id, s, deck = false, tags) {
  const prev = mark(id);
  state.history.push({ id, s: prev.s || '', at: prev.at || 0, deck, ...(tags && { tags: { diff: prev.diff ?? null, moods: prev.moods ?? null, pack: state.where.get(id) || prev.pack || null } }) });
  if (state.history.length > 100) state.history.shift();
  saveHistory();
  patch(id, { s, at: s ? Date.now() : null, ...tags });
}
export function undo() {
  const h = state.history.pop();
  if (!h) return null;
  h.undone = statusOf(h.id);
  saveHistory(); patch(h.id, { s: h.s, at: h.s ? h.at || Date.now() : null, ...h.tags });
  return h;
}

/* ---------- Bộ bài ---------- */
export function pool(source = state.deck.source, test) {
  const out = [];
  for (const s of songs.values()) {
    if (!s.yt || state.broken.has(s.id) || state.used.has(s.id) || state.where.has(s.id)) continue;
    const st = statusOf(s.id);
    if (source === 'later' ? st !== 'later' : st) continue;
    if (test && !test(s)) continue;
    out.push(s.id);
  }
  return out;
}
let ownFilter;      // thay bằng matcher ở deck.js để tránh vòng import
export const setDeckFilter = fn => { ownFilter = fn; };
export const deckPool = () => pool(state.deck.source, state.deck.source === 'later' ? null : ownFilter(state.deck.filter));
export function peek() {
  const d = state.deck, ids = deckPool(), ok = new Set(ids);
  ok.delete(d.current);
  while (d.upcoming.length && !ok.has(d.upcoming[0])) d.upcoming.shift();
  if (!d.upcoming.length && ok.size) {
    const list = [...ok];
    d.upcoming.push(d.source === 'later' ? list.sort((a, b) => (mark(a).at || 0) - (mark(b).at || 0))[0] : list[Math.floor(Math.random() * list.length)]);
  }
  return d.upcoming[0] ?? null;
}
export function advance() {
  const d = state.deck, next = peek();
  if (next != null) d.upcoming.shift();
  d.current = next; saveDeck(); return next;
}
export function jumpTo(id) {
  const d = state.deck;
  if (d.current != null && d.current !== id && !isRated(d.current)) d.upcoming.unshift(d.current);
  d.upcoming = d.upcoming.filter(x => x !== id).slice(0, 20);
  d.current = id; saveDeck();
}

/* ---------- Sao lưu ---------- */
export const backup = () => JSON.stringify({
  app: 'tham-nhac-bms', version: 1, exportedAt: new Date().toISOString(),
  marks: [...state.marks.values()], packs: state.packs, fixes: [...state.fixes], used: [...state.used], broken: [...state.broken], settings: state.settings
}, null, 1);

function convertOld(marks, at) {
  const map = { 'Giữ': 'keep', 'Cân nhắc': 'later', 'Bỏ': 'reject' }, out = [];
  for (const [k, m] of Object.entries(marks || {})) {
    const id = byOldId.get(+k);
    if (id && m && typeof m === 'object') out.push({ id, s: map[m.flag], at, note: m.note, pack: m.pack, level: m.level });
  }
  return out;
}
function clean(m) {
  if (!m || typeof m !== 'object' || !songs.has(m.id)) return null;
  const o = { id: m.id }, str = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
  if (Object.hasOwn(STATUS, m.s ?? '')) { o.s = m.s; o.at = Number.isFinite(m.at) ? m.at : Date.now(); }
  if (str(m.note, 5000).trim()) o.note = str(m.note, 5000);
  if (str(m.pack, 150).trim()) o.pack = str(m.pack, 150);
  if (str(m.level, 20).trim()) o.level = str(m.level, 20);
  if ([1, 2, 3, 4, 5].includes(m.diff)) o.diff = m.diff;
  const moods = Array.isArray(m.moods) ? Object.keys(MOODS).filter(k => m.moods.includes(k)) : [];
  if (moods.length) o.moods = moods;
  return o.s || o.note || o.pack || o.level || o.diff || o.moods ? o : null;
}
/* Trùng bài: đánh giá mới hơn thắng, ghi chú có sẵn không bị xóa. */
function mergeMarks(list) {
  const ids = [];
  for (const raw of list) {
    const m = clean(raw); if (!m) continue;
    const cur = state.marks.get(m.id);
    const next = !cur ? m : (m.at || 0) >= (cur.at || 0) ? { ...cur, ...m } : { ...m, ...cur };
    state.marks.set(m.id, next); ids.push(m.id);
  }
  saveMarks(ids); return ids.length;
}
/* Dùng khi nhập CSV: chỉ điền phần còn thiếu, đánh giá đang có trên máy được giữ. Trả về hàm hoàn tác. */
export function fillMarks(list) {
  const old = new Map();
  for (const raw of list) {
    const m = clean(raw); if (!m) continue; const cur = state.marks.get(m.id); old.set(m.id, cur);
    state.marks.set(m.id, { ...m, ...cur });
  }
  saveMarks([...old.keys()]); if (list.some(m => m.pack)) hooks.restore?.(); changed('all');
  return () => { for (const [id, m] of old) m ? state.marks.set(id, m) : state.marks.delete(id); saveMarks([...old.keys()]); changed('all'); };
}
export function readBackup(text, fileTime) {
  let d; try { d = JSON.parse(text); } catch { throw new Error('Tệp không phải JSON hợp lệ.'); }
  if (d?.version === 'bof-fr01-v1' && d.marks) return { old: true, marks: convertOld(d.marks, fileTime) };
  if (d?.app === 'tham-nhac-bms' && Array.isArray(d.marks)) {
    if (d.version > 1) throw new Error('Bản sao lưu được tạo từ phiên bản mới hơn.');
    return d;
  }
  throw new Error('Đây không phải bản sao lưu của Thẩm nhạc BMS.');
}
export function restore(data, replace) {
  if (replace) wipeMarks();
  const n = mergeMarks(data.marks);
  for (const id of Array.isArray(data.used) ? data.used : []) if (Number.isInteger(id)) state.used.add(id);
  for (const e of Array.isArray(data.broken) ? data.broken : []) if (Array.isArray(e) && songs.has(e[0]) && Number.isInteger(e[1]?.code)) state.broken.set(e[0], { code: e[1].code, at: +e[1].at || 0 });
  if (data.settings && typeof data.settings === 'object')
    for (const k of Object.keys(DEFAULTS)) if (typeof data.settings[k] === typeof DEFAULTS[k]) state.settings[k] = data.settings[k];
  if (Array.isArray(data.fixes)) {      // khi gộp, thông tin đã sửa trên máy được giữ
    if (replace) { for (const id of state.fixes.keys()) applyFix(id, null); state.fixes.clear(); }
    putFixes(data.fixes.filter(e => !state.fixes.has(e?.[0]))); saveFixes();
  }
  state.history = []; hooks.restore?.(data.packs, replace);
  saveUsed(); saveBroken(); saveSettings(); saveHistory(); changed('all'); return n;
}
function wipeMarks() { const ids = [...state.marks.keys()]; state.marks.clear(); saveMarks(ids); }
export function resetAll() {
  wipeMarks(); state.history = []; state.broken.clear(); state.deck.upcoming = [];
  saveHistory(); saveBroken(); saveDeck(); changed('all');
}
