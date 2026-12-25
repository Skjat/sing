// Раздел «Под гитару»: упражнения на совмещение игры и пения, песня по шагам.

import { state, saveNow, uid } from '../store.js';
import { h, clear, go, sheet, toast, icon, fmtDate, plural } from '../ui.js';
import { mountRunner, resultShort } from '../runner.js';
import { stopMic } from '../audio.js';
import { LIB, exerciseMinutes, toleranceFor } from '../curriculum.js';
import { GUITAR_IDS, SONG_STEPS, guitarOf, songSections, songPlan, songExercise, songChords, bestCapo } from '../guitar.js';
import { tempoControl } from '../guitar-modes.js';
import { parseSong } from '../songparse.js';

const cls = (v) => (v >= 75 ? 'ok' : v >= 45 ? 'warn' : 'bad');
const PASS = 80; // с такой оценки шаг считается освоенным

const lastOf = (id) => {
  for (let i = state.sessions.length - 1; i >= 0; i--) {
    const r = (state.sessions[i].results || []).find((x) => x.id === id && !x.skipped && x.score != null);
    if (r) return { ...r, date: state.sessions[i].date };
  }
  return null;
};

const seg = (options, current, onPick) => {
  const el = h('div.seg', options.map(([v, label]) => {
    const b = h('button', { type: 'button', class: v === current ? 'on' : '' }, label);
    b.addEventListener('click', () => { onPick(v); [...el.children].forEach((c) => c.classList.toggle('on', c === b)); });
    return b;
  }));
  return el;
};

export function guitarView(root, songId) {
  return songId ? songTrainer(root, songId) : hub(root);
}

// ---------- Главная страница раздела ----------

function hub(root) {
  const st = state.settings;
  const done = GUITAR_IDS.map(lastOf);
  // Следующее — первое неосвоенное, а когда освоено всё — то, что получалось хуже.
  let next = done.findIndex((r) => !r || r.score < PASS);
  if (next < 0) next = done.reduce((a, r, i) => (r.score < done[a].score ? i : a), 0);
  const songs = state.songs.filter((s) => songChords(parseSong(s.text)).length);

  root.append(h('div.page',
    h('header.top',
      h('button.icon-btn', { onclick: () => go('songs'), 'aria-label': 'К песням' }, icon('back')),
      h('div.grow', h('small.muted', 'Песни'), h('h1', 'Под гитару'))),
    h('p.muted', 'Играть и петь по отдельности проще, чем вместе. Здесь эти два навыка соединяются по одному шагу, а приложение показывает, где голос сбивает руку, а рука — голос.'),

    h('section.stage',
      h('h3.stage-title', 'Упражнения'),
      h('div.list', GUITAR_IDS.map((id, i) => {
        const r = done[i];
        return h('button.row-btn', { class: i === next ? 'cur' : '', onclick: () => go('exercise/' + id) },
          h('span.num', i + 1),
          h('span.grow', h('strong', LIB[id].title),
            h('span.muted', r ? `${fmtDate(r.date)} · ${resultShort(r)}` : `${SHORT[id]} · ${exerciseMinutes(id, state)}\u00a0мин`)),
          r ? h('b', { class: cls(r.score) }, `${r.score}%`) : i === next ? h('span.tag', 'начните') : null);
      }))),

    h('section.stage',
      h('h3.stage-title', 'Песня по шагам'),
      songs.length
        ? h('div.list', songs.map((s) => {
          const runs = guitarOf(s).runs;
          const steps = new Set(runs.filter((r) => r.score >= PASS).map((r) => r.step)).size;
          return h('button.row-btn', { onclick: () => go('guitar/' + s.id) },
            h('span.grow', h('strong', s.title), h('span.muted', runs.length ? `освоено шагов: ${steps} из ${SONG_STEPS.length}` : 'аккорды → «м» → слова → без гитары')));
        }))
        : h('div.card', h('p.muted', 'Добавьте песню с аккордами — её можно будет разучить по частям: сначала бой, потом голос поверх него.'),
          h('button.btn', { onclick: () => go('songs') }, 'К песням'))),

    h('div.card',
      h('h3', 'Настройки'),
      h('div.field', h('span', 'Аккорды в упражнениях'), seg([['open', 'Открытые'], ['barre', 'И с баррэ']], st.guitarLevel, (v) => { st.guitarLevel = v; saveNow(); })),
      h('label.check',
        h('input', { type: 'checkbox', checked: st.guitarDaily, onchange: (e) => { st.guitarDaily = e.target.checked; state.draft = state.draft && state.draft.results.length ? state.draft : null; saveNow(); } }),
        h('span', 'Добавлять упражнение с гитарой в ежедневное занятие')),
      h('p.muted', 'Плюс 2–3 минуты. Упражнения чередуются.')),

    h('details.card',
      h('summary', 'Что приложение слышит, а что нет'),
      h('ul.plain',
        h('li', 'Удары по струнам слышны и во время пения: ровность боя и смены аккордов измеряются всегда.'),
        h('li', 'Какой аккорд звучит, приложение проверяет только без голоса и иногда ошибается: микрофон телефона плохо берёт низкие струны.'),
        h('li', 'Высоту голоса под гитару не оценивает: в микрофоне всё смешано. Для этого есть упражнение «Гитара молчит» и последний шаг песни.'),
        h('li', 'Положите телефон на стол в 30–50 см от гитары. Настройте гитару до занятия.')))));
}

