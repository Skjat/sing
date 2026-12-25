// Библиотека упражнений, 12-недельный план и подгонка под диапазон ученика.

import { noteFull, noteName, INTERVALS } from './music.js';
import { T, repSeconds, estimateSeconds } from './timeline.js';
import { resolveGuitar, nextGuitarId, GUITAR_IDS } from './guitar.js';

const FIVE = [0, 2, 4, 5, 7, 5, 4, 2, 0];
const ARP8 = [0, 4, 7, 12, 7, 4, 0];

/**
 * Типы упражнений:
 *  breath  — дыхание по таймеру, без микрофона
 *  exhale  — замер длительности выдоха
 *  glide   — свободное скольжение, замер охвата
 *  sustain — удержание ноты
 *  pattern — попевка по нотам с повтором от разных ступеней
 *  match   — попадание в ноту или интервал
 *  echo    — «сыграл на инструменте — спел»
 *  song    — работа над песней
 */
export const LIB = {
  'breath-446': {
    title: 'Дыхание животом 4–4–6', cat: 'Дыхание', type: 'breath', cycles: 6,
    phases: [{ label: 'Вдох носом', sec: 4 }, { label: 'Задержка', sec: 4 }, { label: 'Выдох ртом', sec: 6 }],
    how: ['Встаньте ровно, одну ладонь положите на живот, другую на рёбра сбоку.',
      'На вдохе живот и нижние рёбра расходятся в стороны, плечи остаются на месте.',
      'На выдохе живот плавно возвращается, рёбра не спешат опадать.'],
    feel: 'Плечи и грудь неподвижны. Если кружится голова — сделайте паузу и дышите обычно.',
  },
  'exhale-sss': {
    title: 'Долгий выдох на «ссс»', cat: 'Дыхание', type: 'exhale', reps: 4, sound: 'ссс',
    how: ['Сделайте спокойный вдох животом.',
      'Выдыхайте на ровное «ссс» как можно дольше, не выдавливая остатки воздуха.',
      'Звук должен быть одинаковым по силе от начала до конца.'],
    feel: 'Работает живот, горло свободно. Растёт длительность — растёт и опора.',
  },
  'lip-trill-glide': {
    title: 'Губная трель: сирена', cat: 'Разогрев', type: 'glide', reps: 8, sound: 'губная трель «бррр»', zone: [0.05, 0.9], stretch: true,
    how: ['Расслабьте губы и выдувайте воздух, чтобы они вибрировали, как у лошадки. Кончиками пальцев можно приподнять щёки.',
      'Добавьте голос и плавно скользите от низкой ноты вверх и обратно.',
      'Громкость небольшая, поток воздуха ровный.'],
    feel: 'Вибрация в губах и вокруг носа, в горле — ничего. Если трель срывается, не хватает ровного выдоха.',
  },
  'hum-glide': {
    title: 'Сирена на «м»', cat: 'Разогрев', type: 'glide', reps: 8, sound: '«м» с закрытым ртом', zone: [0.05, 0.85],
    how: ['Сомкните губы, зубы разомкнуты, язык лежит свободно.',
      'Гудите на «м» и скользите снизу вверх и обратно, как сирена.',
      'Не прибавляйте громкость на верхних нотах.'],
    feel: 'Щекотка на губах и в переносице. Переход между нижним и верхним звучанием — плавный, без щелчка.',
  },
  'straw-glide': {
    title: 'Пение через трубочку', cat: 'Разогрев', type: 'glide', reps: 8, sound: '«у» в коктейльную трубочку', zone: [0.05, 0.9], stretch: true,
    how: ['Возьмите тонкую трубочку для напитков, обхватите её губами. Нос не должен пропускать воздух.',
      'Гудите в трубочку и скользите по всему диапазону вверх и вниз.',
      'Можно опустить конец трубочки в стакан с водой на 2–3 см: пузыри должны идти ровно.'],
    feel: 'Голос включается легко, без толчка. Это самое бережное упражнение — годится и для уставшего голоса.',
  },
  cooldown: {
    title: 'Заминка: скольжение вниз', cat: 'Заминка', type: 'glide', reps: 4, sound: 'тихое «м»', zone: [0.0, 0.6], down: true,
    how: ['Тихо гудите на «м» и скользите сверху вниз, как вздох облегчения.',
      'В конце дайте голосу опуститься в самый низ и растаять.'],
    feel: 'Голос возвращается к разговорной высоте. После заминки помолчите пару минут и попейте воды.',
  },
  'match-notes': {
    title: 'Попадание в ноту', cat: 'Интонация', type: 'match', count: 12, syllable: 'а',
    how: ['Послушайте ноту до конца и представьте её «внутри головы».',
      'Спойте её на «а» и удерживайте, пока приложение не засчитает.',
      'Если линия голоса ниже цели — тянитесь вверх плавно, без рывка.'],
    feel: 'Сначала услышать, потом петь. Не подбирайте ноту голосом на ощупь.',
  },
  echo: {
    title: 'Сыграл — спел', cat: 'Слух', type: 'echo', rounds: 6,
    how: ['Сыграйте одну любую ноту на фортепиано или гитаре.',
      'Дайте ей отзвучать или заглушите, затем спойте эту ноту на «а».',
      'Приложение покажет, насколько вы разошлись с инструментом. Октава значения не имеет.'],
    feel: 'Упражнение учит снимать ноту с инструмента — так вы будете находить первый звук песни.',
  },
  sustain: {
    title: 'Ровный звук', cat: 'Опора', type: 'sustain', count: 6, holdSec: 6, syllable: 'а', zone: [0.25, 0.6],
    how: ['Вдох животом, начинайте звук мягко, без удара.',
      'Тяните «а» ровно: линия голоса должна лежать на цели без волн.',
      'Заканчивайте звук раньше, чем кончится воздух.'],
    feel: 'Живот медленно подбирается, грудь не падает. Дрожащая линия — признак того, что выдох неровный.',
  },
  'sustain-vowels': {
    title: 'Гласные на одной ноте', cat: 'Резонанс', type: 'sustain', count: 5, holdSec: 8, syllable: 'и–э–а–о–у', zone: [0.3, 0.65],
    how: ['На одной ноте плавно перетекайте по гласным: и–э–а–о–у.',
      'Меняется только форма рта и языка, высота и громкость остаются прежними.',
      'Челюсть свободна, кончик языка у нижних зубов.'],
    feel: 'Звук остаётся «в одном месте» — впереди, у верхних зубов. Если на «а» нота проседает, вы её «роняете» назад.',
  },
  messa: {
    title: 'Тише — громче — тише', cat: 'Динамика', type: 'sustain', count: 5, holdSec: 8, syllable: 'а', zone: [0.3, 0.6],
    how: ['Начните ноту очень тихо, плавно усильте до уверенной громкости и так же плавно вернитесь к тихой.',
      'Высота не должна уходить: громче — не значит выше.'],
    feel: 'Громкость растёт за счёт выдоха, а не давления в горле. При усилении ноты часто завышают — следите за линией.',
  },
  'trill-5': {
    title: 'Губная трель по пяти нотам', cat: 'Разогрев', type: 'pattern', degrees: FIVE, noteDur: 0.45, syllable: 'губная трель', sec: 160,
    how: ['Послушайте попевку и повторите её губной трелью.',
      'Каждый повтор начинается на ступень выше.'],
    feel: 'Ноты связаны, между ними нет толчков. Трель не прерывается на верхней ноте.',
  },
  'step-2': {
    title: 'Две соседние ноты', cat: 'Интонация', type: 'pattern', degrees: [0, 2, 0], noteDur: 0.8, syllable: 'ма', sec: 150,
    how: ['Послушайте три звука: нота, шаг вверх и возврат. Повторите на «ма-ма-ма».',
      'Каждый следующий повтор начинается на полутон выше, затем попевка спускается обратно.'],
    feel: 'Шаг вверх небольшой, не тянитесь к нему подбородком. Возвращайтесь точно на ту же ноту, с которой начали.',
  },
  'scale-3': {
    title: 'Три ноты на «ма»', cat: 'Интонация', type: 'pattern', degrees: [0, 2, 4, 2, 0], noteDur: 0.65, syllable: 'ма', sec: 160,
    how: ['Послушайте пять звуков и повторите на «ма-ма-ма-ма-ма».',
      'Каждую ноту берите сразу точно, без подъезда снизу.'],
    feel: 'Согласная «м» помогает начать звук мягко и близко. Верхняя нота не громче остальных.',
  },
  'scale-5': {
    title: 'Пять нот вверх и вниз', cat: 'Интонация', type: 'pattern', degrees: FIVE, noteDur: 0.5, syllable: 'ма', sec: 190,
    how: ['Повторите попевку из пяти ступеней вверх и вниз на «ма».',
      'На спуске не давайте нотам «сползать» ниже цели — это самая частая ошибка.'],
    feel: 'Спускаясь, думайте, что шаги маленькие. Дыхания хватает на всю попевку.',
  },
  arp: {
    title: 'Трезвучие', cat: 'Интонация', type: 'pattern', degrees: [0, 4, 7, 4, 0], noteDur: 0.65, syllable: 'ми', sec: 170,
    how: ['Спойте по звукам аккорда: до–ми–соль–ми–до на «ми-и-и-и-и».',
      'Скачки берите уверенно, заранее услышав ноту.'],
    feel: 'Между нотами нет «въезда». Верхний звук лёгкий, без нажима.',
  },
  'arp-8': {
    title: 'Арпеджио до октавы', cat: 'Диапазон', type: 'pattern', degrees: ARP8, noteDur: 0.55, syllable: 'но', sec: 180, stretch: true,
    how: ['Спойте по звукам аккорда до верхней октавы и обратно на «но-о-о».',
      'К верхней ноте не усиливайте звук, а наоборот — облегчайте.'],
    feel: 'Челюсть свободно опускается к верхней ноте. Горло не сжимается.',
  },
  'scale-8': {
    title: 'Гамма на октаву', cat: 'Интонация', type: 'pattern', degrees: [0, 2, 4, 5, 7, 9, 11, 12, 11, 9, 7, 5, 4, 2, 0], noteDur: 0.42, syllable: 'на', sec: 190,
    how: ['Спойте мажорную гамму вверх и вниз на «на-на-на».',
      'Седьмую ступень перед верхней нотой берите высоко — её обычно занижают.'],
    feel: 'Ровное движение без ускорения. Вдох берите перед началом, а не посередине.',
  },
  'ng-5': {
    title: '«Нг» по пяти нотам', cat: 'Резонанс', type: 'pattern', degrees: FIVE, noteDur: 0.5, syllable: 'нг', sec: 160,
    how: ['Скажите «синг» и задержитесь на последнем звуке: задняя часть языка прижата к нёбу, рот приоткрыт.',
      'На этом «нг» спойте попевку из пяти нот.'],
    feel: 'Звук гудит в носу и переносице. Так голос находит верхний резонанс без усилия.',
  },
  'nay-arp': {
    title: '«Ней-ней» по арпеджио', cat: 'Регистры', type: 'pattern', degrees: ARP8, noteDur: 0.5, syllable: 'ней', sec: 170,
    how: ['Спойте арпеджио на капризное, слегка «гнусавое» «ней-ней-ней».',
      'Звук яркий и близкий, как у дразнящегося ребёнка, но негромкий.'],
    feel: 'Яркий звук помогает пройти переходные ноты без срыва. Это рабочий приём, а не красивый тембр.',
  },
  'gug-down': {
    title: '«Гуг» сверху вниз', cat: 'Регистры', type: 'pattern', degrees: [12, 7, 4, 0], noteDur: 0.55, syllable: 'гуг', sec: 140,
    how: ['Послушайте и спойте сверху вниз на «гуг-гуг-гуг-гуг».',
      'Начинайте верхнюю ноту легко, почти как зевок.'],
    feel: 'Гортань остаётся внизу, звук округлый. Верхняя нота не кричится.',
  },
  'octave-slide': {
    title: 'Скольжение на октаву', cat: 'Регистры', type: 'pattern', degrees: [0, 12, 0], noteDur: 1.1, syllable: 'у', sec: 150, slide: true,
    how: ['На «у» плавно проскользите от нижней ноты до верхней и обратно, задевая все промежуточные звуки.',
      'Не прибавляйте громкость по пути вверх.'],
    feel: 'Голос переходит из грудного звучания в головное без щелчка. Если щёлкает — пойте тише.',
  },
  'octave-jump': {
    title: 'Скачок на октаву', cat: 'Диапазон', type: 'pattern', degrees: [0, 12, 0, 12, 0], noteDur: 0.65, syllable: 'йа', sec: 150, stretch: true,
    how: ['Спойте нижнюю ноту, прыгните на октаву вверх и вернитесь, на «йа».',
      'Верхнюю ноту берите сверху, как будто опускаетесь на неё.'],
    feel: 'Скачок чистый, без подъезда. Нижняя нота после возврата не проседает.',
  },
  'scale-9': {
    title: 'Беглая гамма до ноны', cat: 'Беглость', type: 'pattern', degrees: [0, 2, 4, 5, 7, 9, 11, 12, 14, 12, 11, 9, 7, 5, 4, 2, 0], noteDur: 0.3, syllable: 'а', sec: 170,
    how: ['Быстрая гамма вверх до девятой ступени и вниз на «а».',
      'Пойте легко и негромко, как смех.'],
    feel: 'Ноты отдельные, но связные. Тяжёлый звук быстро не побежит — облегчайте.',
  },
  staccato: {
    title: 'Стаккато «ха-ха»', cat: 'Беглость', type: 'pattern', degrees: ARP8, noteDur: 0.42, syllable: 'ха', sec: 160,
    how: ['Спойте арпеджио короткими отрывистыми звуками на «ха».',
      'Каждый звук — лёгкий толчок животом, как смех.'],
    feel: 'Толчок идёт от живота, горло не смыкается с усилием. Нота точная с первого мгновения.',
  },
  'intervals-1': {
    title: 'Интервалы: секунды и терции', cat: 'Слух', type: 'match', mode: 'interval', intervals: [2, 3, 4, -2], count: 8,
    how: ['Приложение сыграет нижний звук и назовёт интервал.',
      'Спойте второй звук интервала сами — его не сыграют заранее.',
      'После попытки вы услышите правильный ответ.'],
    feel: 'Пропойте про себя гамму от первого звука до нужной ступени — так проще найти ноту.',
  },
  'intervals-2': {
    title: 'Интервалы: кварта и квинта', cat: 'Слух', type: 'match', mode: 'interval', intervals: [5, 7, 4, 3, -3, -4], count: 8,
    how: ['Приложение сыграет первый звук и назовёт интервал.',
      'Спойте второй звук сами, затем сверьтесь с ответом.'],
    feel: 'Кварта — начало многих гимнов и маршей, квинта звучит «пусто» и устойчиво.',
  },
  'intervals-3': {
    title: 'Интервалы: сексты и октава', cat: 'Слух', type: 'match', mode: 'interval', intervals: [8, 9, 12, 7, -5, -7], count: 8,
    how: ['Приложение сыграет первый звук и назовёт интервал.',
      'Спойте второй звук сами, затем сверьтесь с ответом.'],
    feel: 'Широкий скачок берите сверху, заранее представив ноту.',
  },
  'gtr-note': {
    title: 'Нота из аккорда', cat: 'Гитара', type: 'chordnote', rounds: 9, zone: [0.15, 0.75],
    how: ['Возьмите на гитаре аккорд, который назовёт приложение, — один удар по всем струнам.',
      'Послушайте его и заглушите струны ладонью.',
      'Спойте нужный звук на «а». Сначала это основной тон, потом квинта и терция.'],
    feel: 'Так находят первую ноту песни: аккорд уже содержит её, нужно только услышать. Октава значения не имеет.',
  },
  'gtr-pulse': {
    title: 'Бой и голос', cat: 'Гитара', type: 'strum', single: true, zone: [0.2, 0.6],
    passes: [
      { label: 'Только бой', voice: false, how: 'Один удар вниз на каждую долю, ровно, как шаги.' },
      { label: 'Бой и ровное «а»', voice: true, how: 'Тот же бой, а голос тянет «а» на ноте {ноты}. Вдох — когда нужно, рука не останавливается.' },
      { label: 'Бой и слова', voice: true, how: 'На той же ноте пойте любой стишок или скороговорку. Слова идут по-своему, рука — по-своему.' },
    ],
    how: ['Держите один аккорд и бейте по струнам на каждую долю.', 'Проход первый — без голоса, второй — с протяжным звуком, третий — со словами.', 'Приложение сравнит ровность боя: так видно, насколько голос отвлекает руку.'],
    feel: 'Рука от локтя качается сама, как маятник, даже когда не бьёт. Если сбились, не останавливайтесь: ловите следующую долю.',
  },
  'gtr-change': {
    title: 'Смена аккордов под голос', cat: 'Гитара', type: 'strum', zone: [0.2, 0.6],
    passes: [
      { label: 'Аккорды без голоса', voice: false, how: 'Четыре удара на аккорд. Новый аккорд должен прозвучать на «раз».' },
      { label: 'Аккорды и голос', voice: true, how: 'Те же аккорды, голос тянет «а» на основном тоне каждого: {ноты}.' },
    ],
    how: ['Играйте по четыре удара на каждый аккорд, экран показывает текущий и следующий.', 'Во втором проходе добавьте голос: он меняет ноту вместе с аккордом.', 'Приложение покажет, какая смена запаздывает.'],
    feel: 'Снимайте пальцы на последнем ударе такта и готовьте следующий аккорд заранее. Голос тянется через смену и её не слышит.',
  },
  'gtr-drop': {
    title: 'Гитара молчит', cat: 'Гитара', type: 'dropout', rounds: 6, noteDur: 0.65, zone: [0.1, 0.7],
    how: ['Послушайте попевку из пяти звуков аккорда.', 'После двух щелчков играйте аккорд и пойте её на «ма».', 'Заглушите струны и ещё через четыре щелчка спойте то же самое одним голосом. Оценивается именно этот повтор.'],
    feel: 'Под гитарой легко не заметить, что голос уплыл. Без неё сразу слышно, держите вы высоту сами или идёте за инструментом.',
  },
  song: {
    title: 'Работа над песней', cat: 'Песня', type: 'song',
    how: ['Откройте песню и поработайте над двумя-тремя фразами.',
      'Сначала на слог, потом со словами, затем спойте кусок целиком.'],
    feel: 'Переносите в песню то, что получилось в упражнениях: мягкое начало звука и ровный выдох.',
  },
};

