import { $, $$, esc, icon, badge, clamp, spring, fmt, fmtTime, langAttr, reducedMotion, snack, copyText } from './util.js';
import { songs, thumb, watchUrl, searchUrl, bpmText, filterCount } from './songs.js';
import { state, STATUS, moodText, statusOf, isRated, mark, rate, undo, peek, advance, jumpTo, deckPool, pool, saveBroken, saveDeck, changed } from './store.js';
import * as player from './player.js';
import { applyTheme, seedFromVideo, DEFAULT_SEED } from './theme.js';

export const isWide = () => matchMedia('(min-width:1000px) and (min-height:560px)').matches;
const front = $('#front'), back = $('#back'), info = $('#info'), frame = $('#frame'), verdict = $('#verdict'), stage = $('#stage');
let playerReady = false, playerError = null, trouble = null, slowHint = '', loadTimer, skipTimer, moving = null, revealWanted = false;
let open = {};                       // hàm mở bảng, main.js nối vào để tránh vòng import
export const connect = o => { open = o; };
export const current = () => songs.get(state.deck.current) || null;
const buzz = ms => { if (state.settings.haptics && navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(ms); };
export const visible = () => isWide() || document.body.dataset.view === 'listen';

/* ---------- Vẽ thẻ ---------- */
function titleSize(t) {
  let w = 0; for (const c of t) w += c.codePointAt(0) > 0x2e80 ? 1.85 : 1;
  const wide = isWide();
  return w <= 14 ? (wide ? 44 : 34) : w <= 26 ? (wide ? 38 : 29) : w <= 48 ? (wide ? 32 : 24) : (wide ? 26 : 20);
}
function body(s) {
  const m = mark(s.id), st = STATUS[m.s], where = [s.event, s.bof ? `hạng ${s.bof}` : '', s.genre].filter(Boolean).join(' · ');
  const facts = [bpmText(s) && `<span><b>${bpmText(s)}</b> BPM</span>`, s.views != null && `<span><b>${fmt(s.views)}</b> lượt xem</span>`].filter(Boolean).join('');
  return `<div class="head">
      <div class="where">${st ? `<span class="rated" data-s="${m.s}">${icon(st.icon, 'fill')}${st.name}</span>${m.diff ? ` <span class="stars">${m.diff}${icon('star', 'fill')}</span>` : ''} · ` : ''}${esc(where)}</div>
      <h1 class="title" style="--ts:${titleSize(s.title)}px"${langAttr(s.title)}>${esc(s.title)}</h1>
      <p class="artist"${langAttr(s.artist)}>${esc(s.artist || 'Chưa rõ nghệ sĩ')}</p>
      ${badge(s.rank)}
    </div>
    ${m.note || m.moods || m.pack ? `<p class="memo">${esc([m.pack, moodText(m), m.note].filter(Boolean).join(' · '))}</p>` : !state.marks.size ? '<p class="memo">Vuốt phần này sang trái là không, sang phải là duyệt, lên trên nếu đặc biệt thích.</p>' : ''}
    <div class="facts">${facts}</div>
    <div class="tools">
      <button class="btn id" type="button" data-tool="copy" aria-label="Sao chép ID ${s.id}">${icon('content_copy')}${s.id}</button><span class="gap"></span>
      <button class="icon-btn" type="button" data-tool="later" aria-label="${isRated(s.id) ? 'Bài tiếp theo' : 'Để nghe sau'}" title="${isRated(s.id) ? 'Bài tiếp theo' : 'Để nghe sau'} (↓)">${icon(isRated(s.id) ? 'skip_next' : 'schedule')}</button>
      <button class="icon-btn${m.note ? ' on' : ''}" type="button" data-tool="note" aria-label="Ghi chú">${icon('edit_note')}</button>
      <button class="icon-btn" type="button" data-tool="youtube" aria-label="Mở trên YouTube">${icon('open_in_new')}</button>
      <button class="icon-btn" type="button" data-tool="more" aria-label="Chi tiết bài hát">${icon('more_vert')}</button>
    </div>`;
}
function fill(card, s) {
  if (!s) return;
  if (card.dataset.id !== String(s.id)) { card.dataset.id = s.id; $('.poster', card).src = thumb(s.yt, 'hqdefault'); }
  $('.info-body', card).innerHTML = body(s); $('.info-body', card).classList.remove('has-trouble');
  if (card === front && trouble) drawTrouble();
}
function fillBack() {
  const n = peek();
  back.hidden = n == null; if (n != null) fill(back, songs.get(n));
}

/* ---------- Bộ bài và thanh trên ---------- */
export function drawBar() {
  const d = state.deck, n = filterCount(d.filter), left = deckPool().length;
  $('#source-name').textContent = d.source === 'later' ? 'Nghe lại bài để sau' : n ? 'Ngẫu nhiên, đang lọc' : 'Ngẫu nhiên';
  $('#source-count').textContent = `còn ${fmt(left)} bài`;
}
export function drawActions() {
  const s = current(), st = s ? statusOf(s.id) : '';
  $('#undo').disabled = !state.history.length;
  $$('.act').forEach(b => { const on = st === b.dataset.act || (st === 'love' && b.dataset.act === 'keep'); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
}
export function refresh() {
  const s = current();
  drawBar(); drawActions();
  if (s) { fill(front, s); fillBack(); }
}
function drawEmpty() {
  const has = !!current(), box = $('#empty');
  front.hidden = !has; box.hidden = has; document.body.classList.toggle('is-empty', !has);
  if (has) return;
  back.hidden = true;
  const d = state.deck, later = pool('later').length, filtered = filterCount(d.filter) > 0;
  const text = d.source === 'later' ? ['Không còn bài để sau', 'Quay lại chọn ngẫu nhiên để nghe tiếp.']
    : filtered ? ['Đã nghe hết bộ lọc này', 'Đổi bộ lọc để lấy thêm bài mới.'] : ['Đã nghe hết các bài có video', 'Các bài đã chọn nằm trong Danh sách.'];
  box.innerHTML = `<h2>${text[0]}</h2><p>${text[1]}</p><div class="stack">${d.source === 'later'
    ? '<button class="btn primary" data-empty="new">Nghe ngẫu nhiên</button>'
    : (filtered ? '<button class="btn primary" data-empty="filter">Đổi bộ lọc</button>' : '')
      + (later ? `<button class="btn" data-empty="later">Nghe ${fmt(later)} bài để sau</button>` : '')}</div>`;
}
$('#empty').onclick = e => {
  const a = e.target.closest('[data-empty]')?.dataset.empty; if (!a) return;
  a === 'filter' ? open.filter() : setSource(a);
};
export function setSource(source, filter) {
  const d = state.deck; d.source = source; if (filter) d.filter = filter;
  d.upcoming = [];
  // Bài đang nghe dở chỉ bị thay khi không còn thuộc bộ bài mới.
  if (d.current == null || isRated(d.current) || !deckPool().includes(d.current)) { advance(); start(true); }
  else { saveDeck(); refresh(); }
}

/* ---------- Nạp bài vào trình phát ---------- */
function theme(s) {
  const c = state.settings.color;
  if (c !== 'dynamic') return applyTheme(state.settings.theme, c);
  if (!s) return applyTheme(state.settings.theme, DEFAULT_SEED);
  seedFromVideo(s.yt).then(seed => { if (current()?.id === s.id) applyTheme(state.settings.theme, seed || DEFAULT_SEED); });
}
export const retheme = () => theme(current());
function hideFrame() { frame.classList.remove('on'); revealWanted = false; }
function reveal() { revealWanted = true; if (!moving) frame.classList.add('on'); }

function loadPlayer(s, play) {
  clearTimeout(loadTimer); clearTimeout(skipTimer); trouble = null; slowHint = ''; hideFrame();
  if (playerError) { trouble = { api: true }; return; }
  if (!playerReady) return;
  play = play && visible();
  player.load(s.yt, play);
  loadTimer = setTimeout(() => {
    reveal();
    loadTimer = setTimeout(() => {
      if (play && [-1, 3, 5].includes(player.info().state) && !trouble) slowHint = navigator.onLine ? 'Chạm vào video để phát' : 'Đang mất mạng';
    }, 6000);
  }, play ? 1800 : 500);
}
export function start(play) {
  const s = current(); drawEmpty(); drawBar(); drawActions();
  if (!s) { player.pause(); hideFrame(); theme(null); return; }
  loadPlayer(s, play); fill(front, s); fillBack(); theme(s); changed('song');
}
/* Nghe một bài cụ thể từ danh sách. */
/* Bài đang chờ mà đã được thêm vào pack ở nơi khác thì không hỏi duyệt nữa. */
export function skipPlaced() {
  const skip = state.placed.has(state.deck.current); state.placed.clear(); if (!skip) return;
  settle(); advance(); start(true);
}
export function audition(id) {
  state.placed.clear();
  if (id === state.deck.current && !trouble) { if (!player.isPlaying()) player.play(); return; }
  settle(); jumpTo(id); start(true);
}

/* ---------- Chuyển động thẻ ---------- */
let x = 0, y = 0;
const DIR = { reject: [-1, 0], keep: [1, 0], love: [0, -1], later: [0, 1], next: [0, 1] };
function place(nx, ny) {
  x = nx; y = ny;
  const w = front.offsetWidth || 360, p = Math.min(1, Math.hypot(x, y) / (w * .55));
  front.style.transform = x || y ? `translate3d(${x}px,${y}px,0) rotate(${clamp(x / w * 9, -12, 12)}deg)` : '';
  back.style.setProperty('--peek', .94 + .06 * p); back.style.setProperty('--peek-o', Math.min(1, p * 2.2));
}
function paint(kind, p) {
  if (!kind || p <= 0) { verdict.style.setProperty('--vo', 0); verdict.classList.remove('armed'); return; }
  const st = kind === 'next' ? { name: 'Bài tiếp', icon: 'skip_next' } : STATUS[kind], c = kind === 'next' ? 'later' : kind;
  if (verdict.dataset.k !== kind) {
    verdict.dataset.k = kind; verdict.children[0].textContent = st.icon; verdict.children[1].textContent = st.name;
    verdict.style.setProperty('--vb', `var(--${c})`); verdict.style.setProperty('--vf', `var(--on-${c})`);
  }
  verdict.style.setProperty('--vo', Math.min(1, p));
  verdict.style.setProperty('--vs', .6 + .4 * Math.min(1, p));
  verdict.classList.toggle('armed', p >= 1);
}
const hot = kind => $$('.act').forEach(b => b.classList.toggle('hot', b.dataset.act === kind));

/* Kết thúc ngay chuyển động đang chạy, để bấm liên tiếp không bị nuốt thao tác. */
function settle() { const m = moving; if (m) { moving = null; m(); } }

function flyOut(kind, done) {
  const [dx, dy] = DIR[kind], w = front.offsetWidth, h = front.offsetHeight;
  const to = { x: dx * w * 1.25 || x, y: dy ? dy * h * 1.15 : y * 1.4 };
  const from = front.style.transform || 'none', peekNow = back.style.getPropertyValue('--peek') || .94;
  let finished = false;
  const end = () => {
    if (finished) return; finished = true; moving = null;
    a.cancel(); b.cancel(); place(0, 0); paint(null); hot(null); done();
    if (revealWanted) frame.classList.add('on');
  };
  paint(kind, 1); hot(kind);
  const T = reducedMotion() ? 1 : x || y ? 230 : 330, opt = { duration: T, fill: 'forwards' };
  const a = front.animate([{ transform: from }, { transform: `translate3d(${to.x}px,${to.y}px,0) rotate(${dx * 11}deg)` }], { ...opt, easing: x || y ? 'cubic-bezier(.2,.4,.6,1)' : 'cubic-bezier(.5,0,.8,.5)' });
  const b = back.animate([{ transform: `scale(${peekNow})`, opacity: back.style.getPropertyValue('--peek-o') || 0 }, { transform: 'scale(1)', opacity: 1 }], { ...opt, easing: 'cubic-bezier(.05,.7,.1,1)' });
  moving = end; a.onfinish = end; setTimeout(end, T + 80);   // tab nền có thể không bắn onfinish
}
function flyIn(kind) {
  const [dx, dy] = DIR[kind] || [0, 1], w = front.offsetWidth, h = front.offsetHeight;
  if (reducedMotion()) return;
  const a = front.animate([{ transform: `translate3d(${dx * w * 1.2}px,${dy * h * 1.1}px,0) rotate(${dx * 10}deg)` }, { transform: 'none' }], { duration: 480, easing: getComputedStyle(document.documentElement).getPropertyValue('--spring') || 'ease-out' });
  moving = () => { a.cancel(); moving = null; if (revealWanted) frame.classList.add('on'); };
  a.onfinish = () => moving?.(); setTimeout(() => a.playState !== 'running' && moving && settle(), 560);
}

/* Duyệt cần độ khó và cảm giác: chưa có tags thì mở bảng chọn, có rồi mới ghi và chuyển bài. */
export function act(kind, tags) {
  if (kind === 'keep' && !tags) return current() && open.approve(current().id);
  settle(); if (kind === 'undo') return doUndo();
  const s = current(); if (!s) return;
  const next = kind === 'later' && isRated(s.id);
  if (next) kind = 'next'; else rate(s.id, kind, true, tags);
  buzz(kind === 'love' ? [12, 40, 18] : 12);
  if (!state.settings.autoNext && ['love', 'keep', 'reject'].includes(kind)) {
    release(); paint(kind, 1); setTimeout(() => paint(null), 420); refresh(); changed('tags'); return;
  }
  fillBack(); advance();
  const n = current();
  if (n) loadPlayer(n, true); else { player.pause(); clearTimeout(loadTimer); }
  drawBar();
  flyOut(kind, () => {
    drawEmpty(); drawActions();
    if (!n) { hideFrame(); changed('song'); return; }
    fill(front, n); fillBack(); theme(n); changed('song');
  });
}
function doUndo() {
  const h = undo(); if (!h) return;
  buzz(8);
  if (!h.deck) { snack('Đã hoàn tác đánh giá'); return; }
  const kind = DIR[h.undone] ? h.undone : 'later'; jumpTo(h.id); start(true); flyIn(kind);
}

/* ---------- Vuốt ---------- */
let drag = null, back2 = null;
function release(vx = 0, vy = 0) {
  back2?.stop(); const x0 = x, y0 = y, d = Math.hypot(x0, y0); hot(null); paint(null);
  if (d < 1) return place(0, 0);
  const v = (vx * x0 + vy * y0) / d;
  back2 = spring({ from: d, velocity: v, onUpdate: r => place(x0 * r / d, y0 * r / d) });
}
function judge(dx, dy) {
  const w = front.offsetWidth, tx = Math.min(130, w * .3), ty = Math.min(110, front.offsetHeight * .24);
  if (-dy > Math.abs(dx) * 1.1) return ['love', -dy / ty];
  if (Math.abs(dx) > 4) return [dx > 0 ? 'keep' : 'reject', Math.abs(dx) / tx];
  return [null, 0];
}
info.addEventListener('pointerdown', e => {
  if (e.button || drag || e.target.closest('button,a')) return;
  settle(); back2?.stop();
  drag = { id: e.pointerId, x0: e.clientX - x, y0: e.clientY - y, sx: e.clientX, sy: e.clientY, armed: false, moved: false, pts: [] };
  info.setPointerCapture(e.pointerId);
});
info.addEventListener('pointermove', e => {
  if (e.pointerId !== drag?.id) return;
  const dx = e.clientX - drag.x0; let dy = e.clientY - drag.y0;
  if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 7) return;
  drag.moved = true; if (dy > 0) dy = 40 * (1 - Math.exp(-dy / 90));      // kéo xuống không có nghĩa, chỉ co giãn nhẹ
  drag.pts.push([performance.now(), e.clientX, e.clientY]); if (drag.pts.length > 6) drag.pts.shift();
  place(dx, dy);
  const [kind, p] = judge(dx, dy), armed = p >= 1;
  paint(kind, p); hot(armed ? kind : null);
  if (armed !== drag.armed) { drag.armed = armed; if (armed) buzz(8); }
});
function drop(e, cancel) {
  if (e.pointerId !== drag?.id) return;
  const g = drag; drag = null;
  if (!g.moved) { if (!cancel) open.detail(state.deck.current); return; }
  const [t0, px, py] = g.pts[0], last = g.pts.at(-1), dt = Math.max(1, last[0] - t0), stale = performance.now() - last[0] > 90;
  const vx = stale ? 0 : (last[1] - px) / dt, vy = stale ? 0 : (last[2] - py) / dt;
  let [kind, p] = judge(x, y);
  // Hất nhanh cũng tính, nhưng phải cùng hướng với quãng đã kéo.
  const flick = kind === 'love' ? vy < -.55 && p > .25 : kind === 'keep' ? vx > .55 && p > .2 : kind === 'reject' ? vx < -.55 && p > .2 : false;
  const against = kind === 'keep' ? vx < -.3 : kind === 'reject' ? vx > .3 : kind === 'love' ? vy > .3 : false;
  if (!cancel && kind && !against && (p >= 1 || flick)) { if (kind === 'keep') release(); act(kind); } else release(vx * 1000, vy * 1000);
}
info.addEventListener('pointerup', e => drop(e)); info.addEventListener('pointercancel', e => drop(e, true));
info.addEventListener('click', e => {
  const t = e.target.closest('[data-tool]')?.dataset.tool, s = current(); if (!t || !s) return;
  if (t === 'copy') copyId(s.id);
  else if (t === 'youtube') openYouTube(s);
  else if (t === 'later') act('later');
  else if (t === 'note') open.note(s.id);
  else if (t === 'more') open.detail(s.id);
  else if (t === 'stay') { clearInterval(skipTimer); trouble.left = 0; drawTrouble(); }
  else if (t === 'retry') { if (playerError) location.reload(); else start(true); }
});
$('#actions').addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (!b || b.disabled) return; if (e.detail) b.blur(); act(b.dataset.act); });   // bỏ focus để Space, Enter không bấm lại nút

