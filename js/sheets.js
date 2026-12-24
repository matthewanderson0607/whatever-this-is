import { $, $$, esc, icon, badge, fmt, clamp, langAttr, copyText, download, today, snack } from './util.js';
import { songs, events, RANKS, PRESETS, emptyFilter, matcher, bpmText, watchUrl, searchUrl, pageUrl, norm } from './songs.js';
import { state, STATUS, MOODS, moodText, mark, statusOf, patch, rate, pool, saveSettings, saveUsed, backup, readBackup, restore, resetAll, changed } from './store.js';
import { act, audition, copyId, openYouTube, current, isWide, setSource, retheme, drawLength, refresh } from './listen.js';
import * as packs from './packs.js';
import * as player from './player.js';
import { SWATCHES, tone } from './theme.js';
import { go } from './main.js';
import { searchFor, tabSongs } from './lists.js';

/* ---------- Khung bảng: vuốt xuống, nút Back và Esc đều đóng được ---------- */
const sheet = $('#sheet'), bodyEl = $('#sheet-body'), foot = $('#sheet-foot'), scrim = $('#scrim');
let onClose = null, opener = null, waiting = null, fallback = 0;
export const sheetOpen = () => sheet.classList.contains('on');
export function openSheet(title, content, footer = [], opt = {}) {
  onClose?.(); onClose = opt.onClose || null;
  $('#sheet-title').textContent = title; $('#sheet-title').lang = opt.lang || '';
  bodyEl.replaceChildren(...[content].flat()); foot.replaceChildren(...footer); bodyEl.scrollTop = 0;
  if (!sheetOpen()) {
    opener = document.activeElement; sheet.hidden = false; sheet.style.removeProperty('--drag'); sheet.getBoundingClientRect();
    sheet.classList.add('on'); scrim.classList.add('on');
    if (!isWide()) for (const s of ['#stage', '#pane', '#nav']) $(s).inert = true;
    history.pushState({ sheet: true }, '');
  }
  sheet.focus({ preventScroll: true });
}
function hide() {
  clearTimeout(fallback);
  if (!sheetOpen()) return;
  sheet.classList.remove('on', 'dragging'); sheet.style.removeProperty('--drag'); scrim.classList.remove('on');
  for (const s of ['#stage', '#pane', '#nav']) $(s).inert = false;
  onClose?.(); onClose = null;
  if (sheet.contains(document.activeElement) || document.activeElement === document.body) opener?.isConnected && opener.focus?.({ preventScroll: true });
  setTimeout(() => { if (!sheetOpen()) sheet.hidden = true; }, 320);
  waiting?.(); waiting = null;
}
export function closeSheet() {
  if (!sheetOpen()) return Promise.resolve();
  if (!history.state?.sheet) { hide(); return Promise.resolve(); }
  return new Promise(ok => { waiting = ok; history.back(); fallback = setTimeout(hide, 250); });
}
addEventListener('popstate', () => { if (!history.state?.sheet) hide(); });
$('#sheet-close').onclick = closeSheet; scrim.onclick = closeSheet;
let grab = null;
$('#sheet-head').addEventListener('pointerdown', e => { if (isWide() || e.target.closest('button')) return; grab = { y: e.clientY, t: performance.now(), d: 0 }; e.currentTarget.setPointerCapture(e.pointerId); sheet.classList.add('dragging'); });
$('#sheet-head').addEventListener('pointermove', e => { if (!grab) return; grab.d = Math.max(0, e.clientY - grab.y); sheet.style.setProperty('--drag', grab.d + 'px'); });
for (const ev of ['pointerup', 'pointercancel']) $('#sheet-head').addEventListener(ev, () => {
  if (!grab) return; const { d, t } = grab; grab = null; sheet.classList.remove('dragging');
  if (d > 120 || (d > 30 && d / (performance.now() - t) > .5)) closeSheet(); else sheet.style.setProperty('--drag', '0px');
});

const node = html => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const button = (label, cls, fn, ic) => { const b = node(`<button type="button" class="btn ${cls}">${ic ? icon(ic) : ''}${esc(label)}</button>`); b.onclick = fn; return b; };

