// Обновляет список файлов и номер версии в sw.js по содержимому приложения.
// Запуск: npm run stamp

import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const dir = (d, ext) => readdirSync(root + d).filter((f) => f.endsWith(ext)).sort().map((f) => `${d}/${f}`);

export function shellFiles() {
  return ['index.html', 'manifest.webmanifest', 'css/app.css', ...dir('js', '.js'), ...dir('js/views', '.js'),
    'vendor/anthropic-sdk.js', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];
}

export function shellVersion() {
  const hash = createHash('sha256');
  for (const f of shellFiles()) hash.update(f).update(readFileSync(root + f));
  return hash.digest('hex').slice(0, 10);
}

export function stamped(sw) {
  const list = ['./', ...shellFiles()].map((f) => `  '${f}',\n`).join('');
  return sw.replace(/const VERSION = '[^']*';/, `const VERSION = '${shellVersion()}';`)
    .replace(/const SHELL = \[[\s\S]*?\];/, `const SHELL = [\n${list}];`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = root + 'sw.js';
  writeFileSync(file, stamped(readFileSync(file, 'utf8')));
  console.log('sw.js: версия', shellVersion());
}
