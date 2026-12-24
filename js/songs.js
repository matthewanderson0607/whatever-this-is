export const songs = new Map();
export const byOldId = new Map();
export const events = [];           // [tên, số bài] giảm dần
export const RANKS = ['S+', 'S', 'A+', 'A', 'B', 'C', 'D', ''];
export let videoCount = 0;

export const norm = s => String(s ?? '').normalize('NFKC').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').normalize('NFC').replaceAll('đ', 'd');

export async function loadSongs() {
  const res = await fetch('data/songs.json');
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const { fields, rows } = await res.json(), count = new Map();
  for (const r of rows) {
    const s = {}; fields.forEach((f, i) => { s[f] = r[i] ?? null; });
    s.rank ||= ''; s.artist ||= ''; s.event ||= ''; s.genre ||= '';
    s.eventList = s.event.split(' / ').filter(Boolean);
    s.hay = norm([s.title, s.artist, s.event, s.genre].join(' '));
    s.hayArtist = norm(s.artist);
    songs.set(s.id, s);
    if (s.old != null) byOldId.set(s.old, s.id);
    if (s.yt) videoCount++;
    for (const e of s.eventList) count.set(e, (count.get(e) || 0) + 1);
  }
  events.push(...[...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])));
}

export const watchUrl = s => s.yt ? `https://www.youtube.com/watch?v=${s.yt}`
  : 'https://www.youtube.com/results?search_query=' + encodeURIComponent([s.title, s.artist.slice(0, 60), s.eventList[0], 'BMS'].filter(Boolean).join(' '));
export const searchUrl = s => watchUrl({ ...s, yt: null });
export const pageUrl = s => { const [e, n] = s.page.split('/'); return `https://manbow.nothing.sh/event/event.cgi?action=More_def&event=${e}&num=${n}`; };
export const thumb = (yt, size = 'mqdefault') => `https://i.ytimg.com/vi/${yt}/${size}.jpg`;

/* Các gợi ý giữ lại từ bản cũ. */
const slow = s => s.bpmMin >= 80 && s.bpmMax <= 150 && s.bpmMin != null && s.approx !== 2;
const notTop = s => !s.bof || s.bof > 50;
export const PRESETS = {
  free: { name: 'Ứng viên Free', hint: '80–150 BPM, 1.000–30.000 lượt xem, ngoài top 50 BOF, không phải Core, trừ vài artist để dành cho Story', test: s => slow(s) && s.views >= 1000 && s.views <= 30000 && notTop(s) && !/core/i.test(s.genre) && !/Juka_Box|庭師|Niwashi|^Aoi\b|Jehezukiel/i.test(s.artist) },
  soft: { name: 'Nhạc nhẹ', hint: 'Piano, jazz, pop, chill và các thể loại gần, 80–150 BPM, ngoài top 50 BOF', test: s => slow(s) && notTop(s) && /piano|jazz|chill|ambient|ballad|bossa|pop|folk|swing|acoustic|lo-fi/i.test(s.genre) && !/core/i.test(s.genre) },
  nobpm: { name: 'Chưa rõ BPM', hint: 'Thiếu BPM hoặc BPM chưa được xác nhận', test: s => s.bpmMin == null || !!s.approx }
};

export const emptyFilter = () => ({ q: '', artist: '', events: [], ranks: [], bpmMin: null, bpmMax: null, viewMin: null, viewMax: null, bof: '', preset: '', video: false, status: '', diffs: [], moods: [] });
export function filterCount(f) {
  return (f.artist ? 1 : 0) + (f.events.length ? 1 : 0) + (f.ranks.length ? 1 : 0) + (f.bpmMin != null || f.bpmMax != null ? 1 : 0)
    + (f.viewMin != null || f.viewMax != null ? 1 : 0) + (f.bof ? 1 : 0) + (f.preset ? 1 : 0) + (f.video ? 1 : 0) + (f.status ? 1 : 0) + (f.diffs.length ? 1 : 0) + (f.moods.length ? 1 : 0);
}
export function matcher(f, statusOf = () => '', markOf = null) {
  const words = norm(f.q).split(/\s+/).filter(Boolean), id = /^#?\d+$/.test(f.q.trim()) ? +f.q.trim().replace('#', '') : null;
  const artist = norm(f.artist).trim(), ev = f.events.length ? new Set(f.events) : null, rk = f.ranks.length ? new Set(f.ranks) : null;
  const preset = PRESETS[f.preset]?.test, bpm = f.bpmMin != null || f.bpmMax != null, views = f.viewMin != null || f.viewMax != null;
  return s => (!words.length || s.id === id || words.every(w => s.hay.includes(w)))
    && (!artist || s.hayArtist.includes(artist))
    && (!ev || s.eventList.some(e => ev.has(e)))
    && (!rk || rk.has(s.rank))
    && (!bpm || (s.bpmMin != null && s.bpmMin >= (f.bpmMin ?? 0) && s.bpmMax <= (f.bpmMax ?? Infinity)))
    && (!views || (s.views != null && s.views >= (f.viewMin ?? 0) && s.views <= (f.viewMax ?? Infinity)))
    && (!f.bof || (s.bof && (f.bof === 'top50' ? s.bof <= 50 : f.bof === '300-400' ? s.bof >= 300 && s.bof <= 400 : s.bof >= +f.bof)))
    && (!preset || preset(s))
    && (!markOf || !f.diffs.length || f.diffs.includes(markOf(s.id).diff))
    && (!markOf || !f.moods.length || f.moods.every(k => markOf(s.id).moods?.includes(k)))
    && (!f.video || !!s.yt)
    && (!f.status || (f.status === 'none' ? !statusOf(s.id) : statusOf(s.id) === f.status));
}
export const bpmText = s => s.bpmMin == null ? '' : (s.approx ? '~' : '') + new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(s.bpmMin)
  + (s.bpmMax !== s.bpmMin ? '–' + new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(s.bpmMax) : '');
