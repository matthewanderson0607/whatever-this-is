/* Dynamic Color: lấy màu chủ đạo từ ảnh bìa rồi dựng bảng tông theo độ sáng L*
   như Material 3. Tương phản do khoảng cách tông quyết định nên màu nào cũng đọc được. */
const cube = x => x * x * x;
function oklabToLinear(L, a, b) {
  const l = cube(L + .3963377774 * a + .2158037573 * b), m = cube(L - .1055613458 * a - .0638541728 * b), s = cube(L - .0894841775 * a - 1.291485548 * b);
  return [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s];
}
const toLin = c => (c /= 255) <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
const toByte = c => Math.round(255 * Math.min(1, Math.max(0, c <= .0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - .055)));
function rgbToOklch(r, g, b) {
  r = toLin(r); g = toLin(g); b = toLin(b);
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  const L = .2104542553 * l + .793617785 * m - .0040720468 * s, A = 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, B = .0259040371 * l + .7827717662 * m - .808675766 * s;
  return [L, Math.hypot(A, B), (Math.atan2(B, A) * 180 / Math.PI + 360) % 360];
}

const cache = new Map();
export function tone(h, c, t) {
  if (t <= 0) return '#000000';
  if (t >= 100) return '#ffffff';
  const key = `${Math.round(h)}|${c.toFixed(3)}|${t}`;
  if (cache.has(key)) return cache.get(key);
  const Y = t > 8 ? cube((t + 16) / 116) : t / 903.2963, rad = h * Math.PI / 180;
  let rgb;
  for (let k = c; ; k = k < .004 ? 0 : k * .93) {
    const a = k * Math.cos(rad), b = k * Math.sin(rad); let lo = 0, hi = 1.05;
    for (let i = 0; i < 22; i++) {
      const mid = (lo + hi) / 2; rgb = oklabToLinear(mid, a, b);
      if (.2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2] < Y) lo = mid; else hi = mid;
    }
    if (k === 0 || rgb.every(v => v > -.0015 && v < 1.0015)) break;
  }
  const hex = '#' + rgb.map(v => toByte(v).toString(16).padStart(2, '0')).join('');
  if (cache.size > 4000) cache.clear();
  cache.set(key, hex); return hex;
}

const LIGHT = {
  primary: ['p', 40], 'on-primary': ['p', 100], 'primary-container': ['p', 90], 'on-primary-container': ['p', 25],
  secondary: ['s', 40], 'secondary-container': ['s', 90], 'on-secondary-container': ['s', 25],
  tertiary: ['t', 40], 'on-tertiary': ['t', 100], 'tertiary-container': ['t', 90], 'on-tertiary-container': ['t', 25],
  surface: ['n', 98], lowest: ['n', 100], low: ['n', 96], container: ['n', 94], high: ['n', 92], highest: ['n', 89],
  'on-surface': ['n', 10], 'on-variant': ['v', 32], outline: ['v', 48], 'outline-variant': ['v', 80],
  inverse: ['n', 20], 'on-inverse': ['n', 95], 'inverse-primary': ['p', 80]
};
const DARK = {
  primary: ['p', 80], 'on-primary': ['p', 20], 'primary-container': ['p', 30], 'on-primary-container': ['p', 90],
  secondary: ['s', 80], 'secondary-container': ['s', 30], 'on-secondary-container': ['s', 90],
  tertiary: ['t', 80], 'on-tertiary': ['t', 20], 'tertiary-container': ['t', 30], 'on-tertiary-container': ['t', 90],
  surface: ['n', 6], lowest: ['n', 4], low: ['n', 10], container: ['n', 12], high: ['n', 17], highest: ['n', 23],
  'on-surface': ['n', 91], 'on-variant': ['v', 80], outline: ['v', 60], 'outline-variant': ['v', 30],
  inverse: ['n', 90], 'on-inverse': ['n', 20], 'inverse-primary': ['p', 40]
};
const BLACK = { ...DARK, surface: ['n', 0], lowest: ['n', 0], low: ['n', 5], container: ['n', 8], high: ['n', 13], highest: ['n', 19] };
const STATUS = { reject: 25, keep: 150, love: 345, later: 235, star: 82 };