const STAGES = [
  { n: 1, title: 'Дыхание и первый звук', weeks: [1, 2] },
  { n: 2, title: 'Интонация', weeks: [3, 4, 5] },
  { n: 3, title: 'Резонанс и регистры', weeks: [6, 7, 8] },
  { n: 4, title: 'Диапазон, беглость, динамика', weeks: [9, 10] },
  { n: 5, title: 'Применение в песне', weeks: [11, 12] },
];

export const WEEKS = [
  { title: 'Дыхание и мягкий звук',
    goal: 'Научиться дышать животом, включать голос без нажима, попадать в отдельные ноты и спеть шаг вверх и назад.',
    session: ['breath-446', 'exhale-sss', 'lip-trill-glide', 'hum-glide', 'match-notes', 'step-2', 'sustain', 'cooldown'] },
  { title: 'Опора и первые попевки',
    goal: 'Удлинить выдох, снимать ноту с инструмента и спеть первые три ступени.',
    session: ['breath-446', 'exhale-sss', 'lip-trill-glide', 'match-notes', 'echo', 'step-2', 'scale-3', 'sustain', 'cooldown'] },
  { title: 'Пять нот',
    goal: 'Чисто петь поступенное движение в пределах квинты.',
    session: ['exhale-sss', 'lip-trill-glide', 'trill-5', 'scale-3', 'scale-5', 'echo', 'sustain', 'cooldown'] },
  { title: 'Трезвучие и первые интервалы',
    goal: 'Брать скачки на терцию и квинту, слышать секунды и терции.',
    session: ['exhale-sss', 'lip-trill-glide', 'trill-5', 'scale-5', 'arp', 'intervals-1', 'sustain', 'cooldown'] },
  { title: 'Гамма и широкие шаги',
    goal: 'Спеть гамму на октаву и уверенно находить кварту и квинту.',
    session: ['lip-trill-glide', 'trill-5', 'scale-5', 'arp', 'scale-8', 'intervals-2', 'sustain', 'cooldown'] },
  { title: 'Звук вперёд',
    goal: 'Найти верхний резонанс и сохранить его на разных гласных.',
    session: ['straw-glide', 'hum-glide', 'ng-5', 'sustain-vowels', 'scale-5', 'arp', 'scale-8', 'cooldown'] },
  { title: 'Переход между регистрами',
    goal: 'Проходить переходные ноты без срыва и без крика.',
    session: ['straw-glide', 'lip-trill-glide', 'octave-slide', 'nay-arp', 'ng-5', 'scale-8', 'sustain-vowels', 'cooldown'] },
  { title: 'Ровный голос сверху донизу',
    goal: 'Соединить нижнее и верхнее звучание и расширить слуховой запас интервалов.',
    session: ['straw-glide', 'lip-trill-glide', 'octave-slide', 'gug-down', 'nay-arp', 'scale-5', 'sustain-vowels', 'intervals-3', 'cooldown'] },
  { title: 'Расширение диапазона',
    goal: 'Добавить по одной-две уверенные ноты вверх и вниз.',
    session: ['straw-glide', 'lip-trill-glide', 'scale-5', 'arp-8', 'octave-jump', 'gug-down', 'sustain', 'cooldown'] },
  { title: 'Беглость и динамика',
    goal: 'Петь быстро и легко, управлять громкостью без потери высоты.',
    session: ['lip-trill-glide', 'trill-5', 'scale-9', 'staccato', 'arp-8', 'messa', 'intervals-3', 'cooldown'] },
  { title: 'Техника в песне',
    goal: 'Перенести навыки в песню: дыхание по фразам, точные первые ноты.',
    session: ['straw-glide', 'lip-trill-glide', 'scale-5', 'arp-8', 'staccato', 'messa', 'cooldown'] },
  { title: 'Исполнение',
    goal: 'Спеть песню целиком уверенно и записать результат.',
    session: ['straw-glide', 'lip-trill-glide', 'scale-5', 'arp-8', 'nay-arp', 'sustain-vowels', 'cooldown'] },
];

