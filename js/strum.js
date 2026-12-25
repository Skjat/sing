// Слух для гитары: удары по струнам, ровность боя, какой аккорд звучит.
// Чистые функции: работают и в браузере, и в тестах под Node.

import { parseChord, chordIntervals, transposeChord } from './music.js';
import { median } from './pitch.js';

// ---------- Удары ----------

const HOP = 256;

/**
 * Находит моменты ударов. push() получает последние samples и время последнего из них;
 * окна могут перекрываться и приходить неравномерно — учитывается только новое.
 * Смотрит на самые высокие частоты: удар по струнам там даёт резкий скачок, а начало
 * слога — почти никакого, поэтому пение не принимается за бой.
 */
export class OnsetTracker {
  constructor(sampleRate, opts = {}) {
    this.sr = sampleRate;
    this.rise = opts.rise ?? 8;          // подъём громкости в дБ, который считается ударом
    this.minGap = opts.minGap ?? 0.11;   // удары чаще не различаем: это один проход по струнам
    this.env = [];                       // громкость верхних частот по отрезкам HOP, дБ
    this.first = null;                   // абсолютный номер первого отрезка
    this.checked = 0;
    this.onsets = [];
  }

  push(buf, tEnd) {
    const end = Math.round(tEnd * this.sr);
    const start = end - buf.length;
    if (this.first == null) this.first = Math.ceil((start + 3) / HOP);
    let hop = this.first + this.env.length;
    // Если кадры терялись дольше длины окна, пропуск заполняем тишиной.
    while (hop * HOP - 3 < start) { this.env.push(-100); hop++; }
    for (; (hop + 1) * HOP <= end; hop++) {
      let e = 0;
      const from = hop * HOP - start;
      for (let i = from; i < from + HOP; i++) {
        const d = buf[i] - 3 * buf[i - 1] + 3 * buf[i - 2] - buf[i - 3];
        e += d * d;
      }
      this.env.push(10 * Math.log10(e / HOP + 1e-12));
    }
    return this.detect();
  }

  /** Плавно нарастающий звук: так начинаются «с» и «ш», но не удар медиатора. */
  isSlow(i) {
    const { env } = this;
    const before = Math.min(env[i - 7], env[i - 6], env[i - 5]);
    let from = i - 4;
    while (from < i && env[from] < before + 6) from++;
    let top = -200;
    for (let k = from; k <= from + 8; k++) if (env[k] > top) top = env[k];
    return top - Math.max(env[from], env[from + 1]) > 7;
  }

  detect() {
    const { env } = this;
    const fresh = [];
    const LOOK = 12;
    for (let i = Math.max(8, this.checked); i < env.length - LOOK; i++) {
      this.checked = i + 1;
      const at = (k) => env[k] - Math.max(env[k - 3], env[k - 5], env[k - 7]);
      const rise = at(i);
      if (rise < this.rise || env[i] < -72) continue;
      let peak = true;
      for (let k = i - 4; k <= i + 6 && peak; k++) if (k !== i && k >= 8 && (at(k) > rise || (at(k) === rise && k < i))) peak = false;
      if (!peak) continue;
      const t = ((this.first + i) * HOP) / this.sr;
      const prev = this.onsets[this.onsets.length - 1];
      const hit = { t, level: env[i], slow: this.isSlow(i) };
      if (prev && t - prev.t < this.minGap) {
        // Рядом прозвучал согласный, а следом сам удар: берём удар.
        if (prev.slow && !hit.slow ? true : hit.slow === prev.slow && hit.level > prev.level + 3) Object.assign(prev, hit);
        continue;
      }
      this.onsets.push(hit);
      fresh.push(hit);
    }
    return fresh;
  }
}

/**
 * Сверяет удары с долями. beats — ожидаемые времена долей, step — длина доли.
 * Сетка следует за играющим: важна ровность, а не совпадение с часами телефона.
 * Возвращает { hits: [{ beat, dev|null }], jitterMs, driftPct, missed, score }.
 * dev — отклонение доли от собственного ровного темпа в секундах;
 * shift — на сколько игрок к концу ушёл от исходной сетки.
 */
