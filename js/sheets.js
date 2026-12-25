import { $, $$, esc, icon, badge, fmt, clamp, langAttr, copyText, download, today, snack } from './util.js';
import { songs, original, events, RANKS, PRESETS, emptyFilter, matcher, bpmText, watchUrl, searchUrl, pageUrl, norm } from './songs.js';
import { state, STATUS, MOODS, moodText, mark, statusOf, patch, rate, pool, saveSettings, saveUsed, backup, readBackup, restore, fillMarks, setFix, resetAll, changed } from './store.js';
import { act, audition, copyId, openYouTube, current, isWide, setSource, retheme, drawLength, refresh } from './listen.js';
import * as packs from './packs.js';
import * as player from './player.js';
import { SWATCHES, tone } from './theme.js';
import { go } from './main.js';
import { searchFor, tabSongs } from './lists.js';
import { exportPacks, importPacks } from './packview.js';
import { safe, csvText, readCSV } from './csv.js';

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

export const node = html => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
export const button = (label, cls, fn, ic) => { const b = node(`<button type="button" class="btn ${cls}">${ic ? icon(ic) : ''}${esc(label)}</button>`); b.onclick = fn; return b; };

/* ---------- Pack ---------- */
function packOptions(id) {
  const now = packs.packOf(mark(id)), known = packs.find(now);
  return `<option value="">Chưa xếp pack</option>${now && !known ? `<option selected>${esc(now)}</option>` : ''}${packs.groups().flat().map(p => {
    return `<option value="${esc(p.name)}"${p.name === now ? ' selected' : ''}>${esc(packs.label(p))} (${p.slots.length} bài)</option>`;
  }).join('')}`;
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
      <button class="btn" type="button" data-do="copy">${icon('content_copy')}ID ${s.id}</button>
      <button class="btn" type="button" data-do="meta">${icon('edit_note')}Sửa thông tin</button></div>
    <dl class="group data">
      <dt>Nghệ sĩ</dt><dd>${s.artist ? `<button type="button" class="linkish" data-do="artist"${langAttr(s.artist)}>${esc(s.artist)}</button>` : '<button type="button" class="linkish" data-do="meta">Thêm nghệ sĩ</button>'}</dd>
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
  note.oninput = later('note'); level.oninput = later('level'); pack.onchange = () => { dirty.add('pack'); save(); paint(); };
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
    if (a === 'meta') { el.flush(); openMeta(s.id, compact); }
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
/* Danh sách pack để chọn, chia theo thư mục. Bấm lại pack đang chọn để bỏ. */
function packPicker(now, onPick) {
  const types = new Map(); for (const g of packs.groups()) types.set(g[0].type, [...(types.get(g[0].type) || []), ...g]);
  const el = node(`<div>${types.size ? [...types].map(([t, l]) => `<div class="group"><div class="label">${esc(t || 'Chưa phân loại')}</div><div class="picks choose">${l.map(p => `<button type="button" data-p="${esc(p.name)}"><span><b>${esc(p.parent ? `${p.parent} · Ending` : p.name)}</b><small>${esc([packs.codeOf(p), `${fmt(p.slots.length)} bài`].filter(Boolean).join(' · '))}</small></span>${icon('check')}</button>`).join('')}</div></div>`).join('') : '<p>Chưa có pack nào. Bạn tạo pack ở tab Pack nhé.</p>'}</div>`);
  const show = () => $$('[data-p]', el).forEach(b => b.setAttribute('aria-pressed', b.dataset.p === now)); show();
  el.onclick = e => { const b = e.target.closest('[data-p]'); if (!b) return; if (e.detail) b.blur(); now = now === b.dataset.p ? '' : b.dataset.p; show(); onPick(now); };
  return el;
}
export function openApprove(id) {
  const s = songs.get(id); if (!s || approving === id) return;
  let v = { diff: mark(id).diff ?? null, moods: mark(id).moods || [] }, pack = packs.packOf(mark(id)), sent = false;
  const done = button('Duyệt', 'primary', async () => {
    if (sent || done.disabled) return; sent = true; await closeSheet();
    if (current()?.id === id) act(statusOf(id) === 'love' ? 'love' : 'keep', { diff: v.diff, moods: [...v.moods], pack });
  }, 'check');
  // Đã chọn pack thì khỏi cần chấm sao.
  const paint = () => { const p = packs.find(pack); done.disabled = !v.diff && !p; done.lastChild.textContent = p ? `Duyệt vào ${p.parent ? 'Ending' : packs.codeOf(p) || p.name}` : 'Duyệt'; };
  const picker = tagPicker(v, x => { v = x; paint(); }), choose = packPicker(pack, x => { pack = x; paint(); });
  const tabs = node('<div class="seg small" role="group" aria-label="Duyệt"><button type="button" data-tab="0">Đánh giá</button><button type="button" data-tab="1">Thêm vào pack</button></div>');
  const tab = n => { picker.hidden = n !== 0; choose.hidden = n !== 1; $$('[data-tab]', tabs).forEach(b => b.setAttribute('aria-pressed', +b.dataset.tab === n)); $('#sheet-body').scrollTop = 0; };
  tabs.onclick = e => { const b = e.target.closest('[data-tab]'); if (b) { if (e.detail) b.blur(); tab(+b.dataset.tab); } };
  const keys = e => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.target.matches?.('input,textarea,select')) return;
    const star = /^[1-5]$/.test(e.key); if (!star && (e.key !== 'Enter' || e.target.closest?.('button'))) return;
    e.preventDefault(); e.stopPropagation(); if (star) { tab(0); picker.setDiff(+e.key); } else if (!e.repeat) done.click();
  };
  const body = node('<div class="approve"></div>'); body.append(tabs, picker, choose); paint();
  openSheet('Duyệt bài này', body, [done], { onClose: () => { approving = null; removeEventListener('keydown', keys, true); } });
  tab(0); approving = id; addEventListener('keydown', keys, true);
}
/* Sửa tên, nghệ sĩ, thể loại, BPM. Mở từ đâu thì xong quay về đó. */
function openMeta(id, compact) {
  const s = songs.get(id), o = original(id), edited = state.fixes.has(id), back = () => compact ? closeSheet() : openDetail(id), num = v => v == null ? '' : String(v).replace('.', ',');
  const field = (k, label, v, extra = '') => `<label class="field"><span>${label}</span><input data-k="${k}" autocomplete="off" spellcheck="false" value="${esc(v)}" ${extra}></label>`;
  const el = node(`<div><div class="group">${field('title', 'Tên bài', s.title, 'maxlength="200"')}</div><div class="group">${field('artist', 'Nghệ sĩ', s.artist, 'maxlength="200"')}</div><div class="group">${field('genre', 'Thể loại', s.genre, 'maxlength="100"')}</div>
    <div class="group two">${field('lo', 'BPM thấp nhất', num(s.bpmMin), 'inputmode="decimal" maxlength="8"')}${field('hi', 'BPM cao nhất', num(s.bpmMax), 'inputmode="decimal" maxlength="8" placeholder="Như bên trái"')}</div>
    <div class="group"><a class="btn" href="${esc(searchUrl(o))}" target="_blank" rel="noopener">${icon('travel_explore')}Tìm trên YouTube</a></div><p class="help" role="status">${edited ? 'Bài này đã được bạn sửa.' : ''}</p></div>`);
  const val = k => $(`[data-k=${k}]`, el).value.trim(), bpm = k => { const t = val(k).replace(',', '.'); return t ? Number(t) : null; }, say = t => { $('[role=status]', el).textContent = t; };
  const save = button('Lưu', 'primary', async () => {
    const lo = bpm('lo') ?? bpm('hi'), hi = bpm('hi') ?? lo;
    if (!val('title')) return say('Tên bài đang trống.');
    if ([lo, hi].some(v => v != null && !(v > 0 && v < 10000))) return say('BPM phải là số, ví dụ 174.');
    // Không đụng tới BPM thì giữ nguyên, kể cả dấu "chưa xác nhận".
    setFix(id, { title: val('title'), artist: val('artist'), genre: val('genre'), ...(lo !== s.bpmMin || hi !== s.bpmMax ? { bpmMin: lo, bpmMax: hi } : state.fixes.get(id) && 'bpmMin' in state.fixes.get(id) ? { bpmMin: s.bpmMin, bpmMax: s.bpmMax } : {}) });
    await back(); snack('Đã lưu thông tin bài');
  }, 'check');
  el.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing && e.target.matches('input')) { e.preventDefault(); save.click(); } });
  openSheet('Sửa thông tin', el, [button('Quay lại', 'text', back, 'arrow_back'), ...(edited ? [button('Bản gốc', '', async () => { setFix(id, null); await back(); snack('Đã trả về thông tin gốc'); }, 'undo')] : []), save]);
  if (!s.artist) $('[data-k=artist]', el).focus({ preventScroll: true });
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
  const data = node('<div class="group"><div class="label">Dữ liệu</div><p class="help" style="margin:0 0 12px">Tiến độ và pack chỉ nằm trong trình duyệt này. Hãy sao lưu trước khi đổi máy hoặc xóa dữ liệu trình duyệt.</p><div class="stackbtn"></div></div>');
  $('.stackbtn', data).append(
    button('Sao lưu ra JSON', '', saveBackup, 'download'), button('Nhập từ JSON hoặc CSV', '', () => $('#file').click(), 'upload'),
    button('Xuất bài đã đánh giá ra CSV', '', () => openExport(), 'library_music'), ...(state.packs.length ? [button('Xuất pack ra CSV', '', exportPacks, 'folder')] : []), button(`Bài đã dùng trong game${state.used.size ? ` (${state.used.size})` : ''}`, '', openUsed, 'block'),
    button('Xóa toàn bộ tiến độ', 'danger', confirmReset, 'delete'));
  el.append(theme, color);
  if (navigator.vibrate && matchMedia('(pointer:coarse)').matches) el.append(node('<div class="group"></div>')), el.lastChild.append(toggle('haptics', 'Rung khi vuốt'));
  el.append(data); openSheet('Cài đặt', el);
}
function saveBackup() { flushNotes(); download(backup(), `tham-nhac-bms-${today()}.json`, 'application/json'); snack('Đã tạo bản sao lưu'); }
function confirmReset() {
  const n = state.marks.size;
  openSheet('Xóa toàn bộ tiến độ?', node(`<p>${fmt(n)} bài có đánh giá hoặc ghi chú sẽ mất và không thể hoàn tác. Pack, cài đặt và danh sách bài đã dùng được giữ lại.</p>`),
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
export const warnText = w => w.length ? `<p class="help">${fmt(w.length)} ô bị bỏ qua:<br>${w.slice(0, 8).map(esc).join('<br>')}${w.length > 8 ? '<br>…' : ''}</p>` : '';
$('#file').onchange = async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  const text = await file.text(), json = /^\uFEFF?\s*[{[]/.test(text);
  let d; try { d = (json ? readBackup : readCSV)(text, file.lastModified); } catch (err) { return snack(err.message); }
  if (d.kind === 'packs') return importPacks(d);
  if (d.kind === 'songs') return openSheet('Nhập bài đã đánh giá', node(`<div><p>Tệp có ${fmt(d.marks.length)} bài. Bài đã có đánh giá trên máy thì giữ nguyên, chỉ điền phần còn thiếu.</p>${warnText(d.warn)}</div>`),
    [button('Nhập', 'primary', async () => { fillMarks(d.marks); await closeSheet(); snack(`Đã nhập ${fmt(d.marks.length)} bài`); }, 'upload')]);
  const run = replace => async () => { const n = restore(d, replace); await closeSheet(); snack(`Đã nhập ${fmt(n)} bài`); };
  openSheet('Nhập bản sao lưu', node(`<p>Tệp có ${fmt(d.marks.length)} bài đã đánh giá${d.packs?.length ? ` và ${fmt(d.packs.length)} pack` : ''}${d.old ? ' từ bản Thẩm nhạc cũ. “Cân nhắc” sẽ thành “Để sau”' : ''}. Khi gộp, bài trùng sẽ lấy đánh giá mới hơn.${state.marks.size ? ` Trên máy đang có ${fmt(state.marks.size)} bài.` : ''}</p>`),
    [...(state.marks.size || state.packs.length ? [button('Thay thế hết', 'danger', run(true))] : []), button(state.marks.size || state.packs.length ? 'Gộp' : 'Nhập', 'primary', run(false))]);
};

/* ---------- Xuất ---------- */
const HEAD = ['Mã BMS', 'Rank', 'Tên bài', 'Artist', 'Event', 'BPM min', 'BPM max', 'View', 'Link YouTube', 'Đánh giá', 'Độ khó', 'Cảm giác', 'Ghi chú', 'Pack', 'Hard', 'Hạng BOF', 'Thể loại', 'Ngày đánh giá'];
const rowsOf = list => list.map(s => { const m = mark(s.id); return [s.id, s.rank, s.title, s.artist, s.event, s.bpmMin, s.bpmMax, s.views, s.yt ? watchUrl(s) : '', STATUS[m.s]?.name, m.diff, moodText(m), m.note, m.pack, m.level, s.bof, s.genre, m.s && m.at ? new Date(m.at).toLocaleDateString('sv-SE') : '']; });
export const toCSV = list => csvText(HEAD, rowsOf(list));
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
