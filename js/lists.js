import { pending } from './packs.js';
import { $, $$, esc, icon, badge, fmt, langAttr, snack } from './util.js';
import { songs, events, RANKS, thumb, emptyFilter, filterCount, matcher, bpmText, videoCount } from './songs.js';
import { state, STATUS, moodText, statusOf, isRated, mark, saveBroken, changed } from './store.js';
import { ERRORS } from './player.js';
import { current, audition, isWide, setSource } from './listen.js';
import { openDetail, openFilter, openExport, openPacks, openSettings, songForm } from './sheets.js';
import { go } from './main.js';

export function rowHTML(s, sub) {
  const st = statusOf(s.id);
  return `<button class="row-main" type="button" data-song="${s.id}">
    ${s.yt ? `<img class="cover" alt="" loading="lazy" decoding="async" src="${thumb(s.yt)}">` : `<span class="cover">${icon('travel_explore')}</span>`}
    <span class="row-text"><span class="row-title" style="display:block"${langAttr(s.title)}>${esc(s.title)}</span>
    <span class="row-sub" style="display:block">${sub ?? esc([s.artist, s.event].filter(Boolean).join(' · '))}</span></span>
    ${mark(s.id).diff ? `<b class="stars" aria-label="Độ khó ${mark(s.id).diff} trên 5">${mark(s.id).diff}${icon('star', 'fill')}</b>` : ''}${st ? `<span class="row-state" data-s="${st}" title="${STATUS[st].name}">${icon(STATUS[st].icon)}</span>` : ''}${s.rank && !mark(s.id).diff ? badge(s.rank, 'small') : ''}
  </button><button class="icon-btn" type="button" data-more="${s.id}" aria-label="Chi tiết ${esc(s.title)}">${icon('more_vert')}</button>`;
}
export function rowClick(e) {
  const more = e.target.closest('[data-more]'), main = e.target.closest('[data-song]');
  if (more) return openDetail(+more.dataset.more);
  if (!main) return;
  const s = songs.get(+main.dataset.song);
  if (!s.yt) return openDetail(s.id);
  audition(s.id); if (!isWide()) go('listen');
}

/* Danh sách ảo: chỉ vẽ các dòng đang nhìn thấy, 4.882 dòng vẫn cuộn mượt. */
class VList {
  constructor(scroller, sub) {
    this.el = scroller; this.sub = sub; this.items = []; this.range = '';
    this.box = document.createElement('div'); this.box.className = 'vlist'; this.box.setAttribute('role', 'list'); scroller.append(this.box);
    scroller.addEventListener('scroll', () => this.draw(), { passive: true });
    new ResizeObserver(() => this.draw()).observe(scroller);
    this.box.addEventListener('click', rowClick);
  }
  set(items, empty, keep) {
    this.items = items; this.range = '';
    if (!keep) this.el.scrollTop = 0;
    this.box.style.height = items.length ? items.length * 72 + 16 + 'px' : 'auto';
    if (!items.length) { this.box.innerHTML = empty; return; }
    this.draw();
  }
  draw() {
    if (!this.items.length || !this.el.clientHeight) return;
    const a = Math.max(0, Math.floor(this.el.scrollTop / 72) - 4), b = Math.min(this.items.length, Math.ceil((this.el.scrollTop + this.el.clientHeight) / 72) + 4);
    const key = `${a}-${b}`; if (key === this.range) return; this.range = key;
    const now = current()?.id;
    this.box.innerHTML = this.items.slice(a, b).map((s, i) => `<div class="row${s.id === now ? ' now' : ''}" role="listitem" aria-setsize="${this.items.length}" aria-posinset="${a + i + 1}" style="top:${(a + i) * 72}px">${rowHTML(s, this.sub?.(s))}</div>`).join('');
  }
}