export const stageOf = (week) => STAGES.find((s) => s.weeks.includes(week)) || STAGES[STAGES.length - 1];
export { STAGES };

/** Допуск в центах: чем дальше по плану, тем строже. */
export const toleranceFor = (week) => (week <= 2 ? 50 : week <= 5 ? 45 : week <= 8 ? 40 : 35);

const stageZone = (week) => (week <= 2 ? [0.15, 0.6] : week <= 5 ? [0.1, 0.72] : week <= 8 ? [0.07, 0.82] : [0.04, 0.92]);

function zoneOf(profile, frac) {
  const span = profile.high - profile.low;
  return { lo: Math.round(profile.low + frac[0] * span), hi: Math.round(profile.low + frac[1] * span) };
}

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

/** Список упражнений занятия для текущей недели. */
export function sessionItems(st) {
  const week = st.plan.week;
  const ov = st.plan.override;
  let ids = (ov && ov.week === week && Array.isArray(ov.session) ? ov.session : WEEKS[week - 1].session).filter((id) => LIB[id]);
  if (!ids.length) ids = WEEKS[week - 1].session.slice();
  ids = ids.filter((id) => id !== 'song');
  if (st.settings.guitarDaily && !ids.some((id) => GUITAR_IDS.includes(id))) {
    const at = ids.lastIndexOf('cooldown');
    ids.splice(at >= 0 ? at : ids.length, 0, nextGuitarId(st.sessions || []));
  }
  if (st.songs.length) {
    const at = ids.lastIndexOf('cooldown');
    if (at >= 0) ids.splice(at, 0, 'song');
    else ids.push('song');
  }
  return ids;
}

