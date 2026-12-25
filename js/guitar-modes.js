// Упражнения «Под гитару»: ход выполнения и описание результата.

import * as audio from './audio.js';
import { h, plural } from './ui.js';
import { noteName, noteFull, noteShortRu } from './music.js';
import { median } from './pitch.js';
import { OnsetTracker, analyzeBeats, chordFits, guessChord } from './strum.js';
import { flattenBeats } from './guitar.js';
import { scoreAligned, summarizeNotes, foldToOctave, biasText } from './scoring.js';
import { T, countBeat } from './timeline.js';

const tone = (v) => (v >= 75 ? 'ok' : v >= 45 ? 'warn' : 'bad');
const REST = 5;     // отдых между проходами, с
const LAG = 0.06;   // типичная задержка от удара до микрофона, с

// ---------- Лента долей ----------

/** Аккорды (и слова) крупно, с точкой на каждую долю: видно с расстояния вытянутой руки. */
function beatStage(lines) {
  const beats = [];
  const segOf = [];
  const words = lines.some((l) => l.lyrics);
  const el = h('div.beat-stage' + (words ? '.words' : ''), lines.map((l) => {
    const line = h('div.beat-line');
    l.segs.forEach((s, si) => {
      // Аккорд часто меняется посреди слова: дефис показывает, что оно продолжается.
      const next = l.segs[si + 1];
      const cut = next && /[а-яёa-z]$/i.test(s.text) && /^[а-яёa-z]/i.test(next.text) ? '-' : '';
      const dots = Array.from({ length: s.beats }, () => h('i'));
      const seg = h('div.beat-seg' + (s.held ? '.held' : ''), { style: words ? {} : { flexGrow: s.beats } },
        h('b', s.shape), words ? h('span', s.text.trim() ? s.text + cut : '\u00a0') : null, h('div.beat-dots', dots));
      line.append(seg);
      for (const d of dots) { beats.push(d); segOf.push({ seg, line }); }
    });
    return line;
  }));
  let on = -1;
  return {
    el,
    reset() { for (const b of beats) b.className = ''; el.scrollTop = 0; if (on >= 0) segOf[on].seg.classList.remove('on'); on = -1; },
    at(i) {
      if (on >= 0) { segOf[on].seg.classList.remove('on'); segOf[on].line.classList.remove('on'); }
      on = i;
      if (i < 0 || i >= beats.length) { on = -1; return; }
      beats[i].classList.add('cur');
      const { seg, line } = segOf[i];
      seg.classList.add('on');
      line.classList.add('on');
      const top = line.offsetTop - el.clientHeight * 0.3;
      if (Math.abs(el.scrollTop - top) > 12) el.scrollTo({ top, behavior: 'smooth' });
    },
    mark(i, cls) { beats[i].className = cls; },
  };
}

// ---------- Бой и голос ----------

/** Сводка прохода: ровность, темп и отдельно — что происходит на сменах аккордов. */
export function passSummary(pass, plan, r, chords) {
  const isChange = (x) => plan[x.beat].change;
  const devs = (list) => list.filter((x) => x.dev != null).map((x) => x.dev);
  const changes = r.hits.filter(isChange);
  const steady = devs(r.hits.filter((x) => !isChange(x)));
  const base = steady.length ? median(steady) : 0;
  const onChange = devs(changes);
  const pairs = new Map();
  for (const x of changes) {
    const b = plan[x.beat];
    const key = `${b.from}→${b.shape}`;
    if (!pairs.has(key)) pairs.set(key, { from: b.from, to: b.shape, devs: [], missed: 0 });
    const p = pairs.get(key);
    if (x.dev == null) p.missed++;
    else p.devs.push(x.dev - base);
  }
  let hard = null;
  for (const p of pairs.values()) {
    const lateMs = p.devs.length ? Math.round(median(p.devs) * 1000) : null;
    const cost = p.missed * 150 + Math.max(0, lateMs || 0);
    if (cost >= 60 && (!hard || cost > hard.cost)) hard = { from: p.from, to: p.to, lateMs, missed: p.missed, cost };
  }
  if (hard) delete hard.cost;
  return {
    label: pass.label, voice: !!pass.voice, score: r.score, jitterMs: r.jitterMs, driftPct: r.driftPct, missed: r.missed, beats: plan.length,
    changeLateMs: onChange.length ? Math.round((median(onChange) - base) * 1000) : null,
    changeMissed: changes.filter((x) => x.dev == null).length,
    hard,
    ...(chords.total ? { chordsOk: chords.ok, chordsTotal: chords.total } : {}),
  };
}