/* ---------- Pack ---------- */
function packOptions(id) {
  const now = packs.packOf(mark(id)), left = packs.room(id), known = packs.packs().some(p => p.name === now);
  return `<option value="">Chưa xếp pack</option>${now && !known ? `<option selected>${esc(now)}</option>` : ''}${packs.groups().flat().map(p => {
    const n = left.get(p.name), on = p.name === now;
    return `<option value="${esc(p.name)}"${on ? ' selected' : n < 1 ? ' disabled' : ''}>${esc(packs.label(p))}${on ? '' : n < 1 ? ' (đầy)' : ` (còn ${n})`}</option>`;
  }).join('')}`;
}
let packsEl = null, packsFail = new Map(), packsNote = '';
export function drawPacks() {
  if (!packsEl) return;
  const todo = packs.pending(), list = packs.groups(), add = new Map(), off = new Set(todo.filter(t => t.from).map(t => t.id));
  for (const t of todo) if (t.pack) add.set(t.pack, [...(add.get(t.pack) || []), t.id]);
  const go1 = $('.primary', foot);
  go1.lastChild.textContent = packs.connected() ? (todo.length ? `Cập nhật ${fmt(todo.length)} bài lên Sheets` : 'Đã khớp với Sheets') : 'Kết nối Google Sheets';
  go1.disabled = packs.connected() && !todo.length;
  packsEl.innerHTML = `${packsNote ? `<p class="pack-note" role="status">${esc(packsNote)}</p>` : ''}${list.length ? list.map(g => {
    const [p] = g, n = g.reduce((x, q) => x + q.ids.filter(i => !off.has(i)).length + (add.get(q.name) || []).length, 0), total = g.reduce((x, q) => x + q.total, 0);
    const line = (id, ...t) => (t = t.filter(Boolean).join(', '), `<li${langAttr(packs.songName(id))}>${esc(packs.songName(id))}${t ? `<small lang="vi">${esc(t)}</small>` : ''}</li>`);
    const items = g.map(q => q.ids.map(i => line(i, q !== p && 'Ending', off.has(i) && 'chờ chuyển đi')).join('') + (add.get(q.name) || []).map(i => line(i, q !== p && 'Ending', packsFail.get(i) || 'chờ cập nhật')).join('')).join('');
    return `<section class="pack"><h3>${packs.editable() ? `<button type="button" data-pack="${esc(p.name)}">${esc(packs.label(p))}</button>` : `<span>${esc(packs.label(p))}</span>`}<b>${n}/${total}</b></h3>${items ? `<ul>${items}</ul>` : ''}</section>`;
  }).join('') : '<p>Chưa có danh sách pack. Kết nối Google Sheets để tải về.</p>'}${packs.editable() ? '<button type="button" class="btn" data-new-pack>Thêm pack</button>' : packs.connected() ? '<p class="help">Muốn sửa pack tại đây, hãy dán mã mới vào Apps Script rồi Deploy lại.</p>' : ''}`;
}
export function openPacks() {
  flushNotes(); packsFail = new Map(); packsNote = '';
  const el = node('<div></div>'), send = button('Cập nhật', 'primary', async () => {
    if (!packs.connected()) return openConnect();
    send.disabled = true; send.lastChild.textContent = 'Đang cập nhật';
    try {
      const r = await packs.push(); packsFail = new Map(r.failed.map(f => [f.id, f.message]));
      packsNote = r.failed.length ? `${r.failed.length} bài chưa cập nhật được: ${r.failed.map(f => `${packs.songName(f.id)} (${f.message})`).join('; ')}` : '';
      if (r.done) snack(`Đã cập nhật ${fmt(r.done)} bài lên Sheets`);
    } catch (e) { packsNote = e.message; }
    drawPacks();
  }, 'sync');
  openSheet('Pack', el, [send], { onClose: () => { packsEl = null; } });
  el.onclick = e => { const b = e.target.closest('[data-pack]'); if (b) openPack(b.dataset.pack); else if (e.target.closest('[data-new-pack]')) openPackForm(); };
  packsEl = el; drawPacks();
  if (packs.connected()) packs.pull().catch(e => { packsNote = e.message; drawPacks(); });
}
/* ---------- Sửa pack ---------- */
const LV = ['Easy', 'Normal', 'Hard', 'Expert'], lvText = v => v === '' ? '–' : String(v).replace('.', ',');
const findPack = name => packs.packs().find(p => p.name === name);
const ref = (p, s) => ({ row: s.row, name: p.name, id: s.id });
async function saving(btns, help, op, then) {
  btns.forEach(b => { b.disabled = true; }); help.textContent = 'Đang lưu vào Sheets';
  try { await packs.edit(op); snack('Đã lưu vào Sheets'); if (help.isConnected) then(); }
  catch (e) { help.textContent = e.message; btns.forEach(b => { b.disabled = false; }); packs.pull().catch(() => {}); }
}
function openPack(name) {
  flushNotes(); const g = packs.groups().find(x => x.some(p => p.name === name)); if (!g) return openPacks();
  const el = node(`<div><p class="help" role="status"></p>${g.map(p => `${p === g[0] ? '' : '<div class="label sub">Ending</div>'}<ol class="slots">${p.slots.map((s, i) => `<li>
    <button type="button" class="slot" data-p="${esc(p.name)}" data-i="${i}"><small>${esc(s.code)}</small><b${s.id ? langAttr(packs.slotName(s)) : ' class="blank"'}>${s.id ? esc(packs.slotName(s)) : 'Còn trống'}</b><span>${s.lv.some(x => x !== '') ? s.lv.map(lvText).join(' / ') : ''}</span></button>
    <button type="button" class="icon-btn" data-up="${i}" data-p="${esc(p.name)}" aria-label="Đưa lên trên"${i ? '' : ' disabled'}>${icon('expand_more', 'flip')}</button></li>`).join('')}</ol>`).join('')}
    <div class="group wrap"></div></div>`), help = $('.help', el), again = () => openPack(name);
  const add = button('Thêm một chỗ', '', () => saving($$('button', el), help, { op: 'addSlot', name: g[0].name }, again));
  $('.group', el).append(add, button('Đổi tên pack', '', () => openPackForm(g[0])));
  el.addEventListener('click', e => {
    const s = e.target.closest('.slot'), u = e.target.closest('[data-up]');
    if (s) openSlot(s.dataset.p, +s.dataset.i);
    if (u) { const p = findPack(u.dataset.p), i = +u.dataset.up; saving($$('button', el), help, { op: 'swap', a: ref(p, p.slots[i - 1]), b: ref(p, p.slots[i]) }, again); }
  });
  openSheet(packs.label(g[0]), el, [button('Tất cả pack', 'text', openPacks, 'arrow_back')]);
}
function openSlot(name, i) {
  const p = findPack(name), s = p?.slots[i]; if (!s) return openPacks();
  let id = s.id, title = s.id ? packs.slotName(s) : '';
  const free = q => (q.slots || []).find(x => !x.id && x.lv.every(v => v === '')) || (q.slots || []).find(x => !x.id);
  const el = node(`<div><div class="group picked"><b></b><span class="wrap"></span></div>
    <div class="group"><label class="field"><span>Tìm bài để đặt vào đây</span><input data-q autocomplete="off" spellcheck="false" placeholder="Tên bài, nghệ sĩ hoặc ID"></label><div class="picks"></div></div>
    <div class="group four">${LV.map((n, k) => `<label class="field"><span>${n}</span><input inputmode="decimal" maxlength="5" autocomplete="off" data-lv="${k}" value="${s.lv[k] === '' ? '' : lvText(s.lv[k])}"></label>`).join('')}</div>
    <div class="group two"><label class="field"><span>Mã</span><input data-code maxlength="20" autocomplete="off" value="${esc(s.code)}"></label>
      <label class="field pick"><span>Chuyển sang pack</span><select><option value="">Giữ nguyên</option>${packs.groups().flat().filter(q => q.name !== name).map(q => `<option value="${esc(q.name)}"${free(q) ? '' : ' disabled'}>${esc(packs.label(q))}${free(q) ? '' : ' (đầy)'}</option>`).join('')}</select>${icon('expand_more')}</label></div>
    <p class="help" role="status"></p></div>`), help = $('.help', el), q = $('[data-q]', el), move = $('select', el), box = $('.picks', el), back = () => openPack(name);
  const setLv = v => $$('[data-lv]', el).forEach((x, k) => { x.value = v[k]; });
  const paint = () => {
    $('.picked b', el).textContent = id ? title : 'Còn trống'; $('.picked b', el).lang = id ? 'ja' : ''; move.disabled = !s.id || id !== s.id;
    $('.picked .wrap', el).replaceChildren(...(id && songs.get(id)?.yt ? [button('Nghe', '', async () => { await closeSheet(); audition(id); go('listen'); }, 'play_arrow')] : []), ...(id ? [button('Gỡ bài', '', () => { id = null; setLv(['', '', '', '']); move.value = ''; paint(); }, 'close')] : []));
  };
  const suggest = () => {
    const t = norm(q.value).trim(), can = x => !packs.packInSheet(x.id) && x.id !== id;
    const list = t ? [...songs.values()].filter(x => can(x) && (String(x.id) === t || norm(`${x.title} ${x.artist}`).includes(t))).sort((a, b) => (String(b.id) === t) - (String(a.id) === t) || !!statusOf(b.id) - !!statusOf(a.id)) : [...tabSongs('love'), ...tabSongs('keep')].filter(can);
    box.innerHTML = list.slice(0, 6).map(x => `<button type="button" data-id="${x.id}"><b${langAttr(x.title)}>${esc(x.title)}</b><small${langAttr(x.artist)}>${esc([x.artist, mark(x.id).diff && mark(x.id).diff + ' sao'].filter(Boolean).join(' · '))}</small></button>`).join('') || (t ? '<p class="help">Không có bài phù hợp, hoặc bài đã nằm trong pack khác.</p>' : '');
  };
  q.oninput = suggest; paint(); suggest();
  box.onclick = e => { const b = e.target.closest('[data-id]'); if (!b) return; if (id !== null) setLv(['', '', '', '']); id = +b.dataset.id; title = packs.songName(id); q.value = ''; move.value = ''; paint(); suggest(); };
  const save = button('Lưu vào Sheets', 'primary', () => {
    const lv = $$('[data-lv]', el).map(x => { const t = x.value.trim().replace(',', '.'); return t === '' ? '' : Number(t); }), code = $('[data-code]', el).value.trim();
    if (lv.some(x => x !== '' && !(x >= 0 && x < 100))) { help.textContent = 'Level phải là số, ví dụ 11,5.'; return; }
    if (!code) { help.textContent = 'Mã đang trống.'; return; }
    const same = id === s.id && code === s.code && lv.every((x, k) => String(x) === String(s.lv[k]));
    const shift = () => { const a = findPack(name), b = findPack(move.value); return { op: 'swap', a: ref(a, a.slots[i]), b: ref(b, free(b)) }; };
    if (same && !move.value) return back();
    if (same) return saving([save], help, shift(), back);
    saving([save], help, { op: 'slot', slot: ref(p, s), id, code, lv }, () => move.value ? saving([save], help, shift(), back) : back());
  }, 'check');
  openSheet(`${s.code}, bài ${i + 1}`, el, [button('Quay lại', 'text', back, 'arrow_back'), save]);
}
function openPackForm(p) {
  const types = [...new Set(packs.packs().map(x => x.type).filter(Boolean))];
  const el = node(`<div><div class="group"><label class="field"><span>Tên pack</span><input data-f="name" maxlength="150" autocomplete="off" value="${esc(p?.name)}"></label></div>
    <div class="group two">${p ? '' : '<label class="field"><span>Mã</span><input data-f="code" maxlength="20" autocomplete="off" placeholder="ST04"></label>'}<label class="field"><span>Loại</span><input data-f="type" maxlength="40" autocomplete="off" list="pack-types" value="${esc(p?.type)}"></label>${p ? '' : '<label class="field"><span>Số bài</span><input data-f="count" inputmode="numeric" maxlength="2" value="5"></label>'}</div>
    <datalist id="pack-types">${types.map(t => `<option value="${esc(t)}">`).join('')}</datalist><p class="help" role="status">${p ? '' : 'Pack mới được thêm vào cuối bảng.'}</p></div>`), help = $('.help', el), val = k => $(`[data-f=${k}]`, el)?.value.trim();
  const save = button('Lưu vào Sheets', 'primary', () => {
    const name = val('name'), type = val('type'); if (!name || !type || (!p && !val('code'))) { help.textContent = 'Điền đủ các ô đã nhé.'; return; }
    saving([save], help, p ? { op: 'rename', name: p.name, to: name, type } : { op: 'addPack', name, type, code: val('code'), count: +val('count') }, () => openPack(name));
  }, 'check');
  openSheet(p ? 'Đổi tên pack' : 'Thêm pack', el, [button('Quay lại', 'text', () => p ? openPack(p.name) : openPacks(), 'arrow_back'), save]);
}
export function openConnect() {
  let code = ''; const got = fetch('tools/google-sheets.gs').then(r => r.ok ? r.text() : '').then(t => { code = t; }, () => {});
  const el = node(`<div><ol class="steps"><li><label class="field"><span>Dán link bảng tính</span><input data-link type="url" autocomplete="off" spellcheck="false" placeholder="https://docs.google.com/spreadsheets/d/…"></label><div data-copy></div></li>
    <li>Trên máy tính, mở <a href="https://script.google.com/home/projects/create" target="_blank" rel="noopener">script.google.com</a>, xóa hết mã có sẵn, dán mã vừa chép rồi bấm Lưu.</li>
    <li>Chọn Deploy → New deployment, loại Web app. Execute as: <b>Me</b>. Who has access: <b>Anyone</b>. Bấm Deploy và cấp quyền.</li><li>Chép Web app URL, dán vào ô dưới.</li></ol>
    <label class="field"><span>Web app URL</span><input data-url type="url" autocomplete="off" spellcheck="false" placeholder="https://script.google.com/macros/s/…/exec"></label>
    <p class="help" role="status">Ai có địa chỉ này đều xem và sửa được pack, nên đừng chia sẻ. Địa chỉ chỉ lưu trong trình duyệt này.</p></div>`), input = $('[data-url]', el), help = $('.help', el);
  $('[data-copy]', el).append(button('Sao chép mã', '', async () => { if (!code) await got;
    const link = /^https:\/\/docs\.google\.com\/spreadsheets\/d\/[\w-]+/.exec($('[data-link]', el).value.trim())?.[0];
    if (!link) return snack('Dán link bảng tính vào ô trên trước đã');
    snack(code && await copyText(code.replace("const LINK = ''", `const LINK = '${link}/edit'`)) ? 'Đã sao chép mã' : 'Không sao chép được. Mã nằm trong tools/google-sheets.gs'); }, 'content_copy'));
  input.value = state.sheet.url;
  const save = button('Kết nối', 'primary', async () => {
    const u = input.value.trim(); if (!packs.validUrl(u)) { help.textContent = 'Địa chỉ phải bắt đầu bằng https://script.google.com/ và kết thúc bằng /exec.'; return; }
    save.disabled = true; help.textContent = 'Đang kiểm tra';
    try { await packs.connect(u); snack('Đã kết nối Google Sheets'); openPacks(); } catch (e) { help.textContent = e.message; save.disabled = false; }
  });
  openSheet('Kết nối Google Sheets', el, [...(packs.connected() ? [button('Ngắt', 'text', async () => { packs.disconnect(); await closeSheet(); snack('Đã ngắt kết nối'); })] : []), save]);
}

