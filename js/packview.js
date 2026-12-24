import { $, $$, esc, icon, fmt, langAttr, copyText, download, today, snack } from './util.js';
import { songs, norm, watchUrl } from './songs.js';
import { state, STATUS, mark, moodText, statusOf, saveSettings, fillMarks } from './store.js';
import * as packs from './packs.js';
import { audition, current } from './listen.js';
import { node, button, openSheet, closeSheet, flushNotes, warnText } from './sheets.js';
import { csvText, PACK_HEAD } from './csv.js';
import { rowClick, tabSongs } from './lists.js';
import { go } from './main.js';

/* CC là độ khó chính xác (13,6). Level hiện trong game là phần nguyên, từ ,6 trở lên có dấu +. */
const LV = ['Easy', 'Normal', 'Hard', 'Expert'], ccText = v => v === '' ? '–' : String(v).replace('.', ',');
const level = cc => cc === '' ? '–' : Math.floor(cc + 1e-9) + (cc % 1 > .5999 ? '+' : '');
const verOrder = (a, b) => a.localeCompare(b, 'en', { numeric: true });

/* ---------- Tab Pack ---------- */
const opened = new Set();
let mode = 'folders';
const count = g => g.reduce((x, p) => x + p.slots.length, 0);

export function draw() {
  const v = $('#view-packs'); if (v.hidden) return;
  const top = $('.scroll', v)?.scrollTop || 0;
  v.innerHTML = `<div class="view-head"><h1>Pack</h1><button class="icon-btn" type="button" data-open="settings" aria-label="Cài đặt">${icon('settings')}</button></div>
    <div class="seg tabs" role="group" aria-label="Chế độ xem">${[['folders', 'Thư mục'], ['tracks', 'Tracklist']].map(([k, t]) => `<button type="button" data-mode="${k}" aria-pressed="${mode === k}">${t}</button>`).join('')}</div>
    ${mode === 'tracks' ? trackBar() : ''}<div class="scroll">${mode === 'tracks' ? tracks() : folders()}</div>`;
  $('.scroll', v).scrollTop = top;
}
function folders() {
  const types = new Map(); for (const g of packs.groups()) types.set(g[0].type, [...(types.get(g[0].type) || []), g]);
  if (!types.size) return `<div class="none"><h2>Chưa có pack nào</h2><p>Tạo thư mục như Story hay Gacha, rồi thêm pack vào trong.</p><div class="wrap"><button type="button" class="btn primary" data-do="new-type">${icon('add')}Thư mục mới</button><button type="button" class="btn" data-do="import">${icon('upload')}Nhập CSV</button></div></div>`;
  return `<div class="folders">${[...types].map(([t, gs]) => {
    const sum = gs.reduce((x, g) => x + count(g), 0);
    return `<details class="folder" data-type="${esc(t)}"${opened.has(t) ? ' open' : ''}><summary>${icon('folder', 'fill')}<span><b>${esc(t || 'Chưa phân loại')}</b><small>${gs.length} pack, ${fmt(sum)} bài</small></span>${icon('expand_more')}</summary>
      ${gs.map(g => `<button type="button" class="pack-row" data-pack="${esc(g[0].name)}"><span><small>${esc(packs.codeOf(g[0]))}</small><b>${esc(g[0].name)}</b></span><i>${fmt(count(g))} bài</i></button>`).join('')}
      <div class="folder-foot"><button type="button" class="btn text" data-do="add-pack">${icon('add')}Thêm pack</button><button type="button" class="btn text" data-do="rename-type">Đổi tên thư mục</button></div></details>`;
  }).join('')}<div class="folder-end"><button type="button" class="btn" data-do="new-type">${icon('add')}Thư mục mới</button><button type="button" class="btn text" data-do="csv">${icon('download')}Xuất CSV</button><button type="button" class="btn text" data-do="import">${icon('upload')}Nhập CSV</button><button type="button" class="btn text" data-do="link">${icon('content_copy')}Chép link sang máy khác</button><button type="button" class="btn text" data-do="clear">${icon('delete')}Xóa hết pack</button></div></div>`;
}