export function analyzeBeats(onsets, beats, step, opts = {}) {
  const tolerance = opts.tolerance ?? Math.max(0.05, Math.min(0.09, step * 0.1));
  const reach = step * 0.38;
  // Звуки намного тише обычного удара — это голос, стук по корпусу или шорох.
  const levels = onsets.map((o) => o.level).sort((a, b) => a - b);
  const usual = levels.length ? levels[Math.floor(levels.length * 0.7)] : 0;
  onsets = onsets.filter((o) => o.level > usual - 15);
  let shift = opts.shift ?? 0;
  let used = -1;
  const raw = beats.map((t) => {
    let best = -1;
    for (let i = used + 1; i < onsets.length; i++) {
      const d = onsets[i].t - (t + shift);
      if (d > reach) break;
      if (d < -reach) continue;
      if (best < 0) { best = i; continue; }
      // Из нескольких ударов рядом берём ближайший; заметно более громкий важнее.
      // Плавное начало — скорее согласный: берём его, только если резкого удара рядом нет.
      const cost = (k) => Math.abs(onsets[k].t - t - shift) + (onsets[k].slow ? reach : 0) - Math.max(-0.04, Math.min(0.04, (onsets[k].level - usual) * 0.003));
      if (cost(i) < cost(best)) best = i;
    }
    if (best < 0) return null;
    used = best;
    const d = onsets[best].t - t;
    shift += (d - shift) * 0.5;
    return d;
  });
  const pts = raw.map((d, i) => [i, d]).filter((p) => p[1] != null);
  const missed = beats.length - pts.length;
  if (pts.length < 3) return { hits: beats.map((t, i) => ({ beat: i, dev: null })), jitterMs: null, driftPct: null, missed, score: 0, shift };
  // Прямая через отклонения: наклон — темп уходит, разброс вокруг неё — неровность. Наклон по Тейлу — Сену, устойчив к выбросам.
  const slopes = [];
  const slopeOf = (a, b) => slopes.push((pts[b][1] - pts[a][1]) / (pts[b][0] - pts[a][0]));
  const half = pts.length >> 1;
  // В длинной песне пар слишком много: хватает далёких друг от друга.
  if (pts.length > 40) for (let a = 0; a + half < pts.length; a++) slopeOf(a, a + half);
  else for (let a = 0; a < pts.length; a++) for (let b = a + 1; b < pts.length; b++) slopeOf(a, b);
  const slope = median(slopes);
  const base = median(pts.map(([i, d]) => d - slope * i));
  const hits = raw.map((d, i) => ({ beat: i, dev: d == null ? null : d - base - slope * i }));
  const devs = hits.filter((x) => x.dev != null).map((x) => Math.abs(x.dev));
  // 1,48 × медиана модуля — разброс, на который не влияют отдельные промахи.
  const jitter = 1.48 * median(devs);
  const good = hits.filter((x) => x.dev != null && Math.abs(x.dev) <= tolerance).length;
  return {
    hits, missed, shift,
    jitterMs: Math.round(jitter * 1000),
    driftPct: Math.round((-slope / step) * 1000) / 10, // больше нуля — ускоряется
    tolMs: Math.round(tolerance * 1000),
    score: Math.round((good / beats.length) * 100),
  };
}

// ---------- Аккорды ----------

/**
 * Хрома: сколько энергии приходится на каждую из 12 нот.
 * db — спектр AnalyserNode в децибелах, size — размер окна.
 */
export function chromaOf(db, sampleRate, size) {
  const out = new Float32Array(12);
  const hz = sampleRate / size;
  const lo = Math.floor(120 / hz);
  const hi = Math.min(db.length - 2, Math.ceil(1500 / hz));
  let top = -200;
  for (let i = lo; i <= hi; i++) if (db[i] > top) top = db[i];
  if (top < -85) return null;
  for (let i = lo; i <= hi; i++) {
    const v = db[i];
    if (v < top - 38 || v < db[i - 1] || v < db[i + 1]) continue;
    const denom = db[i - 1] + db[i + 1] - 2 * v;
    const f = (i + (denom ? (db[i - 1] - db[i + 1]) / (2 * denom) : 0)) * hz;
    const midi = 69 + 12 * Math.log2(f / 440);
    const near = Math.round(midi);
    const off = Math.abs(midi - near);
    // Корень из амплитуды: одна громкая струна не заслоняет остальные.
    const w = Math.pow(10, v / 40) * (1 - off) * (f > 800 ? 0.6 : 1);
    out[((near % 12) + 12) % 12] += w;
  }
  let norm = 0;
  for (const v of out) norm += v * v;
  if (!norm) return null;
  norm = Math.sqrt(norm);
  for (let i = 0; i < 12; i++) out[i] /= norm;
  return out;
}

/** Образец хромы аккорда с учётом обертонов струн. */
function template(root, intervals) {
  const t = new Float32Array(12);
  intervals.forEach((iv, k) => {
    const w = k < 3 ? 1 : 0.6;
    for (const [harm, a] of [[0, 1], [7, 0.32], [4, 0.14]]) t[(root + iv + harm) % 12] += w * a;
  });
  let n = 0;
  for (const v of t) n += v * v;
  n = Math.sqrt(n);
  return t.map((v) => v / n);
}

const TRIADS = [];
for (let r = 0; r < 12; r++) for (const [q, iv] of [['', [0, 4, 7]], ['m', [0, 3, 7]]]) TRIADS.push({ root: r, quality: q, t: template(r, iv) });

const dot = (a, b) => { let s = 0; for (let i = 0; i < 12; i++) s += a[i] * b[i]; return s; };

/** Насколько хрома похожа на аккорд, 0..1. */
export function chordSimilarity(chroma, name, german = false) {
  const c = parseChord(name, german);
  if (!c || !chroma) return 0;
  return dot(chroma, template(c.root, chordIntervals(c.quality)));
}

/** Самое похожее трезвучие: { name, sim }. */
export function guessChord(chroma, german = false) {
  if (!chroma) return null;
  let best = null;
  for (const c of TRIADS) {
    const sim = dot(chroma, c.t);
    if (!best || sim > best.sim) best = { root: c.root, quality: c.quality, sim };
  }
  const base = best.quality === 'm' ? 'Am' : 'A';
  return { name: transposeChord(base, best.root - 9, german), sim: best.sim };
}

/**
 * Звучит ли ожидаемый аккорд. Близкие по составу аккорды (Am и C, Em и G) микрофон телефона
 * путает, поэтому решение мягкое: ожидаемый должен быть не заметно хуже лучшего.
 */
export function chordFits(chroma, name, german = false, slack = 0.06) {
  if (!chroma) return null;
  const sim = chordSimilarity(chroma, name, german);
  const best = guessChord(chroma, german);
  return sim >= Math.max(0.62, best.sim - slack);
}
