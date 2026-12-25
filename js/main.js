import { $, $$, shapePath, SHAPES, snack } from './util.js';
import { loadSongs, matcher } from './songs.js';
import { state, loadStore, setDeckFilter, onChange, saveError } from './store.js';
import { applyTheme } from './theme.js';
import * as packs from './packs.js';
import * as listen from './listen.js';
import * as player from './player.js';
import * as sheets from './sheets.js';
import * as packview from './packview.js';
import * as lists from './lists.js';

const VIEWS = ['listen', 'search', 'library', 'packs', 'stats'];
const viewOf = () => VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'listen';
let resume = false;
export function go(v) { if (viewOf() !== v) location.hash = v; }
function show() {
  const v = viewOf(), was = document.body.dataset.view, playing = player.isPlaying();
  document.body.dataset.view = v;
  $$('.view').forEach(x => { x.hidden = x.id !== 'view-' + v; });
  $$('#nav a').forEach(a => a.dataset.view === (v === 'stats' ? 'library' : v) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  lists.drawView(v, true); layout(); if (v === 'listen' && was && was !== v) listen.skipPlaced();
  // Trên điện thoại, trình phát bị che khi sang trang khác: tạm dừng rồi phát tiếp lúc quay lại.
  if (!listen.isWide()) {
    if (was === 'listen' && v !== 'listen') { resume = playing; if (playing) player.pause(); }
    else if (was !== 'listen' && v === 'listen' && resume) { resume = false; player.play(); }
  }
  listen.schedule();
}
function layout() {
  const v = $('#front .video').getBoundingClientRect(), side = innerHeight < 480;
  document.documentElement.style.setProperty('--player-bottom', !listen.isWide() && viewOf() === 'listen' && !side && v.height ? Math.round(v.bottom) + 'px' : '0px');
}

document.addEventListener('click', e => {
  const o = e.target.closest('[data-open]')?.dataset.open;
  if (o) ({ settings: sheets.openSettings, playback: sheets.openPlayback, keys: sheets.openKeys })[o]();
});
$('#source').onclick = () => sheets.openFilter();
$$('.act:not(.side)').forEach(b => { b.dataset.key = { reject: '←', keep: '→' }[b.dataset.act]; });

addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target, typing = t.matches?.('textarea,select,input:not([type=checkbox]):not([type=range])');
  if (e.key === 'Escape') { if (typing) t.blur(); else sheets.closeSheet(); return; }
  if (typing || (sheets.sheetOpen() && !listen.isWide())) return;
  if (t.matches?.('input[type=range]') && e.key.startsWith('Arrow')) return;
  if (e.key === ' ' && t.closest?.('button,a,label')) return;
  const s = listen.current(), k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (!listen.visible() && k !== '/') return;
  const once = f => e.repeat ? undefined : f();
  const run = {
    ArrowLeft: () => once(() => listen.act('reject')), ArrowRight: () => once(() => listen.act('keep')), ArrowUp: () => once(() => listen.act('love')), ArrowDown: () => once(() => listen.act('later')),
    z: () => listen.act('undo'), Backspace: () => listen.act('undo'), ' ': () => player.toggle(), r: () => player.replay(), j: () => listen.nudge(-5), l: () => listen.nudge(5),
    n: () => s && sheets.openNote(s.id), c: () => s && listen.copyId(s.id), o: () => s && listen.openYouTube(s), '?': sheets.openKeys,
    '/': async () => { await sheets.closeSheet(); go('search'); setTimeout(() => $('#q').focus(), 30); },
    1: () => sheets.setLength(15), 2: () => sheets.setLength(30), 3: () => sheets.setLength(45), 4: () => sheets.setLength(60), 5: () => sheets.setLength(0)
  }[k];
  if (run) { e.preventDefault(); run(); }
});
/* Bấm vào video làm khung YouTube giữ bàn phím; trả lại để phím tắt vẫn chạy. */
addEventListener('blur', () => setTimeout(() => { if (document.activeElement?.tagName === 'IFRAME' && !document.fullscreenElement && matchMedia('(pointer:fine)').matches) { document.activeElement.blur(); window.focus(); } }, 250));

function bootShape() {
  const p = $('#boot path'), list = Object.values(SHAPES).slice(0, 6), t0 = performance.now();
  (function f(now) {
    if (!$('#boot')) return; const t = Math.max(0, now - t0) / 650, i = Math.floor(t), k = Math.min(1, (t - i) * 1.6);
    p.setAttribute('d', shapePath(list[i % 6], list[(i + 1) % 6], k * k * (3 - 2 * k), t * .9)); requestAnimationFrame(f);
  })(t0);
}
async function boot() {
  applyTheme('auto'); bootShape();
  document.fonts.load('24px "Material Symbols Rounded"').then(f => f.length && document.documentElement.classList.add('icons')).catch(() => {});
  if (history.state?.sheet) history.replaceState(null, '');
  try { await loadSongs(); } catch (e) {
    console.error(e); $('#boot').innerHTML = '<div class="boot-error"><h1>Chưa tải được danh sách nhạc</h1><p>Kiểm tra mạng rồi thử lại.</p><button class="btn primary" style="margin-top:16px" onclick="location.reload()">Thử lại</button></div>'; return;
  }
  setDeckFilter(matcher);
  // matcher(bộ lọc) trả về hàm kiểm tra; store chỉ cần đúng chữ ký này.
  await loadStore(); packs.init();
  applyTheme(state.settings.theme, state.settings.color === 'dynamic' ? undefined : state.settings.color);
  listen.connect({ detail: sheets.openDetail, note: sheets.openNote, approve: sheets.openApprove, filter: sheets.openFilter });
  $('#app').hidden = false; lists.buildLists(); packview.build();
  const warn = () => snack('Trình duyệt không cho lưu tiến độ. Hãy xuất bản sao lưu trước khi đóng.');
  onChange(what => {
    if (what === 'saveError') return warn();
    const v = document.body.dataset.view;
    if (what === 'packs') { packview.draw(); if (v === 'listen') listen.schedule(); return; }
    if (what === 'tags') return lists.drawNow(true);
    if (what === 'song') { sheets.closeApprove(); if (v !== 'listen' || listen.isWide()) lists.drawView(v, true); return; }
    if (what === 'all') { retheme(); lists.drawNow(true); }
    listen.refresh(); lists.drawView(v, true);
  });
  const retheme = () => { listen.retheme(); listen.drawLength(); };
  addEventListener('hashchange', () => { show(); packview.openLink(); }); show();
  addEventListener('resize', () => { layout(); lists.drawView(document.body.dataset.view, true); listen.refresh(); });
  addEventListener('pagehide', sheets.flushNotes); document.addEventListener('visibilitychange', () => document.hidden ? sheets.flushNotes() : listen.schedule());
  listen.boot(); layout(); if (saveError) warn();
  packview.openLink();
  const b = $('#boot'); b.style.opacity = 0; setTimeout(() => b.remove(), 260);
  if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('sw.js').catch(e => console.warn('Service worker:', e));
}
if (location.protocol !== 'file:') boot();