$('#undo').onclick = e => { if (e.detail) e.currentTarget.blur(); act('undo'); };

export async function copyId(id) { snack(await copyText(String(id)) ? `Đã sao chép ID ${id}` : 'Trình duyệt không cho sao chép'); }
export function openYouTube(s) { player.pause(); window.open(watchUrl(s), '_blank', 'noopener'); }

/* ---------- Video lỗi ---------- */
function skipBroken() {
  settle(); clearInterval(skipTimer); advance(); start(true); flyIn('later');
}
function drawTrouble() {
  const s = current(), b = $('.info-body', front); if (!s || !trouble) return;
  $('.facts', b)?.remove(); $('.memo', b)?.remove(); $('.trouble', b)?.remove(); b.classList.add('has-trouble');
  const el = document.createElement('div'); el.className = 'trouble';
  el.innerHTML = trouble.api
    ? `<p>Không tải được trình phát YouTube. Kiểm tra mạng hoặc tiện ích chặn quảng cáo.</p><div><button class="btn primary" data-tool="retry">${icon('replay')}Thử lại</button></div>`
    : `<p>${esc(trouble.text)}${trouble.left ? ` Chuyển bài sau ${trouble.left} giây.` : ''}</p><div>
      <button class="btn primary" data-tool="skip">${icon('skip_next')}Bài khác</button>
      <button class="btn" data-tool="youtube">YouTube</button>
      ${trouble.left ? '<button class="btn" data-tool="stay">Ở lại</button>' : `<a class="btn" href="${esc(searchUrl(s))}" target="_blank" rel="noopener">Tìm bản khác</a>`}</div>`;
  $('.tools', b).before(el);
}
info.addEventListener('click', e => { if (e.target.closest('[data-tool=skip]')) skipBroken(); });
function onError(code, yt) {
  const s = current(); if (!s || s.yt !== yt) return;
  if (!navigator.onLine) { slowHint = 'Đang mất mạng'; return; }
  clearTimeout(loadTimer); reveal();
  const permanent = player.PERMANENT.has(code);
  trouble = { text: player.ERRORS[code] || `Trình phát báo lỗi ${code}.`, left: permanent && state.settings.skipBroken ? 5 : 0 };
  if (permanent) { state.broken.set(s.id, { code, at: Date.now() }); saveBroken(); changed('broken'); }
  drawTrouble(); drawBar();
  clearInterval(skipTimer);
  if (trouble.left) skipTimer = setInterval(() => {
    if (!trouble?.left || current()?.id !== s.id) return clearInterval(skipTimer);
    if (!visible() || drag) return;
    if (--trouble.left <= 0) skipBroken(); else drawTrouble();
  }, 1000);
}

