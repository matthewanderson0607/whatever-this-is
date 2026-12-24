/* Bọc YouTube IFrame Player API. Không cần API key, không chạm tới luồng âm thanh. */
const API = 'https://www.youtube.com/iframe_api';
export const ERRORS = {
  2: 'ID video không hợp lệ.', 5: 'Trình phát gặp lỗi khi mở video này.',
  100: 'Video đã bị xóa hoặc chuyển sang riêng tư.',
  // YouTube dùng chung mã 150 cho nhiều trường hợp, kể cả video đã xóa.
  101: 'Video đã bị xóa, chặn nhúng hoặc giới hạn độ tuổi.', 150: 'Video đã bị xóa, chặn nhúng hoặc giới hạn độ tuổi.',
  153: 'YouTube từ chối vì thiếu thông tin trang nguồn. Hãy mở ứng dụng qua http:// hoặc https://.'
};
export const PERMANENT = new Set([2, 100, 101, 150]);
export const ENDED = 0, PLAYING = 1, PAUSED = 2, BUFFERING = 3, CUED = 5;

let yt = null, ready = null, opts = {}, handlers = {}, poll = 0;
let cur = null;     // {id, placed, win, played, over}
const durations = new Map();
export const on = h => { handlers = h; };
export const setOptions = o => { opts = o; };

export function init(node) {
  ready = new Promise((ok, no) => {
    const timer = setTimeout(() => no(new Error('timeout')), 15000);
    const build = () => {
      yt = new YT.Player(node, {
        width: '100%', height: '100%',
        playerVars: { playsinline: 1, rel: 0, controls: 1, disablekb: 1, iv_load_policy: 3, fs: 1, hl: 'vi', origin: location.origin },
        events: {
          onReady: () => { clearTimeout(timer); ok(); },
          onStateChange: e => state(e.data),
          onError: e => handlers.error?.(e.data, cur?.id),
          onAutoplayBlocked: () => handlers.blocked?.()
        }
      });
      const f = yt.getIframe?.(); if (f) f.title = 'Trình phát YouTube';
    };
    if (window.YT?.Player) return build();
    window.onYouTubeIframeAPIReady = build;
    document.getElementById('yt-api')?.remove();
    const s = Object.assign(document.createElement('script'), { src: API, id: 'yt-api', async: true });
    s.onerror = () => { clearTimeout(timer); no(new Error('network')); };
    document.head.append(s);
  });
  return ready;
}

const windowFor = d => {
  const len = opts.length ? Math.min(opts.length, d) : 0;
  const start = Math.min(d * (len ? opts.startPreview : opts.startFull) / 100, Math.max(0, d - (len || 1)));
  return { start, end: len ? start + len : d, preview: !!len && len < d };
};
export function load(id, play) {
  cur = { id, placed: false, win: null, over: false };
  const me = cur, d = durations.get(id);
  if (d) { cur.win = windowFor(d); }
  return ready.then(() => {
    if (cur !== me) return;
    const a = { videoId: id, startSeconds: cur.win ? cur.win.start : 0 };
    if (cur.win) cur.placed = true;
    play ? yt.loadVideoById(a) : yt.cueVideoById(a);
    watch();
  });
}
function place() {      // thời lượng chỉ có sau khi video nạp xong, lúc đó mới tính được phần trăm
  if (!cur || cur.placed) return;
  const d = yt.getDuration?.() || 0; if (!(d > 0) || yt.getVideoData?.()?.video_id !== cur.id) return;
  durations.set(cur.id, d); cur.win = windowFor(d); cur.placed = true;
  if (cur.win.start > 1.5) yt.seekTo(cur.win.start, true);
}
function state(s) {
  if (s === PLAYING || s === BUFFERING) place();
  if (s === PLAYING) watch();
  if (s === ENDED && cur) {
    cur.over = true;
    if (opts.onEnd === 'loop') return replay();
  }
  handlers.state?.(s);
}
function watch() {
  clearInterval(poll);
  poll = setInterval(() => {
    if (!cur || !yt?.getPlayerState) return;
    const s = yt.getPlayerState();
    if (s !== PLAYING) { if (s === PAUSED || s === ENDED) clearInterval(poll); return; }
    place();
    const w = cur.win, t = yt.getCurrentTime();
    if (!w?.preview || cur.free) return;
    if (t < w.start - 3 || t > w.end + 2) { if (cur.settled) cur.free = true; return; }   // tự tua ra ngoài đoạn
    cur.settled = true;
    if (t >= w.end) {
      if (opts.onEnd === 'loop') yt.seekTo(w.start, true);
      else { cur.over = true; cur.free = true; yt.pauseVideo(); handlers.previewEnd?.(); }
    }
  }, 120);
}
export const info = () => {
  if (!yt?.getCurrentTime || !cur) return { t: 0, d: 0, state: -1, win: null };
  const mine = yt.getVideoData?.()?.video_id === cur.id;
  return { t: mine && cur.placed ? yt.getCurrentTime() || 0 : 0, d: durations.get(cur.id) || 0, state: yt.getPlayerState?.() ?? -1, win: cur.win, free: cur.free, over: cur.over };
};
export const isPlaying = () => [PLAYING, BUFFERING].includes(info().state);
export const pause = () => yt?.pauseVideo?.();
export const play = () => { if (cur) cur.over = false; yt?.playVideo?.(); };
export const toggle = () => isPlaying() ? pause() : play();
export function seek(t) {
  if (!yt?.seekTo || !cur) return;
  const w = cur.win; cur.over = false;
  cur.free = !w?.preview || t < w.start || t >= w.end;
  yt.seekTo(t, true);
}
export function replay() {
  if (!cur) return;
  cur.over = false; cur.free = false; cur.settled = false;
  if (cur.win) yt.seekTo(cur.win.start, true);
  yt.playVideo();
}
/* Đổi độ dài hoặc vị trí bắt đầu khi đang nghe: áp dụng ngay cho bài hiện tại. */
export function reapply() {
  if (!cur) return;
  const d = durations.get(cur.id); if (!d) return;
  const s = info().state;
  cur.win = windowFor(d); cur.free = cur.settled = cur.over = false;
  if (s === PLAYING || s === BUFFERING) replay();
  else if (s === PAUSED) yt.seekTo(cur.win.start, true);
  else cur.placed = false;      // seekTo lúc chưa phát sẽ tự bật nhạc, nên đợi đến khi bấm phát
}