/* ---------- Tracklist ---------- */
const GROUPS = [['pack', 'Theo pack'], ['type', 'Pack lớn'], ['all', 'All Song']], ORDER = [['title', 'Tên bài'], ['ver', 'Update'], ['cc', 'Độ khó']];
const view = () => { const t = state.settings.track || {}, ok = (l, x) => l.some(([k]) => k === x) ? x : l[0][0]; return { group: ok(GROUPS, t.group), diff: t.diff === 3 ? 3 : 2, sort: ok(ORDER, t.sort ?? 'ver'), desc: !!t.desc, heads: t.heads === true }; };
const setView = x => { state.settings.track = { ...view(), ...x }; saveSettings(); draw(); $('#view-packs .scroll').scrollTop = 0; };
function trackBar() {
  const o = view();
  return `<div class="seg tabs small" role="group" aria-label="Kiểu tracklist">${GROUPS.map(([k, t]) => `<button type="button" data-group="${k}" aria-pressed="${o.group === k}">${t}</button>`).join('')}</div>
    <div class="diffs" role="group" aria-label="Độ khó">${[2, 3].map(k => `<button type="button" data-diff="${k}" aria-pressed="${o.diff === k}">${LV[k]}</button>`).join('')}</div>
    <div class="strip sorts" role="group" aria-label="Sắp xếp">${ORDER.map(([k, t]) => `<button type="button" class="chip" data-sort="${k}" aria-pressed="${o.sort === k}">${t}${o.sort === k ? icon('expand_more', o.desc ? '' : 'flip') : ''}</button>`).join('')}<button type="button" class="chip heads" data-heads${o.group === 'all' && o.sort === 'title' ? ' hidden' : ''} aria-pressed="${o.heads}" aria-label="Hiện tiêu đề nhóm">Nhóm</button></div>`;
}
function tracks() {
  const o = view(), all = packs.groups().flatMap(g => g.flatMap(p => p.slots.map((s, i) => ({ s, p, i, g: g[0], end: p !== g[0] }))))
    .filter(x => (o.diff === 2 || x.s.lv[3] !== '')).map(x => ({ ...x, title: packs.slotName(x.s), cc: x.s.lv[o.diff], ver: (o.diff === 3 && x.s.xver) || x.s.ver }));
  if (!all.length) return `<div class="none"><h2>${o.diff === 3 ? 'Chưa có bài nào có Expert' : 'Chưa có bài nào trong pack'}</h2><p>${o.diff === 3 ? 'Điền CC Expert cho bài nào thì bài đó hiện ở đây.' : 'Thêm bài vào pack ở mục Thư mục.'}</p></div>`;
  const k = o.desc ? -1 : 1, name = (a, b) => a.title.localeCompare(b.title, 'ja'), cc = (a, b) => (a.cc === '') - (b.cc === '') || (a.cc === '' ? 0 : k * (a.cc - b.cc));   // bài thiếu CC luôn nằm cuối
  all.sort({ title: (a, b) => k * name(a, b), ver: (a, b) => k * verOrder(a.ver, b.ver), cc: (a, b) => cc(a, b) || name(a, b) }[o.sort]);
  const head = { pack: x => packs.label(x.g), type: x => x.g.type || 'Chưa phân loại', all: x => o.sort === 'cc' ? (x.cc === '' ? 'Chưa có CC' : `Level ${level(x.cc)}`) : o.sort === 'ver' ? `Update ${x.ver || 'chưa rõ'}` : '' }[o.group];
  const parts = new Map(); if (o.group !== 'all') for (const g of packs.groups()) parts.set(head({ g: g[0] }), []);
  for (const x of all) { const h = head(x); parts.has(h) ? parts.get(h).push(x) : parts.set(h, [x]); }
  const now = current()?.id;
  return `<div class="tracks">${[...parts].filter(([, l]) => l.length).map(([h, l]) => `<section>${h && o.heads ? `<h2><span>${esc(h)}</span><small>${fmt(l.length)} bài</small></h2>` : ''}${l.map(x => row(x, o, now)).join('')}</section>`).join('')}</div>`;
}
function row({ s, p, i, g, end, title, cc, ver }, o, now) {
  const song = songs.get(s.id), sub = [song?.artist || s.artist, !(o.group === 'pack' && o.heads) && packs.codeOf(g).split('–')[0], end && 'Ending', o.sort === 'ver' && !(o.group === 'all' && o.heads) && ver && `Update ${ver}`].filter(Boolean).join(' · ');
  return `<div class="row static${s.id === now ? ' now' : ''}"><button class="row-main" type="button" ${song ? `data-song="${s.id}"` : `data-slot="${i}" data-in="${esc(p.name)}"`}>
    <span class="row-text"><span class="row-title" style="display:block"${langAttr(title)}>${esc(title)}</span><span class="row-sub" style="display:block">${esc(sub)}</span></span>
    <span class="level" aria-label="${LV[o.diff]} ${level(cc)}, ${cc === '' ? 'chưa có CC' : `CC ${ccText(cc)}`}"><b>${level(cc).replace('+', '<sup>+</sup>')}</b>${cc === '' ? '' : `<small>${ccText(cc.toFixed(1))}</small>`}</span></button></div>`;
}