/* ---------- Thanh phát ---------- */
const wave = $('#wave'), [rest, win, done, knob] = wave.children, seek = $('#seek');
let W = 200, amp = 0, phase = 0, lastT = 0, raf = 0, scrubbing = false, lastState = -1;
new ResizeObserver(() => { W = wave.clientWidth || 200; schedule(); }).observe(wave);
function drawWave(now = performance.now()) {
  raf = 0; const i = player.info(), playing = i.state === player.PLAYING, dt = Math.min(.1, (now - lastT) / 1000); lastT = now;
  const s = current(), bpm = s?.bpmMin ? clamp(s.bpmMin, 60, 240) : 110, target = playing && !scrubbing && !reducedMotion() ? 3.2 : 0;
  amp += (target - amp) * Math.min(1, dt * 9); phase += dt * bpm / 60 * Math.PI;
  const frac = scrubbing ? seek.value / 1000 : i.d ? clamp(i.t / i.d, 0, 1) : 0, X = 2 + frac * (W - 4), Y = 15;
  let d = ''; const end = X - 7;
  if (end > 2) for (let px = 2; px <= end; px += 2) d += `${d ? 'L' : 'M'}${px} ${(Y + amp * Math.min(1, (px - 2) / 14) * Math.sin(px / 5.2 - phase)).toFixed(2)}`;
  done.setAttribute('d', d); rest.setAttribute('d', X + 7 < W - 2 ? `M${X + 7} ${Y}H${W - 2}` : '');
  if (i.win?.preview && !i.free && i.d) { const a = Math.max(X + 7, 2 + i.win.start / i.d * (W - 4)), b = 2 + i.win.end / i.d * (W - 4); win.setAttribute('d', b > a ? `M${a} ${Y}H${b}` : ''); } else win.setAttribute('d', '');
  knob.setAttribute('x', X - 2); knob.setAttribute('y', Y - 11);
  const t = scrubbing ? frac * i.d : i.t;
  text('#t-now', fmtTime(t)); text('#t-end', i.d ? fmtTime(i.d) : '');
  text('#t-hint', trouble ? '' : slowHint || (!playerReady && !playerError ? 'Đang tải trình phát' : i.over && i.win?.preview ? 'Hết đoạn nghe thử' : i.win?.preview && !i.free ? `còn ${Math.max(0, Math.ceil(i.win.end - Math.max(t, i.win.start)))} giây` : ''));
  if (!scrubbing) seek.value = Math.round(frac * 1000);
  seek.setAttribute('aria-valuetext', `${fmtTime(t)} trên ${fmtTime(i.d)}`);
  if (playing || amp > .05 || scrubbing) schedule();
}
function text(sel, v) { const e = $(sel); if (e.textContent !== v) e.textContent = v; }
export function schedule() { if (!raf && !document.hidden) raf = requestAnimationFrame(drawWave); }
setInterval(schedule, 400);
seek.addEventListener('input', () => { scrubbing = true; schedule(); });
seek.addEventListener('change', () => { const i = player.info(); scrubbing = false; if (i.d) player.seek(seek.value / 1000 * i.d); schedule(); });
export const nudge = s => { const i = player.info(); if (i.d) player.seek(clamp(i.t + s, 0, i.d - 1)); };