/* ---------- Chi tiết bài hát ---------- */
export function songForm(s, { compact = false } = {}) {
  const m = mark(s.id), el = node(`<div>
    ${compact ? '' : `<div class="group"><div class="seg rate" role="group" aria-label="Đánh giá">${['reject', 'later', 'keep', 'love'].map(k => `<button type="button" data-s="${k}">${icon(STATUS[k].icon)}${STATUS[k].name}</button>`).join('')}</div></div>`}
    <div data-tags></div>
    <div class="group"><textarea class="note" rows="3" placeholder="Viết gì đó về bài này" aria-label="Ghi chú" maxlength="5000"></textarea></div>
    <div class="group two">
      <label class="field pick"><span>Pack</span><select>${packOptions(s.id)}</select>${icon('expand_more')}</label>
      <label class="field"><span>Hard</span><input inputmode="decimal" maxlength="20" placeholder="Ví dụ 11,5" autocomplete="off"></label></div>
    <div class="group wrap">
      ${compact || !s.yt || s.id === state.deck.current ? '' : `<button class="btn primary" type="button" data-do="play">${icon('play_arrow')}Nghe</button>`}
      <button class="btn" type="button" data-do="youtube">${icon(s.yt ? 'open_in_new' : 'travel_explore')}${s.yt ? 'YouTube' : 'Tìm trên YouTube'}</button>
      <button class="btn" type="button" data-do="copy">${icon('content_copy')}ID ${s.id}</button></div>
    <dl class="group data">
      <dt>Nghệ sĩ</dt><dd>${s.artist ? `<button type="button" class="linkish" data-do="artist"${langAttr(s.artist)}>${esc(s.artist)}</button>` : 'Chưa rõ'}</dd>
      <dt>Event</dt><dd>${s.eventList.map(e => `<button type="button" class="linkish" data-event="${esc(e)}">${esc(e)}</button>`).join(', ')}${s.bof ? `, hạng ${s.bof}` : ''}</dd>
      ${s.genre ? `<dt>Thể loại</dt><dd>${esc(s.genre)}</dd>` : ''}
      <dt>Hạng</dt><dd>${s.rank || 'Chưa xếp'}</dd>
      <dt>BPM</dt><dd>${bpmText(s) || 'Chưa rõ'}${s.approx ? ' (chưa xác nhận)' : ''}</dd>
      ${s.views != null ? `<dt>Lượt xem</dt><dd>${fmt(s.views)}</dd>` : ''}
      ${m.at && m.s ? `<dt>Đánh giá lúc</dt><dd>${new Date(m.at).toLocaleString('vi-VN', { dateStyle: 'medium', timeStyle: 'short' })}</dd>` : ''}
      ${s.page || s.alt || s.yt ? `<dt>Liên kết</dt><dd>${[s.page && `<a href="${esc(pageUrl(s))}" target="_blank" rel="noopener">Hồ sơ BMS</a>`, s.alt && `<a href="${watchUrl({ yt: s.alt })}" target="_blank" rel="noopener">Video cũ</a>`, s.yt && `<a href="${esc(searchUrl(s))}" target="_blank" rel="noopener">Tìm bản khác</a>`].filter(Boolean).join(', ')}</dd>` : ''}
    </dl></div>`);
  const note = $('textarea', el), pack = $('select', el), level = $('.field input', el);
  note.value = m.note || ''; level.value = m.level || '';
  const dirty = new Set();      // chỉ ghi ô vừa sửa, để không đè giá trị vừa đổi ở nơi khác
  let timer; const save = () => {
    clearTimeout(timer); timer = 0; const all = { note: note.value.trim() ? note.value : '', pack: pack.value, level: level.value.trim() };
    patch(s.id, Object.fromEntries([...dirty].map(k => [k, all[k]]))); dirty.clear();
  };
  const later = k => () => { dirty.add(k); clearTimeout(timer); timer = setTimeout(save, 350); };
  note.oninput = later('note'); level.oninput = later('level'); pack.onchange = () => { dirty.add('pack'); save(); };
  el.flush = () => { if (dirty.size) save(); };
  note.onblur = level.onblur = el.flush; flushers.add(new WeakRef(el));
  $('[data-tags]', el).append(tagPicker(m, v => patch(s.id, v)));
  const paint = () => { $$('[data-s]', el).forEach(b => b.setAttribute('aria-pressed', statusOf(s.id) === b.dataset.s)); $('[data-tags]', el).hidden = !['keep', 'love'].includes(statusOf(s.id)); }; paint();
  el.addEventListener('click', async e => {
    const st = e.target.closest('[data-s]'), ev = e.target.closest('[data-event]'), a = e.target.closest('[data-do]')?.dataset.do;
    if (st) { el.flush(); rate(s.id, statusOf(s.id) === st.dataset.s ? '' : st.dataset.s); paint(); refresh(); }
    if (ev) { await closeSheet(); searchFor({ events: [ev.dataset.event] }); }
    if (a === 'artist') { await closeSheet(); searchFor({ artist: s.artist }); }
    if (a === 'play') { await closeSheet(); audition(s.id); go('listen'); }
    if (a === 'youtube') openYouTube(s);
    if (a === 'copy') copyId(s.id);
  });
  return el;
}
const flushers = new Set();
export const flushNotes = () => { for (const r of flushers) { const el = r.deref(); el ? el.flush() : flushers.delete(r); } };
export function openDetail(id, focusNote) {
  const s = songs.get(id); if (!s) return; const form = songForm(s);
  openSheet(s.title, form, [], { onClose: () => form.flush() });
  if (focusNote) $('textarea', form).focus({ preventScroll: true });
}
/* ---------- Độ khó và cảm giác ---------- */
function tagPicker(from, onPick) {
  const v = { diff: from.diff ?? null, moods: [...(from.moods || [])] };
  const el = node(`<div><div class="group"><div class="label"><span>Độ khó</span><output></output></div><div class="star-row" role="group" aria-label="Độ khó">${[1, 2, 3, 4, 5].map(n => `<button type="button" data-n="${n}" aria-label="${n} sao">${icon('star')}</button>`).join('')}</div></div>
    <div class="group"><div class="label">Cảm giác</div><div class="wrap moods">${Object.entries(MOODS).map(([k, n]) => `<button type="button" class="chip" data-m="${k}">${n}</button>`).join('')}</div></div></div>`);
  const show = () => {
    $$('[data-n]', el).forEach(b => { b.classList.toggle('lit', +b.dataset.n <= v.diff); b.setAttribute('aria-pressed', +b.dataset.n === v.diff); });
    $('output', el).textContent = v.diff ? `${v.diff}/5` : 'Chưa chọn';
    $$('[data-m]', el).forEach(b => b.setAttribute('aria-pressed', v.moods.includes(b.dataset.m)));
  };
  el.setDiff = n => { v.diff = n; show(); onPick(v); };
  el.addEventListener('click', e => {
    const n = e.target.closest('[data-n]'), m = e.target.closest('[data-m]'); if (!n && !m) return;
    if (e.detail) (n || m).blur();
    if (n) return el.setDiff(+n.dataset.n);
    const k = m.dataset.m; v.moods = Object.keys(MOODS).filter(x => (x === k) !== v.moods.includes(x)); show(); onPick(v);
  });
  show(); return el;
}
let approving = null;
export const closeApprove = () => { if (approving != null && approving !== current()?.id) closeSheet(); };
export function openApprove(id) {
  const s = songs.get(id); if (!s || approving === id) return;
  let v = { diff: mark(id).diff ?? null, moods: mark(id).moods || [] }, sent = false;
  const done = button('Duyệt', 'primary', async () => {
    if (sent || !v.diff) return; sent = true; await closeSheet();
    if (current()?.id === id) act(statusOf(id) === 'love' ? 'love' : 'keep', { diff: v.diff, moods: [...v.moods], pack: pick.value });
  }, 'check');
  const slot = node(`<label class="field pick"><select aria-label="Pack">${packOptions(id)}</select>${icon('expand_more')}</label>`), pick = $('select', slot); pick.onchange = () => pick.blur();
  const picker = tagPicker(v, x => { v = x; done.disabled = !v.diff; }); done.disabled = !v.diff;
  const keys = e => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.target.matches?.('input,textarea,select')) return;
    const star = /^[1-5]$/.test(e.key); if (!star && (e.key !== 'Enter' || e.target.closest?.('button'))) return;
    e.preventDefault(); e.stopPropagation(); if (star) picker.setDiff(+e.key); else if (!e.repeat) done.click();
  };
  openSheet('Duyệt bài này', picker, [slot, done], { onClose: () => { approving = null; removeEventListener('keydown', keys, true); } });
  approving = id; addEventListener('keydown', keys, true);
}
export function openNote(id) {
  if (isWide()) { go('listen'); setTimeout(() => $('#now-form textarea')?.focus(), 30); } else openDetail(id, true);
}

