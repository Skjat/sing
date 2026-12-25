import test from 'node:test';
import assert from 'node:assert/strict';
import { SR, SHAPES, strum, voice, hiss, room, spectrumDb, feed, reseed } from './synth.js';
import { OnsetTracker, analyzeBeats, chromaOf, chordFits, guessChord } from '../js/strum.js';
import { chordEffort, bestCapo, songSections, songPlan, flattenBeats, songExercise, nextGuitarId, GUITAR_IDS } from '../js/guitar.js';
import { parseSong } from '../js/songparse.js';
import { transposeChord } from '../js/music.js';
import { LIB, resolve, sessionItems, sessionMinutes } from '../js/curriculum.js';
import { tipFor } from '../js/tips.js';

/** Ученик играет 24 доли: jitter — неровность в секундах, late — опоздание на смене аккорда. */
function play({ bpm = 76, jitter = 0, drift = 0, late = 0, miss = [], voiceAmp = 0, words = false, syllables = 0, bright = 0.5, amp = 0.18, n = 24 } = {}) {
  const step = 60 / bpm;
  const x = new Float32Array(Math.round(SR * (n * step + 2.5)));
  reseed(11);
  room(x);
  const prog = ['Am', 'F', 'C', 'G'];
  const beats = [];
  for (let i = 0; i < n; i++) {
    beats.push(1 + i * step);
    if (miss.includes(i)) continue;
    const wobble = jitter * [1, -1, 0.5, -0.4, 0.8, -1.2, 0.1][i % 7];
    strum(x, 1 + i * step * (1 - drift) + wobble + (i % 4 === 0 && i ? late : 0), prog[(i >> 2) % 4], step * 0.98, { amp, bright });
    if (voiceAmp && i % 2 === 0) voice(x, 1.1 + i * step, 57 + (i % 3), step * 1.6, voiceAmp);
    if (syllables) voice(x, 1.1 + i * step, 57, step * 0.6, syllables);
    if (words) hiss(x, 1 + (i + 0.45) * step, 0.08, 0.05);
  }
  const tr = new OnsetTracker(SR);
  feed(x, (b, t) => tr.push(b, t), { jitter: 300 });
  return analyzeBeats(tr.onsets, beats, step);
}

test('бой: ровная игра, неровная игра и уход темпа различаются', () => {
  const even = play();
  assert.ok(even.jitterMs <= 8, `ровно: ${even.jitterMs} мс`);
  assert.equal(even.score, 100);
  assert.equal(even.missed, 0);
  const rough = play({ jitter: 0.12 });
  assert.ok(rough.jitterMs >= 60 && rough.score < 70, `неровно: ${rough.jitterMs} мс, ${rough.score}`);
  const fast = play({ drift: 0.04 });
  assert.ok(Math.abs(fast.driftPct - 4) < 1, `ускорение: ${fast.driftPct}%`);
  assert.ok(fast.score >= 95, 'плавный уход темпа не считается неровностью');
});

test('бой: голос и шипящие согласные не сбивают измерение', () => {
  const r = play({ voiceAmp: 0.3, words: true });
  assert.ok(r.score >= 95 && r.jitterMs <= 25, `${r.score}, ${r.jitterMs} мс`);
});

test('бой: ровные слоги не маскируют неровную руку', () => {
  const clean = play({ jitter: 0.1 });
  const sung = play({ jitter: 0.1, syllables: 0.35 });
  assert.ok(clean.jitterMs >= 50, `${clean.jitterMs}`);
  assert.ok(Math.abs(sung.jitterMs - clean.jitterMs) <= 12, `без голоса ${clean.jitterMs} мс, с голосом ${sung.jitterMs} мс`);
});

test('бой: громкое «с» перед каждой долей не принимается за удар', () => {
  const step = 0.5;
  const x = new Float32Array(SR * 10);
  reseed(4);
  room(x);
  const wobble = [1, -1.1, 0.7, -0.6, 1.2, -0.9].map((k) => k * 0.075);
  const beats = Array.from({ length: 16 }, (_, i) => 1 + i * step);
  beats.forEach((t, i) => { strum(x, t + wobble[i % 6], 'Am', step * 0.97, { amp: 0.16 }); voice(x, t + 0.12, 57, step * 0.6, 0.2); hiss(x, t + 0.38, 0.07, 0.05); });
  const tr = new OnsetTracker(SR);
  feed(x, (b, t) => tr.push(b, t));
  const r = analyzeBeats(tr.onsets, beats, step);
  assert.ok(r.jitterMs >= 60 && r.score < 50, `${r.jitterMs} мс, ${r.score}%`);
});