function onState(s) {
  const playing = s === player.PLAYING || s === player.BUFFERING; lastState = s;
  document.body.classList.toggle('playing', playing);
  if (s === player.PLAYING) { slowHint = ''; reveal(); if (!visible()) player.pause(); }
  const over = player.info().over;
  $('#play .ms').textContent = playing ? 'pause' : s === player.ENDED ? 'replay' : 'play_arrow';
  $('#play').setAttribute('aria-label', playing ? 'Tạm dừng' : over ? 'Nghe tiếp' : 'Phát');
  const bpm = current()?.bpmMin; front.style.setProperty('--beat', bpm ? (60 / (bpm > 200 ? bpm / 2 : bpm)).toFixed(3) + 's' : '0s');
  schedule();
}
$('#play').onclick = () => { if (!playerReady) return; player.toggle(); };
export function drawLength() {
  const n = state.settings.length; $('#length').textContent = n ? `${n}s` : 'Full';
  $('#length').setAttribute('aria-label', n ? `Nghe thử ${n} giây, đổi thiết lập` : 'Nghe cả bài, đổi thiết lập');
}

export async function boot() {
  player.setOptions(state.settings);
  player.on({ state: onState, error: onError, previewEnd: () => { buzz(20); schedule(); }, blocked: () => { slowHint = 'Bấm phát để nghe'; reveal(); schedule(); } });
  drawLength();
  if (state.deck.current == null || !songs.get(state.deck.current)?.yt) advance();
  start(false);
  try { await player.init($('#yt')); playerReady = true; const s = current(); if (s) loadPlayer(s, !!navigator.userActivation?.hasBeenActive); }
  catch { playerError = true; const s = current(); if (s) { trouble = { api: true }; drawTrouble(); } }
}
