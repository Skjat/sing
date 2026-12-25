// Разбор текста песни с аккордами. Чистые функции.
// Понимает аккорды строкой над словами и запись в квадратных скобках: [Am]слова.

import { isChord, transposeChord } from './music.js';

const LABELS = 'куплет|припев|проигрыш|вступление|интро|бридж|кода|соло|запев|переход|финал|концовка|verse|pre-?chorus|chorus|bridge|intro|outro|solo|interlude';
// Название раздела с номером и повтором: «1 куплет», «Припев (2 раза)», «Verse 1», «Припев x2».
const LABEL = `(?:\\d+\\s*(?:-?(?:й|ый|ой))?\\s+)?(?:${LABELS})(?![a-zа-яё])[^a-zа-яё:]*(?:(?:раза?|р|[xх×])[^a-zа-яё:]*)?`;
const SECTION_RE = new RegExp(`^[\\[(]?\\s*${LABEL}\\s*:?\\s*[\\])]?\\s*:?\\s*$`, 'i');
const LABELED_RE = new RegExp(`^(\\s*[\\[(]?\\s*${LABEL}[\\])]?\\s*:\\s*)(\\S.*)$`, 'i');
const FILLER_RE = /^(\||\|\||\/|-|–|—|%|[xх×]\d+|\([xх×]\d+\)|\d+[xх×]|n\.?c\.?|\*+|\d+р\.?|\(\d+р\.?\))$/i;
const TAB_RE = /^\s*(?:[a-h][#b]?)?\s*\|?[-\d|hpbrx~\\/()^. ]*-{2,}[-\d|hpbrx~\\/()^. ]*$/i;
const NOTE_RE = /^\s*(?:бой|перебор|ритм|размер|темп|тональность|строй|tuning|key|tempo|strumming)\s*[:=–-]/i;
const CAPO_RE = /^\s*(?:capo|каподастр|капо)(?![a-zа-яё])\D{0,20}(\d{1,2})?\D{0,12}$/i;

const tokens = (line) => {
  const out = [];
  const re = /\S+/g;
  let m;
  while ((m = re.exec(line))) out.push({ text: m[0], pos: m.index });
  return out;
};

// Русские буквы, неотличимые на вид от латинских: в подборах их часто набирают вперемешку.
const LOOKALIKE = { 'А': 'A', 'В': 'B', 'С': 'C', 'Е': 'E', 'Н': 'H', 'м': 'm', 'М': 'M' };
const latin = (t) => t.replace(/[АВСЕНмМ]/g, (c) => LOOKALIKE[c]);

/** Аккорды из одного слова строки: «Am», «(Am)», «Am-F-C», «Am,». null — это не аккорды. */
function chordsOfToken(tok) {
  const whole = latin(tok.text);
  if (isChord(whole)) return [{ pos: tok.pos, chord: whole }];
  const lead = /^[([|,]+/.exec(whole);
  const from = lead ? lead[0].length : 0;
  const core = whole.slice(from).replace(/[)\]|,;.*]+$/, '');
  if (core && isChord(core)) return [{ pos: tok.pos + from, chord: core }];
  const out = [];
  const re = /[^-–—|,]+/g;
  let m;
  while ((m = re.exec(core))) {
    if (!isChord(m[0])) return null;
    out.push({ pos: tok.pos + from + m.index, chord: m[0] });
  }
  return out.length > 1 ? out : null;
}

/** Аккорды строки, если в ней только они, иначе null. */
function chordLine(line) {
  const ts = tokens(line);
  // Одинокая русская «А» или «С» — это слово, а не аккорд.
  if (ts.length === 1 && /^[АВСЕН]$/.test(ts[0].text)) return null;
  const out = [];
  for (const t of ts) {
    const found = chordsOfToken(t);
    if (found) out.push(...found);
    else if (!FILLER_RE.test(t.text)) return null;
  }
  return out.length ? out : null;
}

const isService = (line) => TAB_RE.test(line) || NOTE_RE.test(line) || CAPO_RE.test(line);

function parseInline(line) {
  // «[Am]Слова [C]песни» → слова без скобок и позиции аккордов.
  const chords = [];
  let lyrics = '';
  let last = 0;
  const re = /\[([^\]]+)\]/g;
  let m;
  let found = false;
  while ((m = re.exec(line))) {
    const chord = latin(m[1].trim());
    if (!isChord(chord)) continue;
    found = true;
    lyrics += line.slice(last, m.index);
    chords.push({ pos: lyrics.length, chord });
    last = m.index + m[0].length;
  }
  if (!found) return null;
  lyrics += line.slice(last);
  return { lyrics: lyrics.replace(/\s+$/, ''), chords };
}

/** Ключ фразы: одинаковые строки (припев) делят одну записанную мелодию. */
export const phraseKey = (lyrics) =>
  lyrics.toLowerCase().replace(/[^a-zа-яё0-9]+/gi, ' ').trim();

const cleanLabel = (t) => {
  const v = t.trim().replace(/\s*:\s*$/, '');
  const m = /^[[(]\s*(.*?)\s*[\])]$/.exec(v);
  return (m ? m[1] : v).replace(/\s*:\s*$/, '');
};

/** «Припев: Am G» и «Припев: слова» — это раздел и ещё одна строка. */
function splitLabels(src) {
  const out = [];
  for (const line of src) {
    const m = SECTION_RE.test(line.trim()) ? null : LABELED_RE.exec(line);
    if (!m) { out.push({ text: line }); continue; }
    // Отступ сохраняет положение слов под аккордами предыдущей строки.
    const rest = { text: ' '.repeat(m[1].length) + m[2], label: cleanLabel(m[1]) };
    const prev = out[out.length - 1];
    const overWords = prev && chordLine(prev.text) && !chordLine(m[2]);
    if (overWords) out.splice(out.length - 1, 0, { text: rest.label });
    else out.push({ text: rest.label });
    out.push(rest);
  }
  return out;
}

/**
 * Возвращает { lines, german, capo }.
 * lines: { type: 'section', text } | { type: 'break' } | { type: 'note', text } |
 *        { type: 'line', lyrics, chords: [{ pos, chord }], key } |
 *        { type: 'chords', chords: [{ pos, chord }] }
 */
export function parseSong(text) {
  const src = splitLabels(String(text || '').replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n').map((l) => l.replace(/\s+$/, '')));
  const lines = [];
  let german = false;
  let capo = 0;

  const noteGerman = (chords) => {
    for (const c of chords) if (/^H/.test(c.chord) || /\/H/.test(c.chord)) german = true;
  };
  const words = (item, lyrics, chords) => {
    const line = { type: 'line', lyrics, chords, key: phraseKey(lyrics) };
    // Раньше название раздела попадало в слова: по старому ключу находим записанную мелодию.
    if (item.label) line.oldKey = phraseKey(`${item.label} ${lyrics}`);
    lines.push(line);
  };

  for (let i = 0; i < src.length; i++) {
    const line = src[i].text;
    if (!line.trim()) {
      if (lines.length && lines[lines.length - 1].type !== 'break') lines.push({ type: 'break' });
      continue;
    }
    if (SECTION_RE.test(line.trim())) {
      lines.push({ type: 'section', text: cleanLabel(line) });
      continue;
    }
    const cap = CAPO_RE.exec(line);
    if (cap) {
      if (cap[1] && +cap[1] <= 11) capo = +cap[1];
      continue;
    }
    if (NOTE_RE.test(line)) { lines.push({ type: 'note', text: line.trim() }); continue; }
    if (TAB_RE.test(line)) continue;
    const inline = parseInline(line);
    if (inline) {
      noteGerman(inline.chords);
      const indent = inline.lyrics.length - inline.lyrics.trimStart().length;
      const chords = inline.chords.map((c) => ({ pos: Math.max(0, c.pos - indent), chord: c.chord }));
      if (inline.lyrics.trim()) words(src[i], inline.lyrics.trimStart(), chords);
      else lines.push({ type: 'chords', chords });
      continue;
    }
    const chords = chordLine(line);
    if (chords) {
      noteGerman(chords);
      const next = src[i + 1] && src[i + 1].text;
      if (next && next.trim() && !chordLine(next) && !SECTION_RE.test(next.trim()) && !isService(next) && !parseInline(next)) {
        // Отступ текста сдвигает и позиции аккордов.
        const indent = next.length - next.trimStart().length;
        words(src[i + 1], next.trimStart(), chords.map((c) => ({ pos: Math.max(0, c.pos - indent), chord: c.chord })));
        i++;
      } else {
        lines.push({ type: 'chords', chords });
      }
      continue;
    }
    words(src[i], line.trim(), []);
  }
  while (lines.length && lines[lines.length - 1].type === 'break') lines.pop();
  return { lines, german, capo };
}

/** Переносит мелодии и результаты, записанные под старыми ключами фраз. */
export function migrateMelodies(song) {
  if (!song || !song.melodies) return;
  for (const l of parseSong(song.text).lines) {
    if (l.type !== 'line' || !l.oldKey || l.oldKey === l.key) continue;
    if (song.melodies[l.oldKey]) {
      if (!song.melodies[l.key]) song.melodies[l.key] = song.melodies[l.oldKey];
      delete song.melodies[l.oldKey];
    }
    for (const r of song.results || []) if (r.key === l.oldKey) r.key = l.key;
  }
}

/**
 * Делит строку на отрезки «аккорд + слова под ним» для вёрстки,
 * которая не ломается при переносе.
 */
export function chordSegments(line, semis = 0, german = false) {
  const lyrics = line.lyrics || '';
  const chords = (line.chords || []).slice().sort((a, b) => a.pos - b.pos);
  const tr = (c) => (semis ? transposeChord(c, semis, german) : c);
  if (!chords.length) return [{ chord: '', text: lyrics }];
  const segs = [];
  const first = Math.min(chords[0].pos, lyrics.length);
  if (first > 0) segs.push({ chord: '', text: lyrics.slice(0, first) });
  chords.forEach((c, i) => {
    const from = Math.min(c.pos, lyrics.length);
    const to = i + 1 < chords.length ? Math.min(chords[i + 1].pos, lyrics.length) : lyrics.length;
    segs.push({ chord: tr(c.chord), text: lyrics.slice(from, Math.max(from, to)) });
  });
  return segs;
}

/**
 * Привязывает аккорды строки к нотам мелодии: аккорд меняется в начале
 * ближайшей ноты. Возвращает [{ chord, start, dur }] во времени мелодии.
 */
export function chordTimeline(line, melody) {
  if (!melody || !melody.length || !line.chords || !line.chords.length) return [];
  const total = melody[melody.length - 1].start + melody[melody.length - 1].dur;
  const len = Math.max(1, line.lyrics.length);
  const marks = line.chords.map((c) => {
    const want = (Math.min(c.pos, len) / len) * total;
    let best = melody[0];
    for (const n of melody) if (Math.abs(n.start - want) < Math.abs(best.start - want)) best = n;
    return { chord: c.chord, start: best.start };
  });
  marks[0].start = 0;
  const out = [];
  for (const m of marks) {
    const prev = out[out.length - 1];
    if (prev && m.start <= prev.start) { prev.chord = m.chord; continue; }
    out.push({ chord: m.chord, start: m.start, dur: 0 });
  }
  out.forEach((m, i) => { m.dur = (i + 1 < out.length ? out[i + 1].start : total) - m.start; });
  return out;
}

/** Все уникальные фразы песни по порядку первого появления. */
export function uniquePhrases(parsed) {
  const seen = new Set();
  const out = [];
  for (const l of parsed.lines) {
    if (l.type !== 'line' || !l.key || seen.has(l.key)) continue;
    seen.add(l.key);
    out.push(l);
  }
  return out;
}
