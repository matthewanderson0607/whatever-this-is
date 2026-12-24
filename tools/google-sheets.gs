/* Cầu nối giữa Thẩm nhạc BMS và Google Sheets.
   Nút Cập nhật chỉ điền Mã bài vào dòng còn trống. Màn sửa pack ghi các cột Code, Pack, Type,
   level và Mã bài, có thể thêm dòng nhưng không bao giờ xóa dòng.
   Lỡ tay thì vào Tệp → Nhật ký phiên bản trong Google Sheets để quay lại. */
/* Dán link bảng tính vào giữa hai dấu nháy. Để trống nếu mở Apps Script từ chính bảng tính. */
const LINK = '';
const TRANG = 'Trang tính3';
const DONG_TIEU_DE = 2;

function doGet() { return tra_(doc_().packs); }

function doPost(e) {
  const khoa = LockService.getScriptLock();
  khoa.waitLock(20000);
  try {
    const data = JSON.parse(e.postData.contents);
    if (data.edit) { sua_(data.edit); SpreadsheetApp.flush(); return tra_(doc_().packs); }
    const results = data.items.slice(0, 500).map(xep_);
    SpreadsheetApp.flush();
    return tra_(doc_().packs, results);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, message: String(err.message || err) })).setMimeType(ContentService.MimeType.JSON);
  } finally { khoa.releaseLock(); }
}

function tra_(packs, results) {
  return ContentService.createTextOutput(JSON.stringify({ ok: true, v: 3, packs: packs, results: results || [] })).setMimeType(ContentService.MimeType.JSON);
}

function doc_() {
  const sheet = (LINK ? SpreadsheetApp.openByUrl(LINK) : SpreadsheetApp.getActiveSpreadsheet()).getSheetByName(TRANG);
  if (!sheet) throw new Error('Không thấy trang ' + TRANG);
  const all = sheet.getDataRange().getValues(), chu = sheet.getDataRange().getDisplayValues(), head = all[DONG_TIEU_DE - 1].map(String);
  const cot = ten => { const i = head.indexOf(ten); if (i < 0) throw new Error('Không thấy cột ' + ten); return i; };
  const code = cot('Code'), pack = cot('Pack'), type = cot('Type'), easy = cot('Easy'), expert = cot('Expert'), ma = cot('Mã bài'), song = cot('Song'), ban = cot('Version'), them = cot('Expert Ver.');
  const rows = [], byName = {}, packs = [];
  for (let i = DONG_TIEU_DE; i < all.length; i++) {
    const r = all[i]; if (!r[code] || !r[pack]) continue;
    const name = String(r[pack]).trim(), ma1 = String(r[code]).trim();   // gom theo tên: mã có thể chạy theo từng bài, như SI01 đến SI10
    rows.push({ row: i + 1, name: name, id: r[ma] === '' ? null : Number(r[ma]), level: r.slice(easy, expert + 1).some(x => x !== '') });
    if (!byName[name]) packs.push(byName[name] = { name: name, code: ma1, dau: ma1, type: String(r[type]), total: 0, ids: [], slots: [] });
    if (ma1 !== byName[name].dau) byName[name].code = byName[name].dau + '–' + ma1;
    byName[name].total++; if (r[ma] !== '') byName[name].ids.push(Number(r[ma]));
    byName[name].slots.push({ row: i + 1, code: ma1, id: r[ma] === '' ? null : Number(r[ma]), title: String(r[song]), lv: r.slice(easy, expert + 1), ver: chu[i][ban], xver: chu[i][them] });
  }
  return { sheet: sheet, col: ma + 1, rows: rows, packs: packs, all: all, chu: chu, c: { ban: ban, so: 0, code: code, pack: pack, type: type, easy: easy, expert: expert, ma: ma, them: them, mua: cot('Season/Expert') } };
}

/* item: { id, pack, from }. pack rỗng là gỡ khỏi pack; from là pack mà app đã xếp lần trước. */
function xep_(item) {
  const id = Number(item.id), kq = (ok, message) => ({ id: id, ok: ok, message: message || '' });
  if (!Number.isInteger(id) || id < 1 || id > 9999) return kq(false, 'Mã bài không hợp lệ');
  const d = doc_(), cu = d.rows.find(r => r.id === id);
  if (cu && cu.name === item.pack) return kq(true);
  if (!cu && !item.pack) return kq(true);
  if (cu && cu.name !== item.from) return kq(false, 'Bài này đã nằm ở ' + cu.name);
  if (cu && cu.level) return kq(false, 'Dòng cũ ở ' + cu.name + ' đã có level, hãy tự chuyển trong Sheets');
  if (item.pack) {
    const slot = d.rows.filter(r => r.name === item.pack);
    if (!slot.length) return kq(false, 'Không còn pack này trong Sheets');
    const trong = slot.find(r => r.id === null);
    if (!trong) return kq(false, 'Pack đã đầy');
    d.sheet.getRange(trong.row, d.col).setValue(id);
  }
  if (cu) d.sheet.getRange(cu.row, d.col).clearContent();
  return kq(true);
}