/* ---------- Bộ lọc ---------- */
export function openFilter({ filter, browse, apply } = {}) {
  let source = browse ? 'new' : state.deck.source, f = structuredClone(filter || state.deck.filter), all = false;
  const chip = (group, v, label, on) => `<button type="button" class="chip" data-g="${group}" data-v="${esc(v)}" aria-pressed="${on}">${esc(label)}</button>`;
  const el = node('<div></div>'), go1 = button('', 'primary', async () => {
    await closeSheet(); if (browse) apply(f); else { setSource(source, source === 'new' ? f : null); go('listen'); }
  }), clear = button('Xóa lọc', 'text', () => { const q = f.q; f = emptyFilter(); if (browse) f.q = q; draw(); });
  const count = () => {
    const n = browse ? [...songs.values()].filter(matcher(f, statusOf, mark)).length : pool(source, source === 'later' ? null : matcher(f)).length;
    go1.textContent = browse ? `Xem ${fmt(n)} bài` : `Nghe ${fmt(n)} bài`; go1.disabled = !n; clear.hidden = source === 'later';
  };
  const numv = s => { const n = parseFloat(String(s).replace(',', '.')); return Number.isFinite(n) && n >= 0 ? n : null; };
  function draw() {
    const y = bodyEl.scrollTop, evs = all ? events : events.filter(([e], i) => i < 12 || f.events.includes(e));
    el.innerHTML = `${browse ? '' : `<div class="group"><div class="seg" role="group" aria-label="Nguồn">
      <button type="button" data-src="new" aria-pressed="${source === 'new'}">Bài chưa nghe</button><button type="button" data-src="later" aria-pressed="${source === 'later'}">Bài để sau (${fmt(pool('later').length)})</button></div></div>`}
      ${source === 'later' ? '<p class="help">Bài chờ lâu nhất phát trước. Bộ lọc chỉ dùng cho bài chưa nghe.</p>' : `
      ${f.q && !browse ? `<div class="group"><div class="wrap"><button type="button" class="chip" data-g="q" aria-pressed="true">“${esc(f.q)}”${icon('close')}</button></div></div>` : ''}
      <div class="group"><div class="label">Gợi ý</div><div class="wrap">${Object.entries(PRESETS).map(([k, p]) => chip('preset', k, p.name, f.preset === k)).join('')}</div>${f.preset ? `<p class="help">${PRESETS[f.preset].hint}.</p>` : ''}</div>
      <div class="group"><div class="label">Hạng</div><div class="wrap">${RANKS.map(r => chip('ranks', r, r || 'Chưa xếp', f.ranks.includes(r))).join('')}</div></div>
      <div class="group"><div class="label">BPM</div><div class="pair field"><input inputmode="decimal" data-n="bpmMin" placeholder="Từ" aria-label="BPM từ" value="${f.bpmMin ?? ''}">–<input inputmode="decimal" data-n="bpmMax" placeholder="Đến" aria-label="BPM đến" value="${f.bpmMax ?? ''}"></div><p class="help">Chỉ ${fmt([...songs.values()].filter(s => s.bpmMin != null).length)} bài có BPM. Bài thiếu BPM sẽ bị ẩn khi lọc.</p></div>
      <div class="group"><div class="label">Lượt xem</div><div class="wrap" style="margin-bottom:10px">${[['0-999', 'Dưới 1.000'], ['1000-30000', '1.000–30.000'], ['30001-', 'Trên 30.000']].map(([v, n]) => chip('views', v, n, `${f.viewMin ?? ''}-${f.viewMax ?? ''}` === v)).join('')}</div>
        <div class="pair field"><input inputmode="numeric" data-n="viewMin" placeholder="Từ" aria-label="Lượt xem từ" value="${f.viewMin ?? ''}">–<input inputmode="numeric" data-n="viewMax" placeholder="Đến" aria-label="Lượt xem đến" value="${f.viewMax ?? ''}"></div></div>
      <div class="group"><label class="field"><span>Nghệ sĩ</span><input data-t="artist" autocomplete="off" spellcheck="false" placeholder="Một phần tên cũng được" value="${esc(f.artist)}"></label><div class="wrap" id="f-artists" style="margin-top:8px"></div></div>
      <div class="group"><div class="label">Event</div><div class="wrap">${evs.map(([e]) => chip('events', e, e, f.events.includes(e))).join('')}${all ? '' : `<button type="button" class="chip" data-g="all">Tất cả ${events.length} event</button>`}</div></div>
      <div class="group"><div class="label">Hạng trong BOF</div><div class="wrap">${[['top50', 'Top 50'], ['51', 'Ngoài top 50'], ['201', '201 trở đi'], ['300-400', '300–400']].map(([v, n]) => chip('bof', v, n, f.bof === v)).join('')}</div></div>
      ${browse ? `<div class="group"><div class="label">Đánh giá</div><div class="wrap">${[['none', 'Chưa đánh giá'], ...Object.entries(STATUS).map(([k, v]) => [k, v.name])].map(([v, n]) => chip('status', v, n, f.status === v)).join('')}</div></div>
      <div class="group"><div class="label">Độ khó đã chấm</div><div class="wrap">${[1, 2, 3, 4, 5].map(n => chip('diffs', n, `${n} sao`, f.diffs.includes(n))).join('')}</div></div>
      <div class="group"><div class="label">Cảm giác</div><div class="wrap">${Object.entries(MOODS).map(([k, n]) => chip('moods', k, n, f.moods.includes(k))).join('')}</div></div>` : ''}`}`;
    bodyEl.scrollTop = y; count();
  }
  let names;
  function suggest() {
    const q = norm(f.artist).trim(), box = $('#f-artists', el); if (!q) { box.innerHTML = ''; return; }
    if (!names) { names = new Map(); for (const s of songs.values()) if (s.artist) names.set(s.artist, (names.get(s.artist) || 0) + 1); }
    box.innerHTML = [...names].filter(([n]) => norm(n).includes(q) && n !== f.artist).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([n]) => chip('artist', n, n.length > 32 ? n.slice(0, 31) + '…' : n, false)).join('');
  }
  el.addEventListener('input', e => {
    const { n, t } = e.target.dataset; if (n) f[n] = n.startsWith('view') ? numv(e.target.value.replace(/[.\s]/g, '')) : numv(e.target.value); if (t) { f[t] = e.target.value; suggest(); } count();
  });
  el.addEventListener('click', e => {
    const src = e.target.closest('[data-src]'), b = e.target.closest('[data-g]');
    if (src) { source = src.dataset.src; return draw(); } if (!b) return;
    const { g, v } = b.dataset;
    if (g === 'all') all = true; else if (g === 'q') f.q = '';
    else if (g === 'diffs') f.diffs = f.diffs.includes(+v) ? f.diffs.filter(x => x !== +v) : [...f.diffs, +v];
    else if (g === 'ranks' || g === 'events' || g === 'moods') f[g] = f[g].includes(v) ? f[g].filter(x => x !== v) : [...f[g], v];
    else if (g === 'views') { const on = b.getAttribute('aria-pressed') === 'true', [a, z] = v.split('-'); f.viewMin = on ? null : +a; f.viewMax = on || !z ? null : +z; }
    else f[g] = f[g] === v ? '' : v;
    draw();
  });
  draw(); openSheet(browse ? 'Bộ lọc' : 'Chọn nhạc để nghe', el, [clear, go1]);
}