/** Длительность упражнения в секундах для этого ученика. */
export function exerciseSeconds(id, st, week = st.plan.week) {
  const ex = resolve(id, st, week);
  return ex ? estimateSeconds(ex) : 0;
}

/** Длительность занятия в минутах: сами упражнения плюс время на переходы между ними. */
export function sessionMinutes(st, ids = sessionItems(st), week = st.plan.week) {
  const sec = ids.reduce((a, id) => a + exerciseSeconds(id, st, week) + T.between, 0);
  return Math.round(sec / 60);
}

export const exerciseMinutes = (id, st, week) => Math.max(1, Math.round((exerciseSeconds(id, st, week) + T.between) / 60));

/**
 * Готовит упражнение под ученика: ноты в его диапазоне, допуск по неделе,
 * режим опорного звука из настроек.
 */
export function resolve(id, st, week = st.plan.week) {
  const def = LIB[id];
  if (!def) return null;
  const profile = st.profile || { low: 48, high: 67 };
  const tol = toleranceFor(week);
  const ex = {
    ...def, id, tol,
    refMode: st.settings.refMode,
    headphones: !!st.settings.headphones,
    range: { lo: profile.low, hi: profile.high },
  };
  let zone = zoneOf(profile, def.zone || stageZone(week));
  // С девятой недели упражнения на диапазон выходят чуть за измеренные границы.
  const stretch = def.stretch && week >= 9 ? { below: 1, above: week >= 10 ? 2 : 1 } : null;
  if (stretch) {
    zone = { lo: profile.low - stretch.below, hi: profile.high + stretch.above };
    ex.stretched = true;
  }

  if (def.type === 'pattern') {
    const dmin = Math.min(...def.degrees);
    const dmax = Math.max(...def.degrees);
    let first = zone.lo - dmin;
    let last = zone.hi - dmax;
    if (last < first) {
      first = Math.max(profile.low - dmin, Math.min(first, profile.high - dmax));
      last = first;
    }
    const len = def.degrees.length * def.noteDur;
    const repSec = repSeconds(len, def.noteDur, st.settings.refMode === 'own');
    const budget = def.sec || 130;
    // Вверх по полутонам и обратно вниз. Верхняя ступень входит всегда.
    const wave = (step) => {
      const up = [];
      for (let r = last; r >= first; r -= step) up.unshift(r);
      return up.concat(up.slice(0, -1).reverse());
    };
    let step = 1;
    let roots = wave(step);
    while (roots.length * repSec > budget * 1.25 && step < 4) roots = wave(++step);
    // Если один проход короткий, добавляем второй и третий подход.
    const sets = Math.max(1, Math.min(3, Math.round(budget / (roots.length * repSec))));
    let all = roots;
    for (let k = 1; k < sets; k++) all = all.concat(roots.length > 1 ? roots.slice(1) : roots);
    ex.reps = all.map((root) => ({
      root,
      notes: def.degrees.map((d, i) => ({ midi: root + d, start: i * def.noteDur, dur: def.noteDur })),
      len,
    }));
  } else if (def.type === 'sustain') {
    const n = def.count || 3;
    ex.notes = [];
    for (let i = 0; i < n; i++) ex.notes.push(Math.round(zone.lo + ((zone.hi - zone.lo) * i) / Math.max(1, n - 1)));
  } else if (['strum', 'dropout', 'chordnote'].includes(def.type)) {
    resolveGuitar(ex, st, zone);
  } else if (def.type === 'glide') {
    ex.zone = zone;
  } else if (def.type === 'match') {
    ex.items = [];
    let prev = null;
    for (let i = 0; i < def.count; i++) {
      if (def.mode === 'interval') {
        // Интервал должен целиком помещаться в голос: сначала в зону недели,
        // затем во весь диапазон, а если не помещается — берём интервал поуже.
        const fit = (step, a, b) => {
          const lo = Math.max(a, a - Math.min(0, step));
          const hi = Math.min(b, b - Math.max(0, step));
          return lo <= hi ? [lo, hi] : null;
        };
        let iv = def.intervals[i % def.intervals.length];
        let span = fit(iv, zone.lo, zone.hi) || fit(iv, profile.low, profile.high);
        while (!span && Math.abs(iv) > 1) {
          iv -= Math.sign(iv);
          span = fit(iv, profile.low, profile.high);
        }
        if (!span) span = [profile.low, profile.low];
        const root = span[0] + Math.floor(Math.random() * (span[1] - span[0] + 1));
        ex.items.push({
          root, midi: root + iv,
          prompt: `${INTERVALS[Math.abs(iv)]} ${iv > 0 ? 'вверх' : 'вниз'} от ${noteName(root)}`,
        });
      } else {
        let m;
        const opts = [];
        for (let k = zone.lo; k <= zone.hi; k++) if (prev == null || Math.abs(k - prev) >= 2) opts.push(k);
        m = opts.length ? pick(opts) : zone.lo;
        prev = m;
        ex.items.push({ midi: m, prompt: noteFull(m) });
      }
    }
  }
  return ex;
}

