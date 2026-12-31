/** Packs src/ into one HTML file that runs from a USB stick with no server and no network. */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const read = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
const seen = new Set();
const parts = [];
const names = new Map();

function include(file) {
  if (seen.has(file)) return;
  seen.add(file);
  const code = read(file);
  for (const [, dep] of code.matchAll(/^import [^;]*? from '\.\/([^']+)';$/gm)) include(dep);
  for (const [, name] of code.matchAll(/^(?:export )?(?:const|let|function) (\w+)/gm)) {
    if (names.has(name)) throw new Error(`"${name}" is declared in both ${names.get(name)} and ${file}; rename one`);
    names.set(name, file);
  }
  parts.push(code.replace(/^import [^;]*;$/gm, '').replace(/^export /gm, ''));
}
include('main.js');

const script = `(() => {\n'use strict';\n${parts.join('\n')}\n})();`.replace(/<\/script/g, '<\\/script');
const html = read('index.html')
  .replace('<link rel="stylesheet" href="style.css">', () => `<style>\n${read('style.css')}</style>`)
  .replace('<script type="module" src="main.js"></script>', () => `<script>\n${script}\n</script>`);
if (/(?:src|href)="(?!data:)/.test(html.split('<script>')[0])) throw new Error('external reference left in the build');
mkdirSync(new URL('../dist/', import.meta.url), { recursive: true });
writeFileSync(new URL('../dist/call-it.html', import.meta.url), html);
// Same game for a web page host, where popups and downloads are blocked.
const about = 'A fast browser game about shotcalling in esports. Five teammates shout conflicting callouts and the player picks site A, B or C: earlier calls score more, wrong calls score nothing. Three full-height colour panels, marker lettering and round yellow teammates with headsets. Solo, two-player duel or against a coach, with a local leaderboard, in English and Spanish.';
const web = html.replace('<html lang="en">', '<html lang="en" data-web>').replace('<title>Call it</title>', () => `<title>Call it</title>\n<meta name="claude:search" content="${about}">`);
mkdirSync(new URL('../dist/web/', import.meta.url), { recursive: true });
writeFileSync(new URL('../dist/web/index.html', import.meta.url), web);
console.log(`dist/call-it.html  ${(html.length / 1024).toFixed(0)} KB`);