export function exportPacks() {
  flushNotes();
  const rows = packs.groups().flatMap(g => g.flatMap(p => (p.slots.length ? p.slots : [null]).map((s, i) => {
    if (!s) return PACK_HEAD.map((_, k) => [g[0].type, g[0].name, p === g[0] ? 'Chính' : 'Ending', '', p.code][k] ?? (k === 14 ? p.ver : ''));      // pack chưa có bài nào
    const song = songs.get(s.id), m = s.id ? mark(s.id) : {}, lv = k => s.lv[k] === '' ? '' : level(s.lv[k]);
    return [g[0].type, g[0].name, p === g[0] ? 'Chính' : 'Ending', i + 1, s.code, s.id ?? '', s.id ? packs.slotName(s) : '', song?.artist || s.artist, ...s.lv, lv(2), lv(3), s.ver, s.xver, STATUS[m.s]?.name, m.diff, moodText(m), m.note, m.s && m.at ? new Date(m.at).toLocaleDateString('sv-SE') : '', song?.yt ? watchUrl(song) : ''];
  })));
  if (!rows.length) return snack('Chưa có pack nào để xuất');
  download(csvText(PACK_HEAD, rows), `bms-pack-${today()}.csv`, 'text/csv;charset=utf-8'); snack(`Đã xuất ${fmt(packs.groups().length)} pack ra CSV`);
}
export function importPacks({ list, marks, warn }) {
  const n = list.reduce((x, p) => x + packs.ids(p).length, 0), g = list.filter(p => !p.parent).length, old = packs.packs().length;
  const go1 = op => async () => {
    const back = fillMarks(marks); let undo;
    try { undo = packs.edit({ op, list }); } catch (e) { back(); return snack(e.message); }
    mode = 'folders'; go('packs'); await closeSheet(); snack(`Đã nhập ${fmt(g)} pack`, 'Hoàn tác', () => { undo(); back(); });
  };
  openSheet('Nhập pack từ CSV', node(`<div><p>Tệp có ${fmt(g)} pack với ${fmt(n)} bài. Sao, mood và ghi chú trong tệp chỉ điền vào chỗ còn thiếu.</p>${old ? '<p class="help">Gộp: pack trùng tên lấy theo tệp, pack khác giữ nguyên.<br>Thay thế hết: chỉ còn các pack trong tệp.</p>' : ''}${warnText(warn)}</div>`),
    [...(old ? [button('Thay thế hết', 'danger', go1('replace'))] : []), button(old ? 'Gộp' : 'Nhập', 'primary', go1('merge'), 'upload')]);
}
async function copyLink() { try { snack(await copyText(await packs.toLink()) ? 'Đã chép link. Mở link đó trên máy kia để nhập pack.' : 'Trình duyệt không cho sao chép'); } catch { snack('Trình duyệt này không tạo được link. Hãy dùng Sao lưu trong Cài đặt.'); } }
/* Mở link có #pack=…: luôn hỏi trước khi nhập. */
export async function openLink() {
  const code = /^#pack=([\w-]+)$/.exec(location.hash)?.[1]; if (!code) return;
  history.replaceState(null, '', '#packs'); dispatchEvent(new HashChangeEvent('hashchange'));
  let list; try { list = await packs.fromLink(code); } catch (e) { console.warn(e); }
  if (!list?.length) return snack('Link pack bị thiếu hoặc hỏng');
  const n = list.reduce((x, p) => x + packs.ids(p).length, 0), old = packs.packs().length;
  openSheet('Nhập pack từ link', node(`<p>Link có ${fmt(list.length)} pack với ${fmt(n)} bài.${old ? ` ${fmt(old)} pack đang có trên máy này sẽ bị thay thế.` : ''}</p>`), [button(old ? 'Thay thế' : 'Nhập', 'primary', async () => { mode = 'folders'; run({ op: 'replace', list }); await closeSheet(); }, 'check')]);
}
export function build() {
  const v = $('#view-packs');
  v.addEventListener('toggle', e => { const t = e.target.dataset?.type; if (t) opened[e.target.open ? 'add' : 'delete'](t); }, true);
  v.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset, type = b.closest('.folder')?.dataset.type;
    if (d.mode) { mode = d.mode; draw(); $('.scroll', v).scrollTop = 0; }
    else if (d.group) setView({ group: d.group }); else if ('heads' in d) setView({ heads: !view().heads }); else if (d.diff) setView({ diff: +d.diff });
    else if (d.sort) { const o = view(); setView({ sort: d.sort, desc: o.sort === d.sort ? !o.desc : false }); }
    else if (d.pack) openPack(d.pack); else if (d.slot) openSlot(d.in, +d.slot); else if (d.song) rowClick(e);
    else ({ link: copyLink, csv: exportPacks, import: () => $('#file').click(), clear: confirmClear, 'add-pack': () => openPackForm(null, type), 'rename-type': () => openFolderForm(type), 'new-type': () => openPackForm() })[d.do]?.();
  });
}

