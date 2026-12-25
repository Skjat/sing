// Проверки, которые не дают выпустить сломанное обновление.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stamped } from '../tools/stamp.mjs';

const store = { 'sing.state.v1': null };
globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } };
globalThis.window = { addEventListener() {} };
globalThis.document = { addEventListener() {}, hidden: false };
const { state, tidy, dayKey, sessionsThisWeek, streak, doneToday } = await import('../js/store.js');

test('офлайн: список файлов и версия в sw.js соответствуют приложению (npm run stamp)', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  assert.equal(sw, stamped(sw), 'запустите npm run stamp');
});

test('даты: вечернее занятие относится к местному дню, а не к дню по Гринвичу', () => {
  const late = new Date();
  late.setHours(23, 30, 0, 0);
  const early = new Date();
  early.setHours(0, 30, 0, 0);
  assert.equal(dayKey(late.toISOString()), dayKey(late));
  assert.equal(dayKey(early.toISOString()), dayKey(early));
  state.sessions = [{ date: early.toISOString(), week: 1, kind: 'session', results: [] }];
  assert.equal(doneToday(), true);
  assert.equal(streak(), 1);
});

test('неделя: повтор начинает счёт занятий заново', () => {
  const at = (h) => new Date(Date.now() - h * 36e5).toISOString();
  state.plan.week = 3;
  state.sessions = [50, 40, 2].map((h) => ({ date: at(h), week: 3, kind: 'session', results: [] }));
  state.plan.weekStartedAt = null;
  assert.equal(sessionsThisWeek(), 3);
  state.plan.weekStartedAt = at(10);
  assert.equal(sessionsThisWeek(), 1);
});

test('архив: у старых занятий остаются итоги, подробности убираются', () => {
  const ses = () => ({ date: new Date().toISOString(), week: 1, kind: 'session', results: [
    { type: 'pattern', score: 80, tip: 'x', m: { notes: 45, hitRate: 80, degrees: [1], reps: [1] } },
    { type: 'sustain', score: 90, m: { notes: [1, 2], bestHeldSec: 6, avgStdCents: 14 } },
    { type: 'glide', score: 95, m: { reps: 8, low: 45, high: 66 } }] });
  const st = tidy({ sessions: Array.from({ length: 45 }, ses), songs: [] });
  assert.deepEqual(st.sessions[0].results[0], { type: 'pattern', score: 80, m: { notes: 45, hitRate: 80 } });
  assert.deepEqual(st.sessions[0].results[1].m, { bestHeldSec: 6, avgStdCents: 14 });
  assert.deepEqual(st.sessions[0].results[2].m, { reps: 8, low: 45, high: 66 });
  assert.ok(st.sessions[44].results[0].m.degrees);
});