function strumMode(ex, api) {
  const step = 60 / ex.bpm;
  const plan = flattenBeats(ex.lines);
  const stage = beatStage(ex.lines);
  const out = [];
  let pi = 0;
  let countAt = 0;
  let beats = [];
  let tracker = null;
  let beatNow = -1;
  let judged = -1;
  let sampled = -1;
  let votes = [];
  let lead = 0; // на сколько игрок ушёл от сетки: подсветка идёт за его рукой
  const nextShape = (i) => { for (let k = i + 1; k < plan.length; k++) if (plan[k].change) return plan[k].shape; return null; };

  const begin = (at) => {
    countAt = at;
    beats = plan.map((_, i) => at + (4 + i) * step);
    tracker = null;
    beatNow = judged = sampled = -1;
    votes = [];
    lead = 0;
    for (let i = 0; i < 4; i++) audio.playTick(at + i * step, i === 0);
    // Щелчки во время игры — только в наушники: из динамика их услышал бы микрофон.
    if (ex.headphones) beats.forEach((t, i) => audio.playTick(t, plan[i].beat === 0));
    api.progress(pi, ex.passes.length);
  };

  const judge = (upTo, now) => {
    while (judged < upTo) {
      const t = beats[judged + 1] + lead + LAG + step * 0.4 + 0.08;
      if (now < t) return;
      judged++;
      const r = analyzeBeats(tracker.onsets, beats.slice(0, judged + 1), step, { shift: LAG });
      const x = r.hits[judged];
      // С метрономом в наушниках темп задаёт он, и подсветка от него не отходит.
      if (!ex.headphones) lead = r.shift - LAG;
      stage.mark(judged, judged < 3 ? 'ok' : x.dev == null ? 'miss' : Math.abs(x.dev) * 1000 <= (r.tolMs || 80) ? 'ok' : 'warn');
    }
  };

  const mode = {
    el: stage.el,
    start(now) { begin(now + 3.2); },
    tick(now) {
      const pass = ex.passes[pi];
      if (now < countAt) {
        api.count('');
        api.status(pass.label, pass.how);
        return;
      }
      if (now < beats[0]) {
        if (out.length === pi && beatNow === -1 && judged === -1 && !tracker) { stage.reset(); tracker = new OnsetTracker(audio.sampleRate()); }
        api.big('');
        api.count(String(Math.min(4, Math.floor((now - countAt) / step) + 1)));
        api.status(`Начнёте с ${plan[0].shape}`, pass.voice ? 'Вдох на «четыре»' : 'Удар на каждую долю');
        if (now > beats[0] - step * 0.5) hear();
        return;
      }
      api.count('');
      hear();
      const k = Math.floor((now - beats[0] - lead) / step);
      if (k > beatNow && k < plan.length) {
        beatNow = k;
        stage.at(k);
        const nx = nextShape(k);
        api.status(plan[k].shape, nx ? `дальше ${nx}` : 'до конца на этом аккорде');
      }
      // Аккорды сверяем только без голоса: поющий голос заслоняет струны.
      if (!pass.voice) {
        const due = Math.floor((now - beats[0] - lead - LAG - step * 0.55) / step);
        if (due > sampled && due < plan.length) {
          sampled = due;
          const fits = chordFits(audio.readChroma(), plan[due].sound);
          if (fits != null) votes.push({ i: due, fits });
        }
      }
      judge(plan.length - 1, now);
      if (now > beats[plan.length - 1] + lead + step * 0.5 + 0.3) endPass(now);
    },
    view: () => null,
    result() {
      const last = out[out.length - 1];
      const sung = out.filter((p) => p.voice).pop();
      // beatMs — для графика: переживает сжатие старых занятий.
      return { score: last ? last.score : null, beatMs: sung ? sung.jitterMs : null, m: { bpm: ex.bpm, passes: out }, partial: out.length < ex.passes.length };
    },
  };
  function hear() {
    const s = audio.readStrings();
    if (s && tracker) tracker.push(s.buf, s.t);
  }
  function endPass(now) {
    const r = analyzeBeats(tracker.onsets, beats, step, { shift: LAG });
    r.hits.forEach((x) => stage.mark(x.beat, x.dev == null ? 'miss' : Math.abs(x.dev) * 1000 <= r.tolMs ? 'ok' : 'warn'));
    stage.at(-1);
    // Аккорд засчитан, если он узнаётся хотя бы на половине своих долей.
    const groups = new Map();
    let g = -1;
    const groupOf = plan.map((b) => (b.beat === 0 ? ++g : g));
    for (const v of votes) { const k = groupOf[v.i]; groups.set(k, (groups.get(k) || []).concat(v.fits)); }
    const chords = { total: groups.size, ok: [...groups.values()].filter((v) => v.filter(Boolean).length * 2 >= v.length).length };
    const sum = passSummary(ex.passes[pi], plan, r, chords);
    out.push(sum);
    api.dot(pi, tone(sum.score));
    pi++;
    if (pi >= ex.passes.length) { api.finish(mode.result()); return; }
    api.big(`${sum.score}% вовремя`);
    begin(now + REST);
  }
  return mode;
}