/* ---------- Sửa pack ---------- */
const ref = (p, s) => ({ name: p.name, i: p.slots.indexOf(s) });
/* Nhiều thao tác một lúc: hàm hoàn tác của thao tác đầu đưa về trước tất cả. */
function run(ops, message = 'Đã lưu') { const [undo] = [ops].flat().map(op => packs.edit(op)); snack(message, 'Hoàn tác', () => { undo(); closeSheet(); }); }
function saving(help, ops, then, message) { try { run(ops, message); } catch (e) { help.textContent = e.message; return; } then(); }
export function openPack(name) {
  flushNotes(); const g = packs.groups().find(x => x.some(p => p.name === name)); if (!g) return closeSheet();
  const el = node(`<div>${addForm(g)}<p class="help" role="status"></p>${g.map(p => `${p === g[0] ? '' : '<div class="label sub">Ending</div>'}${p.slots.length ? '' : '<p class="help">Chưa có bài nào.</p>'}<ol class="slots">${p.slots.map((s, i) => `<li>
    <button type="button" class="slot" data-p="${esc(p.name)}" data-i="${i}"><small>${esc(s.code)}</small><b${langAttr(packs.slotName(s))}>${esc(packs.slotName(s))}</b><span>${s.lv.some(x => x !== '') ? s.lv.map(ccText).join(' / ') : ''}</span></button>
    <button type="button" class="icon-btn" data-up="${i}" data-p="${esc(p.name)}" aria-label="Đưa lên trên"${i ? '' : ' disabled'}>${icon('expand_more', 'flip')}</button></li>`).join('')}</ol>`).join('')}
    <div class="group wrap"></div></div>`), help = $('[role=status]', el), again = () => openPack(name);
  $('.group.wrap', el).append(button('Điền CC cả pack', '', () => openCC(name)), button('Tìm bài để thêm', '', () => { const p = packs.find($('[data-part]', el)?.value || g[0].name); openSlot(p.name, p.slots.length); }, 'search'),
    ...(g.length < 2 ? [button('Thêm Ending', '', () => saving(help, { op: 'addEnding', name: g[0].name }, again))] : []),
    button('Đổi tên, đổi thư mục', '', () => openPackForm(g[0])), button('Xóa pack', 'danger', () => confirmDelete(g)));
  bindAdd(el, g[0].name, help, again);
  el.addEventListener('click', e => {
    const s = e.target.closest('.slot'), u = e.target.closest('[data-up]');
    if (s) openSlot(s.dataset.p, +s.dataset.i);
    if (u) { const i = +u.dataset.up, name = u.dataset.p, y = $('#sheet-body').scrollTop; saving(help, { op: 'swap', a: { name, i: i - 1 }, b: { name, i } }, () => { again(); $('#sheet-body').scrollTop = y; }); }
  });
  openSheet(packs.label(g[0]), el, []);
}
function confirmClear() {
  const all = packs.packs(), n = count(all), g = packs.groups().length;
  openSheet('Xóa hết pack?', node(`<p>${fmt(g)} pack${n ? ` với ${fmt(n)} bài` : ''} và mọi CC đã điền sẽ bị xóa khỏi máy này. Sao, mood và ghi chú của bài vẫn giữ nguyên.</p>`),
    [button('Hủy', 'text', closeSheet), button('Xóa hết', 'danger', async () => { run({ op: 'clear' }, 'Đã xóa hết pack'); await closeSheet(); }, 'delete')]);
}
function confirmDelete(g) {
  const n = count(g);
  openSheet('Xóa pack?', node(`<p>${esc(g[0].name)}${g.length > 1 ? ' và phần Ending' : ''} sẽ bị xóa.${n ? ` ${fmt(n)} bài trong đó trở lại trạng thái chưa xếp pack, đánh giá vẫn giữ nguyên.` : ''}</p>`),
    [button('Quay lại', 'text', () => openPack(g[0].name), 'arrow_back'), button('Xóa', 'danger', async () => { run({ op: 'delPack', name: g[0].name }, 'Đã xóa pack'); await closeSheet(); }, 'delete')]);
}
function openSlot(name, i) {
  const p = packs.find(name), mk = p && i === p.slots.length, s = mk ? packs.draft(p) : p?.slots[i]; if (!s) return closeSheet();
  let id = s.id, title = mk ? '' : packs.slotName(s);
  const el = node(`<div><div class="group picked"><b></b><span class="wrap"></span></div>
    ${s.id && !songs.has(s.id) ? `<div class="group two"><label class="field"><span>Tên bài</span><input data-title maxlength="150" autocomplete="off" value="${esc(s.title)}"></label><label class="field"><span>Nghệ sĩ</span><input data-artist maxlength="150" autocomplete="off" value="${esc(s.artist)}"></label></div>` : ''}
    <div class="group"><label class="field"><span>${mk ? 'Tìm bài' : 'Đổi sang bài khác'}</span><input data-q autocomplete="off" spellcheck="false" placeholder="Tên bài, nghệ sĩ hoặc ID"></label><div class="picks"></div></div>
    <div class="group four">${LV.map((n, k) => `<label class="field"><span>${n}</span><input inputmode="decimal" maxlength="5" autocomplete="off" data-lv="${k}" value="${s.lv[k] === '' ? '' : ccText(s.lv[k])}"></label>`).join('')}</div>
    <div class="group two"><label class="field"><span>Update</span><input data-ver maxlength="12" autocomplete="off" placeholder="1.0" value="${esc(s.ver)}"></label>
      <label class="field"><span>Update có Expert</span><input data-xver maxlength="12" autocomplete="off" placeholder="Như trên" value="${esc(s.xver)}"></label></div>
    <div class="group two"><label class="field"><span>Mã</span><input data-code maxlength="20" autocomplete="off" value="${esc(s.code)}"></label>
      <label class="field pick"${mk ? ' hidden' : ''}><span>Chuyển sang pack</span><select><option value="">Giữ nguyên</option>${packs.groups().flat().filter(q => q.name !== name).map(q => `<option value="${esc(q.name)}">${esc(packs.label(q))}</option>`).join('')}</select>${icon('expand_more')}</label></div>
    <div class="group"></div><p class="help" role="status"></p></div>`), help = $('[role=status]', el), q = $('[data-q]', el), move = $('select', el), box = $('.picks', el), back = () => openPack(name);
  const setLv = v => $$('[data-lv]', el).forEach((x, k) => { x.value = v[k]; });
  const paint = () => {
    $('.picked b', el).textContent = id ? title : 'Chưa chọn bài'; $('.picked b', el).lang = id ? 'ja' : ''; move.disabled = mk || id !== s.id;
    $('.picked .wrap', el).replaceChildren(...(id && songs.get(id)?.yt ? [button('Nghe', '', async () => { await closeSheet(); audition(id); go('listen'); }, 'play_arrow')] : []));
  };
  const suggest = () => {
    const t = norm(q.value).trim(), can = x => !packs.packInApp(x.id) && x.id !== id;
    const list = t ? [...songs.values()].filter(x => can(x) && (String(x.id) === t || norm(`${x.title} ${x.artist}`).includes(t))).sort((a, b) => (String(b.id) === t) - (String(a.id) === t) || !!statusOf(b.id) - !!statusOf(a.id)) : [...tabSongs('love'), ...tabSongs('keep')].filter(can);
    box.innerHTML = list.slice(0, 6).map(x => `<button type="button" data-id="${x.id}"><b${langAttr(x.title)}>${esc(x.title)}</b><small${langAttr(x.artist)}>${esc([x.artist, mark(x.id).diff && mark(x.id).diff + ' sao'].filter(Boolean).join(' · '))}</small></button>`).join('') || (t ? '<p class="help">Không có bài phù hợp, hoặc bài đã nằm trong pack khác.</p>' : '');
  };
  q.oninput = suggest; paint(); suggest();
  box.onclick = e => { const b = e.target.closest('[data-id]'); if (!b) return; if (id !== null) setLv(['', '', '', '']); id = +b.dataset.id; title = packs.songName(id); q.value = ''; move.value = ''; paint(); suggest(); };
  const save = button('Lưu', 'primary', () => {
    const lv = $$('[data-lv]', el).map(x => { const t = x.value.trim().replace(',', '.'); return t === '' ? '' : Number(t); }), code = $('[data-code]', el).value.trim(), ver = $('[data-ver]', el).value.trim(), xver = $('[data-xver]', el).value.trim();
    if (!id) { help.textContent = 'Chọn một bài đã nhé.'; return; }
    const own = id === s.id ? { title: $('[data-title]', el)?.value, artist: $('[data-artist]', el)?.value } : {};
    // Lưu nội dung trước, chuyển pack sau: bài vừa lưu vẫn ở đúng vị trí i.
    saving(help, [{ op: 'slot', name, i, id, code, lv, ver, xver, ...own }, ...(move.value ? [{ op: 'move', name, i, to: move.value }] : [])], back);
  }, 'check');
  if (!mk) el.lastElementChild.previousElementSibling.append(button('Gỡ khỏi pack', 'danger', () => saving(help, { op: 'delSlot', name, i }, () => openPack(p.parent || name), 'Đã gỡ khỏi pack'), 'delete'));
  openSheet(mk ? 'Thêm bài' : `${s.code}, bài ${i + 1}`, el, [button('Quay lại', 'text', back, 'arrow_back'), save]);
}
/* p: sửa pack có sẵn. type: tạo pack trong thư mục đó, bỏ trống là tạo thư mục mới. */
export function openPackForm(p, type = '') {
  const types = [...new Set(packs.packs().map(x => x.type).filter(Boolean))], vers = packs.packs().flatMap(x => [x.ver, ...x.slots.map(s => s.ver)]).filter(Boolean).sort(verOrder), mk = !p && !type;
  const el = node(`<div><div class="group"><label class="field"><span>Thư mục</span><input data-f="type" maxlength="40" autocomplete="off" list="pack-types" placeholder="Story, Gacha, Event…" value="${esc(p?.type ?? type)}"></label></div>
    <div class="group"><label class="field"><span>${mk ? 'Tên pack đầu tiên' : 'Tên pack'}</span><input data-f="name" maxlength="150" autocomplete="off" value="${esc(p?.name)}"></label></div>
    ${p ? '' : `<div class="group two"><label class="field"><span>Mã pack</span><input data-f="code" maxlength="20" autocomplete="off" placeholder="ST04"></label><label class="field"><span>Update</span><input data-f="ver" maxlength="12" autocomplete="off" value="${esc(vers.at(-1) || '1.0')}"></label></div>`}
    <datalist id="pack-types">${types.map(t => `<option value="${esc(t)}">`).join('')}</datalist><p class="help" role="status">${p ? '' : mk ? 'Thư mục cần ít nhất một pack.' : 'Pack bao nhiêu bài cũng được, thêm dần sau.'}</p></div>`), help = $('[role=status]', el), val = k => $(`[data-f=${k}]`, el)?.value.trim();
  const save = button('Lưu', 'primary', () => {
    const name = val('name'), t = val('type'); if (!name || !t || (!p && !val('code'))) { help.textContent = 'Điền đủ các ô đã nhé.'; return; }
    opened.add(t);
    saving(help, p ? { op: 'rename', name: p.name, to: name, type: t } : { op: 'addPack', name, type: t, code: val('code'), ver: val('ver') }, () => openPack(name));
  }, 'check');
  openSheet(p ? 'Đổi tên, đổi thư mục' : mk ? 'Thư mục mới' : 'Thêm pack', el, [...(p ? [button('Quay lại', 'text', () => openPack(p.name), 'arrow_back')] : []), save]);
}
function openFolderForm(type) {
  const el = node(`<div><label class="field"><span>Tên thư mục</span><input maxlength="40" autocomplete="off" value="${esc(type)}"></label><p class="help" role="status"></p></div>`), input = $('input', el), help = $('[role=status]', el);
  const save = button('Lưu', 'primary', () => {
    const to = input.value.trim(); if (!to || to === type) return closeSheet();
    opened.add(to); saving(help, { op: 'renameType', type, to }, closeSheet);
  }, 'check');
  openSheet('Đổi tên thư mục', el, [save]);
}