const SHORT = {
  'gtr-note': 'Услышать в аккорде ноту, с которой петь',
  'gtr-pulse': 'Рука держит бой, пока голос поёт своё',
  'gtr-change': 'Аккорды меняются вовремя, голос не рвётся',
  'gtr-drop': 'Петь чисто и без опоры на инструмент',
};

// ---------- Песня по шагам ----------

function songTrainer(root, id) {
  const song = state.songs.find((s) => s.id === id);
  const parsed = song && parseSong(song.text);
  if (!song || !songChords(parsed).length) { go('guitar'); return null; }
  const g = guitarOf(song);
  const sections = [...songSections(parsed), { title: 'Вся песня', from: 0, to: Infinity }];
  let runner = null;
  let at = Math.max(0, sections.findIndex((s) => s.title === g.section));

  const drop = () => { if (runner) { runner.destroy(); runner = null; } stopMic(); };
  const best = (step) => g.runs.filter((r) => r.step === step && r.section === sections[at].title && r.score != null).reduce((a, r) => (!a || r.score > a.score ? r : a), null);

  function page(keepScroll) {
    const top = keepScroll ? root.scrollTop : 0;
    drop();
    clear(root);
    const section = sections[at];
    const plan = songPlan(song, parsed, section);
    const chords = songChords(parsed);
    const easy = bestCapo(chords, song.transpose, parsed.german);
    const recorded = plan.lines.filter((l) => l.key && song.melodies[l.key]).length;
    const steps = SONG_STEPS.map((s) => ({ ...s, best: best(s.id) }));
    const next = steps.findIndex((s) => !s.best || s.best.score < PASS);
    const secs = Math.round((plan.beats * 60) / g.bpm);

    root.append(h('div.page',
      h('header.top',
        h('button.icon-btn', { onclick: () => (history.length > 1 ? history.back() : go('guitar')), 'aria-label': 'Назад' }, icon('back')),
        h('div.grow', h('small.muted', 'Под гитару'), h('h1.small', song.title))),

      h('div.chips.pick', sections.map((s, i) => h('button.chip', { class: i === at ? 'on' : '', onclick: () => { at = i; g.section = s.title; saveNow(); page(true); } }, s.title))),

      h('section.stage',
        h('h3.stage-title', 'Шаги'),
        h('div.list', steps.map((s, i) => {
          const locked = s.id === 'alone' && !recorded;
          return h('button.row-btn', { class: i === next ? 'cur' : '', disabled: !plan.lines.length, onclick: () => (locked ? needMelody() : run(s.id)) },
            h('span.num', i + 1),
            h('span.grow', h('strong', s.title), h('span.muted', locked ? 'Нужна записанная мелодия хотя бы одной фразы' : s.what)),
            s.best ? h('b', { class: cls(s.best.score) }, `${s.best.score}%`) : null);
        }))),

      h('div.card',
        tempoControl({ bpm: g.bpm, saveBpm: (v) => { g.bpm = v; } }, () => { saveNow(); length.textContent = lengthText(); }),
        h('div.field', h('span', 'Обычная длина аккорда, долей'), seg([[2, '2'], [3, '3'], [4, '4'], [8, '8']], g.beats, (v) => { g.beats = v; saveNow(); page(true); })),
        song.capo ? h('p.muted', `Каподастр на ${song.capo} ладу.`) : null,
        easy.capo !== (song.capo || 0) && easy.hard < new Set(plan.lines.flatMap((l) => l.segs.map((x) => x.shape)).filter((c) => bestCapo([c], 0, parsed.german).capo)).size
          ? h('p.hint', `С каподастром на ${easy.capo} ладу аккорды проще: ${easy.shapes.slice(0, 6).join(', ')}. `,
            h('a', { href: '#', onclick: (e) => { e.preventDefault(); song.capo = easy.capo; saveNow(); page(true); } }, 'Поставить'))
          : null),

      h('div.card.sheet-card',
        h('div.card-head', h('h3', section.title), length),
        h('p.muted', 'Если аккорд звучит дольше или короче, нажмите на него и задайте число долей.'),
        plan.lines.map((l) => h('div.phrase', h('span.segs', l.segs.map((s) => h('button.sg.tap', { type: 'button', onclick: () => beatsSheet(s) },
          h('span.ch', { class: s.held ? 'held' : '' }, s.shape, s.beats !== g.beats ? h('sup', s.beats) : null),
          h('span.tx', (s.text || '\u00a0').replace(/ $/, '\u00a0')))))))),

      h('button.btn.ghost', { onclick: () => go('song/' + song.id) }, 'Страница песни')));
    root.scrollTop = top;

    function lengthText() { return `${plan.beats} ${plural(plan.beats, 'доля', 'доли', 'долей')} · ${Math.round((plan.beats * 60) / g.bpm) || secs} с`; }
  }
  const length = h('span.muted');

  function beatsSheet(s) {
    sheet(`Аккорд ${s.shape}: сколько долей`, (close) => h('div', h('div.chips', [1, 2, 3, 4, 6, 8, 12, 16].map((n) => h('button.chip', {
      class: n === s.beats ? 'on' : '',
      onclick: () => { if (n === g.beats) delete g.custom[s.id]; else g.custom[s.id] = n; saveNow(); close(); page(true); },
    }, String(n))))));
  }

  function needMelody() {
    sheet('Нужна мелодия', (close) => h('div',
      h('p.muted', 'Чтобы проверить голос без гитары, приложению нужно знать ноты фразы. Сыграйте мелодию один раз на странице песни: нажмите на строку и выберите «Записать мелодию».'),
      h('button.btn.primary.wide', { onclick: () => { close(); go('song/' + song.id); } }, 'К странице песни')));
  }

  function run(step) {
    drop();
    clear(root);
    const section = sections[at];
    const ex = songExercise(song, parsed, section, step, state, toleranceFor(state.plan.week));
    if (step !== 'alone' && section.title !== 'Вся песня') ex.cat = `${ex.cat} · ${section.title}`;
    runner = mountRunner(root, ex, {
      doneLabel: 'К шагам',
      prev: () => { const r = g.runs.filter((x) => x.step === step && x.section === section.title).pop(); return r ? { type: ex.type, score: r.score, m: {} } : null; },
      onDone: (res) => {
        if (res.score != null) {
          const date = new Date().toISOString();
          const p = res.m.passes && res.m.passes[res.m.passes.length - 1];
          g.runs.push({ date, step, section: section.title, score: res.score, bpm: g.bpm, ...(p ? { jitterMs: p.jitterMs, driftPct: p.driftPct, hard: p.hard } : {}) });
          if (g.runs.length > 120) g.runs.splice(0, g.runs.length - 120);
          for (const r of res.m.rounds || []) if (r.key) song.results.push({ date, key: r.key, lyrics: r.lyrics, hitRate: r.hitRate, avgAbs: r.avgAbs, bias: r.bias, mode: 'after-guitar' });
          state.sessions.push({ id: uid(), date, week: state.plan.week, kind: 'song', sec: res.sec, review: '', results: [{ ...res, title: `«${song.title}» под гитару: ${SONG_STEPS.find((s) => s.id === step).title.toLowerCase()}` }] });
          saveNow();
          if (res.score >= PASS) toast('Шаг освоен');
        }
        page();
      },
      onExit: () => page(),
    });
  }

  page();
  return drop;
}