// ---------- Гитара молчит ----------

function dropoutMode(ex, api) {
  const inRange = (m) => m >= ex.range.lo && m <= ex.range.hi;
  const scores = [];
  let line = [];
  let idx = 0;
  let scheduled = -1;
  return {
    start(now) {
      let t = now + T.prep;
      line = ex.items.map((it) => {
        const beat = countBeat(it.noteDur);
        const withAt = t + it.len + T.breath + 2 * beat;
        const mutedAt = withAt + it.len + 0.15;
        const aloneAt = mutedAt + 4 * beat;
        const notes = (at, ref) => it.notes.map((n) => ({ midi: n.midi, start: at + n.start, dur: n.dur, ref }));
        const seg = { it, refAt: t, withAt, mutedAt, aloneAt, aloneEnd: aloneAt + it.len, beat,
          targets: [...notes(t, true), ...notes(withAt, true), ...notes(aloneAt, false)], alone: notes(aloneAt, false) };
        t = seg.aloneEnd + T.maxLag + 0.9;
        return seg;
      });
      api.progress(0, line.length);
    },
    tick(now) {
      const cur = line[idx];
      if (!cur) return;
      const { it, beat } = cur;
      if (scheduled < idx && now >= cur.refAt - 0.25) {
        scheduled = idx;
        audio.playNotes(it.notes, cur.refAt, 0.6);
        audio.playTick(cur.withAt - 2 * beat);
        audio.playTick(cur.withAt - beat, true);
        for (let i = 0; i < 4; i++) audio.playTick(cur.mutedAt + i * beat, i === 3);
      }
      const words = it.lyric || '«ма»';
      api.count('');
      if (now < cur.withAt - 2 * beat - 0.05) {
        api.listen(false);
        api.status(now < cur.refAt ? 'Приготовьтесь' : 'Слушайте', it.lyric || `Аккорд ${it.chord}, поём от ${noteFull(it.root)}`);
      } else if (now < cur.withAt - 0.1) {
        api.listen(false);
        api.count(now < cur.withAt - beat ? '2' : '1');
        api.status(`Аккорд ${it.chord}`, 'Играйте и пойте');
      } else if (now < cur.mutedAt) {
        api.listen(false);
        api.status(it.lyric ? 'Играйте и пойте' : `Играйте ${it.chord} и пойте`, words);
      } else if (now < cur.aloneAt - 0.1) {
        api.listen(false);
        const left = Math.ceil((cur.aloneAt - now) / beat);
        api.count(left <= 2 ? String(left) : '');
        api.status('Заглушите струны', left <= 2 ? 'Вдох' : 'Ладонь на струны');
      } else if (now < cur.aloneEnd + T.maxLag + 0.1) {
        api.listen(true);
        api.status('Пойте без гитары', words);
      } else {
        api.listen(false);
        const sc = scoreAligned(cur.alone, api.frames(), { tol: ex.tol, maxLag: T.maxLag });
        scores.push({ it, ...sc });
        api.dot(idx, tone(sc.hitRate));
        idx++;
        api.progress(idx, line.length);
        if (idx >= line.length) api.finish(this.result());
      }
    },
    view(now) {
      const cur = line[Math.min(idx, line.length - 1)];
      const active = cur.alone.find((t) => now >= t.start && now < t.start + t.dur);
      const mids = cur.it.notes.map((n) => n.midi);
      return { targets: cur.targets, lagOk: T.maxLag, target: active ? active.midi : null, lo: Math.min(...mids) - 5, hi: Math.max(...mids) + 5 };
    },
    result() {
      const flat = scores.flatMap((s) => s.notes);
      const inside = flat.filter((n) => inRange(n.midi));
      const all = summarizeNotes(inside.length ? inside : flat);
      return {
        score: scores.length ? all.hitRate : null,
        m: {
          hitRate: all.hitRate, notes: all.total, missed: all.missed, avgAbsCents: all.avgAbsCents, biasCents: all.biasCents, stdCents: all.stdCents,
          rounds: scores.map((s) => ({ chord: s.it.chord, lyrics: s.it.lyric, key: s.it.key, hitRate: s.hitRate, bias: s.biasCents, avgAbs: s.avgAbsCents, missed: s.missed === s.total })),
        },
        partial: scores.length < ex.items.length,
      };
    },
  };
}

