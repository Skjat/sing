// Офлайн-режим. Приложение целиком берётся из кэша своей версии: файлы разных
// версий никогда не смешиваются. Новая версия скачивается в фоне и включается
// при следующем переходе между экранами.
//
// VERSION и SHELL обновляет «npm run stamp»; тест следит, чтобы это не забыли.

const VERSION = '34d5af2a3b';
const SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'js/app.js',
  'js/audio.js',
  'js/claude.js',
  'js/curriculum.js',
  'js/guitar-modes.js',
  'js/guitar.js',
  'js/music.js',
  'js/pitch.js',
  'js/roll.js',
  'js/runner.js',
  'js/scoring.js',
  'js/songparse.js',
  'js/store.js',
  'js/strum.js',
  'js/timeline.js',
  'js/tips.js',
  'js/ui.js',
  'js/views/guitar.js',
  'js/views/onboarding.js',
  'js/views/plan.js',
  'js/views/progress.js',
  'js/views/session.js',
  'js/views/settings.js',
  'js/views/songs.js',
  'js/views/teacher.js',
  'js/views/today.js',
  'vendor/anthropic-sdk.js',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
];

const CACHE = 'golos-' + VERSION;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Мимо HTTP-кэша: иначе в новую версию попали бы старые файлы.
    await cache.addAll(SHELL.map((url) => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  // Запросы к API и любые чужие адреса не трогаем.
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(req.mode === 'navigate' ? 'index.html' : req, { ignoreSearch: true });
    return cached || fetch(req);
  })());
});
