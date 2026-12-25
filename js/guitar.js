// Пение под гитару: подбор аккордов и каподастра, раскладка песни по долям, задания.
// Чистые функции без DOM.

import { parseChord, transposeChord, chordIntervals, noteShortRu } from './music.js';
import { chordSegments, uniquePhrases } from './songparse.js';

export const GUITAR_IDS = ['gtr-note', 'gtr-pulse', 'gtr-change', 'gtr-drop'];

// ---------- Удобные аккорды и каподастр ----------

const OPEN_MAJOR = new Set([0, 2, 4, 7, 9]); // C D E G A
const OPEN_MINOR = new Set([2, 4, 9]);       // Dm Em Am

/** 0 — открытый аккорд, 1 — с баррэ или неудобный. */
export function chordEffort(name, german = false) {
  const c = parseChord(name, german);
  if (!c) return 0;
  const q = c.quality;
  if (/dim|°|ø|aug|\+|b5|#5|b9|#9|11|13/.test(q)) return 1;
  if (/^(m(?!aj)|min|-)/.test(q)) return OPEN_MINOR.has(c.root) ? 0 : 1;
  if (c.root === 5 && /maj7|M7/.test(q)) return 0;  // Fmaj7 берётся без баррэ
  if (c.root === 11 && /^7$/.test(q)) return 0;     // B7 — открытый
  return OPEN_MAJOR.has(c.root) ? 0 : 1;
}

/**
 * Каподастр, при котором песню удобнее играть в тональности semis.
 * chords — аккорды, как в тексте. Возвращает { capo, shapes, hard }.
 */
export function bestCapo(chords, semis, german = false) {
  let best = null;
  for (let capo = 0; capo <= 7; capo++) {
    const shapes = chords.map((c) => transposeChord(c, semis - capo, german));
    const hard = new Set(shapes.filter((c) => chordEffort(c, german))).size;
    // Высокий каподастр делает звук тоньше: без выигрыша в удобстве его не предлагаем.
    const cost = hard + capo * 0.12;
    if (!best || cost < best.cost - 1e-9) best = { capo, shapes, hard, cost };
  }
  return { capo: best.capo, shapes: best.shapes, hard: best.hard };
}

/** Аккорды песни без повторов, как записаны в тексте. */
export function songChords(parsed) {
  const out = [];
  for (const l of parsed.lines) for (const c of l.chords || []) if (!out.includes(c.chord)) out.push(c.chord);
  return out;
}

// ---------- Настройки песни ----------

/** Настройки игры для песни; недостающие значения дополняются. */
export function guitarOf(song) {
  const g = song.guitar || (song.guitar = {});
  g.bpm = g.bpm || 76;
  g.beats = g.beats || 4;
  g.custom = g.custom || {};
  g.runs = g.runs || [];
  return g;
}

/** Части песни: { title, from, to } по индексам строк. Повторы нумеруются. */
export function songSections(parsed) {
  const named = parsed.lines.some((l) => l.type === 'section');
  const out = [];
  let cur = null;
  const playable = (l) => l.type === 'line' || l.type === 'chords';
  parsed.lines.forEach((l, i) => {
    if (l.type === 'section') { cur = { title: l.text, from: i + 1, to: i + 1, n: 0 }; out.push(cur); return; }
    if (l.type === 'break') { if (!named) cur = null; return; }
    if (!playable(l)) return;
    if (!cur) { cur = { title: named ? 'Начало' : `Часть ${out.length + 1}`, from: i, to: i, n: 0 }; out.push(cur); }
    cur.to = i + 1;
    cur.n++;
  });
  const seen = {};
  return out.filter((s) => s.n).map(({ title, from, to }) => {
    seen[title] = (seen[title] || 0) + 1;
    return { title: seen[title] > 1 ? `${title}, ещё раз` + (seen[title] > 2 ? ` (${seen[title]})` : '') : title, from, to };
  });
}

const lineKey = (l) => (l.type === 'line' ? l.key : '#' + l.chords.map((c) => c.chord).join(' '));

/**
 * Раскладывает часть песни по долям.
 * Возвращает { lines: [{ segs: [{ shape, sound, beats, text, id, held }], key, lyrics }], beats, chords }.
 * shape — аккорд, который берут руки (с учётом каподастра), sound — как он звучит.
 * held — строка без аккорда: тянется предыдущий.
 */
export function songPlan(song, parsed, section) {
  const g = guitarOf(song);
  const capo = song.capo || 0;
  const lines = [];
  let last = null;
  const shapeOf = (c) => transposeChord(c, song.transpose - capo, parsed.german);
  const soundOf = (c) => transposeChord(c, song.transpose, parsed.german);
  parsed.lines.forEach((l, i) => {
    if (l.type !== 'line' && l.type !== 'chords') return;
    const inside = !section || (i >= section.from && i < section.to);
    const key = lineKey(l);
    if (!l.chords.length) {
      if (inside && last) lines.push({ key: l.key, lyrics: l.lyrics, segs: [{ shape: shapeOf(last), sound: soundOf(last), beats: g.custom[`${key}:0`] || g.beats, text: l.lyrics, id: `${key}:0`, held: true }] });
      return;
    }
    const parts = l.type === 'line' ? chordSegments(l) : l.chords.map((c) => ({ chord: c.chord, text: '' }));
    const segs = [];
    let pre = '';
    for (const part of parts) {
      if (!part.chord) { pre = part.text; continue; }
      const id = `${key}:${segs.length}`;
      segs.push({ shape: shapeOf(part.chord), sound: soundOf(part.chord), beats: g.custom[id] || g.beats, text: pre + part.text, id, held: false });
      pre = '';
      last = part.chord;
    }
    if (inside) lines.push({ key: l.type === 'line' ? l.key : null, lyrics: l.lyrics || '', segs });
  });
  const beats = lines.reduce((a, l) => a + l.segs.reduce((x, s) => x + s.beats, 0), 0);
  return { lines, beats };
}

/** Плоский список долей: к какому аккорду относится каждая и первая ли она в нём. */
export function flattenBeats(lines) {
  const out = [];
  let prev = null;
  lines.forEach((l, li) => l.segs.forEach((seg, si) => {
    for (let b = 0; b < seg.beats; b++) out.push({ line: li, seg: si, beat: b, of: seg.beats, shape: seg.shape, sound: seg.sound, change: b === 0 && prev != null && prev !== seg.shape, from: b === 0 ? prev : null });
    prev = seg.shape;
  }));
  return out;
}

// ---------- Упражнения ----------

const PROGRESSIONS = {
  open: [['C', 'Am', 'Dm', 'G'], ['Am', 'C', 'G', 'Em'], ['G', 'Em', 'C', 'D'], ['A', 'D', 'E', 'A'], ['Em', 'G', 'D', 'A']],
  barre: [['Am', 'F', 'C', 'G'], ['C', 'Am', 'F', 'G'], ['D', 'A', 'Bm', 'G'], ['Em', 'C', 'G', 'D'], ['G', 'Bm', 'C', 'D']],
};
const SINGLE = ['Am', 'C', 'D', 'Em', 'G', 'A', 'E', 'Dm'];

const DEGREES = [
  { i: 0, name: 'основной тон', find: 'основной тон' }, { i: 2, name: 'квинта', find: 'квинту' }, { i: 1, name: 'терция', find: 'терцию' },
];

/** Ближайшая к середине зоны нота с нужным названием, лежащая в диапазоне. */
export function placeNote(pc, zone, range) {
  const mid = (zone.lo + zone.hi) / 2;
  let best = null;
  for (let m = range.lo; m <= range.hi; m++) {
    if (((m % 12) + 12) % 12 !== pc) continue;
    if (best == null || Math.abs(m - mid) < Math.abs(best - mid)) best = m;
  }
  return best;
}

const shuffled = (arr, rnd) => {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

/** Дополняет упражнение с гитарой нотами и аккордами под ученика. */
export function resolveGuitar(ex, st, zone, rnd = Math.random) {
  const range = ex.range;
  const level = st.settings.guitarLevel === 'barre' ? 'barre' : 'open';
  if (ex.type === 'chordnote') {
    const chords = shuffled(SINGLE.concat(level === 'barre' ? ['F', 'Bm'] : []), rnd);
    ex.items = [];
    for (let k = 0; k < ex.rounds; k++) {
      const chord = chords[k % chords.length];
      const c = parseChord(chord);
      // Сначала основной тон, затем квинта и терция: от простого к сложному.
      const d = DEGREES[Math.min(2, Math.floor((k * 3) / ex.rounds))];
      const midi = placeNote((c.root + chordIntervals(c.quality)[d.i]) % 12, zone, range);
      if (midi != null) ex.items.push({ chord, midi, degree: d.name, find: d.find });
    }
  } else if (ex.type === 'strum') {
    ex.bpm = st.settings.guitarBpm || 72;
    ex.saveBpm = (v) => { st.settings.guitarBpm = v; };
    const row = (names, beats = 4) => ({ key: null, lyrics: '', segs: names.map((n, i) => ({ shape: n, sound: n, beats, text: '', id: String(i), held: false })) });
    if (ex.single) {
      const chord = SINGLE[Math.floor(rnd() * SINGLE.length)];
      ex.lines = [row([chord, chord, chord, chord])];
      ex.voiceNotes = noteShortRu(parseChord(chord).root);
    } else {
      const list = PROGRESSIONS[level];
      const names = list[Math.floor(rnd() * list.length)];
      ex.lines = [row(names), row(names)];
      ex.voiceNotes = names.map((n) => noteShortRu(parseChord(n).root)).join(' – ');
    }
    ex.passes = ex.passes.map((p) => ({ ...p, how: p.how.replace('{ноты}', ex.voiceNotes) }));
  } else if (ex.type === 'dropout') {
    ex.items = [];
    // Весь рисунок (до квинты вверх) должен поместиться в голос: берём аккорды, чей основной тон лежит достаточно низко.
    const room = { lo: range.lo, hi: range.hi - 7 };
    const fits = SINGLE.filter((c) => placeNote(parseChord(c).root, zone, room) != null);
    const chords = shuffled(fits.length ? fits : SINGLE, rnd);
    for (let k = 0; k < ex.rounds; k++) {
      const chord = chords[k % chords.length];
      const c = parseChord(chord);
      const iv = chordIntervals(c.quality);
      const degrees = [0, iv[1], iv[2], iv[1], 0];
      const root = placeNote(c.root, { lo: zone.lo, hi: Math.max(zone.lo, zone.hi - 7) }, fits.length ? room : { lo: range.lo, hi: range.lo + 11 });
      ex.items.push({
        chord, root,
        notes: degrees.map((d, i) => ({ midi: root + d, start: i * ex.noteDur, dur: ex.noteDur })),
        len: degrees.length * ex.noteDur, noteDur: ex.noteDur,
      });
    }
  }
  return ex;
}

/** Какое упражнение с гитарой поставить в занятие: то, которым занимались реже. */
export function nextGuitarId(sessions) {
  const count = Object.fromEntries(GUITAR_IDS.map((id) => [id, 0]));
  for (const s of sessions) for (const r of s.results || []) if (r.id in count && !r.skipped) count[r.id]++;
  return GUITAR_IDS.reduce((a, b) => (count[b] < count[a] ? b : a));
}

// ---------- Песня по шагам ----------

export const SONG_STEPS = [
  { id: 'chords', title: 'Только аккорды', what: 'Бой и смены без голоса, пока руки не пойдут сами.' },
  { id: 'hum', title: 'Аккорды и «м»', what: 'Тот же бой, мелодию мычите с закрытым ртом.' },
  { id: 'words', title: 'Со словами', what: 'Пойте со словами. Бой не должен заметить, что вы запели.' },
  { id: 'alone', title: 'Проверка без гитары', what: 'Фраза под гитару, затем та же фраза одним голосом — с оценкой высоты.' },
];

/** Упражнение для шага песни. */
export function songExercise(song, parsed, section, stepId, st, tol) {
  const g = guitarOf(song);
  const plan = songPlan(song, parsed, section);
  const step = SONG_STEPS.find((s) => s.id === stepId);
  const base = {
    id: 'gtr-song-' + stepId, title: song.title, cat: step.title, tol,
    range: { lo: st.profile.low, hi: st.profile.high }, refMode: 'app', headphones: !!st.settings.headphones,
  };
  if (stepId === 'alone') {
    const shift = song.transpose + 12 * song.octave;
    const items = [];
    const allowed = new Set(plan.lines.map((l) => l.key));
    for (const l of uniquePhrases(parsed)) {
      const mel = song.melodies[l.key];
      if (!mel || !mel.length || !allowed.has(l.key)) continue;
      const notes = mel.map((n) => ({ midi: n.midi + shift, start: n.start, dur: n.dur }));
      const last = notes[notes.length - 1];
      const durs = notes.map((n) => n.dur).sort((a, b) => a - b);
      const line = plan.lines.find((x) => x.key === l.key);
      items.push({ chord: line.segs.map((s) => s.shape).join(' '), root: notes[0].midi, notes, len: last.start + last.dur, noteDur: durs[durs.length >> 1], lyric: l.lyrics, key: l.key });
    }
    return { ...base, type: 'dropout', items: items.slice(0, 8),
      how: ['Приложение напомнит мелодию фразы.', 'После щелчков спойте её под свою гитару.', 'Заглушите струны и на следующих щелчках спойте ту же фразу одним голосом — это и есть проверка.'],
      feel: 'Гитара подсказывает высоту. Если без неё фраза уплывает, значит, вы шли за инструментом, а не за своим слухом.' };
  }
  return { ...base, type: 'strum', lines: plan.lines, bpm: g.bpm, saveBpm: (v) => { g.bpm = v; },
    passes: [{ label: step.title, voice: stepId !== 'chords', how: step.what }],
    how: [step.what, 'Один удар вниз на каждую долю или ваш обычный бой: приложение следит за сильными долями.', 'Приложение даст четыре щелчка. Дальше темп держите вы: подсветка на экране пойдёт за вашей рукой.'],
    feel: stepId === 'words' ? 'Если рука спотыкается на каком-то слове, проговорите строку в ритме боя, не пропевая.' : 'Меняйте аккорд чуть раньше, чем кажется нужным: рука должна прийти к первой доле, а не после неё.' };
}