/* ---------- Sửa pack từ app ---------- */
function chu_(s, ten) {
  s = String(s == null ? '' : s).trim().slice(0, 150); if (!s) throw new Error(ten + ' đang trống');
  return /^[=+@-]/.test(s) ? "'" + s : s;       // không để chữ biến thành công thức
}
function sua_(e) {
  const d = doc_(), c = d.c;
  const ghi = (row, col, v) => { const o = d.sheet.getRange(row, col + 1); if (v === '' || v == null) o.clearContent(); else o.setValue(v); };
  const ghiBan = (row, col, v) => {              // số bản cập nhật giữ dạng chữ, để 1.10 không thành 1.1 hay ngày tháng
    v = String(v == null ? '' : v).trim(); if (!/^[\w. ]{0,12}$/.test(v)) throw new Error('Số update không hợp lệ');
    const o = d.sheet.getRange(row, col + 1); if (v) o.setNumberFormat('@').setValue(v); else o.clearContent();
  };
  const kiemLv = lv => { if (!Array.isArray(lv) || lv.length !== c.expert - c.easy + 1 || lv.some(x => x !== '' && !(typeof x === 'number' && isFinite(x) && x >= 0 && x < 100))) throw new Error('CC không hợp lệ'); };
  const tim = s => {
    const r = d.rows.find(x => x.row === s.row);
    if (!r || r.name !== s.name || r.id !== s.id) throw new Error('Bảng tính vừa thay đổi. Hãy mở lại pack rồi sửa.');
    return r;
  };
  const pack = name => { const p = d.packs.find(x => x.name === name); if (!p) throw new Error('Không còn pack này trong Sheets'); return p; };
  if (e.op === 'slot') {
    tim(e.slot); const id = e.id == null ? null : Number(e.id);
    if (id !== null && (!Number.isInteger(id) || id < 1)) throw new Error('Mã bài không hợp lệ');
    const trung = id !== null && d.rows.find(r => r.id === id && r.row !== e.slot.row); if (trung) throw new Error('Bài này đã nằm ở ' + trung.name);
    kiemLv(e.lv); coMa_(id);
    const code = chu_(e.code, 'Mã');
    ghi(e.slot.row, c.code, code); ghi(e.slot.row, c.ma, id); e.lv.forEach((x, i) => ghi(e.slot.row, c.easy + i, x));
    if (e.ver != null) ghiBan(e.slot.row, c.ban, e.ver); if (e.xver != null) ghiBan(e.slot.row, c.them, e.xver);
  } else if (e.op === 'cc') {
    e.rows.forEach(x => { tim(x.slot); kiemLv(x.lv); });
    e.rows.forEach(x => x.lv.forEach((y, i) => ghi(x.slot.row, c.easy + i, y)));
  } else if (e.op === 'addSongs') {              // điền vào chỗ trống trước, hết chỗ thì thêm dòng
    pack(e.name); const ids = e.items.map(x => Number(x.id)); if (!ids.length || ids.length > 30) throw new Error('Mỗi lần thêm từ 1 đến 30 bài');
    ids.forEach((id, i) => {
      if (!Number.isInteger(id) || id < 1) throw new Error('Mã bài không hợp lệ'); coMa_(id);
      const cu = d.rows.find(r => r.id === id); if (cu) throw new Error('Bài ' + id + ' đã nằm ở ' + cu.name);
      if (ids.indexOf(id) !== i) throw new Error('Mã ' + id + ' bị nhập hai lần'); if (e.items[i].lv) kiemLv(e.items[i].lv);
    });
    const thieu = ids.length - pack(e.name).slots.filter(s => s.id === null).length; if (thieu > 0) themCho_(d, pack(e.name), thieu);
    const trong = doc_().packs.find(p => p.name === e.name).slots.filter(s => s.id === null);
    ids.forEach((id, i) => { ghi(trong[i].row, c.ma, id); const lv = e.items[i].lv; if (lv && lv.some(x => x !== '')) lv.forEach((x, k) => ghi(trong[i].row, c.easy + k, x)); });
  } else if (e.op === 'swap') {                  // đổi chỗ hai bài, level đi theo bài
    tim(e.a); tim(e.b); const ra = d.all[e.a.row - 1], rb = d.all[e.b.row - 1];
    const cots = [c.ma]; for (let i = c.easy; i <= c.expert; i++) cots.push(i);
    cots.forEach(i => { ghi(e.a.row, i, rb[i]); ghi(e.b.row, i, ra[i]); });
    ghiBan(e.a.row, c.them, d.chu[e.b.row - 1][c.them]); ghiBan(e.b.row, c.them, d.chu[e.a.row - 1][c.them]);
  } else if (e.op === 'rename') {
    const p = pack(e.name), name = chu_(e.to, 'Tên pack'), type = chu_(e.type, 'Loại');
    if (e.to.trim() !== e.name && d.packs.some(x => x.name === e.to.trim())) throw new Error('Đã có pack tên này');
    p.slots.forEach(s => { ghi(s.row, c.pack, name); ghi(s.row, c.type, type); });
  } else if (e.op === 'addSlot') {
    themCho_(d, pack(e.name), 1);
  } else if (e.op === 'renameType') {
    const to = chu_(e.to, 'Tên thư mục'), ps = d.packs.filter(p => p.type === e.type); if (!ps.length) throw new Error('Không còn thư mục này trong Sheets');
    if (d.packs.some(p => p.type === String(e.to).trim())) throw new Error('Đã có thư mục tên này');
    ps.forEach(p => p.slots.forEach(s => ghi(s.row, c.type, to)));
  } else if (e.op === 'addPack') {
    const n = Number(e.count), name = chu_(e.name, 'Tên pack'), code = chu_(e.code, 'Mã'), type = chu_(e.type, 'Loại');
    if (!Number.isInteger(n) || n < 1 || n > 30) throw new Error('Số bài phải từ 1 đến 30');
    if (d.packs.some(x => x.name === String(e.name).trim())) throw new Error('Đã có pack tên này');
    if (!d.rows.length) throw new Error('Trang chưa có dòng mẫu nào');
    const cuoi = d.rows[d.rows.length - 1].row; d.sheet.insertRowsAfter(cuoi, n);
    for (let i = 1; i <= n; i++) { dongMoi_(d, cuoi, cuoi + i); ghi(cuoi + i, c.code, code); ghi(cuoi + i, c.pack, name); ghi(cuoi + i, c.type, type); if (e.ver) ghiBan(cuoi + i, c.ban, e.ver); }
    danhSo_(d);
  } else throw new Error('Thao tác không hợp lệ');
}
/* Mã từ 10000 phải có trong trang External, nếu không tên bài sẽ trống. */
function coMa_(id) {
  if (id === null || id < 10000) return;
  const x = (LINK ? SpreadsheetApp.openByUrl(LINK) : SpreadsheetApp.getActiveSpreadsheet()).getSheetByName('External');
  if (!x || !x.getDataRange().getValues().some(r => Number(r[0]) === id)) throw new Error('Mã ' + id + ' chưa có trong trang External');
}
function themCho_(d, p, n) {
  const cuoi = p.slots[p.slots.length - 1], m = /^(.*?)(\d+)$/.exec(cuoi.code), tang = p.slots.length > 1 && p.slots[0].code !== cuoi.code && m;
  d.sheet.insertRowsAfter(cuoi.row, n);
  for (let i = 1; i <= n; i++) {
    dongMoi_(d, cuoi.row, cuoi.row + i);
    if (tang) d.sheet.getRange(cuoi.row + i, d.c.code + 1).setValue(m[1] + String(Number(m[2]) + i).padStart(m[2].length, '0'));
  }
  danhSo_(d);
}
/* Chép dòng mẫu để giữ công thức và định dạng, rồi bỏ bài và level. Không đụng bảng thống kê bên phải cột Mã bài. */
function dongMoi_(d, mau, moi) {
  const c = d.c; d.sheet.getRange(mau, 1, 1, c.ma + 1).copyTo(d.sheet.getRange(moi, 1, 1, c.ma + 1));
  const bo = [c.mua, c.them, c.ma]; for (let i = c.easy; i <= c.expert; i++) bo.push(i);
  bo.forEach(i => d.sheet.getRange(moi, i + 1).clearContent());
}
/* Cột Song No. chỉ đánh lại khi trước đó đang là 1, 2, 3… liền nhau. */
function danhSo_(d) {
  if (!d.rows.every((r, i) => Number(d.all[r.row - 1][0]) === i + 1)) return;
  doc_().rows.forEach((r, i) => d.sheet.getRange(r.row, 1).setValue(i + 1));
}
