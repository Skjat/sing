// Искусственная гитара и голос для проверки распознавания.
export const SR = 48000;

export const SHAPES = {
  C: [48, 52, 55, 60, 64], Am: [45, 52, 57, 60, 64], G: [43, 47, 50, 55, 59, 67], Em: [40, 47, 52, 55, 59, 64],
  D: [50, 57, 62, 66], Dm: [50, 57, 62, 65], E: [40, 47, 52, 56, 59, 64], A: [45, 52, 57, 61, 64], F: [41, 48, 53, 57, 60, 65],
  Bm: [47, 54, 59, 62, 66], E7: [40, 47, 50, 56, 59, 64], G7: [43, 47, 50, 55, 59, 65],
};

let seed = 1;
export const reseed = (s) => { seed = s; };
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
const freq = (m) => 440 * Math.pow(2, (m - 69) / 12);

/** Щипок струны (Карплус — Стронг) длиной sec. */
export function pluck(out, at, midi, sec, amp = 0.25, bright = 0.5) {
  const f = freq(midi);
  const period = SR / f - 0.5;
  const N = Math.floor(period);
  const frac = period - N;
  const buf = new Float32Array(N + 1);
  let lp = 0;
  for (let i = 0; i <= N; i++) { lp += bright * (rnd() * 2 - lp); buf[i] = lp; }
  let prev = 0;
  const from = Math.round(at * SR);
  const len = Math.min(out.length - from, Math.round(sec * SR));
  const decay = Math.pow(0.001, 1 / (f * 3.2)); // −60 дБ за 3,2 с
  let p = 0;
  for (let i = 0; i < len; i++) {
    const a = buf[p];
    const b = buf[(p + 1) % (N + 1)];
    const v = a + frac * (b - a);
    const tail = i > len - 400 ? (len - i) / 400 : 1;
    out[from + i] += amp * v * tail;
    buf[p] = decay * 0.5 * (v + prev);
    prev = v;
    p = (p + 1) % (N + 1);
  }
}

/** Удар по аккорду: струны одна за другой. capo сдвигает звучание. */
export function strum(out, at, chord, sec, { amp = 0.2, spread = 0.022, capo = 0, up = false, bright = 0.5 } = {}) {
  const notes = SHAPES[chord].slice();
  if (up) notes.reverse();
  notes.forEach((m, i) => pluck(out, at + (spread * i) / notes.length, m + capo, sec, amp * (1 + rnd() * 0.3), bright));
}

/** Голос: гармоники с формантами и вибрато. */
export function voice(out, at, midi, sec, amp = 0.2) {
  const from = Math.round(at * SR);
  const len = Math.min(out.length - from, Math.round(sec * SR));
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const f = freq(midi + 0.25 * Math.sin(2 * Math.PI * 5.4 * t));
    ph += (2 * Math.PI * f) / SR;
    let s = 0;
    for (let k = 1; k * f < 4200 && k <= 16; k++) {
      const h = k * f;
      const formant = Math.exp(-(((h - 700) / 350) ** 2)) + 0.6 * Math.exp(-(((h - 1200) / 400) ** 2)) + 0.18 * Math.exp(-(((h - 2700) / 500) ** 2)) + 0.05;
      s += formant * Math.sin(k * ph);
    }
    out[from + i] += amp * s * Math.min(1, t / 0.05, (sec - t) / 0.06);
  }
}

/** Шипящий согласный: главный источник ложных ударов при пении слов. */
export function hiss(out, at, sec, amp = 0.05) {
  const from = Math.round(at * SR);
  const len = Math.min(out.length - from, Math.round(sec * SR));
  let prev = 0;
  for (let i = 0; i < len; i++) {
    const n = rnd() * 2;
    const t = i / SR;
    out[from + i] += amp * (n - prev) * Math.min(1, t / 0.03, (sec - t) / 0.03);
    prev = n;
  }
}

export function room(out, amp = 0.0015) {
  for (let i = 0; i < out.length; i++) out[i] += amp * rnd() * 2;
}

/** Спектр окна как у AnalyserNode: окно Блэкмана, децибелы. */
export function spectrumDb(samples, end, size = 8192) {
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  for (let i = 0; i < size; i++) {
    const w = 0.42 - 0.5 * Math.cos((2 * Math.PI * i) / size) + 0.08 * Math.cos((4 * Math.PI * i) / size);
    re[i] = (samples[end - size + i] || 0) * w;
  }
  for (let i = 1, j = 0; i < size; i++) {
    let bit = size >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { const t = re[i]; re[i] = re[j]; re[j] = t; }
  }
  for (let len = 2; len <= size; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    for (let i = 0; i < size; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const c = Math.cos(ang * k);
        const s = Math.sin(ang * k);
        const a = i + k;
        const b = a + len / 2;
        const xr = re[b] * c - im[b] * s;
        const xi = re[b] * s + im[b] * c;
        re[b] = re[a] - xr; im[b] = im[a] - xi;
        re[a] += xr; im[a] += xi;
      }
    }
  }
  const out = new Float32Array(size / 2);
  for (let i = 0; i < size / 2; i++) out[i] = 20 * Math.log10(Math.hypot(re[i], im[i]) / size + 1e-12);
  return out;
}

/** Прогоняет запись через приёмник кадрами по ~16 мс, как это делает requestAnimationFrame. */
export function feed(samples, onFrame, { size = 8192, jitter = 0 } = {}) {
  for (let end = size; end <= samples.length; end += 800 + Math.round(rnd() * 2 * jitter)) onFrame(samples.subarray(end - size, end), end / SR);
}