// ---------- Нота из аккорда ----------

function chordNoteMode(ex, api) {
  const out = [];
  const LIMIT = 7;
  let phase = 'play';
  let since = 0;
  let tracker = null;
  let struckAt = null;
  let tries = 0;
  let note = '';
  let quietSince = null;
  let okSince = null;
  const toPlay = (now) => {
    phase = 'play'; since = now; tracker = new OnsetTracker(audio.sampleRate()); struckAt = null; tries = 0; note = '';
    api.action(null);
    api.progress(out.length, ex.items.length);
  };
  const toSing = (now) => { phase = 'sing'; since = now; okSince = null; audio.resetTracker(); api.action(null); };
  return {
    start: toPlay,
    tick(now, f) {
      const it = ex.items[out.length] || ex.items[ex.items.length - 1];
      if (phase === 'play') {
        api.listen(false);
        api.status(`Возьмите ${it.chord}`, note || 'Один удар по всем струнам');
        const s = audio.readStrings();
        if (s && now - since > 0.25) {
          const hit = tracker.push(s.buf, s.t).pop();
          if (hit && f && f.rms > audio.getGate() * 1.5) struckAt = hit.t;
        }
        if (struckAt != null && now - struckAt > 0.45) {
          const chroma = audio.readChroma();
          const fits = chordFits(chroma, it.chord);
          struckAt = null;
          // После двух расхождений верим ученику: микрофон телефона может ошибаться.
          if (fits || ++tries > 2) {
            phase = 'quiet';
            since = now;
            quietSince = null;
            api.action('Пою', () => toSing(audio.now()));
          } else if (chroma) note = `Похоже на ${guessChord(chroma).name}. Нужен ${it.chord} — ещё раз`;
        }
        if (now - since > 40) api.finish(this.result());
      } else if (phase === 'quiet') {
        api.listen(false);
        api.status(`Найдите ${it.find} — ${noteShortRu(it.midi)}`, now - since > 4 ? 'Заглушите струны ладонью или нажмите «Пою»' : 'Послушайте аккорд, затем заглушите струны');
        const quiet = !f || f.rms < audio.getGate() * 1.6;
        quietSince = quiet ? quietSince ?? now : null;
        if (now - since > 0.8 && quietSince != null && now - quietSince > 0.35) toSing(now);
      } else if (phase === 'sing') {
        api.listen(true);
        api.status(`Спойте ${it.find}: ${noteShortRu(it.midi)}`, 'На «а», держите, пока не засчитаю');
        // Октава не важна: главное — нужный звук аккорда.
        const off = f && f.midi != null ? foldToOctave(f.midi, it.midi).cents : null;
        if (off != null) okSince = Math.abs(off) <= ex.tol ? okSince ?? now : null;
        const ok = okSince != null && now - okSince >= 0.6;
        if (ok || now - since > LIMIT) {
          const from = ok ? okSince : since;
          const cents = api.frames().filter((x) => x.t >= from && x.midi != null).map((x) => foldToOctave(x.midi, it.midi).cents);
          const med = median(cents);
          out.push({ chord: it.chord, degree: it.degree, note: noteName(it.midi), ok, sec: ok ? Math.round((okSince - since) * 10) / 10 : null, cents: med == null ? null : Math.round(med) });
          phase = 'fb';
          since = now;
          api.listen(false);
          if (!ok) audio.playNote(it.midi, now + 0.15, 1.1, 0.6);
          api.status(ok ? 'Точно!' : `Вот ${it.degree}`, med == null ? 'Голос не расслышан' : ok ? biasText(med) : 'Послушайте и запомните');
        }
      } else if (now - since > (out[out.length - 1].ok ? 1 : 1.8)) {
        if (out.length >= ex.items.length) api.finish(this.result());
        else toPlay(now);
      }
    },
    view() {
      const it = ex.items[Math.min(out.length, ex.items.length - 1)];
      const sing = phase === 'sing';
      return { targets: sing ? [{ midi: it.midi, start: since, dur: LIMIT }] : [], lo: ex.range.lo - 2, hi: ex.range.hi + 2, target: sing ? it.midi : null };
    },
    result() {
      const ok = out.filter((o) => o.ok).length;
      const rate = out.length ? Math.round((ok / out.length) * 100) : null;
      return { score: rate, m: { hitRate: rate ?? 0, items: out }, partial: out.length < ex.items.length };
    },
  };
}

