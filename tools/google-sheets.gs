/* Cầu nối giữa Thẩm nhạc BMS và Google Sheets.
   Chỉ ghi vào cột "Mã bài" của trang bên dưới, và chỉ vào dòng còn trống của pack.
   Không ghi đè bài đã có, không thêm hay xóa dòng. */
/* Dán link bảng tính vào giữa hai dấu nháy. Để trống nếu mở Apps Script từ chính bảng tính. */
const LINK = '';
const TRANG = 'Trang tính3';
const DONG_TIEU_DE = 2;

function doGet() { return tra_(doc_().packs); }

function doPost(e) {
  const khoa = LockService.getScriptLock();
  khoa.waitLock(20000);
  try {
    const items = JSON.parse(e.postData.contents).items;
    const results = items.slice(0, 500).map(xep_);
    SpreadsheetApp.flush();
    return tra_(doc_().packs, results);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, message: String(err.message || err) })).setMimeType(ContentService.MimeType.JSON);
  } finally { khoa.releaseLock(); }
}

function tra_(packs, results) {
  return ContentService.createTextOutput(JSON.stringify({ ok: true, packs: packs, results: results || [] })).setMimeType(ContentService.MimeType.JSON);
}

function doc_() {
  const sheet = (LINK ? SpreadsheetApp.openByUrl(LINK) : SpreadsheetApp.getActiveSpreadsheet()).getSheetByName(TRANG);
  if (!sheet) throw new Error('Không thấy trang ' + TRANG);
  const all = sheet.getDataRange().getValues(), head = all[DONG_TIEU_DE - 1].map(String);
  const cot = ten => { const i = head.indexOf(ten); if (i < 0) throw new Error('Không thấy cột ' + ten); return i; };
  const code = cot('Code'), pack = cot('Pack'), easy = cot('Easy'), expert = cot('Expert'), ma = cot('Mã bài');
  const rows = [], byName = {}, packs = [];
  for (let i = DONG_TIEU_DE; i < all.length; i++) {
    const r = all[i]; if (!r[code] || !r[pack]) continue;
    const name = String(r[pack]).trim(), ma1 = String(r[code]).trim();   // gom theo tên: mã có thể chạy theo từng bài, như SI01 đến SI10
    rows.push({ row: i + 1, name: name, id: r[ma] === '' ? null : Number(r[ma]), level: r.slice(easy, expert + 1).some(x => x !== '') });
    if (!byName[name]) packs.push(byName[name] = { name: name, code: ma1, dau: ma1, total: 0, ids: [] });
    if (ma1 !== byName[name].dau) byName[name].code = byName[name].dau + '–' + ma1;
    byName[name].total++; if (r[ma] !== '') byName[name].ids.push(Number(r[ma]));
  }
  return { sheet: sheet, col: ma + 1, rows: rows, packs: packs };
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