/* ---------- Thiết lập nghe ---------- */
function slider(key, label) {
  const g = node(`<div class="group"><div class="label"><span>${label}</span><output></output></div><input class="slider" type="range" min="0" max="90" step="5" aria-label="${label}"></div>`), i = $('input', g);
  const show = () => { i.style.setProperty('--v', i.value / 90 * 100 + '%'); $('output', g).textContent = +i.value ? `${i.value}% thời lượng` : 'Từ đầu'; };
  i.value = state.settings[key]; show(); i.oninput = show;
  i.onchange = () => { state.settings[key] = +i.value; saveSettings(); player.reapply(); }; return g;
}
function toggle(key, label, help, after) {
  const t = node(`<label class="toggle"><span>${label}${help ? `<small>${help}</small>` : ''}</span><input type="checkbox" role="switch"></label>`), i = $('input', t);
  i.checked = state.settings[key]; i.onchange = () => { state.settings[key] = i.checked; saveSettings(); after?.(); }; return t;
}
function segment(key, items, after) {
  const s = node(`<div class="seg" role="group">${items.map(([v, n]) => `<button type="button" data-v="${v}">${n}</button>`).join('')}</div>`);
  const paint = () => $$('button', s).forEach((b, i) => b.setAttribute('aria-pressed', state.settings[key] === items[i][0]));
  $$('button', s).forEach((b, i) => b.onclick = () => { state.settings[key] = items[i][0]; saveSettings(); paint(); after?.(); }); paint(); return s;
}
export function setLength(n) { state.settings.length = n; saveSettings(); drawLength(); player.reapply(); }
export function openPlayback() {
  const el = node('<div></div>');
  const draw = () => {
    const len = node('<div class="group"></div>'), end = node('<div class="group"><div class="label">Khi hết đoạn</div></div>');
    len.append(segment('length', [[15, '15s'], [30, '30s'], [45, '45s'], [60, '60s'], [0, 'Full']], () => { drawLength(); player.reapply(); draw(); }));
    end.append(segment('onEnd', [['stop', 'Dừng lại'], ['loop', 'Lặp lại']]));
    el.replaceChildren(len, slider(state.settings.length ? 'startPreview' : 'startFull', 'Bắt đầu từ'), end,
      toggle('autoNext', 'Tự chuyển bài sau khi đánh giá'), toggle('skipBroken', 'Tự bỏ qua video lỗi', 'Chờ 5 giây trước khi chuyển'));
  };
  draw(); openSheet('Đoạn nghe thử', el);
}