/** Уровень по доле попаданий в диагностике. */
export function levelOf(matchRate) {
  if (matchRate == null) return 'не определён';
  if (matchRate >= 80) return 'уверенный';
  if (matchRate >= 50) return 'средний';
  return 'начальный';
}

/** Диагностические шаги: диапазон, попадание в ноты, длительность звука. */
export function diagnosticSteps(st, low, high) {
  const fake = { ...st, profile: { low, high } };
  return {
    match: { ...resolve('match-notes', fake, 1), id: 'diag-match', title: 'Попадание в ноты', count: 5, items: resolve('match-notes', fake, 1).items.slice(0, 5) },
    mpt: {
      id: 'diag-mpt', title: 'Длительность звука', cat: 'Диагностика', type: 'sustain', free: true, count: 1, holdSec: 60, syllable: 'а',
      tol: 50, refMode: 'app', headphones: false, range: { lo: low, hi: high }, notes: [Math.round((low + high) / 2)],
      how: ['Сделайте спокойный вдох и тяните удобную ноту на «а» как можно дольше.', 'Высота может быть любой. Не выдавливайте остатки воздуха.'],
      feel: '',
    },
  };
}

export const RANGE_EX = {
  id: 'diag-range', title: 'Диапазон голоса', cat: 'Диагностика', type: 'range',
  how: ['Сначала спойте «а» и плавно опускайтесь до самой низкой ноты, которая ещё звучит уверенно. Подержите её секунду.',
    'Затем так же поднимитесь до самой высокой ноты, которую берёте без напряжения, и подержите её.'],
  feel: 'Ищем рабочие, а не предельные ноты. Если звук хрипит или давится — это уже за пределами диапазона.',
};