/* ---------- Thêm bài bằng mã, điền CC ---------- */
const ccInputs = (lv = ['', '', '', '']) => LV.map((n, k) => `<label class="field"><span>${n}</span><input inputmode="decimal" maxlength="5" autocomplete="off" data-cc="${k}" value="${lv[k] === '' ? '' : ccText(lv[k])}"></label>`).join('');
const readCC = root => $$('[data-cc]', root).map(x => { const t = x.value.trim().replace(',', '.'); return t === '' ? '' : Number(t); });
const badCC = lv => lv.some(x => x !== '' && !(x >= 0 && x < 100));
const addForm = g => `<form class="add"><div class="add-line"><label class="field"><span>Thêm bài bằng mã</span><input data-ids inputmode="numeric" autocomplete="off" placeholder="Ví dụ 1406"></label><button class="btn primary" type="submit" disabled>Thêm</button></div>
  <p class="help" data-found aria-live="polite">Dán nhiều mã cùng lúc cũng được.</p><div class="two own" hidden><label class="field"><span>Tên bài</span><input data-title maxlength="150" autocomplete="off"></label><label class="field"><span>Nghệ sĩ</span><input data-artist maxlength="150" autocomplete="off"></label></div><div class="four" hidden>${ccInputs()}</div>
  ${g.length > 1 ? `<label class="field pick part"><span>Thêm vào</span><select data-part>${g.map(p => `<option value="${esc(p.name)}">${p === g[0] ? 'Phần chính' : 'Ending'}</option>`).join('')}</select>${icon('expand_more')}</label>` : ''}</form>`;
