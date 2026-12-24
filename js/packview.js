import { $, $$, esc, icon, fmt, langAttr, snack } from './util.js';
import { songs, thumb, norm } from './songs.js';
import { state, mark, statusOf, saveSettings } from './store.js';
import * as packs from './packs.js';
import { audition, current } from './listen.js';
import { node, button, openSheet, closeSheet, openConnect, flushNotes } from './sheets.js';
import { rowClick, tabSongs } from './lists.js';
import { go } from './main.js';

/* CC là độ khó chính xác (13,6). Level hiện trong game là phần nguyên, từ ,6 trở lên có dấu +. */
const LV = ['Easy', 'Normal', 'Hard', 'Expert'], ccText = v => v === '' ? '–' : String(v).replace('.', ',');
const level = cc => cc === '' ? '–' : Math.floor(cc + 1e-9) + (cc % 1 > .5999 ? '+' : '');
const verOrder = (a, b) => a.localeCompare(b, 'en', { numeric: true });

/* ---------- Tab Pack ---------- */
const opened = new Set();
let mode = 'folders', fails = new Map(), note = '', sending = false;
const filled = (g, off, add) => [g.reduce((x, q) => x + q.ids.filter(i => !off.has(i)).length + (add.get(q.name) || []).length, 0), g.reduce((x, q) => x + q.total, 0)];

export function drawBadge() { const n = packs.pending().length; $('#nav [data-view=packs] .pill').dataset.n = n || ''; }
export function enter() { if (packs.connected()) packs.pull().then(() => { note = ''; }, e => { note = e.message; }).then(draw); }
export function draw() {
  drawBadge(); const v = $('#view-packs'); if (v.hidden) return;
  const top = $('.scroll', v)?.scrollTop || 0, n = packs.pending().length;
  v.innerHTML = `<div class="view-head"><h1>Pack</h1>${n || sending ? `<button class="btn primary" type="button" data-do="push"${sending ? ' disabled' : ''}>${icon('sync')}${sending ? 'Đang cập nhật' : `Cập nhật (${fmt(n)})`}</button>` : ''}<button class="icon-btn" type="button" data-open="settings" aria-label="Cài đặt">${icon('settings')}</button></div>
    <div class="seg tabs" role="group" aria-label="Chế độ xem">${[['folders', 'Thư mục'], ['tracks', 'Tracklist']].map(([k, t]) => `<button type="button" data-mode="${k}" aria-pressed="${mode === k}">${t}</button>`).join('')}</div>
    ${mode === 'tracks' ? trackBar() : ''}<div class="scroll">${mode === 'tracks' ? tracks() : folders()}</div>`;
  $('.scroll', v).scrollTop = top;
}
function folders() {
  const todo = packs.pending(), add = new Map(), off = new Set(todo.filter(t => t.from).map(t => t.id)), types = new Map(), edit = packs.editable();
  for (const t of todo) if (t.pack) add.set(t.pack, [...(add.get(t.pack) || []), t.id]);
  for (const g of packs.groups()) { const t = g[0].type || 'Chưa phân loại'; types.set(t, [...(types.get(t) || []), g]); }
  const ask = !packs.connected() ? ['Kết nối Google Sheets để tạo pack, thêm bài và điền CC.', 'Kết nối'] : !edit ? ['Mã trong Apps Script là bản cũ. Dán mã mới rồi Deploy lại để sửa pack tại đây.', 'Xem cách làm'] : null;
  return `<div class="folders">${note ? `<p class="pack-note" role="status">${esc(note)}</p>` : ''}${ask ? `<div class="ask"><p>${ask[0]}</p><button type="button" class="btn" data-do="connect">${ask[1]}</button></div>` : ''}
    ${[...types].map(([t, gs]) => {
      const sum = gs.map(g => filled(g, off, add)).reduce((a, b) => [a[0] + b[0], a[1] + b[1]]);
      return `<details class="folder" data-type="${esc(t)}"${opened.has(t) ? ' open' : ''}><summary>${icon('folder', 'fill')}<span><b>${esc(t)}</b><small>${gs.length} pack, ${sum[0]}/${sum[1]} bài</small></span>${icon('expand_more')}</summary>
        ${gs.map(g => {
          const [a, b] = filled(g, off, add), wait = g.flatMap(q => add.get(q.name) || []);
          return `<button type="button" class="pack-row" data-pack="${esc(g[0].name)}"><span><small>${esc(g[0].code)}</small><b>${esc(g[0].name)}</b>${wait.length ? `<em>${wait.map(i => `${esc(packs.songName(i))}: ${esc(fails.get(i) || 'chờ cập nhật')}`).join('<br>')}</em>` : ''}</span><i>${a}/${b}</i></button>`;
        }).join('')}${edit && gs[0][0].type ? `<div class="folder-foot"><button type="button" class="btn text" data-do="add-pack">${icon('add')}Thêm pack</button><button type="button" class="btn text" data-do="rename-type">Đổi tên thư mục</button></div>` : ''}</details>`;
    }).join('')}${edit ? `<button type="button" class="btn new-folder" data-do="new-type">${icon('add')}Thư mục mới</button>` : ''}</div>`;
}