export const GUITAR_MODES = { strum: strumMode, dropout: dropoutMode, chordnote: chordNoteMode };

// ---------- Описание результата ----------

const drift = (d) => (d == null || Math.abs(d) < 1.5 ? 'держите' : d > 0 ? `ускоряетесь на ${String(Math.abs(d)).replace('.', ',')}%` : `замедляетесь на ${String(Math.abs(d)).replace('.', ',')}%`);

/** Строки результата: [{ label, value }] или null, если упражнение не гитарное. */
export function guitarLines(res) {
  const m = res.m || {};
  if (res.type === 'strum') {
    const p = (m.passes || [])[(m.passes || []).length - 1];
    if (!p) return [];
    return [
      { label: 'Доли вовремя', value: `${p.score}%` },
      p.jitterMs != null ? { label: 'Неровность боя', value: `${p.jitterMs} мс` } : null,
      p.driftPct != null ? { label: 'Темп', value: drift(p.driftPct) } : null,
      p.missed ? { label: 'Пропущено долей', value: `${p.missed} из ${p.beats}` } : null,
    ].filter(Boolean);
  }
  if (res.type === 'dropout') {
    return [
      { label: 'Попадание без гитары', value: `${m.hitRate}%` },
      m.avgAbsCents != null ? { label: 'Среднее отклонение', value: `${Math.round(m.avgAbsCents)} ц` } : null,
      m.biasCents != null ? { label: 'Без опоры голос', value: Math.abs(m.biasCents) < 12 ? 'держит высоту' : m.biasCents > 0 ? 'уходит вверх' : 'уходит вниз' } : null,
    ].filter(Boolean);
  }
  if (res.type === 'chordnote') {
    const items = m.items || [];
    return [{ label: 'Найдено нот', value: items.length ? `${items.filter((i) => i.ok).length} из ${items.length}` : `${m.hitRate}%` }];
  }
  return null;
}

