import { songs } from './songs.js';
import { STATUS, MOODS } from './store.js';

/* Dấu ' chặn bảng tính hiểu nhầm tên bài như "-45" hay "=…" thành số hoặc công thức. */
export const safe = v => typeof v === 'number' ? String(v) : String(v ?? '').replace(/^(\s*[=+@-])/, "'$1");
export const csvText = (head, rows) => '﻿' + [head, ...rows].map(r => r.map(v => `"${safe(v).replaceAll('"', '""')}"`).join(',')).join('\r\n');
/* Mỗi dòng là một chỗ trong pack, kể cả chỗ trống, đủ để dựng lại toàn bộ. */
export const PACK_HEAD = ['Thư mục', 'Pack', 'Phần', 'Thứ tự', 'Mã', 'Mã BMS', 'Tên bài', 'Nghệ sĩ', 'CC Easy', 'CC Normal', 'CC Hard', 'CC Expert', 'Level Hard', 'Level Expert', 'Update', 'Update có Expert', 'Đánh giá', 'Số sao', 'Mood', 'Ghi chú', 'Ngày đánh giá', 'Link YouTube'];

/* Bảng tính hay đổi dấu phân cách khi lưu lại, nên đoán theo dòng tiêu đề. */
function table(text) {
  text = text.replace(/^﻿/, '').replace(/^sep=.\r?\n/i, '');
  const first = text.split(/\r?\n/, 1)[0].replace(/"[^"]*"/g, ''), sep = [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows = []; let row = [''], quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c !== '"') row[row.length - 1] += c; else if (text[i + 1] === '"') { row[row.length - 1] += '"'; i++; } else quoted = false; }
    else if (c === '"' && row.at(-1) === '') quoted = true;
    else if (c === sep) row.push('');
    else if (c === '\n') { rows.push(row); row = ['']; }
    else if (c !== '\r') row[row.length - 1] += c;
  }
  rows.push(row); return rows;
}
const key = s => s.normalize('NFC').trim().toLowerCase();
const statusKey = t => Object.keys(STATUS).find(k => key(STATUS[k].name) === key(t));
function markOf(id, get, stars, moods, fileTime) {
  const diff = Number(get(stars)) || null, names = get(moods).split(',').map(key), day = /^\d{4}-\d{2}-\d{2}$/.test(get('Ngày đánh giá')) && new Date(`${get('Ngày đánh giá')}T00:00`).getTime();
  return { id, s: statusKey(get('Đánh giá')) || (diff ? 'keep' : undefined), at: day || fileTime, diff, moods: Object.keys(MOODS).filter(k => names.includes(key(MOODS[k]))), note: get('Ghi chú') };
}

/* Trả về {kind: 'packs', list, marks, warn} hoặc {kind: 'songs', marks, warn}. warn: những ô bị bỏ qua. */
export function readCSV(text, fileTime = Date.now()) {
  if (text.includes('�') || text.includes('\0')) throw new Error('Tệp sai bảng mã. Trong Excel, hãy lưu kiểu CSV UTF-8.');
  const [head, ...rows] = table(text), at = new Map(head.map((h, i) => [key(h), i])), has = h => at.has(key(h)), warn = [], marks = [];
  const reader = r => h => (r[at.get(key(h))] ?? '').trim().replace(/^'(?=\s*[=+@-])/, '');
  const each = fn => rows.forEach((r, i) => { if (r.some(x => x.trim())) fn(reader(r), m => warn.push(`Dòng ${i + 2}: ${m}`)); });
  if (has('Thư mục') && has('Pack')) {
    const groups = new Map(), seen = new Set();
    each((get, bad) => {
      const name = get('Pack'); if (!name) return bad('thiếu tên pack');
      const end = key(get('Phần')) === 'ending', k = JSON.stringify([name, end]);
      if (!groups.has(k)) groups.set(k, { name: end ? `${name} Ending` : name, type: end ? 'End' : get('Thư mục') || 'Khác', parent: end ? name : '', code: get('Mã'), slots: [] });
      const g = groups.get(k), order = get('Thứ tự'), raw = get('Mã BMS'); if (!order && !raw) return;      // pack chưa có chỗ nào
      let id = raw ? Number(raw) : null;
      if (raw && !(Number.isInteger(id) && id > 0)) { bad(`mã “${raw}” không hợp lệ`); id = null; }
      else if (id && id < 10000 && !songs.has(id)) { bad(`không có mã ${id}`); id = null; }
      else if (id && seen.has(id)) { bad(`mã ${id} bị trùng`); id = null; }
      if (id) seen.add(id);
      const lv = ['Easy', 'Normal', 'Hard', 'Expert'].map(n => { const t = get(`CC ${n}`), v = Number(t.replace(',', '.')); if (!t) return ''; if (v >= 0 && v < 100) return v; bad(`CC ${n} “${t}” không phải số`); return ''; });
      const ver = v => /^\d+$/.test(v) ? `${v}.0` : v;      // bảng tính đổi 1.0 thành 1
      g.slots.push({ order: Number(order) || Infinity, code: get('Mã'), id, title: get('Tên bài'), artist: get('Nghệ sĩ'), lv, ver: ver(get('Update')), xver: ver(get('Update có Expert')) });
      if (id) marks.push(markOf(id, get, 'Số sao', 'Mood', fileTime));
    });
    const list = [...groups.values()];
    for (const p of list) if (p.parent && !groups.has(JSON.stringify([p.parent, false]))) list.push({ name: p.parent, type: 'Khác', parent: '', code: '', slots: [] });
    for (const p of list) {
      p.slots.sort((a, b) => a.order === b.order ? 0 : a.order - b.order);
      p.code ||= p.slots.find(s => s.code)?.code || `${p.type.slice(0, 2).toUpperCase()}01`; for (const s of p.slots) s.code ||= p.code;
    }
    if (!list.length) throw new Error('Tệp chưa có pack nào.');
    return { kind: 'packs', list, marks, warn };
  }
  if (has('Mã BMS') && has('Đánh giá')) {
    each((get, bad) => { const id = Number(get('Mã BMS')); if (!songs.has(id)) return bad(`không có mã “${get('Mã BMS')}”`); marks.push({ ...markOf(id, get, 'Độ khó', 'Cảm giác', fileTime), pack: get('Pack'), level: get('Hard') }); });
    if (!marks.length) throw new Error('Tệp chưa có bài nào.');
    return { kind: 'songs', marks, warn };
  }
  throw new Error('Không nhận ra tệp này. Tệp pack cần ít nhất cột Thư mục và Pack.');
}