/* ---------- Tracklist ---------- */
const GROUPS = [['pack', 'Theo pack'], ['type', 'Pack lớn'], ['all', 'All Song']], ORDER = [['title', 'Tên bài'], ['ver', 'Update'], ['cc', 'Độ khó']];
const view = () => { const t = state.settings.track || {}, ok = (l, x) => l.some(([k]) => k === x) ? x : l[0][0]; return { group: ok(GROUPS, t.group), diff: t.diff === 3 ? 3 : 2, sort: ok(ORDER, t.sort ?? 'ver'), desc: !!t.desc }; };
const setView = x => { state.settings.track = { ...view(), ...x }; saveSettings(); draw(); $('#view-packs .scroll').scrollTop = 0; };
function trackBar() {
  const o = view();
  return `<div class="seg tabs small" role="group" aria-label="Kiểu tracklist">${GROUPS.map(([k, t]) => `<button type="button" data-group="${k}" aria-pressed="${o.group === k}">${t}</button>`).join('')}</div>
    <div class="diffs" role="group" aria-label="Độ khó">${[2, 3].map(k => `<button type="button" data-diff="${k}" aria-pressed="${o.diff === k}">${LV[k]}</button>`).join('')}</div>
    <div class="strip sorts" role="group" aria-label="Sắp xếp">${ORDER.map(([k, t]) => `<button type="button" class="chip" data-sort="${k}" aria-pressed="${o.sort === k}">${t}${o.sort === k ? icon('expand_more', o.desc ? '' : 'flip') : ''}</button>`).join('')}</div>`;
}
function tracks() {
  const o = view(), all = packs.groups().flatMap(g => g.flatMap(p => p.slots.map((s, i) => ({ s, p, i, g: g[0], end: p !== g[0] }))))
    .filter(x => x.s.id && (o.diff === 2 || x.s.lv[3] !== '')).map(x => ({ ...x, title: packs.slotName(x.s), cc: x.s.lv[o.diff], ver: (o.diff === 3 && x.s.xver) || x.s.ver }));
  if (!all.length) return `<div class="none"><h2>${o.diff === 3 ? 'Chưa có bài nào có Expert' : 'Chưa có bài nào trong pack'}</h2><p>${o.diff === 3 ? 'Điền CC Expert cho bài nào thì bài đó hiện ở đây.' : 'Thêm bài vào pack ở mục Thư mục.'}</p></div>`;
  const k = o.desc ? -1 : 1, name = (a, b) => a.title.localeCompare(b.title, 'ja'), cc = (a, b) => (a.cc === '') - (b.cc === '') || (a.cc === '' ? 0 : k * (a.cc - b.cc));   // bài thiếu CC luôn nằm cuối
  all.sort({ title: (a, b) => k * name(a, b), ver: (a, b) => k * verOrder(a.ver, b.ver), cc: (a, b) => cc(a, b) || name(a, b) }[o.sort]);
  const head = { pack: x => packs.label(x.g), type: x => x.g.type || 'Chưa phân loại', all: x => o.sort === 'cc' ? (x.cc === '' ? 'Chưa có CC' : `Level ${level(x.cc)}`) : o.sort === 'ver' ? `Update ${x.ver || 'chưa rõ'}` : '' }[o.group];
  const parts = new Map(); if (o.group !== 'all') for (const g of packs.groups()) parts.set(head({ g: g[0] }), []);
  for (const x of all) { const h = head(x); parts.has(h) ? parts.get(h).push(x) : parts.set(h, [x]); }
  const now = current()?.id;
  return `<div class="tracks">${[...parts].filter(([, l]) => l.length).map(([h, l]) => `<section>${h ? `<h2><span>${esc(h)}</span><small>${fmt(l.length)} bài</small></h2>` : ''}${l.map(x => row(x, o, now)).join('')}</section>`).join('')}</div>`;
}
function row({ s, p, i, g, end, title, cc, ver }, o, now) {
  const song = songs.get(s.id), sub = [song?.artist, o.group !== 'pack' && g.code.split('–')[0], end && 'Ending', o.sort === 'ver' && o.group !== 'all' && ver && `Update ${ver}`].filter(Boolean).join(' · ');
  return `<div class="row static${s.id === now ? ' now' : ''}"><button class="row-main" type="button" ${song ? `data-song="${s.id}"` : `data-slot="${i}" data-in="${esc(p.name)}"`}>${song?.yt ? `<img class="cover" alt="" loading="lazy" decoding="async" src="${thumb(song.yt)}">` : `<span class="cover">${icon('library_music')}</span>`}
    <span class="row-text"><span class="row-title" style="display:block"${langAttr(title)}>${esc(title)}</span><span class="row-sub" style="display:block">${esc(sub)}</span></span>
    <span class="level" aria-label="${LV[o.diff]} ${level(cc)}, CC ${ccText(cc)}"><b>${level(cc)}</b><small>${cc === '' ? 'Chưa có CC' : ccText(cc.toFixed(1))}</small></span></button></div>`;
}

