export const $ = (s, root = document) => root.querySelector(s);
export const $$ = (s, root = document) => [...root.querySelectorAll(s)];
export const esc = x => String(x ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;

const nf = new Intl.NumberFormat('vi-VN');
const nf2 = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
export const fmt = n => nf.format(n);
export const fmtDec = n => nf2.format(n);
export const fmtTime = s => {
  s = Math.max(0, Math.floor(s || 0));
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
};
export const icon = (name, cls = '') => `<span class="ms ${cls}" aria-hidden="true">${name}</span>`;

/* Phông CJK chọn đúng dạng chữ theo ngôn ngữ; nhạc BMS mặc định là tiếng Nhật. */
export const langOf = s =>
  /[가-힯ᄀ-ᇿ]/.test(s) ? 'ko' : /[぀-ヿ一-鿿]/.test(s) ? 'ja' : '';
export const langAttr = s => { const l = langOf(s || ''); return l ? ` lang="${l}"` : ''; };

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/* Lò xo giữ nguyên vận tốc của ngón tay khi thả. */
export function spring({ from, to = 0, velocity = 0, stiffness = 420, damping = 30, onUpdate, onDone }) {
  let x = from, v = velocity, last = performance.now(), raf, stopped = false;
  if (reducedMotion()) { onUpdate(to); onDone?.(); return { stop() {} }; }
  const tick = now => {
    if (stopped) return;
    let dt = Math.min(.064, (now - last) / 1000); last = now;
    while (dt > 0) {
      const h = Math.min(dt, 1 / 240); dt -= h;
      v += (-stiffness * (x - to) - damping * v) * h; x += v * h;
    }
    if (Math.abs(x - to) < .3 && Math.abs(v) < 4) { onUpdate(to); onDone?.(); return; }
    onUpdate(x); raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return { stop() { stopped = true; cancelAnimationFrame(raf); } };
}

/* Hình dạng Material: đường tròn có n múi. Hạng càng cao, viền càng nhiều múi. */
export const SHAPES = {
  'S+': [12, .055], S: [8, .075], 'A+': [6, .085], A: [5, .075], B: [4, .085], C: [3, .07], D: [1, 0], '': [1, 0]
};
export function shapePath([n1, a1], [n2, a2] = [1, 0], t = 0, turn = 0) {
  const N = 144, R = 50; let d = '';
  for (let i = 0; i < N; i++) {
    const th = i / N * Math.PI * 2;
    const r = R * lerp((1 + a1 * Math.cos(n1 * th)) / (1 + a1), (1 + a2 * Math.cos(n2 * th)) / (1 + a2), t);
    const p = th - Math.PI / 2 + turn;
    d += `${i ? 'L' : 'M'}${(50 + r * Math.cos(p)).toFixed(2)} ${(50 + r * Math.sin(p)).toFixed(2)}`;
  }
  return d + 'Z';
}
export const badge = (rank, cls = '') => {
  const r = rank || '';
  return `<span class="badge ${cls}" data-rank="${r || 'none'}" aria-label="${r ? 'Hạng ' + r : 'Chưa xếp hạng'}"><svg viewBox="0 0 100 100" aria-hidden="true"><path d="${shapePath(SHAPES[r])}"/></svg><b aria-hidden="true">${r || '–'}</b></span>`;
};

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* dùng cách cũ bên dưới */ }
  const t = document.createElement('textarea');
  t.value = text; t.style.cssText = 'position:fixed;opacity:0'; document.body.append(t); t.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch { /* không hỗ trợ */ }
  t.remove(); return ok;
}
export function download(text, name, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export const today = () => new Date().toLocaleDateString('sv-SE');

let snackTimer;
export function snack(message, action, onAction) {
  const s = $('#snack');
  s.innerHTML = `<span>${esc(message)}</span>${action ? `<button type="button">${esc(action)}</button>` : ''}`;
  if (action) $('button', s).onclick = () => { s.classList.remove('on'); onAction(); };
  s.classList.add('on');
  clearTimeout(snackTimer);
  snackTimer = setTimeout(() => s.classList.remove('on'), action ? 6000 : 2800);
}