test('бой: тихая игра пальцами тоже слышна', () => {
  const r = play({ amp: 0.06, bright: 0.2, voiceAmp: 0.15 });
  assert.equal(r.missed, 0);
  assert.ok(r.jitterMs <= 12, `${r.jitterMs} мс`);
});

test('бой: пропущенные доли считаются пропущенными', () => {
  const r = play({ miss: [4, 8, 12] });
  assert.equal(r.missed, 3);
  assert.deepEqual(r.hits.filter((x) => x.dev == null).map((x) => x.beat), [4, 8, 12]);
});

test('бой: опоздание на смене аккорда видно на первых долях', () => {
  const r = play({ late: 0.12 });
  const first = r.hits.filter((x) => x.beat % 4 === 0 && x.beat).map((x) => x.dev);
  assert.ok(first.every((d) => d > 0.08), first.map((d) => Math.round(d * 1000)).join(' '));
});

test('аккорды: без голоса ожидаемый аккорд узнаётся, чужой почти никогда', () => {
  reseed(5);
  let wrong = 0;
  let pairs = 0;
  for (const capo of [0, 3]) {
    for (const c of Object.keys(SHAPES)) {
      const x = new Float32Array(SR * 1.2);
      room(x);
      strum(x, 0.2, c, 1, { capo });
      const ch = chromaOf(spectrumDb(x, Math.round(SR * 0.75)), SR, 8192);
      assert.ok(chordFits(ch, transposeChord(c, capo)), `${c} с каподастром ${capo}: ${guessChord(ch).name}`);
      for (const o of Object.keys(SHAPES)) if (o[0] !== c[0]) { pairs++; if (chordFits(ch, transposeChord(o, capo))) wrong++; }
    }
  }
  assert.ok(wrong / pairs < 0.05, `чужих принято ${wrong} из ${pairs}`);
});

test('каподастр: подбирает открытые аккорды и не поднимается без нужды', () => {
  assert.equal(chordEffort('Am'), 0);
  assert.equal(chordEffort('F'), 1);
  assert.equal(chordEffort('Fmaj7'), 0);
  assert.equal(chordEffort('Hm', true), 1);
  assert.equal(chordEffort('G/B'), 0);
  // Am–F–C–G на полтона выше: с каподастром на 1-м ладу аппликатуры прежние.
  assert.deepEqual(bestCapo(['Am', 'Dm', 'E'], 1), { capo: 1, shapes: ['Am', 'Dm', 'E'], hard: 0 });
  assert.equal(bestCapo(['C', 'G', 'Am', 'D'], 0).capo, 0);
  assert.deepEqual(bestCapo(['F', 'C', 'Dm'], 0), { capo: 5, shapes: ['C', 'G', 'Am'], hard: 0 });
});

const TEXT = `Вступление: Am  G
Куплет 1:
Am            Dm
Первая строка песни
Строка без аккордов
G             C
Третья строка
Припев:
F      G
Поём припев
Припев:
F      G
Поём припев`;
const makeSong = (over = {}) => ({ id: 's', title: 'Песня', text: TEXT, transpose: 0, octave: 0, capo: 0, melodies: {}, results: [], ...over });

test('песня: части и раскладка по долям', () => {
  const p = parseSong(TEXT);
  const parts = songSections(p);
  assert.deepEqual(parts.map((x) => x.title), ['Вступление', 'Куплет 1', 'Припев', 'Припев, ещё раз']);
  const plan = songPlan(makeSong(), p, parts[1]);
  assert.deepEqual(plan.lines.map((l) => l.segs.map((s) => s.shape + (s.held ? '…' : ''))), [['Am', 'Dm'], ['Dm…'], ['G', 'C']]);
  assert.equal(plan.beats, 20);
  assert.equal(plan.lines[0].segs.map((s) => s.text).join(''), 'Первая строка песни');
  const beats = flattenBeats(plan.lines);
  assert.equal(beats.length, 20);
  assert.deepEqual(beats.map((b, i) => (b.change ? i : -1)).filter((i) => i >= 0), [4, 12, 16]);
});

test('песня: без названий частей делится по пустым строкам', () => {
  const p = parseSong('Am\nРаз\n\nC\nДва\nG\nТри');
  assert.deepEqual(songSections(p).map((x) => x.title), ['Часть 1', 'Часть 2']);
});