export const DEFAULT_SEED = { h: 128, c: .12 };
export const SWATCHES = [
  { h: 128, c: .12, name: 'Lục chanh' }, { h: 185, c: .1, name: 'Ngọc lam' }, { h: 245, c: .12, name: 'Xanh dương' },
  { h: 355, c: .13, name: 'Hồng' }, { h: 45, c: .13, name: 'Cam' }, { h: 90, c: .012, name: 'Xám' }
];
let seed = DEFAULT_SEED, mode = 'auto';
const media = matchMedia('(prefers-color-scheme: dark)');

export function applyTheme(nextMode = mode, nextSeed = seed) {
  mode = nextMode; seed = nextSeed || DEFAULT_SEED;
  const dark = mode === 'dark' || mode === 'black' || (mode === 'auto' && media.matches);
  const { h, c } = seed, gray = c < .03;
  const pal = {
    p: [h, gray ? .012 : Math.min(.15, Math.max(.09, c))], s: [h, gray ? .008 : .04], t: [h + 55, gray ? .02 : .08],
    n: [h, gray ? .003 : .009], v: [h, gray ? .005 : .016]
  };
  const root = document.documentElement;
  for (const [role, [p, t]] of Object.entries(mode === 'black' ? BLACK : dark ? DARK : LIGHT)) root.style.setProperty('--' + role, tone(...pal[p], t));
  for (const [k, sh] of Object.entries(STATUS)) {
    const ch = k === 'later' ? .05 : .13;
    root.style.setProperty(`--${k}`, tone(sh, ch, dark ? 80 : 40));
    root.style.setProperty(`--on-${k}`, tone(sh, ch, dark ? 20 : 100));
    root.style.setProperty(`--${k}-container`, tone(sh, ch * .85, dark ? 30 : 90));
    root.style.setProperty(`--on-${k}-container`, tone(sh, ch * .85, dark ? 90 : 25));
  }
  root.dataset.dark = dark ? '1' : '0';
  root.style.colorScheme = dark ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]').content = root.style.getPropertyValue('--surface');
}
media.addEventListener('change', () => mode === 'auto' && applyTheme());

const seeds = new Map();
export function seedFromVideo(yt) {
  if (seeds.has(yt)) return Promise.resolve(seeds.get(yt));
  return new Promise(resolve => {
    const img = new Image(); img.crossOrigin = 'anonymous';
    img.onerror = () => resolve(null);
    img.onload = () => {
      try {
        const cv = document.createElement('canvas'); cv.width = 48; cv.height = 27;
        const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, 48, 27);
        const px = g.getImageData(0, 0, 48, 27).data, bins = new Float64Array(36), chroma = new Float64Array(36);
        for (let i = 0; i < px.length; i += 4) {
          const [L, C, H] = rgbToOklch(px[i], px[i + 1], px[i + 2]);
          if (L < .18 || L > .96 || C < .035) continue;
          const b = Math.floor(H / 10) % 36; bins[b] += C; chroma[b] += C * C;
        }
        let best = -1, score = 0;
        for (let i = 0; i < 36; i++) {
          const v = bins[i] + .6 * (bins[(i + 1) % 36] + bins[(i + 35) % 36]);
          if (v > score) { score = v; best = i; }
        }
        const s = score < 2.5 ? { h: 90, c: .012 } : { h: best * 10 + 5, c: bins[best] ? chroma[best] / bins[best] : .1 };
        seeds.set(yt, s); resolve(s);
      } catch { resolve(null); }
    };
    img.src = `https://i.ytimg.com/vi/${yt}/mqdefault.jpg`;
  });
}