async function push() {
  if (!packs.connected()) return openConnect();
  flushNotes(); sending = true; draw();
  try {
    const r = await packs.push(); fails = new Map(r.failed.map(f => [f.id, f.message]));
    note = r.failed.length ? `${r.failed.length} bài chưa cập nhật được: ${r.failed.map(f => `${packs.songName(f.id)} (${f.message})`).join('; ')}` : '';
    if (note) mode = 'folders'; if (r.done) snack(`Đã cập nhật ${fmt(r.done)} bài lên Sheets`);
  } catch (e) { note = e.message; mode = 'folders'; }
  sending = false; draw();
}
export function build() {
  const v = $('#view-packs');
  v.addEventListener('toggle', e => { const t = e.target.dataset?.type; if (t) opened[e.target.open ? 'add' : 'delete'](t); }, true);
  v.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset, type = b.closest('.folder')?.dataset.type;
    if (d.mode) { mode = d.mode; draw(); $('.scroll', v).scrollTop = 0; }
    else if (d.group) setView({ group: d.group }); else if (d.diff) setView({ diff: +d.diff });
    else if (d.sort) { const o = view(); setView({ sort: d.sort, desc: o.sort === d.sort ? !o.desc : false }); }
    else if (d.pack) openPack(d.pack); else if (d.slot) packs.editable() ? openSlot(d.in, +d.slot) : openPack(d.in); else if (d.song) rowClick(e);
    else ({ push, connect: openConnect, 'add-pack': () => openPackForm(null, type), 'rename-type': () => openFolderForm(type), 'new-type': () => openPackForm() })[d.do]?.();
  });
}