test('песня: каподастр меняет аппликатуры, но не звучание; длина аккорда настраивается', () => {
  const p = parseSong(TEXT);
  const s = makeSong({ transpose: 2, capo: 2, guitar: { beats: 4, custom: { 'первая строка песни:1': 2 } } });
  const plan = songPlan(s, p, songSections(p)[1]);
  assert.deepEqual(plan.lines[0].segs.map((x) => [x.shape, x.sound, x.beats]), [['Am', 'Bm', 4], ['Dm', 'Em', 2]]);
});

test('песня: проверка без гитары берёт только фразы с мелодией', () => {
  const p = parseSong(TEXT);
  const s = makeSong({ transpose: 1, melodies: { 'поём припев': [{ midi: 57, start: 0, dur: 0.5 }, { midi: 60, start: 0.5, dur: 0.5 }] } });
  const st = { profile: { low: 45, high: 67 }, settings: {} };
  assert.equal(songExercise(s, p, songSections(p)[1], 'alone', st, 45).items.length, 0);
  const ex = songExercise(s, p, songSections(p)[2], 'alone', st, 45);
  assert.deepEqual(ex.items[0].notes.map((n) => n.midi), [58, 61]);
  assert.equal(ex.items[0].len, 1);
});

const stateFor = (over = {}) => ({ profile: { low: 45, high: 67 }, plan: { week: 3, override: null }, songs: [], sessions: [], settings: { refMode: 'app', ...over } });

test('упражнения с гитарой: ноты в диапазоне, аккорды по уровню', () => {
  for (const [low, high] of [[41, 64], [45, 67], [57, 79], [60, 84], [50, 62]]) {
    const st = { ...stateFor(), profile: { low, high } };
    for (let k = 0; k < 10; k++) {
      for (const it of resolve('gtr-note', st).items) assert.ok(it.midi >= low && it.midi <= high, `${it.chord}: ${it.midi}`);
      for (const it of resolve('gtr-drop', st).items) for (const n of it.notes) assert.ok(n.midi >= low && (high - low < 16 || n.midi <= high), `${it.chord} ${n.midi} в ${low}–${high}`);
      const shapes = resolve('gtr-change', st).lines.flatMap((l) => l.segs.map((s) => s.shape));
      assert.ok(shapes.every((c) => !chordEffort(c)), shapes.join(' '));
    }
  }
});

test('занятие: гитара добавляется только по желанию, упражнения чередуются', () => {
  assert.ok(!sessionItems(stateFor()).some((id) => id.startsWith('gtr')));
  const st = stateFor({ guitarDaily: true });
  st.songs = [{ id: 'x' }];
  const ids = sessionItems(st);
  assert.equal(ids.filter((id) => id.startsWith('gtr')).length, 1);
  assert.equal(ids[ids.length - 3], 'gtr-note');
  st.sessions = [{ results: [{ id: 'gtr-note' }] }];
  assert.equal(nextGuitarId(st.sessions), 'gtr-pulse');
  st.plan.override = { week: 3, session: ['straw-glide', 'gtr-drop', 'cooldown'] };
  assert.deepEqual(sessionItems(st).filter((id) => id.startsWith('gtr')), ['gtr-drop']);
  assert.ok(sessionMinutes(stateFor({ guitarDaily: true })) <= 21);
  for (const id of GUITAR_IDS) assert.ok(LIB[id].how.length);
});

test('советы: голос сбивает бой, смена опаздывает, темп уходит', () => {
  const pass = (over) => ({ label: 'x', voice: false, score: 95, jitterMs: 18, driftPct: 0, missed: 0, beats: 32, changeLateMs: 0, changeMissed: 0, ...over });
  const tip = (...passes) => tipFor({ type: 'strum', m: { bpm: 72, passes } }).join(' ');
  assert.match(tip(pass(), pass({ voice: true, jitterMs: 55, score: 60 })), /Голос сбивает бой/);
  assert.match(tip(pass({ changeLateMs: 110, score: 70, hard: { from: 'C', to: 'F', lateMs: 140, missed: 0 } })), /C → F/);
  assert.match(tip(pass({ driftPct: 6 })), /ускоряетесь/);
  assert.match(tip(pass(), pass({ voice: true })), /78/);
  assert.match(tip(pass({ missed: 30, score: 0, jitterMs: null })), /не слышало/);
});