export function guitarDetails(res) {
  const m = res.m || {};
  if (res.type === 'strum' && m.passes && m.passes.length) {
    return [
      m.passes.length > 1 ? h('h4', 'По проходам') : null,
      h('ul.pass-list', m.passes.map((p) => h('li',
        h('span', p.label, h('small.muted', [
          p.jitterMs == null ? 'удары не расслышаны' : `неровность ${p.jitterMs} мс`,
          p.changeMissed ? `пропущено на смене: ${p.changeMissed}` : p.changeLateMs >= 60 ? `смена позже на ${p.changeLateMs} мс` : null,
          p.chordsTotal ? `аккорды узнаны: ${p.chordsOk} из ${p.chordsTotal}` : null,
        ].filter(Boolean).join(' · '))),
        h('b', { class: tone(p.score) }, `${p.score}%`)))),
    ];
  }
  if (res.type === 'dropout' && m.rounds) {
    return m.rounds.some((r) => r.lyrics)
      ? h('ul.phrase-scores', m.rounds.map((r) => h('li', h('span', r.lyrics), h('b', { class: tone(r.hitRate) }, `${r.hitRate}%`))))
      : h('div.chips', m.rounds.map((r) => h('span.chip', { class: r.hitRate >= 75 ? 'ok' : 'bad' }, `${r.chord} ${r.hitRate}%`)));
  }
  if (res.type === 'chordnote' && m.items) {
    return h('div.chips', m.items.map((i) => h('span.chip', { class: i.ok ? 'ok' : 'bad' }, `${i.chord}: ${i.degree} ${i.ok ? '✓' : '✕'}`)));
  }
  return null;
}

/** Объём задания до старта. */
export function guitarVolume(ex) {
  if (ex.type === 'strum') {
    const beats = flattenBeats(ex.lines).length;
    const n = ex.passes.length;
    return n > 1 ? `${n} ${plural(n, 'проход', 'прохода', 'проходов')} по ${beats} ${plural(beats, 'доле', 'доли', 'долей')}` : `${beats} ${plural(beats, 'доля', 'доли', 'долей')}`;
  }
  const n = ex.items.length;
  return `${n} ${ex.items[0] && ex.items[0].lyric ? plural(n, 'фраза', 'фразы', 'фраз') : plural(n, 'аккорд', 'аккорда', 'аккордов')}`;
}

export const GUITAR_LEGEND = {
  strum: ['Крупно вверху — аккорд, который звучит сейчас, под ним — следующий.', 'Каждая точка — доля: зелёная — вовремя, жёлтая — неровно, красная — удар не прозвучал.', 'После отсчёта темп держите вы, подсветка идёт за вашей рукой. Ровность сравнивается с вашим же средним темпом.'],
};

/** Выбор темпа до старта: кнопки ± и «настучать». */
export function tempoControl(ex, onChange) {
  const taps = [];
  const value = h('b', String(ex.bpm));
  const set = (v) => {
    ex.bpm = Math.max(40, Math.min(160, Math.round(v)));
    value.textContent = ex.bpm;
    if (ex.saveBpm) ex.saveBpm(ex.bpm);
    if (onChange) onChange();
  };
  const tap = () => {
    const t = performance.now();
    if (taps.length && t - taps[taps.length - 1] > 2000) taps.length = 0;
    taps.push(t);
    if (taps.length > 6) taps.shift();
    if (taps.length >= 3) set(60000 / ((taps[taps.length - 1] - taps[0]) / (taps.length - 1)));
  };
  return h('div.tempo',
    h('div.stepper', h('span', 'Темп, ударов в минуту'),
      h('div', h('button.icon-btn', { type: 'button', onclick: () => set(ex.bpm - 4), 'aria-label': 'Медленнее' }, '−'), value,
        h('button.icon-btn', { type: 'button', onclick: () => set(ex.bpm + 4), 'aria-label': 'Быстрее' }, '+'))),
    h('button.btn.ghost.sm', { type: 'button', onpointerdown: tap }, 'Настучать темп'));
}