/* ---------- Sửa pack ---------- */
const findPack = name => packs.packs().find(p => p.name === name);
const ref = (p, s) => ({ row: s.row, name: p.name, id: s.id });
async function saving(btns, help, op, then) {
  btns.forEach(b => { b.disabled = true; }); help.textContent = 'Đang lưu vào Sheets';
  try { await packs.edit(op); snack('Đã lưu vào Sheets'); if (help.isConnected) then(); }
  catch (e) { help.textContent = e.message; btns.forEach(b => { b.disabled = false; }); packs.pull().catch(() => {}); }
}
export function openPack(name) {
  flushNotes(); const g = packs.groups().find(x => x.some(p => p.name === name)); if (!g) return closeSheet();
  const edit = packs.editable(), el = node(`<div>${edit ? addForm : ''}<p class="help" role="status"></p>${g.map(p => `${p === g[0] ? '' : '<div class="label sub">Ending</div>'}<ol class="slots">${p.slots.map((s, i) => `<li>
    <button type="button" class="slot" data-p="${esc(p.name)}" data-i="${i}"${edit ? '' : ' disabled'}><small>${esc(s.code)}</small><b${s.id ? langAttr(packs.slotName(s)) : ' class="blank"'}>${s.id ? esc(packs.slotName(s)) : 'Còn trống'}</b><span>${s.lv.some(x => x !== '') ? s.lv.map(ccText).join(' / ') : ''}</span></button>
    ${edit ? `<button type="button" class="icon-btn" data-up="${i}" data-p="${esc(p.name)}" aria-label="Đưa lên trên"${i ? '' : ' disabled'}>${icon('expand_more', 'flip')}</button>` : ''}</li>`).join('')}</ol>`).join('')}
    <div class="group wrap"></div></div>`), help = $('.help', el), again = () => openPack(name);
  const add = button('Thêm một chỗ', '', () => saving($$('button', el), help, { op: 'addSlot', name: g[0].name }, again));
  if (edit) {
    $('.group.wrap', el).append(button('Điền CC cả pack', '', () => openCC(name)), add, button('Đổi tên, đổi thư mục', '', () => openPackForm(g[0])));
    bindAdd(el, g[0], help, again);
  } else help.textContent = packs.connected() ? 'Cần dán mã mới vào Apps Script để sửa.' : 'Kết nối Google Sheets để sửa pack.';
  el.addEventListener('click', e => {
    const s = e.target.closest('.slot'), u = e.target.closest('[data-up]');
    if (s) openSlot(s.dataset.p, +s.dataset.i);
    if (u) { const p = findPack(u.dataset.p), i = +u.dataset.up; saving($$('button', el), help, { op: 'swap', a: ref(p, p.slots[i - 1]), b: ref(p, p.slots[i]) }, again); }
  });
  openSheet(packs.label(g[0]), el, []);
}
function openSlot(name, i) {
  const p = findPack(name), s = p?.slots[i]; if (!s) return closeSheet();
  let id = s.id, title = s.id ? packs.slotName(s) : '';
  const free = q => (q.slots || []).find(x => !x.id && x.lv.every(v => v === '')) || (q.slots || []).find(x => !x.id);
  const el = node(`<div><div class="group picked"><b></b><span class="wrap"></span></div>
    <div class="group"><label class="field"><span>Tìm bài để đặt vào đây</span><input data-q autocomplete="off" spellcheck="false" placeholder="Tên bài, nghệ sĩ hoặc ID"></label><div class="picks"></div></div>
    <div class="group four">${LV.map((n, k) => `<label class="field"><span>${n}</span><input inputmode="decimal" maxlength="5" autocomplete="off" data-lv="${k}" value="${s.lv[k] === '' ? '' : ccText(s.lv[k])}"></label>`).join('')}</div>
    <div class="group two"><label class="field"><span>Update</span><input data-ver maxlength="12" autocomplete="off" placeholder="1.0" value="${esc(s.ver)}"></label>
      <label class="field"><span>Update có Expert</span><input data-xver maxlength="12" autocomplete="off" placeholder="Như trên" value="${esc(s.xver)}"></label></div>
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
    const lv = $$('[data-lv]', el).map(x => { const t = x.value.trim().replace(',', '.'); return t === '' ? '' : Number(t); }), code = $('[data-code]', el).value.trim(), ver = $('[data-ver]', el).value.trim(), xver = $('[data-xver]', el).value.trim();
    if (lv.some(x => x !== '' && !(x >= 0 && x < 100))) { help.textContent = 'CC phải là số, ví dụ 11,5.'; return; }
    if (!code) { help.textContent = 'Mã đang trống.'; return; }
    const same = id === s.id && code === s.code && ver === s.ver && xver === s.xver && lv.every((x, k) => String(x) === String(s.lv[k]));
    const shift = () => { const a = findPack(name), b = findPack(move.value); return { op: 'swap', a: ref(a, a.slots[i]), b: ref(b, free(b)) }; };
    if (same && !move.value) return back();
    if (same) return saving([save], help, shift(), back);
    saving([save], help, { op: 'slot', slot: ref(p, s), id, code, lv, ver, xver }, () => move.value ? saving([save], help, shift(), back) : back());
  }, 'check');
  openSheet(`${s.code}, bài ${i + 1}`, el, [button('Quay lại', 'text', back, 'arrow_back'), save]);
}
/* p: sửa pack có sẵn. type: tạo pack trong thư mục đó, bỏ trống là tạo thư mục mới. */
export function openPackForm(p, type = '') {
  const types = [...new Set(packs.packs().map(x => x.type).filter(Boolean))], vers = packs.packs().flatMap(x => x.slots.map(s => s.ver)).sort(verOrder), mk = !p && !type;
  const el = node(`<div><div class="group"><label class="field"><span>Thư mục</span><input data-f="type" maxlength="40" autocomplete="off" list="pack-types" placeholder="Story, Gacha, Event…" value="${esc(p?.type ?? type)}"></label></div>
    <div class="group"><label class="field"><span>${mk ? 'Tên pack đầu tiên' : 'Tên pack'}</span><input data-f="name" maxlength="150" autocomplete="off" value="${esc(p?.name)}"></label></div>
    ${p ? '' : `<div class="group three"><label class="field"><span>Mã pack</span><input data-f="code" maxlength="20" autocomplete="off" placeholder="ST04"></label><label class="field"><span>Số bài</span><input data-f="count" inputmode="numeric" maxlength="2" value="5"></label><label class="field"><span>Update</span><input data-f="ver" maxlength="12" autocomplete="off" value="${esc(vers.at(-1) || '1.0')}"></label></div>`}
    <datalist id="pack-types">${types.map(t => `<option value="${esc(t)}">`).join('')}</datalist><p class="help" role="status">${p ? '' : mk ? 'Thư mục cần ít nhất một pack, vì Sheets lưu tên thư mục ở cột Type của từng bài.' : 'Pack mới được thêm vào cuối bảng.'}</p></div>`), help = $('.help', el), val = k => $(`[data-f=${k}]`, el)?.value.trim();
  const save = button('Lưu vào Sheets', 'primary', () => {
    const name = val('name'), t = val('type'); if (!name || !t || (!p && !val('code'))) { help.textContent = 'Điền đủ các ô đã nhé.'; return; }
    opened.add(t);
    saving([save], help, p ? { op: 'rename', name: p.name, to: name, type: t } : { op: 'addPack', name, type: t, code: val('code'), count: +val('count'), ver: val('ver') }, () => openPack(name));
  }, 'check');
  openSheet(p ? 'Đổi tên, đổi thư mục' : mk ? 'Thư mục mới' : 'Thêm pack', el, [...(p ? [button('Quay lại', 'text', () => openPack(p.name), 'arrow_back')] : []), save]);
}
function openFolderForm(type) {
  const el = node(`<div><label class="field"><span>Tên thư mục</span><input maxlength="40" autocomplete="off" value="${esc(type)}"></label><p class="help" role="status"></p></div>`), input = $('input', el), help = $('.help', el);
  const save = button('Lưu vào Sheets', 'primary', () => {
    const to = input.value.trim(); if (!to || to === type) return closeSheet();
    opened.add(to); saving([save], help, { op: 'renameType', type, to }, closeSheet);
  }, 'check');
  openSheet('Đổi tên thư mục', el, [save]);
}

/* ---------- Thêm bài bằng mã, điền CC ---------- */
const ccInputs = (lv = ['', '', '', '']) => LV.map((n, k) => `<label class="field"><span>${n}</span><input inputmode="decimal" maxlength="5" autocomplete="off" data-cc="${k}" value="${lv[k] === '' ? '' : ccText(lv[k])}"></label>`).join('');
const readCC = root => $$('[data-cc]', root).map(x => { const t = x.value.trim().replace(',', '.'); return t === '' ? '' : Number(t); });
const badCC = lv => lv.some(x => x !== '' && !(x >= 0 && x < 100));
const addForm = `<form class="add"><div class="add-line"><label class="field"><span>Thêm bài bằng mã</span><input data-ids inputmode="numeric" autocomplete="off" placeholder="Ví dụ 1406"></label><button class="btn primary" type="submit" disabled>Thêm</button></div>
  <p class="help" data-found aria-live="polite">Dán nhiều mã cùng lúc cũng được.</p><div class="four" hidden>${ccInputs()}</div></form>`;
function bindAdd(el, p, help, again) {
  const form = $('.add', el), input = $('[data-ids]', form), found = $('[data-found]', form), cc = $('.four', form), go1 = $('[type=submit]', form); let ids = [];
  input.oninput = () => {
    ids = [...new Set((input.value.match(/\d+/g) || []).map(Number))]; cc.hidden = ids.length !== 1;
    const bad = ids.map(i => packs.packInSheet(i) ? `${packs.songName(i)} đã nằm ở ${packs.packInSheet(i)}` : i < 10000 && !songs.has(i) ? `Không có mã ${i}` : '').filter(Boolean), over = ids.length - p.slots.filter(s => !s.id).length;
    go1.disabled = !ids.length || bad.length > 0 || ids.length > 30;
    found.textContent = !ids.length ? 'Dán nhiều mã cùng lúc cũng được.' : bad.length ? bad.join('; ') : ids.length > 30 ? 'Mỗi lần tối đa 30 bài.'
      : `${ids.map(i => songs.get(i)?.title || `Mã ${i} (trang External)`).join(', ')}${over > 0 ? `. Pack hết chỗ, sẽ thêm ${over} chỗ mới` : ''}`;
  };
  form.onsubmit = e => {
    e.preventDefault(); if (go1.disabled) return; const lv = readCC(cc);
    if (ids.length === 1 && badCC(lv)) { help.textContent = 'CC phải là số, ví dụ 11,5.'; return; }
    saving([go1], help, { op: 'addSongs', name: p.name, items: ids.map(id => ({ id, lv: ids.length === 1 ? lv : null })) }, again);
  };
}
function openCC(name) {
  const g = packs.groups().find(x => x.some(p => p.name === name)), rows = g.flatMap(p => p.slots.filter(s => s.id).map(s => ({ p, s })));
  const el = node(`<div>${rows.length ? '' : '<p>Pack chưa có bài nào.</p>'}${rows.map(({ s }) => `<fieldset class="group cc"><legend${langAttr(packs.slotName(s))}>${esc(packs.slotName(s))}</legend><div class="four">${ccInputs(s.lv)}</div></fieldset>`).join('')}<p class="help" role="status"></p></div>`), help = $('.help', el), back = () => openPack(name);
  const save = button('Lưu vào Sheets', 'primary', () => {
    const now = $$('.cc', el).map(readCC); if (now.some(badCC)) { help.textContent = 'CC phải là số, ví dụ 11,5.'; return; }
    const diff = rows.map(({ p, s }, i) => ({ slot: ref(p, s), lv: now[i], was: s.lv })).filter(x => x.lv.some((v, k) => String(v) !== String(x.was[k]))).map(({ slot, lv }) => ({ slot, lv }));
    if (!diff.length) return back(); saving([save], help, { op: 'cc', rows: diff }, back);
  }, 'check');
  save.disabled = !rows.length; openSheet('Điền CC', el, [button('Quay lại', 'text', back, 'arrow_back'), save]);
}