/* ---------- Cài đặt ---------- */
export function openSettings() {
  const el = node('<div></div>'), theme = node('<div class="group"><div class="label">Giao diện</div></div>'), color = node('<div class="group"><div class="label">Màu</div></div>');
  theme.append(segment('theme', [['auto', 'Hệ thống'], ['light', 'Sáng'], ['dark', 'Tối'], ['black', 'AMOLED']], retheme));
  const dyn = node('<label class="toggle"><span>Màu theo ảnh bìa<small>Đổi theo từng bài đang nghe</small></span><input type="checkbox" role="switch"></label>'), sw = node('<div class="swatches"></div>');
  const paint = () => {
    const c = state.settings.color; $('input', dyn).checked = c === 'dynamic'; sw.hidden = c === 'dynamic';
    sw.innerHTML = SWATCHES.map((s, i) => `<button type="button" class="swatch" style="--c:${tone(s.h, s.c, 45)}" data-i="${i}" aria-label="${s.name}" aria-pressed="${c.h === s.h}">${icon('check')}</button>`).join('');
  };
  const setColor = c => { state.settings.color = c; saveSettings(); retheme(); paint(); };
  $('input', dyn).onchange = e => setColor(e.target.checked ? 'dynamic' : { h: SWATCHES[0].h, c: SWATCHES[0].c });
  sw.onclick = e => { const b = e.target.closest('[data-i]'); if (b) { const { h, c } = SWATCHES[b.dataset.i]; setColor({ h, c }); } };
  paint(); color.append(dyn, sw);
  const data = node('<div class="group"><div class="label">Dữ liệu</div><p class="help" style="margin:0 0 12px">Tiến độ chỉ nằm trong trình duyệt này. Hãy sao lưu trước khi đổi máy hoặc xóa dữ liệu trình duyệt.</p><div class="stackbtn"></div></div>');
  $('.stackbtn', data).append(
    button('Sao lưu ra JSON', '', saveBackup, 'download'), button('Nhập bản sao lưu', '', () => $('#file').click(), 'upload'),
    button('Kết nối Google Sheets', '', openConnect, 'sync'), button('Xuất danh sách CSV, TSV', '', () => openExport(), 'library_music'), button(`Bài đã dùng trong game${state.used.size ? ` (${state.used.size})` : ''}`, '', openUsed, 'block'),
    button('Xóa toàn bộ tiến độ', 'danger', confirmReset, 'delete'));
  el.append(theme, color);
  if (navigator.vibrate && matchMedia('(pointer:coarse)').matches) el.append(node('<div class="group"></div>')), el.lastChild.append(toggle('haptics', 'Rung khi vuốt'));
  el.append(data); openSheet('Cài đặt', el);
}
function saveBackup() { flushNotes(); download(backup(), `tham-nhac-bms-${today()}.json`, 'application/json'); snack('Đã tạo bản sao lưu'); }
function confirmReset() {
  const n = state.marks.size;
  openSheet('Xóa toàn bộ tiến độ?', node(`<p>${fmt(n)} bài có đánh giá hoặc ghi chú sẽ mất và không thể hoàn tác. Cài đặt và danh sách bài đã dùng được giữ lại.</p>`),
    [button('Sao lưu trước', '', saveBackup), button('Xóa', 'danger', async () => { resetAll(); await closeSheet(); snack('Đã xóa tiến độ'); })]);
}
function openUsed() {
  const el = node(`<div><p class="help" style="margin:0 0 12px">Dán cột Mã bài từ Google Sheets. Những bài này sẽ không xuất hiện khi nghe ngẫu nhiên.</p><textarea class="note" rows="8" inputmode="numeric" aria-label="Mã bài đã dùng" placeholder="323&#10;1406&#10;974"></textarea><p class="help"></p></div>`), t = $('textarea', el);
  const parse = () => [...new Set((t.value.match(/\d+/g) || []).map(Number))];
  const show = () => { const ids = parse(), bad = ids.filter(i => !songs.has(i)); $('.help:last-child', el).textContent = `${fmt(ids.length - bad.length)} bài hợp lệ${bad.length ? `, bỏ qua ${bad.length} mã không có trong danh sách` : ''}`; };
  t.value = [...state.used].join('\n'); t.oninput = show; show();
  openSheet('Bài đã dùng trong game', el, [button('Lưu', 'primary', async () => {
    state.used = new Set(parse().filter(i => songs.has(i))); saveUsed(); changed('used'); await closeSheet(); snack(`Đã lưu ${state.used.size} bài`);
  })]);
}
$('#file').onchange = async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  let d; try { d = readBackup(await file.text(), file.lastModified); } catch (err) { return snack(err.message); }
  const run = replace => async () => { const n = restore(d, replace); await closeSheet(); snack(`Đã nhập ${fmt(n)} bài`); };
  openSheet('Nhập bản sao lưu', node(`<p>Tệp có ${fmt(d.marks.length)} bài${d.old ? ' từ bản Thẩm nhạc cũ. “Cân nhắc” sẽ thành “Để sau”' : ''}. Khi gộp, bài trùng sẽ lấy đánh giá mới hơn.${state.marks.size ? ` Trên máy đang có ${fmt(state.marks.size)} bài.` : ''}</p>`),
    [...(state.marks.size ? [button('Thay thế hết', 'danger', run(true))] : []), button(state.marks.size ? 'Gộp' : 'Nhập', 'primary', run(false))]);
};

