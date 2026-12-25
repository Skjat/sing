// Чат с учителем.

import { state, saveNow } from '../store.js';
import { h, clear, go, renderText, confirmSheet } from '../ui.js';
import { hasKey, streamReply, explainError } from '../claude.js';

const QUICK = [
  'Разберите мою последнюю неделю: что улучшилось, а что нет?',
  'Что мне сейчас важнее всего исправить?',
  'Я занижаю ноты на спуске. Что с этим делать?',
  'Как брать верхние ноты без зажима?',
  'Как лучше использовать гитару и фортепиано на занятиях?',
];

const MAX_HISTORY = 24;

// Вопрос, на который учитель сейчас отвечает. Живёт дольше экрана: можно уйти и вернуться.
let pending = null; // { answer, listen }
let failed = '';    // почему последний вопрос остался без ответа

function send(onChange) {
  const history = state.chat.slice(-MAX_HISTORY);
  // История должна начинаться с реплики ученика.
  while (history.length && history[0].role !== 'user') history.shift();
  const job = { answer: '', listen: onChange };
  pending = job;
  failed = '';
  const tell = () => { if (job.listen) job.listen(); };
  const req = streamReply(history.map((m) => ({ role: m.role, content: m.content })), (t) => { job.answer = t; tell(); });
  job.abort = req.abort;
  req.text.then((full) => {
    if (pending !== job) return;
    state.chat.push({ role: 'assistant', content: full, ts: Date.now() });
    if (state.chat.length > 200) state.chat.splice(0, state.chat.length - 200);
    saveNow();
  }).catch((e) => { if (pending === job) failed = explainError(e); }).finally(() => {
    if (pending === job) pending = null;
    tell();
  });
}

export const chatBusy = () => !!pending;

export function teacherView(root) {
  const log = h('div.chat-log');
  const input = h('textarea', { rows: 1, placeholder: 'Вопрос учителю', 'aria-label': 'Вопрос учителю' });
  const sendBtn = h('button.btn.primary', { 'aria-label': 'Отправить' }, '↑');

  const scrollDown = () => { root.scrollTop = root.scrollHeight; window.scrollTo(0, document.body.scrollHeight); };

  const bubble = (m) => h('div.msg.' + m.role, m.role === 'assistant' ? renderText(m.content) : h('p', m.content));

  const live = h('div.msg.assistant');

  function drawLive() {
    clear(live).append(pending && pending.answer ? renderText(pending.answer) : h('p.muted.pulse', 'Учитель думает…'));
  }

  function renderLog() {
    clear(log);
    sendBtn.disabled = !!pending;
    if (!state.chat.length) {
      log.append(h('div.card.empty',
        h('h3', 'Спросите учителя'),
        h('p.muted', 'Учитель видит ваш диапазон, план и результаты последних занятий в цифрах. Сам голос он не слышит — о тембре и зажимах расскажите словами.'),
        h('div.quick', QUICK.map((q) => h('button.chip', { onclick: () => ask(q) }, q)))));
      return;
    }
    for (const m of state.chat) log.append(bubble(m));
    if (pending) {
      drawLive();
      log.append(live);
    } else if (state.chat[state.chat.length - 1].role === 'user') {
      // Последний вопрос остался без ответа: ошибка сети или приложение закрыли.
      log.append(h('div.msg.assistant',
        h('p.error', failed || 'Ответ не пришёл: приложение закрылось или пропала связь.'),
        h('button.btn.ghost.sm', { onclick: start }, 'Повторить')));
    }
  }

  function start() {
    let shown = false;
    send(() => {
      if (pending) { drawLive(); if (!shown) { shown = true; scrollDown(); } }
      else renderLog();
    });
    renderLog();
    scrollDown();
  }

  function ask(text) {
    text = text.trim();
    if (!text || pending) return;
    // Вопрос без ответа заменяем новым, чтобы реплики чередовались.
    if (state.chat.length && state.chat[state.chat.length - 1].role === 'user') state.chat.pop();
    input.value = '';
    input.style.height = '';
    state.chat.push({ role: 'user', content: text, ts: Date.now() });
    saveNow();
    start();
  }

  input.addEventListener('input', () => {
    input.style.height = 'auto';
    input.style.height = Math.min(140, input.scrollHeight) + 'px';
  });
  sendBtn.addEventListener('click', () => ask(input.value));

  const page = h('div.page.chat',
    h('header.top', h('div', h('small.muted', 'Claude'), h('h1', 'Учитель')),
      state.chat.length ? h('button.btn.ghost.sm', {
        onclick: async () => {
          if (await confirmSheet('Очистить переписку?', 'Сообщения будут удалены. Журнал занятий останется.', 'Очистить', true)) {
            if (pending) { pending.abort(); pending = null; }
            state.chat = [];
            saveNow();
            clear(root);
            teacherView(root);
          }
        },
      }, 'Очистить') : null));

  if (state.teacherNotes) {
    page.append(h('details.card',
      h('summary', 'Заметки учителя о вас'),
      h('p.muted', 'Учитель не помнит прошлые разговоры, поэтому ведёт заметки и переписывает их при каждом недельном разборе. Вместе с последними разборами они передаются ему в каждом запросе.'),
      h('div.notes', state.teacherNotes.split('\n').filter((l) => l.trim()).map((l) => h('p', l.replace(/^[-•*]\s*/, '')))),
      h('button.btn.ghost.sm', {
        onclick: async () => {
          if (await confirmSheet('Стереть заметки?', 'Учитель начнёт вести их заново со следующего недельного разбора.', 'Стереть', true)) {
            state.teacherNotes = '';
            saveNow();
            clear(root);
            teacherView(root);
          }
        },
      }, 'Стереть заметки')));
  }

  if (!hasKey()) {
    page.append(h('div.card.empty',
      h('h3', 'Учитель не подключён'),
      h('p.muted', 'Добавьте ключ API Anthropic в настройках. Ключ хранится только на этом устройстве, запросы идут напрямую в API.'),
      h('button.btn.primary', { onclick: () => go('settings') }, 'В настройки')));
    root.append(page);
    return null;
  }

  renderLog();
  if (pending) pending.listen = () => (pending ? drawLive() : renderLog());
  page.append(log, h('div.composer', input, sendBtn));
  root.append(page);
  requestAnimationFrame(scrollDown);
  return () => { if (pending) pending.listen = null; };
}