function bindAdd(el, name, help, again) {
  const form = $('.add', el), input = $('[data-ids]', form), found = $('[data-found]', form), cc = $('.four', form), own = $('.own', form), go1 = $('[type=submit]', form); let ids = [];
  input.oninput = () => {
    ids = [...new Set((input.value.match(/\d+/g) || []).map(Number))]; cc.hidden = ids.length !== 1; own.hidden = ids.length !== 1 || ids[0] < 10000;
    const bad = ids.map(i => packs.packInApp(i) ? `${packs.songName(i)} đã nằm ở ${packs.packInApp(i)}` : i < 10000 && !songs.has(i) ? `Không có mã ${i}` : i >= 10000 && ids.length > 1 ? `Mã ${i} là bài ngoài danh sách, hãy thêm riêng` : '').filter(Boolean);
    go1.disabled = !ids.length || bad.length > 0 || ids.length > 30;
    found.textContent = !ids.length ? 'Dán nhiều mã cùng lúc cũng được.' : bad.length ? bad.join('; ') : ids.length > 30 ? 'Mỗi lần tối đa 30 bài.'
      : `${ids.map(i => songs.get(i)?.title || 'Bài ngoài danh sách BMS, điền tên ở dưới').join(', ')}`;
  };
  form.onsubmit = e => {
    e.preventDefault(); if (go1.disabled) return; const lv = readCC(cc);
    if (ids.length === 1 && badCC(lv)) { help.textContent = 'CC phải là số, ví dụ 11,5.'; return; }
    saving(help, { op: 'addSongs', name: $('[data-part]', form)?.value || name, items: ids.map(id => ({ id, lv: ids.length === 1 ? lv : null, title: own.hidden ? '' : $('[data-title]', form).value, artist: own.hidden ? '' : $('[data-artist]', form).value })) }, again);
  };
}
function openCC(name) {
  const g = packs.groups().find(x => x.some(p => p.name === name)), rows = g.flatMap(p => p.slots.map(s => ({ p, s })));
  const el = node(`<div>${rows.length ? '' : '<p>Pack chưa có bài nào.</p>'}${rows.map(({ s }) => `<fieldset class="group cc"><legend${langAttr(packs.slotName(s))}>${esc(packs.slotName(s))}</legend><div class="four">${ccInputs(s.lv)}</div></fieldset>`).join('')}<p class="help" role="status"></p></div>`), help = $('[role=status]', el), back = () => openPack(name);
  const save = button('Lưu', 'primary', () => {
    const now = $$('.cc', el).map(readCC); if (now.some(badCC)) { help.textContent = 'CC phải là số, ví dụ 11,5.'; return; }
    const diff = rows.map(({ p, s }, i) => ({ ...ref(p, s), lv: now[i], was: s.lv })).filter(x => x.lv.some((v, k) => String(v) !== String(x.was[k])));
    if (!diff.length) return back(); saving(help, { op: 'cc', rows: diff }, back);
  }, 'check');
  save.disabled = !rows.length; openSheet('Điền CC', el, [button('Quay lại', 'text', back, 'arrow_back'), save]);
}
