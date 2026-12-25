// Разбор реальных подборов: так тексты с аккордами выглядят на русских сайтах.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSong, migrateMelodies } from '../js/songparse.js';

const shape = (text) => parseSong(text).lines.map((l) => {
  if (l.type === 'line') return `${l.lyrics} [${l.chords.map((c) => c.chord).join(' ')}]`;
  if (l.type === 'section') return `# ${l.text}`;
  if (l.type === 'chords') return `[${l.chords.map((c) => c.chord).join(' ')}]`;
  if (l.type === 'note') return `* ${l.text}`;
  return '—';
});

test('подбор: аккорды в одной строке с названием раздела', () => {
  assert.deepEqual(shape('Вступление: Am  Dm  E\n\nКуплет 1:\nAm        Dm\nСлова песни тут'),
    ['# Вступление', '[Am Dm E]', '—', '# Куплет 1', 'Слова песни тут [Am Dm]']);
  assert.deepEqual(shape('Проигрыш: | Am | G | F | E |\nAm\nСлова'), ['# Проигрыш', '[Am G F E]', 'Слова [Am]']);
});

test('подбор: названия разделов с повтором и номером', () => {
  assert.deepEqual(shape('Припев (2 раза):\nC      G\nСлова припева'), ['# Припев (2 раза)', 'Слова припева [C G]']);
  assert.deepEqual(shape('1 куплет\nAm\nСлова'), ['# 1 куплет', 'Слова [Am]']);
  assert.deepEqual(shape('Припев x2:\nAm\nСлова'), ['# Припев x2', 'Слова [Am]']);
  assert.deepEqual(shape('2-й куплет:\nAm\nСлова'), ['# 2-й куплет', 'Слова [Am]']);
  // Обычные слова песни разделом не становятся.
  assert.deepEqual(shape('Кода идёт дождь'), ['Кода идёт дождь []']);
  assert.deepEqual(shape('Переход через Альпы'), ['Переход через Альпы []']);
});

test('подбор: слова в одной строке с названием раздела', () => {
  const p = parseSong('        Am       G\nПрипев: Поём мы вместе');
  assert.deepEqual(p.lines.map((l) => l.type), ['section', 'line']);
  assert.equal(p.lines[1].lyrics, 'Поём мы вместе');
  assert.deepEqual(p.lines[1].chords, [{ pos: 0, chord: 'Am' }, { pos: 9, chord: 'G' }]);
  assert.equal(p.lines[1].key, 'поём мы вместе');
});

test('подбор: кириллические буквы в аккордах', () => {
  assert.deepEqual(shape('Аm      Dm     Е7\nСлова песни такие вот'), ['Слова песни такие вот [Am Dm E7]']);
  assert.deepEqual(shape('С       Нm\nСлова песни такие'), ['Слова песни такие [C Hm]']);
  assert.equal(parseSong('С       Нm\nСлова песни такие').german, true);
  // Одиночные русские слова аккордами не считаются.
  assert.deepEqual(shape('А\nСлова'), ['А []', 'Слова []']);
  assert.deepEqual(shape('А в небе\nСлова'), ['А в небе []', 'Слова []']);
});

test('подбор: разделители между аккордами', () => {
  assert.deepEqual(shape('(Am)   (Dm)\nСлова песни'), ['Слова песни [Am Dm]']);
  assert.deepEqual(shape('Am-F-C-G\nСлова песни'), ['Слова песни [Am F C G]']);
  assert.deepEqual(shape('Am, F, C, G\nСлова песни'), ['Слова песни [Am F C G]']);
  assert.deepEqual(shape('Dm7-5  G7\nСлова песни'), ['Слова песни [Dm7-5 G7]']);
});

test('подбор: табулатура пропускается, бой и каподастр не становятся словами', () => {
  assert.deepEqual(shape('e|---0---1---|\nB|---1---1---|\nG|---0---2---|\nAm\nСлова'), ['Слова [Am]']);
  assert.deepEqual(shape('Бой: вниз вниз вверх\nAm\nСлова'), ['* Бой: вниз вниз вверх', 'Слова [Am]']);
  const p = parseSong('Каподастр на 2 ладу\nAm\nСлова');
  assert.equal(p.capo, 2);
  assert.equal(parseSong('Capo: 3\nAm\nСлова').capo, 3);
  assert.equal(parseSong('Am\nСлова').capo, 0);
});

test('подбор: записанная мелодия не теряется после уточнения разбора', () => {
  const song = { text: 'Припев: Поём мы вместе', melodies: { 'припев поём мы вместе': [{ midi: 60, start: 0, dur: 1 }] }, results: [{ key: 'припев поём мы вместе', hitRate: 80 }] };
  migrateMelodies(song);
  assert.ok(song.melodies['поём мы вместе']);
  assert.equal(song.melodies['припев поём мы вместе'], undefined);
  assert.equal(song.results[0].key, 'поём мы вместе');
});