/* ---------- Xuất ---------- */
const HEAD = ['Mã BMS', 'Rank', 'Tên bài', 'Artist', 'Event', 'BPM min', 'BPM max', 'View', 'Link YouTube', 'Đánh giá', 'Độ khó', 'Cảm giác', 'Ghi chú', 'Pack', 'Hard', 'Hạng BOF', 'Thể loại', 'Ngày đánh giá'];
const rowsOf = list => list.map(s => { const m = mark(s.id); return [s.id, s.rank, s.title, s.artist, s.event, s.bpmMin, s.bpmMax, s.views, s.yt ? watchUrl(s) : '', STATUS[m.s]?.name, m.diff, moodText(m), m.note, m.pack, m.level, s.bof, s.genre, m.s && m.at ? new Date(m.at).toLocaleDateString('sv-SE') : '']; });
/* Dấu ' chặn bảng tính hiểu nhầm tên bài như "-45" hay "=…" thành số hoặc công thức. */
const safe = v => typeof v === 'number' ? String(v) : String(v ?? '').replace(/^(\s*[=+@-])/, "'$1");
export const toCSV = list => '﻿' + [HEAD, ...rowsOf(list)].map(r => r.map(v => `"${safe(v).replaceAll('"', '""')}"`).join(',')).join('\r\n');
export const toTSV = list => [HEAD, ...rowsOf(list)].map(r => r.map(v => safe(v).replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\n');
export function openExport(fixed) {
  flushNotes();
  const pick = new Set(['love', 'keep']), el = node(`<div>${fixed ? `<p class="group">${fmt(fixed.length)} bài trong kết quả tìm kiếm, kèm đánh giá và ghi chú của bạn.</p>` : `<div class="group"><div class="label">Nhóm</div><div class="wrap">${['love', 'keep', 'later', 'reject'].map(k => `<button type="button" class="chip" data-k="${k}">${STATUS[k].name}<small>${fmt(tabSongs(k).length)}</small></button>`).join('')}</div></div>`}
    <div class="group stackbtn"></div><p class="help">Chín cột đầu trùng thứ tự với trang BMS trong Google Sheets, bắt đầu bằng Mã BMS.</p></div>`);
  const list = () => fixed || [...pick].flatMap(k => tabSongs(k)), name = ext => `bms-${fixed ? 'ket-qua' : 'da-chon'}-${today()}.${ext}`;
  const btns = [
    button('Sao chép để dán vào Google Sheets', 'primary', async () => snack(await copyText(toTSV(list())) ? `Đã sao chép ${fmt(list().length)} bài` : 'Trình duyệt không cho sao chép'), 'content_copy'),
    button('Chỉ sao chép ID', '', async () => snack(await copyText(list().map(s => s.id).join('\n')) ? `Đã sao chép ${fmt(list().length)} ID` : 'Trình duyệt không cho sao chép'), 'content_copy'),
    button('Tải CSV', '', () => download(toCSV(list()), name('csv'), 'text/csv;charset=utf-8'), 'download'),
    button('Tải TSV', '', () => download(toTSV(list()), name('tsv'), 'text/tab-separated-values;charset=utf-8'), 'download')];
  $('.stackbtn', el).append(...btns);
  const paint = () => { $$('[data-k]', el).forEach(b => b.setAttribute('aria-pressed', pick.has(b.dataset.k))); btns.forEach(b => b.disabled = !list().length); }; paint();
  el.addEventListener('click', e => { const k = e.target.closest('[data-k]')?.dataset.k; if (k) { pick.has(k) ? pick.delete(k) : pick.add(k); paint(); } });
  openSheet('Xuất danh sách', el);
}

export function openKeys() {
  const k = [['←', 'Không'], ['→', 'Duyệt'], ['1 – 5, Enter', 'Trong bảng duyệt: chọn độ khó, xác nhận'], ['↑', 'Yêu thích'], ['↓', 'Để sau, hoặc bài tiếp'], ['Z', 'Hoàn tác'], ['Space', 'Phát, tạm dừng'], ['R', 'Nghe lại đoạn thử'], ['J', 'Lùi 5 giây'], ['L', 'Tới 5 giây'], ['1 – 5', 'Độ dài đoạn: 15, 30, 45, 60 giây, Full'], ['N', 'Ghi chú'], ['C', 'Sao chép ID'], ['O', 'Mở YouTube'], ['/', 'Tìm kiếm'], ['Esc', 'Đóng bảng, rời ô nhập']];
  openSheet('Phím tắt', node(`<div class="keys">${k.map(([a, b]) => `<span><kbd>${a}</kbd></span><span>${b}</span>`).join('')}</div>`));
}