/* ---------- Tìm ---------- */
const SORTS = { rank: 'Hạng cao trước', viewsUp: 'Ít lượt xem trước', viewsDown: 'Nhiều lượt xem trước', bpm: 'BPM tăng dần', bof: 'Hạng BOF', title: 'Tên bài', id: 'ID' };
const by = {
  viewsUp: (a, b) => (a.views ?? Infinity) - (b.views ?? Infinity), viewsDown: (a, b) => (b.views ?? -1) - (a.views ?? -1),
  bpm: (a, b) => (a.bpmMin ?? 1e6) - (b.bpmMin ?? 1e6), bof: (a, b) => (a.bof ?? 1e6) - (b.bof ?? 1e6), id: (a, b) => a.id - b.id,
  title: (a, b) => a.title.localeCompare(b.title, 'ja'), rank: (a, b) => RANKS.indexOf(a.rank) - RANKS.indexOf(b.rank) || (b.views ?? 0) - (a.views ?? 0)
};
export const search = { filter: emptyFilter(), sort: 'rank', list: [] };
let searchList, qTimer;
function buildSearch() {
  const v = $('#view-search');
  v.innerHTML = `<div class="search-field">${icon('search')}<input id="q" type="search" placeholder="Tên bài, nghệ sĩ, thể loại, ID" aria-label="Tìm bài hát" enterkeyhint="search" autocomplete="off" spellcheck="false"><button class="icon-btn" id="q-clear" type="button" aria-label="Xóa từ khóa" hidden>${icon('close')}</button></div>
    <div class="strip"><button class="chip" id="s-filter" type="button">${icon('filter_list')}<span>Bộ lọc</span></button>
      <label class="chip"><select id="s-sort" aria-label="Sắp xếp">${Object.entries(SORTS).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select>${icon('expand_more')}</label>
      <button class="chip" type="button" data-quick="video">Có video</button><button class="chip" type="button" data-quick="none">Chưa đánh giá</button></div>
    <div class="result"><span id="s-count" aria-live="polite"></span><span class="tail"><button class="icon-btn" id="s-export" type="button" aria-label="Xuất kết quả">${icon('download')}</button><button class="btn text" id="s-play" type="button">${icon('shuffle')}Nghe ngẫu nhiên</button></span></div>
    <div class="scroll" id="s-scroll"></div>`;
  searchList = new VList($('#s-scroll'));
  $('#q').oninput = e => { search.filter.q = e.target.value; $('#q-clear').hidden = !e.target.value; clearTimeout(qTimer); qTimer = setTimeout(drawSearch, 90); };
  $('#q').onkeydown = e => { if (e.key === 'Enter') e.target.blur(); };
  $('#q-clear').onclick = () => { $('#q').value = search.filter.q = ''; $('#q-clear').hidden = true; drawSearch(); $('#q').focus(); };
  $('#s-sort').onchange = e => { search.sort = e.target.value; drawSearch(); };
  $('#s-filter').onclick = () => openFilter({ filter: search.filter, browse: true, apply: f => { search.filter = f; drawSearch(); } });
  $$('[data-quick]', v).forEach(b => b.onclick = () => {
    if (b.dataset.quick === 'video') search.filter.video = !search.filter.video;
    else search.filter.status = search.filter.status === 'none' ? '' : 'none';
    drawSearch();
  });
  $('#s-export').onclick = () => openExport(search.list);
  $('#s-play').onclick = () => { const f = structuredClone(search.filter); f.status = ''; f.video = false; f.diffs = []; f.moods = []; setSource('new', f); go('listen'); snack(`Chọn ngẫu nhiên trong bộ lọc này`); };
}
export function drawSearch(keep) {
  const f = search.filter, n = filterCount(f), test = matcher(f, statusOf, mark);
  search.list = [...songs.values()].filter(test).sort(by[search.sort]);
  if (/^#?\d+$/.test(f.q.trim())) { const id = +f.q.trim().replace('#', ''); search.list.sort((a, b) => (b.id === id) - (a.id === id)); }
  $('#s-count').textContent = `${fmt(search.list.length)} bài`;
  $('#s-filter').setAttribute('aria-pressed', n > 0); $('#s-filter span:last-child').textContent = n ? `Bộ lọc (${n})` : 'Bộ lọc';
  $('[data-quick=video]').setAttribute('aria-pressed', f.video); $('[data-quick=none]').setAttribute('aria-pressed', f.status === 'none');
  $('#s-play').disabled = !search.list.some(s => s.yt && !statusOf(s.id) && !state.broken.has(s.id) && !state.used.has(s.id) && !state.inSheet.has(s.id));
  $('#s-export').disabled = !search.list.length;
  searchList.set(search.list, `<div class="none"><h2>Không có bài phù hợp</h2><p>Thử bớt từ khóa hoặc xóa bộ lọc.</p><button class="btn" type="button" id="s-reset">Xóa tìm kiếm và bộ lọc</button></div>`, keep === true);
  const r = $('#s-reset'); if (r) r.onclick = () => { search.filter = emptyFilter(); $('#q').value = ''; $('#q-clear').hidden = true; drawSearch(); };
}
export function searchFor(patch) {
  search.filter = { ...emptyFilter(), ...patch }; $('#q').value = search.filter.q; $('#q-clear').hidden = !search.filter.q; drawSearch(); go('search');
}

/* ---------- Danh sách ---------- */
const TABS = [['keep', 'Duyệt'], ['love', 'Yêu thích'], ['later', 'Để sau'], ['reject', 'Không duyệt'], ['note', 'Có ghi chú'], ['broken', 'Video lỗi']];
const NONE = {
  love: ['Chưa có bài yêu thích', 'Vuốt lên khi gặp bài đặc biệt thích.'], keep: ['Chưa duyệt bài nào', 'Bấm Duyệt, chọn độ khó và cảm giác là bài vào đây.'],
  later: ['Không có bài để sau', 'Bấm nút đồng hồ khi chưa muốn quyết định.'], reject: ['Chưa có bài nào', 'Bài bạn bấm Không sẽ nằm ở đây.'],
  note: ['Chưa có ghi chú', 'Ghi chú, pack và Hard bạn nhập sẽ hiện ở đây.'], broken: ['Chưa gặp video lỗi', 'Video bị xóa, riêng tư hoặc chặn nhúng sẽ được gom vào đây.']
};
let tab = 'keep', libList;
export function tabSongs(k) {
  if (k === 'broken') return [...state.broken.keys()].map(id => songs.get(id)).filter(Boolean).reverse();
  const l = [...state.marks.values()].filter(m => k === 'note' ? m.note || m.pack || m.level : m.s === k);
  return l.sort((a, b) => (b.at || 0) - (a.at || 0)).map(m => songs.get(m.id));
}
function buildLibrary() {
  $('#view-library').innerHTML = `<div class="view-head"><h1>Danh sách</h1><button class="btn" id="l-packs" type="button">${icon('sync')}<span></span></button><button class="icon-btn" id="l-export" type="button" aria-label="Xuất danh sách">${icon('download')}</button><button class="icon-btn" type="button" data-open="settings" aria-label="Cài đặt">${icon('settings')}</button></div>
    <div class="strip" id="l-tabs" role="group" aria-label="Nhóm"></div><div class="result" id="l-extra" hidden></div><div class="scroll" id="l-scroll"></div>`;
  libList = new VList($('#l-scroll'), s => {
    const m = mark(s.id);
    if (tab === 'broken') return esc(ERRORS[state.broken.get(s.id)?.code] || 'Không phát được');
    if (tab === 'note') return esc([m.pack, m.level && 'Hard ' + m.level, m.note].filter(Boolean).join(' · '));
    if (m.moods || m.note || m.pack) return esc([m.pack, moodText(m), m.note, s.artist].filter(Boolean).join(' · '));
  });
  $('#l-tabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (b) { tab = b.dataset.tab; drawLibrary(); } };
  $('#l-export').onclick = () => openExport(); $('#l-packs').onclick = openPacks;
  $('#l-extra').onclick = e => {
    const a = e.target.closest('[data-x]')?.dataset.x;
    if (a === 'later') { setSource('later'); go('listen'); }
    if (a === 'retry') { state.broken.clear(); saveBroken(); changed('broken'); snack('Các bài này đã quay lại bộ ngẫu nhiên'); }
  };
}
export const showTab = t => { tab = t; go('library'); drawLibrary(); };
export function drawLibrary(keep) {
  const n = pending().length; $('#l-packs span:last-child').textContent = n ? `Pack (${fmt(n)})` : 'Pack'; $('#l-packs').classList.toggle('primary', n > 0);
  $('#l-tabs').innerHTML = TABS.map(([k, n]) => `<button class="chip" type="button" data-tab="${k}" aria-pressed="${k === tab}">${n}<small>${fmt(tabSongs(k).length)}</small></button>`).join('');
  $('#l-tabs [aria-pressed=true]').scrollIntoView({ block: 'nearest', inline: 'nearest' });
  const list = tabSongs(tab), x = $('#l-extra');
  x.hidden = !list.length || !['later', 'broken'].includes(tab);
  x.innerHTML = tab === 'later' ? `<span>Bài chờ lâu nhất phát trước</span><button class="btn text" data-x="later">${icon('play_arrow')}Nghe lần lượt</button>` : `<span>Không chọn khi nghe ngẫu nhiên</span><button class="btn text" data-x="retry">${icon('replay')}Thử lại tất cả</button>`;
  libList.set(list, `<div class="none"><h2>${NONE[tab][0]}</h2><p>${NONE[tab][1]}</p></div>`, keep === true);
}

/* ---------- Tiến độ ---------- */
export function drawStats() {
  const v = $('#view-stats'), n = { love: 0, keep: 0, reject: 0, later: 0 }, ev = new Map(events.map(([e]) => [e, [0, 0]])), rk = new Map(RANKS.map(r => [r, [0, 0]]));
  for (const s of songs.values()) {
    const st = statusOf(s.id); if (st) n[st]++;
    if (!s.yt) continue; const r = isRated(s.id) ? 1 : 0;
    for (const e of s.eventList) { ev.get(e)[0] += r; ev.get(e)[1]++; } rk.get(s.rank)[0] += r; rk.get(s.rank)[1]++;
  }
  const heard = n.love + n.keep + n.reject, p = heard / videoCount, start = new Date().setHours(0, 0, 0, 0);
  const todayN = [...state.marks.values()].filter(m => isRated(m.id) && m.at >= start).length;
  const meters = m => [...m].filter(([, x]) => x[1]).map(([k, [a, b]]) => `<div class="meter"><span>${esc(k || 'Chưa xếp hạng')}</span><span>${fmt(a)} / ${fmt(b)}</span><i style="--p:${a / b * 100}%"></i></div>`).join('');
  const kinds = ['love', 'keep', 'reject', 'later'];
  const wav = () => { const X = 4 + p * 592; let d = ''; for (let x = 3; x <= X; x += 3) d += `${d ? 'L' : 'M'}${x} ${(7 + 3 * Math.sin(x / 7)).toFixed(1)}`; return `<svg class="line" viewBox="0 0 600 14" aria-hidden="true"><path class="a" d="${X > 9 ? d : 'M3 7h.1'}"/><path class="b" d="M${Math.min(597, X + 11)} 7H597"/></svg>`; };
  const top = $('.scroll', v)?.scrollTop || 0;
  v.innerHTML = `<div class="view-head"><h1>Tiến độ</h1><button class="icon-btn" type="button" data-open="settings" aria-label="Cài đặt">${icon('settings')}</button></div>
    <div class="scroll"><div class="stats"><div class="big">${fmt(heard)}</div><p>trên ${fmt(videoCount)} bài có video${todayN ? `, hôm nay ${fmt(todayN)} bài` : ''}</p>${wav()}
    ${heard + n.later ? `<div class="split" aria-hidden="true">${kinds.filter(k => n[k]).map(k => `<i style="flex:${n[k]};background:var(--${k})"></i>`).join('')}</div>` : '<div style="height:20px"></div>'}
    <div class="legend">${kinds.map(k => `<a href="#library" data-tab="${k}"><span style="color:var(--${k});display:flex">${icon(STATUS[k].icon)}</span>${STATUS[k].name}<b>${fmt(n[k])}</b></a>`).join('')}</div>
    <h2>Theo hạng</h2>${meters(rk)}<h2>Theo event</h2>${meters(ev)}</div></div>`;
  $('.scroll', v).scrollTop = top;
  $$('[data-tab]', v).forEach(a => a.onclick = e => { e.preventDefault(); showTab(a.dataset.tab); });
}

/* ---------- Cột phụ của màn Nghe trên máy tính ---------- */
let nowId = null;
export function drawNow(force) {
  if (!isWide()) return;
  const v = $('#view-listen'), s = current();
  if (!v.firstChild) v.innerHTML = `<div class="view-head"><h1>Ghi chú</h1></div><div class="scroll"><div class="now-pane"><div id="now-form"></div><div class="group" id="now-recent"></div></div></div>`;
  if (force || nowId !== s?.id) { nowId = s?.id; $('#now-form').replaceChildren(...(s ? [songForm(s, { compact: true })] : [])); }
  const recent = [...state.marks.values()].filter(m => m.s && m.at && m.id !== s?.id).sort((a, b) => b.at - a.at).slice(0, 12);
  $('#now-recent').innerHTML = recent.length ? `<div class="label" style="margin-top:28px">Vừa đánh giá</div>${recent.map(m => `<div class="row static">${rowHTML(songs.get(m.id))}</div>`).join('')}` : '';
}

export function buildLists() {
  buildSearch(); buildLibrary();
  $('#view-listen').addEventListener('click', e => { if (e.target.closest('.row')) rowClick(e); });
}
export function drawView(view, keep) {
  if (view === 'search') drawSearch(keep); else if (view === 'library') drawLibrary(keep); else if (view === 'stats') drawStats(); else drawNow();
}