/** Готовые диапазоны на случай, если ученик пропускает диагностику. */
export const PRESET_RANGES = [
  { label: 'Низкий мужской', low: 41, high: 64 },
  { label: 'Средний мужской', low: 45, high: 67 },
  { label: 'Высокий мужской', low: 48, high: 72 },
  { label: 'Низкий женский', low: 53, high: 74 },
  { label: 'Средний женский', low: 57, high: 79 },
  { label: 'Высокий женский', low: 60, high: 84 },
];

/**
 * Предлагает расширить рабочий диапазон, если ученик устойчиво поёт за его пределами.
 * Свидетельства: скольжения (касание ноты считается с запасом в полутон) и чистые
 * попадания в попевках, выходящих за диапазон. Нужны три занятия из последних шести.
 * Возвращает { low, high } или null.
 */
export function rangeProposal(profile, sessions, dismissed = null) {
  if (!profile) return null;
  const highs = [];
  const lows = [];
  for (const ses of sessions.slice(-12)) {
    let hi = null;
    let lo = null;
    for (const r of ses.results || []) {
      if (!r.m || r.skipped) continue;
      if (r.type === 'glide' && r.m.reps) {
        hi = Math.max(hi ?? -Infinity, r.m.high - 1);
        lo = Math.min(lo ?? Infinity, r.m.low + 1);
      }
      if (r.type === 'pattern' && r.m.beyond) {
        if (r.m.beyond.topHit != null) hi = Math.max(hi ?? -Infinity, r.m.beyond.topHit);
        if (r.m.beyond.lowHit != null) lo = Math.min(lo ?? Infinity, r.m.beyond.lowHit);
      }
    }
    if (hi != null) highs.push(hi);
    if (lo != null) lows.push(lo);
  }
  const third = (arr, desc) => {
    const last = arr.slice(-6).sort((a, b) => (desc ? b - a : a - b));
    return last.length >= 3 ? last[2] : null;
  };
  const h3 = third(highs, true);
  const l3 = third(lows, false);
  const high = h3 != null && h3 > profile.high ? Math.min(h3, profile.high + 2) : profile.high;
  const low = l3 != null && l3 < profile.low ? Math.max(l3, profile.low - 2) : profile.low;
  if (high === profile.high && low === profile.low) return null;
  if (dismissed && dismissed.high >= high && dismissed.low <= low) return null;
  return { low, high };
}
